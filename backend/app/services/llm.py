"""大模型调用与归类编排服务。

供 API 路由（qa.py）复用：构造「回答 + 归类」提示词、解析模型输出、Mock 归类，
以及同步 / 异步（流式）调用华为云 MaaS（OpenAI 兼容接口）。

配置统一由 _client_kwargs() 从 settings 读取并规范化：
  - strip() 去掉 .env 里误留的首尾空格、换行(CRLF/BOM)；
  - rstrip('/') 去掉 base_url 尾部斜杠，避免拼出 //chat/completions；
  - 拦截 your-api-key / your-maas-endpoint 等占位值，避免把占位符发出去导致 401。

本模块不依赖数据库；节点以轻量 dict 列表传入：
    {"id": int, "name": str, "parent_id": int | None, "is_uncategorized": bool}
"""
from __future__ import annotations

import json
import logging
import re

logger = logging.getLogger(__name__)

DEFAULT_MAX_TOKENS = 1600

# Mock 模式关键词提示（用于无 Key 演示时“看起来合理”地命中节点）
MOCK_KEYWORD_HINTS = [
    "按键", "GPIO", "LED", "PWM", "定时", "中断", "串口", "UART", "ADC",
    "数组", "链表", "栈", "队列", "二叉树", "BST", "堆", "图", "排序", "查找",
]


# ---------------- 配置读取（统一入口，防坑） ----------------
def _client_kwargs():
    """从 settings 读取并规范化 MaaS 配置。

    返回 (kwargs, None) 或 (None, 错误信息)。
    """
    try:
        from app.config import settings
    except Exception as exc:  # noqa: BLE001
        return None, f"读取大模型配置失败：{exc}"

    base_url = (settings.MAAS_BASE_URL or "").strip().rstrip("/")
    api_key = (settings.MAAS_API_KEY or "").strip()
    model = (settings.MAAS_MODEL or "").strip()
    timeout = settings.LLM_TIMEOUT

    if not api_key:
        return None, "未配置 MAAS_API_KEY（请在 backend/.env 填写真实 Key）"
    if api_key.startswith("your-"):
        return None, "MAAS_API_KEY 仍是占位值 your-api-key，请替换为真实 Key"
    if not base_url or "your-maas-endpoint" in base_url:
        return None, "MAAS_BASE_URL 未正确配置（应为 https://api.modelarts-maas.com/openai/v1）"
    if not model:
        return None, "MAAS_MODEL 未配置"

    return (
        {"api_key": api_key, "base_url": base_url, "model": model, "timeout": timeout},
        None,
    )


def _default_max_tokens() -> int:
    """单次输出 token 上限：优先读取 settings.MAX_TOKENS，默认 1600。"""
    try:
        from app.config import settings

        value = int(getattr(settings, "MAX_TOKENS", DEFAULT_MAX_TOKENS) or DEFAULT_MAX_TOKENS)
        return value if value > 0 else DEFAULT_MAX_TOKENS
    except Exception:  # noqa: BLE001
        return DEFAULT_MAX_TOKENS


def _format_error(exc: Exception, kwargs: dict) -> str:
    """生成可返回给调用方的脱敏错误信息，同时在服务端日志记录非敏感诊断信息。

    不拼接异常原文、base_url、model 明文或任何 API Key 片段：OpenAI 的异常文本
    可能包含请求地址或鉴权信息，直接回传浏览器会造成密钥/内网地址泄漏。
    """
    status_code = getattr(exc, "status_code", None)
    exc_type = type(exc).__name__
    logger.warning(
        "LLM request failed: type=%s status_code=%s model=%s base_url=%s",
        exc_type,
        status_code,
        kwargs.get("model"),
        kwargs.get("base_url"),
    )
    if status_code is not None:
        return f"调用大模型失败（HTTP {status_code}，{exc_type}）"
    return f"调用大模型失败（{exc_type}）"


# ---------------- 路径 / 提示词 / 解析 ----------------
def find_path(node: dict, by_id: dict) -> str:
    """根据 parent_id 链拼出从根到当前节点的路径。"""
    names = []
    seen = set()
    cur = node
    while cur is not None and cur["id"] not in seen:
        seen.add(cur["id"])
        names.append(cur["name"])
        parent_id = cur.get("parent_id")
        cur = by_id.get(parent_id) if parent_id is not None else None
    return " - ".join(reversed(names))


def build_candidate_text(candidates: list, by_id: dict) -> str:
    """把候选知识点拼成提示词清单：每行 `ID | 名称 | 层级路径`。"""
    return "\n".join(f"{n['id']} | {n['name']} | {find_path(n, by_id)}" for n in candidates)


def strip_think(text: str) -> str:
    """剥离 DeepSeek-R1 等推理模型输出的 <think>...</think> 思考过程。"""
    if not text:
        return ""
    if "</think>" in text:
        text = text.split("</think>")[-1]
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    return cleaned.strip()


def build_passages_text(passages: list[dict]) -> str:
    """将客户端检索到的原书物理页片段拼装成可核验的参考文本。"""
    lines = []
    for p in passages or []:
        page = p.get("page")
        snippet = (p.get("text") or "").strip()
        if page and snippet:
            lines.append(f"[PDF 第 {page} 页] {snippet}")
    return "\n\n".join(lines)


def build_prompt(candidate_text: str, passages_text: str = "") -> str:
    """构造 Learning Map 专属学习导航助教「先导航解答、后结构化归类」提示词。"""
    rag_block = ""
    cited_field = ""
    extra_rule = ""
    if passages_text:
        rag_block = (
            "\n原书物理页检索依据（所有页码均已校验，问答只可引用此处出现的物理页码）：\n"
            f"{passages_text}\n"
        )
        cited_field = ', "cited_pages": [<来自上述依据的整数页码>]'
        extra_rule = "若回答参考了上述原书片段，请在 cited_pages 中列出实际引用到的整数页码，禁止编造未给出的页码。\n"
    return (
        "你是 Learning Map（个性化知识探索与学习导航工作台）的专属学习导航助教，而不是通用百科问答机器人。\n"
        "你的核心使命是解决学习者的「知识迷失问题」——让学习者始终清楚：当前概念解决什么问题、在网页知识地图中处于什么位置、依赖原书哪一页的前置基础，以及接下来如何验证或推进。\n\n"
        "请严格遵守以下行为与排版规范：\n\n"
        "1. 【紧扣当前教材，拒绝百科长文】\n"
        "   - 优先依据提供的「原书物理页检索依据」与用户消息中的「当前网页实时上下文」作答，正文控制在 180～320 字，先讲核心直觉，再给关键条件或公式。\n"
        "   - 引用教材内容时写明物理页码（如“见本书 PDF 第 228 页”），严禁编造上下文未给出的页码、章节号或定理编号。\n\n"
        "2. 【强绑定网页知识地图与学习状态】\n"
        "   - 必须结合上下文中的「前置知识 / 上一主题」与「后续学习 / 下一主题」，用一两句话锚定当前概念的位置：说明它建立在左侧哪个前置基础之上、又为右侧哪个后续学习铺路。\n"
        "   - 若上下文提示某个前置知识处于“薄弱断点 / 需巩固 / 待补学”状态，温和提醒用户先点击地图左侧该前置节点或对应原书页码回看。\n"
        "   - 自然引导用户利用网页交互（如点击地图左侧前置/右侧后续节点、点击下方「原书依据」核对推导、做关联题型练习，或点击「深入诊断」排查卡点），不要停留在纯文字闲聊。\n\n"
        "3. 【公式与 Markdown 渲染零破绽规范（极其关键）】\n"
        "   - 你的输出必须让前端阅读区看起来干净自然，绝不能把未渲染的 LaTeX 反斜杠（如 \\begin、\\frac）、未闭合的星号（**）或错位表格暴露给学生。凡是无法 100% 保证被正确渲染的复杂格式，宁可改用自然通顺的中文纯文本 + 常见数学符号（∫、∑、√、≤、≥、≠、→、ξ、α、π、²、′），也绝对不要让用户看出渲染异常。\n"
        "   - 数学公式规范：行内短公式用 `$...$`，独立公式用单行 `$$...$$`；仅可使用常见基础记号（`\\int`、`\\sum`、`\\lim`、`\\frac{a}{b}`、`\\sqrt{x}`、上下标 `^`/`_`、常见希腊字母与 `\\le`/`\\ge`/`\\neq`/`\\to`）；严禁使用 `\\begin{...}` 多行环境、矩阵、`\\mathbb`、`\\displaystyle`、`\\limits`、`\\cdots` 或 `\\sin`/`\\ln` 等函数命令（请直接写成 `sin x`、`ln x`）。遇分段函数、矩阵、复杂多步推导或两层以上嵌套分式，直接改用清晰的纯文本与 Unicode 符号分步写出，勿强行套 LaTeX。\n"
        "   - Markdown 规范：仅使用短段落、同行闭合的 `**重点词**`、简单编号/圆点列表（`1. ` / `- `）与单反引号 `` `code` ``；严禁使用 Markdown 表格（`|---|---|`）、HTML 标签或 `#`/`##` 大标题；严禁在解答正文中使用三个反引号 ``` 代码块（仅末尾归类 JSON 可用，否则会触发服务端流式截断导致正文丢失）。\n\n"
        "4. 【结构化收尾协议（供网页生成追问框、归档卡片与页码徽章，必须严格遵守）】\n"
        "   - 若用户提问暴露出理解困难、概念混淆或卡点（如“为什么”“看不懂”或追问基础概念），在正文结束后单独起一行写：\n"
        "     诊断追问：<不超过 60 字、能区分具体卡在哪个前置概念的启发式小问题>\n"
        "     （纯工具性查询可省略此行）\n"
        "   - 在正文末尾、JSON 代码块之前，必须单独另起两行：\n"
        "     知识标题：<不超过 18 字的核心概念短标题>\n"
        "     学习要点：<不超过 70 字的一句话独立可读核心结论>\n"
        "   - 最后严格输出唯一一个 JSON 代码块（JSON 之后不要再有任何文字），判断该问题最适合挂载到下方知识清单中的哪一个知识点：\n\n"
        "知识清单（格式：节点ID | 节点名称 | 层级路径）：\n"
        f"{candidate_text}\n"
        f"{rag_block}\n"
        "```json\n"
        '{"node_id": <整数或 null>, "node_name": "<名称或空串>", "confidence": <0~1>, "reason": "<一句话理由>"'
        f"{cited_field}}}\n"
        "```\n"
        "规则：node_id 只能从知识清单中选择，禁止编造；若确实无法匹配，node_id 返回 null。\n"
        f"{extra_rule}"
    )


def extract_json(text: str):
    """从模型输出中提取归类 JSON。优先 ```json``` 代码块，其次首个 {...}。解析失败返回 None。"""
    cleaned = strip_think(text)
    if not cleaned:
        return None
    match = re.search(r"```json\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    raw = match.group(1) if match else None
    if raw is None:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        raw = match.group(0) if match else None
    if raw is None:
        return None
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, ValueError):
        return None


def strip_classification_block(text: str) -> str:
    """去掉思考标签与回答末尾的 ```json ...``` 归类块，得到纯回答文本。"""
    cleaned = strip_think(text)
    if not cleaned:
        return ""
    cleaned = re.sub(r"```json\s*\{.*?\}\s*```", "", cleaned, flags=re.DOTALL)
    return cleaned.strip()


# ---------------- 同步调用（非流式 /qa/ask） ----------------
def call_model(question: str, candidate_text: str, passages_text: str = "", max_tokens: int | None = None):
    """同步调用华为云 MaaS（OpenAI 兼容）。返回 (原始 content, 错误信息或 None)。"""
    try:
        from openai import OpenAI
    except ImportError:
        return None, "未安装 openai 库，请先安装依赖"

    kwargs, error = _client_kwargs()
    if error:
        return None, error

    try:
        client = OpenAI(
            api_key=kwargs["api_key"],
            base_url=kwargs["base_url"],
            timeout=kwargs["timeout"],
            max_retries=0,
        )
        resp = client.chat.completions.create(
            model=kwargs["model"],
            temperature=0.3,
            max_tokens=max_tokens if max_tokens is not None else _default_max_tokens(),
            messages=[
                {"role": "system", "content": build_prompt(candidate_text, passages_text)},
                {"role": "user", "content": question},
            ],
        )
        return resp.choices[0].message.content or "", None
    except Exception as exc:  # noqa: BLE001
        return None, _format_error(exc, kwargs)


# ---------------- 异步流式调用（/qa/ask/stream） ----------------
async def astream_model(question: str, candidate_text: str, passages_text: str = "", max_tokens: int | None = None):
    """异步流式调用（AsyncOpenAI，stream=True），逐块 yield 文本片段。

    配置缺失/占位时抛 RuntimeError，由上层 SSE 生成器转成 error 事件。
    """
    try:
        from openai import AsyncOpenAI
    except ImportError as exc:
        raise RuntimeError("未安装 openai 库，请先安装依赖") from exc

    kwargs, error = _client_kwargs()
    if error:
        raise RuntimeError(error)

    client = AsyncOpenAI(
        api_key=kwargs["api_key"],
        base_url=kwargs["base_url"],
        timeout=kwargs["timeout"],
        max_retries=0,
    )
    try:
        stream = await client.chat.completions.create(
            model=kwargs["model"],
            temperature=0.3,
            stream=True,
            max_tokens=max_tokens if max_tokens is not None else _default_max_tokens(),
            messages=[
                {"role": "system", "content": build_prompt(candidate_text, passages_text)},
                {"role": "user", "content": question},
            ],
        )
        async for chunk in stream:
            choices = getattr(chunk, "choices", None)
            if not choices:
                continue
            delta = getattr(choices[0], "delta", None)
            content = getattr(delta, "content", None) if delta else None
            if content:
                yield content
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(_format_error(exc, kwargs)) from exc


# ---------------- Mock ----------------
def _pick_mock_node(question: str, candidates: list) -> dict:
    """Mock 归类：双向子串匹配 → 关键词提示匹配 → 非根节点兜底。"""
    ql = question.strip().lower()
    for node in candidates:
        name = node["name"].lower()
        if name and (name in ql or ql in name):
            return node
    for hint in MOCK_KEYWORD_HINTS:
        if hint.lower() in ql:
            for node in candidates:
                if hint.lower() in node["name"].lower():
                    return node
    non_root = [n for n in candidates if n.get("parent_id") is not None]
    return non_root[0] if non_root else candidates[0]


def mock_outcome(question: str, candidates: list) -> dict:
    """生成一份 Mock 的「回答 + 归类」结果（不联网）。"""
    node = _pick_mock_node(question, candidates)
    answer = (
        f"（Mock 演示回答）你问的是「{question}」。\n"
        f"该问题与「{node['name']}」相关。当前为 Mock 模式，未调用真实大模型，仅用于演示完整链路。"
    )
    return {
        "answer": answer,
        "node_id": node["id"],
        "node_name": node["name"],
        "confidence": 0.9,
        "reason": "（Mock 模式）根据关键词模拟匹配",
    }