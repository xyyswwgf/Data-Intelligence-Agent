import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import CsvUploader from "./CsvUploader";
import { previewTable } from "../api";
import { extractErrorMessage, numericColumns } from "../utils/format";

const PAGE_SIZE = 50;

/** 数据表在线预览：关键词筛选 + 翻页 */
function TablePreviewModal({ tableName, onClose, onAskTable }) {
  const [q, setQ] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [offset, setOffset] = useState(0);
  const [loaded, setLoaded] = useState({ key: null, data: null, error: null });

  // 当前请求与已加载结果的 key 不一致即为加载中；翻页时保留上一页内容，避免闪空
  const key = `${tableName}|${offset}|${q}`;
  const loading = loaded.key !== key;
  const res = loaded.data;

  useEffect(() => {
    let active = true;
    previewTable(tableName, { limit: PAGE_SIZE, offset, q })
      .then((data) => active && setLoaded({ key, data, error: null }))
      .catch((err) => active && setLoaded({ key, data: null, error: extractErrorMessage(err) }));
    return () => { active = false; };
  }, [key, tableName, offset, q]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const search = (value) => {
    setSearchInput(value);
    setOffset(0);
    setQ(value.trim());
  };

  const isNum = res ? numericColumns(res.columns, res.data) : [];
  const total = res?.total_rows ?? 0;
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + PAGE_SIZE, total);

  return createPortal(
    <div className="conflict-overlay" onClick={onClose}>
      <div className="table-modal" role="dialog" aria-modal="true" aria-label={`预览 ${tableName}`} onClick={(e) => e.stopPropagation()}>
        <header className="table-modal-head">
          <div className="table-modal-title">
            <strong>{tableName}</strong>
            {res?.comment && <p>{res.comment}</p>}
          </div>
          {onAskTable && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => { onAskTable(tableName); onClose(); }}>
              <Icon name="code" size={14} /> 在对话中查询
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="x" size={18} />
          </button>
        </header>

        <form className="table-modal-bar" onSubmit={(e) => { e.preventDefault(); search(searchInput); }}>
          <div className="wiki-search grow">
            <Icon name="search" size={15} />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="按关键词筛选整张表" aria-label="筛选关键词" />
          </div>
          <button type="submit" className="btn-secondary btn-sm">筛选</button>
          {q && <button type="button" className="btn-cancel btn-sm" onClick={() => search("")}>清除</button>}
          <div className="table-modal-pager">
            <span>{start.toLocaleString("zh-CN")}–{end.toLocaleString("zh-CN")}，共 {total.toLocaleString("zh-CN")} 行</span>
            <button type="button" className="icon-btn small" aria-label="上一页" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              <Icon name="chevron" size={15} className="flip" />
            </button>
            <button type="button" className="icon-btn small" aria-label="下一页" disabled={offset + PAGE_SIZE >= total || loading} onClick={() => setOffset(offset + PAGE_SIZE)}>
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </form>

        <div className={`table-modal-body ${loading && res ? "is-loading" : ""}`}>
          {loaded.error && <div className="callout danger"><Icon name="alert" size={16} /><span>{loaded.error}</span></div>}
          {loading && !res && <div className="wiki-loading"><span className="spinner" /></div>}
          {res && res.data.length === 0 && <p className="side-empty">没有符合条件的记录</p>}
          {res && res.data.length > 0 && (
            <table className="result-table">
              <thead>
                <tr>{res.columns.map((c, i) => <th key={c} className={isNum[i] ? "is-num" : undefined} title={res.column_comments?.[c] || c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {res.data.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => {
                      const val = cell === null || cell === undefined ? "" : String(cell);
                      return <td key={ci} className={isNum[ci] ? "is-num" : undefined} title={val}>{val}</td>;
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
        <ul className="source-tables">
          {tables.map((t) => (
            <li key={t.table_name}>
              <button type="button" onClick={() => onSelectTable(t.table_name)} title="预览数据">
                <code>{t.table_name}</code>
                <span>{t.imported && <em>导入</em>} {t.row_count.toLocaleString("zh-CN")} 行</span>
                <Icon name="chevron" size={13} />
              </button>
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
export default function DataDrawer({ open, tab, onTabChange: setTab, onClose, info, onImportComplete, onQueryTable, onAnalyzeTable }) {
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
