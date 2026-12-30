"""
AI 盒子客户端 — 荣耀天工 ModelMarket（OpenAI 兼容端点）

「发现」里的盒子模型目录、助手的算力探测和测速工具共用这里的地址和请求逻辑。
地址来自环境变量 AI_BOX_BASE_URL（如 http://127.0.0.1:53400/v1），每次调用时读取。
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

import httpx

from backend.billing.metering import record
from backend.llm_gateway import LLMResponse

# 依赖盒子的内置工具：没有配置盒子地址时不提供给智能助手，也不出现在「发现」中
TOOLS = frozenset({"inspect_aibox_infra", "benchmark_local_model"})


@dataclass
class ChatReply(LLMResponse):
    tokens_per_second: float | None = None  # 盒子上报的生成速度，部分推理引擎不返回


def base_url() -> str:
    return (os.getenv("AI_BOX_BASE_URL") or "").strip().rstrip("/")


def configured() -> bool:
    return bool(base_url())


def _request(method: str, path: str, timeout: float, **kwargs: Any) -> dict[str, Any]:
    base = base_url()
    if not base:
        raise RuntimeError("尚未配置 AI 盒子地址（AI_BOX_BASE_URL）")
    with httpx.Client(timeout=timeout) as client:
        resp = client.request(method, f"{base}{path}", **kwargs)
        resp.raise_for_status()
        return resp.json()


def list_models(timeout: float = 5.0) -> list[dict[str, Any]]:
    return _request("GET", "/models", timeout).get("data") or []


def chat(model: str, prompt: str, max_tokens: int, timeout: float = 120.0) -> ChatReply:
    """向盒子里的指定模型提一个问题。和 llm_gateway 一样，用量交给计费模块记到当前用户名下。"""
    profile_id = _profile_id(model)
    body = _request("POST", "/chat/completions", timeout, headers={"Authorization": "Bearer local"}, json={
        "model": model, "messages": [{"role": "user", "content": prompt}], "max_tokens": max_tokens, "temperature": 0.2,
    })
    message = (body.get("choices") or [{}])[0].get("message") or {}
    usage = body.get("usage") or {}
    reply = ChatReply(
        text=message.get("content") or "",
        reasoning=message.get("reasoning_content") or "",
        input_tokens=int(usage.get("prompt_tokens") or 0),
        output_tokens=int(usage.get("completion_tokens") or 0),
        tokens_per_second=(body.get("timings") or {}).get("predicted_per_second"),
    )
    record(SimpleNamespace(model=model, profile_id=profile_id), reply)
    return reply


def _profile_id(model: str) -> int | None:
    """该模型上架后的模型配置：计费按管理员为它设的单价，而不是系统默认价。"""
    from backend.llm_profiles import list_profiles

    return next((p["id"] for p in list_profiles() if p["model"] == model and p["base_url"] == base_url()), None)
