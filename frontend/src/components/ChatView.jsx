import { useEffect, useRef } from "react";
import Composer from "./Composer";
import Icon from "./Icon";
import Abacus, { BrandMark } from "./Abacus";
import KbAnswer from "./KbAnswer";
import { AgentAnswer, QueryAnswer } from "./AgentAnswer";
import { CompletedSteps, PendingSteps } from "./ThinkingSteps";
import { AssistantFinal, ReasoningTrace } from "./AssistantAnswer";

// 与行业无关的推荐问题；行业相关的推荐问题由当前行业包提供（/api/info 中的 pack.suggestions）
const COMMON_SUGGESTIONS = {
  table: [
    { icon: "trend", title: "这个表按月份有什么变化？", desc: "自动识别时间列与指标" },
    { icon: "chart", title: "哪个类别的数量最多？", desc: "按维度分组对比" },
    { icon: "alert", title: "这个表里有什么异常数据？", desc: "z-score 异常值初筛" },
    { icon: "table", title: "哪些字段缺失比较严重？", desc: "数据质量检查" },
  ],
};

const MODE_LABEL = { assistant: "智能助手", agent: "专属分析", table: "表格分析", kb: "知识问答", query: "SQL 查询" };

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function turnKind(turn) {
  if (turn.mode === "agent") return turn.table ? "table" : "agent";
  return turn.mode;
}

const HERO_SUB = {
  assistant: "直接说业务问题，我会查资料、算数据，再给出结论和依据。",
  kb: "只根据知识库回答，每个结论都标注来源页面，可以点开核对原文。",
  query: "用自然语言查数据，自动生成并校验只读 SQL。",
};

function Turn({ turn, innerRef, onOpenPage, pack }) {
  const kind = turnKind(turn);
  const label = kind === "agent" && pack?.analysis_label ? pack.analysis_label : MODE_LABEL[kind];
  return (
    <article className="turn" ref={innerRef}>
      <div className="bubble-row">
        <div className="bubble">
          {kind === "table" && (
            <span className="bubble-tag">
              <Icon name="table" size={12} /> {turn.table}
            </span>
          )}
          {turn.question}
        </div>
      </div>
      <div className="agent-row">
        <BrandMark size={28} thinking={turn.status === "pending"} />
        <div className="agent-body">
          <div className="agent-name">
            DataMind <span>{label}</span>
            {turn.model?.profile_name && (
              <span className={`model-chip ${turn.model.kind}`}>{turn.model.kind === "local" ? "本地" : "云端"} · {turn.model.profile_name}</span>
            )}
          </div>
          {turn.mode === "assistant" && (
            <ReasoningTrace events={turn.events || []} live={turn.status === "pending"} draft={turn.draft} />
          )}
          {turn.status === "pending" && turn.mode !== "assistant" && <PendingSteps kind={kind} />}
          {turn.status === "error" && (
            <div className="callout danger">
              <Icon name="alert" size={16} />
              <span>{turn.error}</span>
            </div>
          )}
          {turn.status === "done" && turn.mode === "agent" && (
            <>
              <CompletedSteps steps={turn.result.steps} />
              <AgentAnswer result={turn.result} />
            </>
          )}
          {turn.status === "done" && turn.mode === "query" && <QueryAnswer result={turn.result} />}
          {turn.status === "done" && turn.mode === "kb" && <KbAnswer result={turn.result} onOpenPage={onOpenPage} />}
          {turn.status === "pending" && turn.draft?.answer && (
            <AssistantFinal content={turn.draft.answer} streaming onOpenPage={onOpenPage} />
          )}
          {turn.status === "done" && turn.mode === "assistant" && (
            <AssistantFinal content={turn.content} citations={turn.citations} usage={turn.usage} onOpenPage={onOpenPage} />
          )}
        </div>
      </div>
    </article>
  );
}

/** 首屏：问候 + 输入框 + 推荐问题。算盘上拨的是当前数据仓库（或选中表）的真实行数 */
function Home({ user, info, pack, mode, targetTable, suggestions, loading, onAsk, onOpenData, composer }) {
  const tables = info?.tables || [];
  const target = targetTable && tables.find((t) => t.table_name === targetTable);
  const rows = target ? target.row_count : tables.reduce((sum, t) => sum + (t.row_count || 0), 0);
  const sub = targetTable && (mode === "assistant" || mode === "agent")
    ? `已选中 ${targetTable}，会自动识别其中的时间、指标和维度。`
    : HERO_SUB[mode] || "描述经营问题，自动核算指标、做归因，并生成图表和报告。";
  const canOpen = user?.role !== "viewer";
  const reading = (
    <>
      <Abacus value={rows} rods={7} label={`数据共 ${rows} 行`} />
      <span>{target ? "当前数据表" : `${tables.length} 张数据表`}，共 <b>{rows.toLocaleString("zh-CN")}</b> 行</span>
    </>
  );
  return (
    <section className="home">
      <div className="home-head">
        <div>
          <h1>{greeting()}，今天想算清哪件事？</h1>
          <p className="home-sub">{sub}</p>
        </div>
        {canOpen
          ? <button type="button" className="home-abacus" onClick={onOpenData} title="查看数据源">{reading}</button>
          : <div className="home-abacus">{reading}</div>}
      </div>
      {composer}
      {suggestions.length > 0 && (
        <div className="suggestions">
          <h2>{pack && !targetTable ? `可以这样问 · ${pack.name}` : "可以这样问"}</h2>
          <div className="suggestion-list">
            {suggestions.map((s) => (
              <button type="button" key={s.title} className="suggestion" onClick={() => onAsk(s.title)} disabled={loading}>
                <Icon name={s.icon} size={17} />
                <strong>{s.title}</strong>
                <Icon name="send" size={14} className="go" />
                <small>{s.desc}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export default function ChatView({
  user, info, pack, turns, loading, mode, onModeChange, targetTable, onClearTable, onOpenData, onImport, onAsk, onStop, onOpenPage,
  models, modelId, onModelChange, skills, skill, onSkillChange,
}) {
  const lastTurnRef = useRef(null);
  const lastStatus = turns.length ? turns[turns.length - 1].status : null;

  // 新提问 / 回答返回时，把最新一轮对话滚到视口顶部，让回答自然向下展开
  useEffect(() => {
    lastTurnRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [turns.length, lastStatus]);

  const suggestionKey = (mode === "agent" || mode === "assistant") && targetTable ? "table" : mode;
  const composer = (
    <Composer
      onSubmit={(q) => onAsk(q)}
      onStop={onStop}
      loading={loading}
      mode={mode}
      onModeChange={onModeChange}
      pack={pack}
      targetTable={targetTable}
      onClearTable={onClearTable}
      onOpenData={onImport}
      autoFocus
      models={models}
      modelId={modelId}
      onModelChange={onModelChange}
      skills={skills}
      skill={skill}
      onSkillChange={onSkillChange}
    />
  );

  if (turns.length === 0) {
    const suggestions = COMMON_SUGGESTIONS[suggestionKey] || pack?.suggestions?.[suggestionKey] || pack?.suggestions?.assistant || [];
    return (
      <Home user={user} info={info} pack={pack} mode={mode} targetTable={targetTable} suggestions={suggestions}
        loading={loading} onAsk={onAsk} onOpenData={onOpenData} composer={composer} />
    );
  }

  return (
    <>
      <section className="thread">
        {turns.map((turn, index) => (
          <Turn key={turn.id} turn={turn} pack={pack} onOpenPage={onOpenPage} innerRef={index === turns.length - 1 ? lastTurnRef : null} />
        ))}
      </section>
      <div className="dock">
        {composer}
        <p className="dock-hint">Enter 发送，Shift + Enter 换行。所有 SQL 都在只读事务中执行。</p>
      </div>
    </>
  );
}
