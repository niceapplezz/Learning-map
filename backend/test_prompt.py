"""Unit tests for the Learning Map AI prompt, structured ending parser, and schema length."""
from app.schemas import AskRequest
from app.services import llm


def run_checks() -> None:
    candidates = "1 | 积分上限函数 | 第6章 - 积分上限函数\n2 | 微积分基本定理 | 第6章 - 微积分基本定理"
    passages = "[PDF 第 228 页] 若函数 f(x) 在区间 [a, b] 上连续，则积分上限函数在 [a, b] 上可导且导数等于被积函数。"

    prompt_with_rag = llm.build_prompt(candidates, passages)
    for token in (
        "Learning Map",
        "当前网页实时上下文",
        "前置知识",
        "后续学习",
        "$...$",
        "$$...$$",
        "渲染零破绽",
        "纯文本",
        "严禁在解答正文中使用三个反引号",
        "Markdown 表格",
        "诊断追问：",
        "知识标题：",
        "学习要点：",
        "cited_pages",
        "PDF 第 228 页",
    ):
        assert token in prompt_with_rag, f"missing prompt rule/token: {token}"

    prompt_no_rag = llm.build_prompt(candidates, "")
    assert "cited_pages" not in prompt_no_rag
    assert "原书物理页检索依据（所有页码均已校验" not in prompt_no_rag

    sample_reply = (
        "<think>内部推理过程</think>\n"
        "**微积分基本定理**（见本书 PDF 第 228 页）把定积分转化成找原函数做减法。\n\n"
        "它把你左侧的**积分上限函数**和原函数概念连在一起：$$\\Phi'(x)=f(x)$$\n"
        "进而可向右侧后续的定积分换元推进。\n"
        "诊断追问：为什么定理要求 $f(x)$ 在闭区间上连续？\n"
        "知识标题：微积分基本定理核心联系\n"
        "学习要点：连续函数的变上限积分即其原函数，可用牛顿-莱布尼茨公式求值。\n"
        "```json\n"
        '{"node_id": 2, "node_name": "微积分基本定理", "confidence": 0.96, "reason": "直接询问微积分基本定理", "cited_pages": [228]}\n'
        "```"
    )
    body = llm.strip_classification_block(sample_reply)
    assert "内部推理过程" not in body
    assert "$$\\Phi'(x)=f(x)$$" in body
    assert "知识标题：微积分基本定理核心联系" in body
    assert '"node_id"' not in body

    parsed = llm.extract_json(sample_reply)
    assert parsed is not None
    assert parsed["node_id"] == 2
    assert parsed["cited_pages"] == [228]

    req = AskRequest(subject_id=1, question="上" * 2500)
    assert len(req.question) == 2500


if __name__ == "__main__":
    run_checks()
    print("Prompt checks passed")
