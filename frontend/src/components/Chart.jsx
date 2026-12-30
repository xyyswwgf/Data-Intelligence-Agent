import { Suspense, lazy } from "react";
import ErrorBoundary from "./ErrorBoundary";

const EChart = lazy(() => import("./EChart"));

/** 图表入口：图表库按需加载，加载时占住同样高度，页面不跳动 */
export default function Chart({ option, height = 280 }) {
  return (
    <ErrorBoundary resetKey={option} message="图表没能画出来，数据可以在下方表格中查看。">
      <Suspense fallback={<div className="chart-skeleton" style={{ height }} />}>
        <EChart option={option} height={height} />
      </Suspense>
    </ErrorBoundary>
  );
}
