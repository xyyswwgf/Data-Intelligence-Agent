"""
发现（市场）：模型、技能、工具的统一目录

目前目录来自本系统已上架的资源（管理员在「设置」中上架 = 启用）；
已接入荣耀天工 AI 盒子（ModelMarket），自动发现盒子里的全部本地模型，
并支持管理员在「发现」中一键将盒子里的对话/多模态模型上架到本系统模型接入。
"""

from __future__ import annotations

import os
import time
from typing import Any

import httpx
from sqlalchemy import text

from backend.database import get_connection

KINDS = ("model", "skill", "tool")
_ROLE_RANK = {"viewer": 0, "editor": 1, "admin": 2}
_CHAT_TYPES = {"llm", "vlm"}
_EXTERNAL_CACHE: dict[str, Any] = {"ts": 0.0, "raw": None, "connected": False}


def disabled_keys(user_id: int, kind: str) -> set[str]:
    with get_connection() as conn:
        rows = conn.execute(text("""
            SELECT item_key FROM user_market_prefs WHERE user_id = :u AND kind = :k AND NOT enabled
        """), {"u": user_id, "k": kind}).scalars().all()
    return set(rows)


def _models(off: set[str]) -> list[dict[str, Any]]:
    from backend.config import BILLING_DEFAULT_PRICE_INPUT, BILLING_DEFAULT_PRICE_OUTPUT
    from backend.llm_profiles import list_profiles

    items = []
    for p in list_profiles(enabled_only=True):
        test = p.get("last_test") or {}
        price_in = p.get("price_input")
        price_out = p.get("price_output")
        items.append({
            "kind": "model", "key": str(p["id"]), "name": p["name"], "description": p.get("description") or "",
            "badges": ["本地" if p["kind"] == "local" else "云端"] + (["支持工具调用"] if test.get("tools") else []),
            "meta": {"model": p["model"], "context_window": p["context_window"], "is_default": p["is_default"],
                     "price_input": float(price_in if price_in is not None else BILLING_DEFAULT_PRICE_INPUT),
                     "price_output": float(price_out if price_out is not None else BILLING_DEFAULT_PRICE_OUTPUT)},
            "locked": bool(p["is_default"]), "enabled": str(p["id"]) not in off, "source": "local",
        })
    return items


def _skills(off: set[str]) -> list[dict[str, Any]]:
    from backend.assistant.skills import list_skills

    return [{
        "kind": "skill", "key": s["name"], "name": s["title"], "description": s["description"],
        "badges": ["技能"], "meta": {"tools": s.get("tools") or []},
        "locked": False, "enabled": s["name"] not in off, "source": "local",
    } for s in list_skills(enabled_only=True)]


def _tools(off: set[str], role: str) -> list[dict[str, Any]]:
    from backend.packs import PACK_TOOLS, active_pack

    pack_tool = active_pack().analysis_tool
    with get_connection() as conn:
        rows = conn.execute(text("SELECT name, display_name, description, kind, min_role FROM agent_tools "
                                 "WHERE enabled ORDER BY kind, id")).mappings().all()
    items = []
    for t in rows:
        if _ROLE_RANK.get(role, 0) < _ROLE_RANK.get(t["min_role"], 0):
            continue
        if t["name"] in PACK_TOOLS and t["name"] != pack_tool:
            continue
        builtin = t["kind"] == "builtin"
        items.append({
            "kind": "tool", "key": t["name"], "name": t["display_name"], "description": t["description"],
            "badges": ["内置" if builtin else ("HTTP 接口" if t["kind"] == "http" else "SQL 查询")],
            "meta": {"min_role": t["min_role"]},
            "locked": builtin, "enabled": builtin or t["name"] not in off, "source": "local",
        })
    return items


def _fetch_aibox_models(force: bool = False) -> tuple[bool, str, list[dict[str, Any]]]:
    base = (os.getenv("AI_BOX_BASE_URL") or "").strip().rstrip("/")
    if not base:
        return False, "", []
    now = time.monotonic()
    if not force and _EXTERNAL_CACHE["raw"] is not None and now - _EXTERNAL_CACHE["ts"] < 60:
        return bool(_EXTERNAL_CACHE["connected"]), base, list(_EXTERNAL_CACHE["raw"])
    try:
        with httpx.Client(timeout=3.0) as client:
            resp = client.get(f"{base}/models")
            resp.raise_for_status()
            raw = resp.json().get("data") or []
        _EXTERNAL_CACHE.update({"ts": now, "raw": raw, "connected": True})
        return True, base, list(raw)
    except Exception:
        _EXTERNAL_CACHE.update({"ts": now, "raw": [], "connected": False})
        return False, base, []


def _external_catalog(role: str = "viewer") -> dict[str, Any]:
    """实时同步荣耀天工 AI 盒子（ModelMarket）本地模型目录。"""
    from backend.llm_profiles import list_profiles

    connected, base, raw = _fetch_aibox_models()
    if not connected:
        return {"connected": False, "name": "荣耀天工 AI 盒子", "items": []}

    profiles = {p["model"]: p for p in list_profiles(enabled_only=False)}
    items = []
    for m in raw:
        mid = m.get("id") or ""
        if not mid:
            continue
        mtype = (m.get("type") or "model").lower()
        backend = m.get("selected_backend") or "local"
        size = m.get("size") or ""
        is_chat = mtype in _CHAT_TYPES
        prof = profiles.get(mid)
        registered = bool(prof and prof.get("enabled"))

        badges = ["AI盒子", mtype.upper(), backend]
        if size and size != "0.0MB":
            badges.append(size)
        if is_chat:
            badges.append("已上架对话" if registered else "可一键上架")
        else:
            badges.append("专用引擎")

        items.append({
            "kind": "model",
            "key": f"aibox:{mid}",
            "name": m.get("display_name") or mid,
            "description": m.get("description") or f"荣耀天工本地模型 ({mid})",
            "badges": badges,
            "meta": {
                "model": mid,
                "context_window": m.get("effective_context_length") or m.get("context_length") or 0,
                "size": size,
                "type": mtype,
                "base_url": base,
                "price_input": 0.0,
                "price_output": 0.0,
                "specialized": not is_chat,
                "registered": registered,
            },
            "locked": (not is_chat) or (role != "admin"),
            "enabled": True if not is_chat else registered,
            "source": "aibox",
        })
    return {"connected": True, "name": "荣耀天工 AI 盒子 (ModelMarket)", "items": items}


def catalog(user_id: int, role: str) -> dict[str, Any]:
    return {
        "models": _models(disabled_keys(user_id, "model")),
        "skills": _skills(disabled_keys(user_id, "skill")),
        "tools": _tools(disabled_keys(user_id, "tool"), role),
        "external": _external_catalog(role),
    }


def set_enabled(user_id: int, role: str, kind: str, key: str, enabled: bool) -> dict[str, Any]:
    if kind not in KINDS:
        raise ValueError("类型只能是 model / skill / tool")

    # 管理员一键上架 / 停用荣耀 AI 盒子对话模型
    if kind == "model" and key.startswith("aibox:"):
        if role != "admin":
            raise LookupError("只有管理员可以上架或停用 AI 盒子模型")
        from backend.llm_profiles import create_profile, list_profiles, update_profile

        mid = key.split("aibox:", 1)[1]
        connected, base, raw = _fetch_aibox_models()
        if not connected:
            raise ValueError("AI 盒子当前未连接")
        meta = next((m for m in raw if m.get("id") == mid), None)
        if not meta:
            raise LookupError("AI 盒子中未找到该模型")
        mtype = (meta.get("type") or "").lower()
        if mtype not in _CHAT_TYPES:
            raise ValueError("该条目为盒子专用引擎（如向量/OCR/语音），由系统工具自动调用，无需手动开关")

        existing = next((p for p in list_profiles(enabled_only=False) if p["model"] == mid), None)
        if existing:
            update_profile(existing["id"], {"enabled": enabled})
        elif enabled:
            ctx = meta.get("effective_context_length") or meta.get("context_length") or 32768
            ctx = max(4096, min(int(ctx), 131072))
            create_profile({
                "name": f"{meta.get('display_name') or mid}（AI盒子）",
                "kind": "local",
                "provider": "openai_compatible",
                "base_url": base,
                "api_key": "local",
                "model": mid,
                "context_window": ctx,
                "max_output_tokens": 4096 if ctx >= 16384 else 1024,
                "thinking_budget": 0,
                "reasoning_effort": "",
                "no_reasoning_effort": "",
                "timeout_seconds": 120,
                "enabled": True,
                "description": meta.get("description") or f"荣耀天工 AI 盒子本地模型 ({mid})",
                "price_input": 0,
                "price_output": 0,
            })
        ext_items = _external_catalog(role)["items"]
        updated = next((i for i in ext_items if i["key"] == key), {"kind": "model", "key": key, "enabled": enabled})
        return updated

    items = {"model": lambda: _models(set()), "skill": lambda: _skills(set()), "tool": lambda: _tools(set(), role)}[kind]()
    item = next((i for i in items if i["key"] == key), None)
    if item is None:
        raise LookupError("条目不存在或你没有权限使用")
    if item["locked"] and not enabled:
        raise ValueError("系统默认模型和内置工具不能停用")
    with get_connection() as conn:
        conn.execute(text("""
            INSERT INTO user_market_prefs (user_id, kind, item_key, enabled) VALUES (:u, :k, :key, :e)
            ON CONFLICT (user_id, kind, item_key) DO UPDATE SET enabled = :e, updated_at = now()
        """), {"u": user_id, "k": kind, "key": key, "e": enabled})
    return {**item, "enabled": enabled}
