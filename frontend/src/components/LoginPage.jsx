import { useState } from "react";
import Abacus, { BrandMark } from "./Abacus";
import Icon from "./Icon";
import { login } from "../api";
import { extractErrorMessage } from "../utils/format";

const now = new Date();
const DATE_DIGITS = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
const DATE_TEXT = now.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" });

export default function LoginPage({ onLogin, notice }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setLoading(true);
    setError(null);
    try {
      const data = await login(username.trim(), password);
      onLogin(data.user);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <section className="login-stage on-pine">
        <div className="brand">
          <BrandMark size={36} />
          <div>
            <strong>DataMind</strong>
            <small>数据智能 Agent</small>
          </div>
        </div>
        <div>
          <h1>问一句，算清楚。</h1>
          <figure className="login-abacus" style={{ margin: 0 }}>
            <Abacus value={DATE_DIGITS} rods={8} label={`算盘上拨着今天的日期：${DATE_TEXT}`} />
            <figcaption>{DATE_TEXT}</figcaption>
          </figure>
        </div>
        <p className="login-foot"><Icon name="shield" size={15} /> 部署在你自己的服务器上，对业务数据只读查询</p>
      </section>

      <form className="login-card" onSubmit={submit}>
        <h2>登录</h2>
        <label>
          <span>用户名</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label>
          <span>密码</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {notice && !error && (
          <div className="callout info">
            <Icon name="check" size={16} />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="callout danger" role="alert">
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </div>
        )}
        <button type="submit" className="btn-primary login-btn" disabled={loading || !username.trim() || !password}>
          {loading ? "登录中…" : "登录"}
        </button>
      </form>
    </div>
  );
}
