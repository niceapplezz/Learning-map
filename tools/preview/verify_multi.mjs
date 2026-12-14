// 验证多书单文件 HTML：headless Edge + CDP
// 用法: node verify_multi.mjs <file:///abs/path.html> <outdir>
// 依次校验：书架 4 本 -> primer 阅读器(746) -> 微积分(350) -> 网络(5) -> 数据结构(4)
import {spawn} from "node:child_process";
import {mkdirSync, writeFileSync, existsSync} from "node:fs";
import {fileURLToPath} from "node:url";

const htmlUrl = process.argv[2];
const outDir = process.argv[3];
const PORT = 9341;
const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const profile = fileURLToPath(new URL("./_verify_multi_profile/", import.meta.url));
if (!existsSync(profile)) mkdirSync(profile, {recursive:true});
if (!existsSync(outDir)) mkdirSync(outDir, {recursive:true});

const child = spawn(edge, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--disable-extensions", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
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
const consoleErrs = [];
const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
    consoleErrs.push(m.params.args.map(a => a.value ?? a.description ?? "").join(" "));
  }
  else if (m.method === "Runtime.exceptionThrown") {
    exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  }
};
function call(method, params = {}) {
  return new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({id: i, method, params})); });
}
async function evalJS(expr, awaitPromise = false) {
  const r = await call("Runtime.evaluate", {expression: expr, returnByValue: true, awaitPromise, timeout: 60000});
  if (r.result?.exceptionDetails) return {__err: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text};
  return r.result?.result?.value;
}

await call("Runtime.enable");
await call("Page.enable");
await call("Log.enable");
await call("Emulation.setDeviceMetricsOverride", {width: 1600, height: 900, deviceScaleFactor: 1, mobile: false});

async function waitUntil(expr, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await evalJS(expr, true);
    if (v) return v;
    await sleep(400);
  }
  return null;
}

const results = {};
const books = {
  primer: {url: htmlUrl + "?book=primer&open=read", pages: 746, isPrimer: true, name: "C Primer Plus"},
  "07098d21ea0f4ad6c42020ac562d2ca3a070265cd02572d68d09b447ab7438ee": {url: htmlUrl + "?book=07098d21ea0f4ad6c42020ac562d2ca3a070265cd02572d68d09b447ab7438ee&open=read", pages: 350, isPrimer: false, name: "微积分"},
  "7911111c76c1dfa750b1c603437e369ce2d384c7dbd713939efa42497462314b": {url: htmlUrl + "?book=7911111c76c1dfa750b1c603437e369ce2d384c7dbd713939efa42497462314b&open=read", pages: 5, isPrimer: false, name: "网络从何开始"},
  "9a2e4bfe2a4faaae9e180df0abf1959103b80a08689c8112f822e7464f9a2da0": {url: htmlUrl + "?book=9a2e4bfe2a4faaae9e180df0abf1959103b80a08689c8112f822e7464f9a2da0&open=read", pages: 4, isPrimer: false, name: "数据结构小讲"},
};

// 1) 初始：书架应显示 4 本书（primer + 3）
await sleep(4000);
results.shelf = await evalJS("JSON.stringify({screen:document.body.dataset.screen,volumes:(typeof volumes!=='undefined'?volumes.map(v=>v.id+':'+v.title):null),items:window.studioLibrary?.items?.length??null,isPrimer})");

// 2) 逐本打开阅读器校验
for (const [bid, cfg] of Object.entries(books)) {
  const before = consoleErrs.length + exceptions.length;
  await call("Page.navigate", {url: cfg.url});
  await waitUntil("(async()=>{return document.body.dataset.screen==='reader'})()", 30000);
  const ready = await waitUntil("(async()=>{try{await pdfReady;return true}catch(e){return 'ERR:'+e.message}})()", 90000);
  const shot = await call("Page.captureScreenshot", {format: "png"});
  writeFileSync(`${outDir}\\${bid.slice(0,8)}.png`, Buffer.from(shot.result.data, "base64"));
  const check = await evalJS("JSON.stringify({screen:document.body.dataset.screen,isPrimer,pageCount,book:activeBook.meta.book,numPages:(pdf&&pdf.numPages)||null,canvas:!!document.querySelector('#paper canvas'),cw:document.querySelector('#paper canvas')?.width||0,ch:document.querySelector('#paper canvas')?.height||0})");
  const search = await evalJS("(async()=>{try{const p=await ensurePages();return JSON.stringify({pages:p?p.length:0})}catch(e){return 'ERR:'+e.message}})()", true);
  results[cfg.name] = {ready, check: JSON.parse(check), search: JSON.parse(search)};
}

results.consoleErrors = consoleErrs.slice(0, 12);
results.exceptions = exceptions.slice(0, 8);
results.consoleErrCount = consoleErrs.length;
results.exceptionCount = exceptions.length;

console.log("RESULTS", JSON.stringify(results, null, 2));
try { child.kill(); } catch {}
process.exit(0);
