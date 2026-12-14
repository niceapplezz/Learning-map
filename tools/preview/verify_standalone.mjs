// 验证单文件 HTML：headless Edge + CDP
// 用法: node verify_standalone.mjs <file:///abs/path.html> <screenshot.png>
import {spawn} from "node:child_process";
import {mkdirSync, writeFileSync, existsSync} from "node:fs";
import {fileURLToPath} from "node:url";

const htmlUrl = process.argv[2];
const shot = process.argv[3];
const PORT = 9339;
const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const profile = fileURLToPath(new URL("./_verify_profile/", import.meta.url));
if (existsSync(profile)) { /* reuse */ } else mkdirSync(profile, {recursive:true});

const child = spawn(edge, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  htmlUrl,
], {stdio: "ignore"});

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function findTarget() {
  for (let k = 0; k < 60; k++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find(t => t.type === "page" && t.url.startsWith("file:"));
      if (page) return page;
    } catch {}
    await sleep(500);
  }
  throw new Error("no target");
}

const target = await findTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let id = 0;
const pending = new Map();
const consoleMsgs = [];
const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning")) {
    consoleMsgs.push("[" + m.params.type + "] " + m.params.args.map(a => a.value ?? a.description ?? "").join(" "));
  }
  else if (m.method === "Runtime.exceptionThrown") {
    exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  }
};
function call(method, params = {}) {
  return new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({id: i, method, params}));
  });
}
async function evalJS(expr, awaitPromise = false) {
  const r = await call("Runtime.evaluate", {expression: expr, returnByValue: true, awaitPromise, timeout: 30000});
  if (r.result?.exceptionDetails) return {__err: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text};
  return r.result?.result?.value;
}

await call("Runtime.enable");
await call("Page.enable");
await call("Log.enable");

// 等 app 起来（open=read 会进阅读器并渲染 PDF）
await sleep(6000);

const checks = {};
checks.docTitle = await evalJS("document.title");
checks.screen = await evalJS("document.body.dataset.screen");
checks.book = await evalJS("JSON.stringify({book:book.meta.book,pages:book.meta.pages})");
checks.pdf = await evalJS("(async()=>{try{await pdfReady;return JSON.stringify({numPages:pdf.numPages,loaded:!!pdf})}catch(e){return 'ERR:'+e.message}})()", true);
checks.search = await evalJS("(async()=>{try{const p=await ensurePages();return JSON.stringify({pages:p?p.length:0})}catch(e){return 'ERR:'+e.message}})()", true);
checks.searchHit = await evalJS("(async()=>{try{const h=await searchIndex('printf');return JSON.stringify({hits:h?h.length:0})}catch(e){return 'ERR:'+e.message}})()", true);
checks.lib = await evalJS("JSON.stringify({isPrimer,pageCount,lib:globalThis.pdfjsLib?typeof globalThis.pdfjsLib.getDocument:'undefined',worker:!!(globalThis.pdfjsWorker&&globalThis.pdfjsWorker.WorkerMessageHandler)})");
checks.canvas = await evalJS("JSON.stringify({hasCanvas:!!document.querySelector('#paper canvas'),w:document.querySelector('#paper canvas')?.width||0,h:document.querySelector('#paper canvas')?.height||0})");

// 截图
await call("Emulation.setDeviceMetricsOverride", {width: 1600, height: 900, deviceScaleFactor: 1, mobile: false});
const shotRes = await call("Page.captureScreenshot", {format: "png"});
writeFileSync(shot, Buffer.from(shotRes.result.data, "base64"));

console.log("CHECKS", JSON.stringify(checks, null, 2));
console.log("CONSOLE_ERRORS", consoleMsgs.length, JSON.stringify(consoleMsgs.slice(0, 10), null, 2));
console.log("EXCEPTIONS", exceptions.length, JSON.stringify(exceptions.slice(0, 5), null, 2));

try { child.kill(); } catch {}
process.exit(0);
