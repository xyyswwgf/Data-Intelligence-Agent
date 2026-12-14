import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import CsvUploader from "./CsvUploader";
import { previewTable } from "../api";
import { extractErrorMessage } from "../utils/format";

function TablePreviewModal({ tableName, onClose, onAskTable }) {
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [q, setQ] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 50;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    previewTable(tableName, { limit, offset, q })
      .then((data) => { if (active) setRes(data); })
      .catch((err) => { if (active) setError(extractErrorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tableName, offset, q]);

  const handleSearch = (e) => {
    e.preventDefault();
    setOffset(0);
    setQ(searchInput.trim());
  };

  const total = res?.total_rows ?? 0;
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + limit, total);

  return createPortal(
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1200,
        background: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--surface, #fff)", color: "var(--text, #0f172a)",
          width: "min(1280px, 95vw)", height: "min(84vh, 820px)",
          borderRadius: 14, boxShadow: "0 24px 60px rgba(0,0,0,0.28)",
          display: "flex", flexDirection: "column", overflow: "hidden",
          border: "1px solid var(--border, #e2e8f0)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <header style={{
          padding: "14px 18px", borderBottom: "1px solid var(--border, #e2e8f0)",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="table" size={18} />
              <strong style={{ fontSize: 16 }}>{tableName}</strong>
              {res && <span className="tag">{total.toLocaleString("zh-CN")} 行</span>}
            </div>
            {res?.comment && (
              <p className="muted" style={{ margin: "4px 0 0", fontSize: 12, lineHeight: 1.4 }}>{res.comment}</p>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {onAskTable && (
              <button type="button" className="btn primary small" onClick={() => { onAskTable(tableName); onClose(); }}>
                <Icon name="sparkles" size={14} /> 用 AI 提问此表
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
              <Icon name="x" size={18} />
            </button>
          </div>
        </header>

        <form onSubmit={handleSearch} style={{
          padding: "10px 18px", borderBottom: "1px solid var(--border, #e2e8f0)",
          display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
        }}>
          <div className="wiki-search grow" style={{ maxWidth: 420 }}>
            <Icon name="search" size={15} />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="输入关键词全表筛选（如公司名、设备型号、日期）…"
            />
          </div>
          <button type="submit" className="btn small">筛选</button>
          {q && (
            <button type="button" className="btn ghost small" onClick={() => { setSearchInput(""); setQ(""); setOffset(0); }}>
              清除筛选
            </button>
          )}
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
            <span className="muted">显示 {start}–{end} / {total}</span>
            <button type="button" className="btn ghost small" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))}>
              上一页
            </button>
            <button type="button" className="btn ghost small" disabled={offset + limit >= total || loading} onClick={() => setOffset(offset + limit)}>
              下一页
            </button>
          </div>
        </form>

        <div style={{ flex: 1, overflow: "auto", padding: "0 18px 18px" }}>
          {error && <div className="callout danger" style={{ marginTop: 12 }}><Icon name="alert" size={16} /><span>{error}</span></div>}
          {loading && <div style={{ padding: 24, textAlign: "center" }}><span className="spinner" /></div>}
          {!loading && res && res.data.length === 0 && (
            <p className="side-empty" style={{ padding: 32, textAlign: "center" }}>没有符合条件的记录</p>
          )}
          {!loading && res && res.data.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginTop: 10 }}>
              <thead>
                <tr>
                  {res.columns.map((c) => (
                    <th
                      key={c}
                      title={res.column_comments?.[c] || c}
                      style={{
                        position: "sticky", top: 0, background: "var(--surface-2, #f8fafc)",
                        textAlign: "left", padding: "8px 10px", borderBottom: "2px solid var(--border, #e2e8f0)",
                        whiteSpace: "nowrap", fontWeight: 600,
                      }}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.data.map((row, ri) => (
                  <tr key={ri} style={{ borderBottom: "1px solid var(--border, #eef2f7)" }}>
                    {row.map((cell, ci) => {
                      const val = cell === null || cell === undefined ? "" : String(cell);
                      return (
                        <td
                          key={ci}
                          title={val}
                          style={{
                            padding: "7px 10px", maxWidth: 280, overflow: "hidden",
                            textOverflow: "ellipsis", whiteSpace: "nowrap",
                          }}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SourceInfo({ info, onSelectTable }) {
  if (!info) return <p className="side-empty">后端未连接，无法读取数据源信息。</p>;
  const { database, tables, pipeline } = info;
  return (
    <div className="source-info">
      <div className="panel">
        <h4 className="panel-title">
          <Icon name="database" size={15} /> 数据库
        </h4>
        <p className="source-line">
          <strong>{database.engine}</strong>
          <span>
            {database.host} / {database.name} · {database.charset}
          </span>
        </p>
      </div>
      <div className="panel">
        <h4 className="panel-title">
          <Icon name="table" size={15} /> 数据表 <span className="count">{tables.length}</span>
        </h4>
        <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>点击任意表名即可在线预览与筛选数据内容</p>
        <ul className="source-tables">
          {tables.map((t) => (
            <li
              key={t.table_name}
              onClick={() => onSelectTable(t.table_name)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && onSelectTable(t.table_name)}
              style={{ cursor: "pointer" }}
              title="点击查看此表数据内容"
            >
              <code>{t.table_name}</code>
              <span>
                {t.row_count.toLocaleString("zh-CN")} 行{t.imported && <em>导入</em>} · 预览 →
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="panel">
        <h4 className="panel-title">
          <Icon name="sparkles" size={15} /> 处理链路
        </h4>
        <ol className="pipeline">
          {pipeline.map((s) => (
            <li key={s.step}>
              <strong>{s.actor}</strong>
              <span>{s.action}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** 右侧抽屉：导入 CSV / 数据源信息 + 点击表名在线预览数据 */
export default function DataDrawer({ open, onClose, info, onImportComplete, onQueryTable, onAnalyzeTable }) {
  const [tab, setTab] = useState("source");
  const [previewName, setPreviewName] = useState(null);
  return (
    <>
      <div className={`drawer-scrim ${open ? "show" : ""}`} onClick={onClose} />
      <aside className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
        <header className="drawer-head">
          <div className="segmented">
            <button type="button" className={tab === "source" ? "active" : ""} onClick={() => setTab("source")}>
              <Icon name="database" size={14} /> 数据源
            </button>
            <button type="button" className={tab === "import" ? "active" : ""} onClick={() => setTab("import")}>
              <Icon name="upload" size={14} /> 导入数据
            </button>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="drawer-body">
          {tab === "import" ? (
            <CsvUploader onImportComplete={onImportComplete} onQueryTable={onQueryTable} onAnalyzeTable={onAnalyzeTable} />
          ) : (
            <SourceInfo info={info} onSelectTable={setPreviewName} />
          )}
        </div>
      </aside>
      {previewName && (
        <TablePreviewModal
          tableName={previewName}
          onClose={() => setPreviewName(null)}
          onAskTable={onQueryTable ? (name) => { onQueryTable(name); onClose(); } : null}
        />
      )}
    </>
  );
}
