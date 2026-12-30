import { useMemo } from "react";
import ReactEChartsCore from "echarts-for-react/esm/core";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { useResolvedTheme } from "../theme";
import { chartThemeName, registerChartThemes } from "../utils/echartsTheme";

// 只打包用到的图表和组件；新增图表类型时在这里补注册
echarts.use([BarChart, LineChart, GridComponent, LegendComponent, TooltipComponent, DataZoomComponent, CanvasRenderer]);
registerChartThemes(echarts);

const compact = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  if (Math.abs(n) >= 1e8) return `${+(n / 1e8).toFixed(1)}亿`;
  if (Math.abs(n) >= 1e4) return `${+(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
};
const full = (value) => (typeof value === "number" ? value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }) : value ?? "—");

/** 统一后端和前端给出的图表配置：不用平滑曲线（会画出数据里没有的峰谷）、数字按万 / 亿缩写、单系列不显示图例 */
function normalize(option) {
  const series = [].concat(option.series || []);
  const yAxis = option.yAxis && !Array.isArray(option.yAxis)
    ? { ...option.yAxis, axisLabel: { formatter: compact, ...option.yAxis.axisLabel } }
    : option.yAxis;
  return {
    ...option,
    animationDuration: 400,
    tooltip: { valueFormatter: full, ...option.tooltip },
    legend: series.length > 1 ? option.legend : { show: false },
    yAxis,
    series: series.map((s) => (s.type === "line"
      ? { ...s, smooth: false, connectNulls: true, showSymbol: (s.data?.length || 0) <= 14 }
      : s)),
  };
}

export default function EChart({ option, height }) {
  const mode = useResolvedTheme();
  const normalized = useMemo(() => normalize(option), [option]);
  return (
    <ReactEChartsCore key={mode} echarts={echarts} option={normalized} theme={chartThemeName(mode)}
      style={{ height, width: "100%" }} notMerge lazyUpdate />
  );
}
