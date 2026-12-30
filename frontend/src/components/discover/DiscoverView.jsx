import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../Icon";
import { getMarket, setMarketItem } from "../../api";
import { DISCOVER_SECTIONS, formatCredits } from "../../navigation";
import { extractErrorMessage } from "../../utils/format";

const KIND_LABEL = { model: "模型", skill: "技能", tool: "工具" };
const ADMIN_TARGET = { model: "models", skill: "skills", tool: "tools" };

function ItemCard({ item, onToggle, busy }) {
  const meta = item.meta || {};
  const isAibox = item.source === "aibox";
  const isSpecialized = Boolean(meta.specialized);
  const switchTitle = isSpecialized
    ? "AI 盒子专用引擎（供知识库、OCR、语音或工具调用）"
    : item.locked
      ? (isAibox ? "需管理员操作上架" : "系统默认，始终可用")
      : isAibox
        ? (item.enabled ? "从本系统对话列表停用" : "一键上架到本系统对话模型")
        : (item.enabled ? "停用" : "启用");

  return (
    <article className={`market-card ${item.enabled ? "" : "off"}`}>
      <header>
        <span className={`market-icon ${item.kind}`}>
          <Icon name={item.kind === "model" ? "database" : item.kind === "skill" ? "bulb" : "code"} size={18} />
        </span>
        <div className="market-title">
          <strong>{item.name}</strong>
          <small>{KIND_LABEL[item.kind]}{item.kind === "model" && meta.model ? ` · ${meta.model}` : ""}</small>
        </div>
        {/* 内置能力始终可用，不显示一个拨不动的开关 */}
        {(!item.locked || isAibox) && (
          <label className={`switch small ${item.locked ? "locked" : ""}`} title={switchTitle}>
            <input type="checkbox" checked={item.enabled} disabled={item.locked || busy} aria-label={`${switchTitle} ${item.name}`}
              onChange={(e) => onToggle(item, e.target.checked)} />
            <span className="switch-track" />
          </label>
        )}
      </header>
      <p>{item.description || "暂无介绍"}</p>
      <footer>
        {item.badges.map((b) => <span key={b} className="tag">{b}</span>)}
        {item.kind === "model" && !isSpecialized && (
          <span className="market-price">
            {meta.context_window ? `${Math.round(meta.context_window / 1000)}K 上下文 · ` : ""}
            输入 {formatCredits(meta.price_input)} / 输出 {formatCredits(meta.price_output)} 点每 1K token
          </span>
        )}
        {isSpecialized && <span className="market-price">盒子本地专用引擎 · 供知识库 / 工具调用</span>}
        {item.kind === "skill" && meta.tools?.length > 0 && <span className="market-price">会用到 {meta.tools.length} 个工具</span>}
        {item.locked && !isAibox && <span className="market-price">{item.kind === "model" ? "系统默认模型" : "始终可用"}</span>}
      </footer>
    </article>
  );
}

/**
 * 发现：浏览、启用 / 停用模型、技能、工具。
 * 目录合并本系统已上架资源与已接入的荣耀天工 AI 盒子本地模型，并支持按来源筛选与管理员一键上架。
 */
export default function DiscoverView({ section, navSlot, onNavigate, user, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [onlyEnabled, setOnlyEnabled] = useState(false);
  const [sourceFilter, setSourceFilter] = useState("all"); // all | local | aibox
  const [busyKey, setBusyKey] = useState(null);

  const reload = () => getMarket().then(setData).catch((err) => setError(extractErrorMessage(err)));

  useEffect(() => {
    reload();
  }, []);

  const current = DISCOVER_SECTIONS.find((s) => s.id === section) || DISCOVER_SECTIONS[0];
  const extConnected = Boolean(data?.external?.connected);
  const extItems = useMemo(() => data?.external?.items || [], [data]);
  const all = useMemo(() => (data ? [...data.models, ...data.skills, ...data.tools, ...extItems] : []), [data, extItems]);
  const counts = useMemo(() => Object.fromEntries(DISCOVER_SECTIONS.map((s) => [
    s.id,
    all.filter((i) => (!s.kind || i.kind === s.kind) && (sourceFilter === "all" || i.source === sourceFilter)).length,
  ])), [all, sourceFilter]);

  const q = query.trim().toLowerCase();
  const items = all.filter((i) => (!current.kind || i.kind === current.kind)
    && (sourceFilter === "all" || i.source === sourceFilter)
    && (!onlyEnabled || i.enabled)
    && (!q || `${i.name}${i.description}${(i.badges || []).join("")}`.toLowerCase().includes(q)));

  const toggle = async (item, enabled) => {
    setBusyKey(`${item.kind}:${item.key}`);
    setError(null);
    try {
      const saved = await setMarketItem(item.kind, item.key, enabled);
      if (item.source === "aibox") {
        await reload();
      } else {
        const listKey = `${item.kind}s`;
        setData((prev) => ({ ...prev, [listKey]: prev[listKey].map((i) => (i.key === item.key ? { ...i, enabled: saved.enabled } : i)) }));
      }
      onChanged?.();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const toggleSource = (src) => setSourceFilter((prev) => (prev === src ? "all" : src));

  const nav = (
    <nav className="module-nav-list">
      <div className="side-section">
        <div className="side-label">分类</div>
        {DISCOVER_SECTIONS.map((s) => (
          <button type="button" key={s.id} className={`side-item ${s.id === current.id ? "active" : ""}`} onClick={() => onNavigate(s.id)}>
            <Icon name={s.icon} size={16} /> <span className="side-text">{s.label}</span>
            {data && <span className="side-badge">{counts[s.id]}</span>}
          </button>
        ))}
      </div>
      <div className="side-section">
        <div className="side-label">来源</div>
        <button type="button" className={`side-item ${sourceFilter === "local" ? "active" : ""}`} onClick={() => toggleSource("local")} title="点击仅查看本系统资源，再次点击查看全部">
          <Icon name="database" size={16} /><span className="side-text">本系统</span><span className="status-dot on" />
        </button>
        <button
          type="button"
          className={`side-item ${sourceFilter === "aibox" ? "active" : ""} ${extConnected ? "" : "muted"}`}
          onClick={() => extConnected && toggleSource("aibox")}
          disabled={!extConnected}
          title={extConnected ? `${data?.external?.name || "AI 盒子"} 已连接，点击筛选盒子里的 ${extItems.length} 个本地模型` : "接入后，盒子里的本地大模型、技能和工具会出现在这里"}
        >
          <Icon name="link" size={16} />
          <span className="side-text">AI 盒子</span>
          {extConnected ? (
            <>
              <span className="side-badge">{extItems.length}</span>
              <span className="status-dot on" />
            </>
          ) : (
            <span className="side-badge">未接入</span>
          )}
        </button>
      </div>
      {user.role === "admin" && (
        <div className="side-section">
          <div className="side-label">管理</div>
          {Object.entries(ADMIN_TARGET).map(([kind, target]) => (
            <a key={kind} className="side-item muted" href={`#/settings/${target}`}>
              <Icon name="settings" size={16} /><span className="side-text">上架{KIND_LABEL[kind]}</span>
            </a>
          ))}
        </div>
      )}
    </nav>
  );

  return (
    <div className="admin-view discover-view">
      {navSlot && createPortal(nav, navSlot)}
      <header className="admin-head">
        <div>
          <h1>{current.id === "all" ? "发现" : current.label}</h1>
          <p className="muted">
            {sourceFilter === "aibox"
              ? `当前仅显示「${data?.external?.name || "AI 盒子"}」同步的 ${extItems.length} 个本地模型（管理员可直接开关上架对话模型）。`
              : sourceFilter === "local"
                ? "当前仅显示本系统已上架的模型、技能和工具。"
                : (extConnected ? "浏览可用的模型、技能和工具，按需启用或停用（AI 盒子已接入，数据不出企业内网）。" : "浏览可用的模型、技能和工具，按需启用或停用（只影响你自己）。")}
          </p>
        </div>
      </header>

      <div className="discover-toolbar">
        <div className="wiki-search grow">
          <Icon name="search" size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`搜索${current.id === "all" ? "模型、技能、工具" : current.label}…`} />
        </div>
        {sourceFilter !== "all" && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setSourceFilter("all")}>显示全部来源</button>
        )}
        <label className="check-inline">
          <input type="checkbox" checked={onlyEnabled} onChange={(e) => setOnlyEnabled(e.target.checked)} /> 只看已启用
        </label>
      </div>

      {error && <div className="callout danger"><Icon name="alert" size={16} /><span>{error}</span></div>}
      {!data && !error && <span className="spinner" />}
      {data && (
        <>
          <div className="market-grid">
            {items.map((item) => (
              <ItemCard key={`${item.kind}:${item.key}`} item={item} onToggle={toggle} busy={busyKey === `${item.kind}:${item.key}`} />
            ))}
          </div>
          {items.length === 0 && <p className="side-empty">没有符合条件的条目</p>}
          {!extConnected && (
            <div className="market-banner">
              <Icon name="link" size={20} />
              <div>
                <strong>AI 盒子尚未接入</strong>
                <span>接入后，盒子里部署的本地大模型、技能和工具会出现在这里，可以一键启用；数据不出企业内网。</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
