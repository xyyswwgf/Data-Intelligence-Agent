import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { MODE_OPTIONS } from "../navigation";

const MODE_ICON = { assistant: "sparkles", agent: "trend", kb: "book", query: "code" };

/**
 * 输入框（Composer）
 *
 * - Enter 发送，Shift+Enter 换行，输入框随内容自动增高
 * - 底部工具栏：添加数据、回答方式（智能助手 / 经营分析 / 知识问答 / SQL 查询）、当前分析的表、模型、技能
 */
function Picker({ icon, label, title, open, onToggle, onClose, start, strong, compact, disabled, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => !ref.current?.contains(e.target) && onClose();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return (
    <div className="picker" ref={ref}>
      <button type="button" className={`picker-btn ${open ? "open" : ""} ${strong ? "strong" : ""} ${compact ? "compact" : ""}`}
        onClick={onToggle} title={title} aria-label={title === label ? title : `${title}：${label}`} aria-haspopup="menu" aria-expanded={open} disabled={disabled}>
        <Icon name={icon} size={15} />
        <span className="picker-label">{label}</span>
        <Icon name="chevron" size={12} className="picker-chevron" />
      </button>
      {open && <div className={`picker-menu ${start ? "start" : ""}`} role="menu">{children}</div>}
    </div>
  );
}

export default function Composer({
  onSubmit, onStop, loading, mode, onModeChange, pack, targetTable, onClearTable, onOpenData, autoFocus,
  models = [], modelId, onModelChange, skills = [], skill, onSkillChange,
}) {
  // 第二个模式：选中导入表时是「表格分析」，否则是行业包的专属分析（通用包没有专属分析时隐藏）
  const analysisLabel = targetTable ? "表格分析" : pack?.analysis_label;
  const [value, setValue] = useState("");
  const [menu, setMenu] = useState(null);
  const currentModel = models.find((m) => m.id === modelId) || models.find((m) => m.is_default) || models[0];
  const currentSkill = skills.find((s) => s.name === skill);
  const toggleMenu = (name) => setMenu((m) => (m === name ? null : name));
  const closeMenu = useCallback(() => setMenu(null), []);
  const modes = MODE_OPTIONS.filter((m) => m.id !== "agent" || analysisLabel)
    .map((m) => (m.id === "agent" ? { ...m, label: analysisLabel, hint: targetTable ? "对选中的表做趋势、分组和异常分析" : m.hint } : m));
  const currentMode = modes.find((m) => m.id === mode) || modes[0];
  const textareaRef = useRef(null);

  const resize = (el) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const submit = () => {
    const question = value.trim();
    if (!question || loading) return;
    onSubmit(question);
    setValue("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const hint = pack?.placeholders || {};
  const placeholder = mode === "assistant"
    ? targetTable ? `问问关于 ${targetTable} 的任何问题` : "问任何业务问题，我会自己查资料、查数据、推理后回答"
    : mode === "kb"
    ? hint.kb || "向企业知识库提问"
    : targetTable && mode === "agent"
    ? `针对 ${targetTable} 提问，例如：这个表按月份有什么变化？`
    : mode === "agent"
      ? hint.agent || "描述你的业务问题"
      : hint.query || "用自然语言查数据";

  return (
    <div className={`composer ${loading ? "is-busy" : ""}`}>
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          setValue(e.target.value);
          resize(e.target);
        }}
        onKeyDown={handleKeyDown}
        disabled={loading}
        autoFocus={autoFocus}
        aria-label="输入问题"
      />
      <div className="composer-bar">
        <div className="composer-tools">
          <button type="button" className="icon-btn" onClick={onOpenData} title="导入 CSV / Excel" aria-label="添加数据">
            <Icon name="plus" size={18} />
          </button>
          <Picker icon={MODE_ICON[currentMode.id]} label={currentMode.label} title="回答方式" start strong
            open={menu === "mode"} onToggle={() => toggleMenu("mode")} onClose={closeMenu} disabled={loading}>
            <div className="picker-title">回答方式</div>
            {modes.map((m) => (
              <button type="button" role="menuitem" key={m.id} className={`picker-item ${m.id === currentMode.id ? "active" : ""}`}
                onClick={() => { onModeChange(m.id); setMenu(null); }}>
                <Icon name={MODE_ICON[m.id]} size={16} />
                <span className="picker-item-main"><strong>{m.label}</strong><small>{m.hint}</small></span>
                {m.id === currentMode.id && <Icon name="check" size={14} />}
              </button>
            ))}
          </Picker>
          {targetTable && (mode === "agent" || mode === "assistant") && (
            <span className="table-chip" title={targetTable}>
              <Icon name="table" size={13} />
              <span className="table-chip-name">{targetTable}</span>
              <button type="button" onClick={onClearTable} aria-label="取消选择表">
                <Icon name="x" size={12} />
              </button>
            </span>
          )}
        </div>
        <div className="composer-right">
          {models.length > 0 && (
            <Picker
              icon="database"
              label={currentModel ? currentModel.name : "选择模型"}
              title="模型"
              compact
              open={menu === "model"}
              onToggle={() => toggleMenu("model")}
              onClose={closeMenu}
            >
              <div className="picker-title">选择模型</div>
              {models.map((m) => (
                <button type="button" key={m.id ?? "env"} className={`picker-item ${m === currentModel ? "active" : ""}`}
                  onClick={() => { onModelChange(m.id); setMenu(null); }}>
                  <span className={`kind-badge ${m.kind}`}>{m.kind === "local" ? "本地" : "云端"}</span>
                  <span className="picker-item-main">
                    <strong>{m.name}{m.is_default && <em>默认</em>}</strong>
                    <small>{m.model}{m.supports_tools === false && " · 不支持工具调用"}</small>
                  </span>
                  {m === currentModel && <Icon name="check" size={14} />}
                </button>
              ))}
            </Picker>
          )}
          {mode === "assistant" && skills.length > 0 && (
            <Picker
              icon="bulb"
              label={currentSkill ? currentSkill.title : "技能"}
              title="技能"
              compact
              open={menu === "skill"}
              onToggle={() => toggleMenu("skill")}
              onClose={closeMenu}
            >
              <div className="picker-title">技能</div>
              <button type="button" className={`picker-item ${!skill ? "active" : ""}`} onClick={() => { onSkillChange(null); setMenu(null); }}>
                <span className="picker-item-main"><strong>自动</strong><small>由助手根据问题判断是否使用技能</small></span>
                {!skill && <Icon name="check" size={14} />}
              </button>
              {skills.map((s) => (
                <button type="button" key={s.name} className={`picker-item ${s.name === skill ? "active" : ""}`}
                  onClick={() => { onSkillChange(s.name); setMenu(null); }}>
                  <span className="picker-item-main"><strong>{s.title}</strong><small>{s.description}</small></span>
                  {s.name === skill && <Icon name="check" size={14} />}
                </button>
              ))}
            </Picker>
          )}
          {loading && onStop ? (
            <button type="button" className="send-btn is-stop" onClick={onStop} aria-label="停止生成" title="停止生成">
              <span className="stop-square" />
            </button>
          ) : (
            <button type="button" className="send-btn" onClick={submit} disabled={loading || !value.trim()} aria-label="发送">
              {loading ? <span className="send-spinner" /> : <Icon name="send" size={18} strokeWidth={2.2} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
