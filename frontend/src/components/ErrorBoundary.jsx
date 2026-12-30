import { Component } from "react";
import Icon from "./Icon";

/** 局部兜底：某个图表或回答渲染失败时只影响它自己，不让整个页面白屏。resetKey 变化时重试 */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error("渲染失败", error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="callout danger" role="alert">
        <Icon name="alert" size={16} />
        <span>{this.props.message || "这部分内容没能显示，刷新页面可以重试。"}</span>
      </div>
    );
  }
}
