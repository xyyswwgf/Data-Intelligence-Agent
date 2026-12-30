"""AI 盒子：共用客户端、工具只在配置后提供、测速仅限管理员并计量、助手身份来自行业包。盒子用 MockTransport 模拟，不联网。"""

import json

import httpx
import pytest

from backend import market
from backend.llm_gateway import LLMResponse, Provider, ToolCall, set_provider
from backend.tests.conftest import requires_db

BOX_URL = "http://box.test/v1"
BOX_TOOLS = {"inspect_aibox_infra", "benchmark_local_model"}
MODELS = [
    {"id": "box-chat", "type": "llm", "size": "16GB", "selected_backend": "vulkan", "effective_context_length": 32768},
    {"id": "box-embed", "type": "embedding", "size": "1GB", "selected_backend": "cpu"},
]


class ScriptedProvider(Provider):
    name = "scripted"
    model = "fake"

    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    def configured(self):
        return True

    def chat(self, system, messages, tools=None, max_tokens=1000, temperature=0.2, thinking=False, tool_choice=None):
        self.calls.append({"system": system, "messages": list(messages), "tools": {t.name for t in tools or []}})
        return self.replies.pop(0) if self.replies else LLMResponse(text="[]")


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    monkeypatch.delenv("AI_BOX_BASE_URL", raising=False)
    monkeypatch.setattr(market, "_EXTERNAL_CACHE", {"ts": 0.0, "raw": None, "connected": False})
    yield
    set_provider(None)


@pytest.fixture
def box(monkeypatch):
    """配置好的 AI 盒子；返回它收到的请求列表。"""
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/v1/models":
            return httpx.Response(200, json={"data": MODELS})
        body = json.loads(request.content)
        if body["model"] == "broken":
            return httpx.Response(500, text="model failed to load")
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "本地部署\n数据不出网"}}],
            "usage": {"prompt_tokens": 1000, "completion_tokens": 500},
            "timings": {"predicted_per_second": 42.5},
        })

    real_client = httpx.Client
    monkeypatch.setattr(httpx, "Client", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setenv("AI_BOX_BASE_URL", f"  {BOX_URL}/ ")  # 多余的空格和末尾斜杠不影响使用
    return requests


def _ctx(role="admin"):
    from backend.assistant.tools import ToolContext

    return ToolContext(1, "", False, role=role)


def _me(client, headers):
    return client.get("/api/auth/me", headers=headers).json()


# ---------------------------------------------------------------------------
# 共用客户端
# ---------------------------------------------------------------------------


def test_client_reads_address_on_each_call(monkeypatch):
    from backend import aibox

    assert not aibox.configured() and aibox.base_url() == ""
    monkeypatch.setenv("AI_BOX_BASE_URL", f" {BOX_URL}/ ")
    assert aibox.configured() and aibox.base_url() == BOX_URL


def test_client_lists_models_and_reports_http_errors(box, monkeypatch):
    from backend import aibox

    assert [m["id"] for m in aibox.list_models()] == ["box-chat", "box-embed"]
    assert str(box[-1].url) == f"{BOX_URL}/models"
    monkeypatch.setenv("AI_BOX_BASE_URL", "")
    with pytest.raises(RuntimeError, match="AI_BOX_BASE_URL"):
        aibox.list_models()


@requires_db
def test_client_chat_returns_text_usage_and_speed(client, box):
    from backend import aibox

    reply = aibox.chat("box-chat", "你好", max_tokens=64)
    assert (reply.input_tokens, reply.output_tokens, reply.tokens_per_second) == (1000, 500, 42.5)
    assert reply.text == "本地部署\n数据不出网"
    sent = json.loads(box[-1].content)
    assert sent["model"] == "box-chat" and sent["max_tokens"] == 64
    with pytest.raises(httpx.HTTPStatusError):
        aibox.chat("broken", "你好", max_tokens=64)


def test_inspect_tool_lists_box_models(box):
    from backend.assistant.tools import execute

    result = execute("inspect_aibox_infra", {"model_type": "embedding"}, _ctx())
    assert result.ok and [r[0] for r in result.display["data"]] == ["box-embed"]


@requires_db
def test_market_lists_box_models(client, box, admin_headers):
    external = client.get("/api/market", headers=admin_headers).json()["external"]
    assert external["connected"] and [i["key"] for i in external["items"]] == ["aibox:box-chat", "aibox:box-embed"]


@requires_db
def test_benchmark_reports_speed_and_isolates_failures(client, box):
    from backend.assistant.tools import execute

    result = execute("benchmark_local_model", {"models": ["box-chat", "broken"]}, _ctx())
    ok, failed = result.display["data"]
    assert ok[1] == "成功" and ok[3:5] == [500, 42.5] and ok[5] == "本地部署 数据不出网"
    assert failed[1].startswith("失败") and failed[3:5] == [0, 0]


# ---------------------------------------------------------------------------
# 工具只在配置了盒子时提供；测速只给管理员
# ---------------------------------------------------------------------------


def _offered(role):
    from backend.assistant.tools import load_registry

    return {s.name for s in load_registry(role, False, False).specs} & BOX_TOOLS


@requires_db
def test_box_tools_hidden_without_box(client, admin_headers):
    assert _offered("admin") == set()
    assert not BOX_TOOLS & {t["key"] for t in client.get("/api/market", headers=admin_headers).json()["tools"]}


@requires_db
def test_box_tools_by_role(client, box, admin_headers, make_user):
    assert _offered("admin") == BOX_TOOLS
    assert _offered("editor") == _offered("viewer") == {"inspect_aibox_infra"}
    viewer_tools = {t["key"] for t in client.get("/api/market", headers=make_user("viewer")).json()["tools"]}
    assert BOX_TOOLS & viewer_tools == {"inspect_aibox_infra"}


@requires_db
def test_viewer_cannot_trigger_benchmark(client, box, make_user):
    """模型即使编出工具名，只读成员也不能让盒子跑测速。"""
    from backend.assistant import sessions
    from backend.assistant.agent import run_turn

    me = _me(client, make_user("viewer"))
    set_provider(ScriptedProvider([
        LLMResponse(tool_calls=[ToolCall("b", "benchmark_local_model", {"models": ["box-chat"]})]),
        LLMResponse(text="无法测速"),
    ]))
    events = list(run_turn(me, sessions.create_session(me["id"])["id"], "测一下速度", remember=False))
    result = next(e for e in events if e["type"] == "tool_result")
    assert not result["ok"] and result["summary"] == "工具不可用"
    assert not [r for r in box if r.url.path.endswith("/chat/completions")]


# ---------------------------------------------------------------------------
# 测速消耗的 token 计入使用量
# ---------------------------------------------------------------------------


def _benchmark_usage(client, headers):
    """管理员在对话里触发一次测速，返回本轮记到盒子模型名下的使用量。"""
    from backend.database import execute_sql

    set_provider(ScriptedProvider([
        LLMResponse(tool_calls=[ToolCall("b", "benchmark_local_model", {"models": ["box-chat", "broken"]})]),
        LLMResponse(text="测完了"),
    ]))
    sid = client.post("/api/chat/sessions", headers=headers).json()["id"]
    resp = client.post(f"/api/chat/sessions/{sid}/messages", headers=headers, json={"content": "测一下速度", "mode": "assistant"})
    assert resp.status_code == 200 and "测完了" in resp.text
    return execute_sql("SELECT model, user_id, mode, input_tokens, output_tokens, credits::float FROM usage_records "
                       "WHERE session_id = :s", {"s": sid})["data"]


@requires_db
def test_benchmark_usage_is_metered(client, box, admin_headers):
    uid = _me(client, admin_headers)["id"]
    # 失败的模型没有用量，不产生记录；没有上架的模型按系统默认价：1000 输入 × 1 + 500 输出 × 2 = 2 点
    assert [list(r) for r in _benchmark_usage(client, admin_headers)] == [["box-chat", uid, "assistant", 1000, 500, 2.0]]


@requires_db
def test_benchmark_uses_price_of_registered_model(client, box, admin_headers):
    """盒子模型上架时单价为 0：测速和用它对话一样不扣点数，但用量照样记录。"""
    from backend.database import execute_sql

    assert client.put("/api/market/model/aibox:box-chat", headers=admin_headers, json={"enabled": True}).status_code == 200
    try:
        rows = _benchmark_usage(client, admin_headers)
    finally:
        execute_sql("DELETE FROM llm_profiles WHERE model = 'box-chat' RETURNING id")
    assert [(r[0], r[3], r[4], r[5]) for r in rows] == [("box-chat", 1000, 500, 0.0)]


# ---------------------------------------------------------------------------
# 系统提示：身份来自行业包，只提到本轮真正提供的工具
# ---------------------------------------------------------------------------


@pytest.fixture
def use_pack(client):
    from backend.packs import active_pack, set_active_pack

    before = active_pack().code
    yield set_active_pack
    set_active_pack(before)


def _system_for(client, headers):
    from backend.assistant import sessions
    from backend.assistant.agent import run_turn

    me = _me(client, headers)
    provider = ScriptedProvider([LLMResponse(text="好")])
    set_provider(provider)
    list(run_turn(me, sessions.create_session(me["id"])["id"], "你好", remember=False))
    return provider.calls[0]["system"]


@requires_db
@pytest.mark.parametrize("pack", ["retail_store", "generic"])
def test_other_packs_do_not_claim_to_run_on_ai_box(client, admin_headers, use_pack, pack):
    use_pack(pack)
    system = _system_for(client, admin_headers)
    assert system.startswith("你是 DataMind，企业内部的数据智能助手，服务于 ")
    assert "盒子" not in system and not any(name in system for name in BOX_TOOLS)


@requires_db
def test_general_pack_identity_and_hints_follow_offered_tools(client, box, admin_headers, make_user, use_pack, monkeypatch):
    use_pack("general_harness")
    admin, viewer = _system_for(client, admin_headers), _system_for(client, make_user("viewer"))
    assert admin.startswith("你是 DataMind，运行在荣耀天工本地 AI 盒子上的通用智能体与数据智能助手，服务于 ")
    assert all(name in admin for name in BOX_TOOLS)
    assert "inspect_aibox_infra" in viewer and "benchmark_local_model" not in viewer

    monkeypatch.delenv("AI_BOX_BASE_URL")
    assert not any(name in _system_for(client, admin_headers) for name in BOX_TOOLS)
