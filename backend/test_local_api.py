"""End-to-end verification for tools/preview/local_api.py with zero third-party deps."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import threading
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "preview"))

import local_api  # noqa: E402


class FakeUpstreamState:
    captured: list[dict] = []


class FakeOpenAIHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):  # noqa: A002
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        FakeUpstreamState.captured.append(body)
        messages = body.get("messages") or []
        sys_msg = str(messages[0].get("content") or "") if messages else ""
        user_msg = str(messages[-1].get("content") or "") if messages else ""

        if "苏格拉底式助教" in sys_msg:
            reply_content = json.dumps(
                {
                    "signal": "gap",
                    "gap": 0,
                    "evidence": "平均值",
                    "reason": "尚未建立区间平均高度与定积分的联系",
                    "followup": "",
                    "citations": [225],
                },
                ensure_ascii=False,
            )
            self._send_json(reply_content)
            return

        if "笔记标题" in sys_msg:
            reply_content = json.dumps(
                {"title": "微积分笔记梳理", "groups": [{"heading": "核心定理", "ids": ["a", "b"]}]},
                ensure_ascii=False,
            )
            self._send_json(reply_content)
            return

        if user_msg.strip() == "只回复OK":
            self._send_json("OK")
            return

        answer_text = (
            "<think>先核对左侧前置和第228页。</think>\n"
            "**微积分基本定理**（见本书 PDF 第 228 页）把定积分算面积转化为找原函数做差，核心公式 $F(b)-F(a)$。\n\n"
            "结合你画面左侧的**积分上限函数**与**原函数与不定积分**，可进一步学右侧的**定积分换元**。\n"
            "诊断追问：为什么要求被积函数 $f(x)$ 在闭区间上连续？\n"
            "知识标题：微积分基本定理核心思想\n"
            "学习要点：连续函数的变上限积分是其原函数，可通过牛顿-莱布尼茨公式计算定积分。\n"
            "```json\n"
            '{"node_id": 2, "node_name": "微积分基本定理", "confidence": 0.98, "reason": "直接询问定理含义", "cited_pages": [228, 999]}\n'
            "```"
        )
        if body.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Connection", "close")
            self.end_headers()
            for i in range(0, len(answer_text), 18):
                chunk = {"choices": [{"delta": {"content": answer_text[i:i + 18]}}]}
                self.wfile.write(f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n".encode("utf-8"))
                self.wfile.flush()
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
        else:
            self._send_json(answer_text)

    def _send_json(self, content: str):
        payload = json.dumps({"choices": [{"message": {"content": content}}]}, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def _post_json(url: str, payload: dict) -> tuple[int, dict | str]:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read().decode("utf-8")
        ctype = resp.headers.get("Content-Type") or ""
        return resp.status, (json.loads(raw) if "application/json" in ctype else raw)


def run_checks() -> None:
    upstream = ThreadingHTTPServer(("127.0.0.1", 0), FakeOpenAIHandler)
    proxy = ThreadingHTTPServer(("127.0.0.1", 0), local_api.LocalAPIHandler)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()
    threading.Thread(target=proxy.serve_forever, daemon=True).start()
    try:
        upstream_url = f"http://127.0.0.1:{upstream.server_port}/v1"
        base = f"http://127.0.0.1:{proxy.server_port}{local_api.PREFIX}"

        # 1. Test configuration & ensure API key is never returned in /status
        status, test_res = _post_json(
            base + "/test",
            {"base_url": upstream_url, "model": "test-local-model", "api_key": "sk-secret-test-key"},
        )
        assert status == 200 and test_res["ok"] is True
        with urllib.request.urlopen(base + "/status", timeout=5) as r:
            st = json.loads(r.read().decode("utf-8"))
        assert st["configured"] is True and st["has_key"] is True
        assert "sk-secret" not in json.dumps(st)

        # 2. Verify /qa/ask/stream injects exact Learning Map system prompt & webpage context + citation whitelist
        FakeUpstreamState.captured.clear()
        status, sse_text = _post_json(
            base + "/qa/ask/stream",
            {
                "subject_id": 1,
                "question": "【当前网页实时上下文】\n- 焦点节点：「微积分基本定理」\n【学生本轮提问】\n微积分基本定理是什么",
                "candidates": [
                    {"id": 1, "name": "积分上限函数", "path": "定积分 - 积分上限函数"},
                    {"id": 2, "name": "微积分基本定理", "path": "定积分 - 微积分基本定理"},
                ],
                "passages": [{"page": 228, "text": "连续函数 f(x) 的积分上限函数求导等于被积函数 f(x)。"}],
            },
        )
        assert status == 200 and isinstance(sse_text, str)
        assert "event: message" in sse_text and "event: done" in sse_text
        assert "<think>" not in sse_text
        assert "999" not in sse_text  # Fabricated page 999 blocked by whitelist!
        assert '"page": 228' in sse_text and '"verified": true' in sse_text

        captured_sys = FakeUpstreamState.captured[-1]["messages"][0]["content"]
        captured_usr = FakeUpstreamState.captured[-1]["messages"][1]["content"]
        assert "Learning Map" in captured_sys and "严禁在解答正文中使用三个反引号" in captured_sys
        assert "2 | 微积分基本定理 | 定积分 - 微积分基本定理" in captured_sys
        assert "【当前网页实时上下文】" in captured_usr

        # 3. Verify /qa/diagnose verbatim evidence + citation check
        status, diag = _post_json(
            base + "/qa/diagnose",
            {
                "question": "为什么存在 ξ？",
                "target": {"index": 1, "title": "积分中值定理", "summary": ""},
                "candidates": [{"index": 0, "title": "函数平均值", "summary": ""}],
                "turns": [{"prompt": "哪里不明白？", "reply": "我不明白平均值是怎么求出来的"}],
                "passages": [{"page": 225, "text": "函数在区间上的平均值。"}],
            },
        )
        assert status == 200 and diag["gap"] == 0 and diag["citations"] == [225]

        # 4. Verify /qa/organize ID permutation check
        status, org = _post_json(
            base + "/qa/organize",
            {"items": [{"id": "a", "title": "t1", "text": "x"}, {"id": "b", "title": "t2", "text": "y"}]},
        )
        assert status == 200 and org["title"] == "微积分笔记梳理"
    finally:
        upstream.shutdown()
        proxy.shutdown()


if __name__ == "__main__":
    run_checks()
    print("Local API checks passed!")
