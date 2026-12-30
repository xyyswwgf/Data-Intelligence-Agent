/**
 * ECharts 主题（浅色 / 深色各一套）。
 * 分类色按固定顺序使用，已用色觉缺陷与对比度校验过；改动颜色后需要重新校验。
 */
const PALETTE = {
  light: ["#0A8A66", "#C47F12", "#3568C4", "#B8456E", "#6E8B1F", "#7B5EA7"],
  dark: ["#2FA184", "#C98A2B", "#5B8DE0", "#D0608A", "#86A033", "#9C7BD0"],
};

const INK = {
  light: { text: "#14211C", muted: "#47574F", axis: "#63726A", line: "#C9D3CD", grid: "#E8EDEA", tip: "#FFFFFF", tipBorder: "#DFE6E2", surface: "#FFFFFF" },
  dark: { text: "#E7EFEB", muted: "#AFC0B8", axis: "#85988F", line: "#3A4D46", grid: "#24302C", tip: "#1C2723", tipBorder: "#33443E", surface: "#151E1B" },
};

export const chartThemeName = (mode) => `datamind-${mode}`;

function build(mode) {
  const c = INK[mode];
  const axisLabel = { color: c.axis, fontSize: 12 };
  return {
    color: PALETTE[mode],
    backgroundColor: "transparent",
    textStyle: { fontFamily: "inherit", color: c.muted },
    legend: { textStyle: { color: c.muted, fontSize: 12 }, icon: "roundRect", itemWidth: 10, itemHeight: 10, itemGap: 18, inactiveColor: c.line },
    tooltip: {
      backgroundColor: c.tip,
      borderColor: c.tipBorder,
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: c.text, fontSize: 13 },
      axisPointer: { lineStyle: { color: c.line }, crossStyle: { color: c.line }, shadowStyle: { color: mode === "dark" ? "rgba(255,255,255,.05)" : "rgba(20,50,40,.05)" } },
      extraCssText: "border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.14);",
    },
    dataZoom: { borderColor: "transparent", backgroundColor: c.grid, fillerColor: mode === "dark" ? "rgba(47,161,132,.25)" : "rgba(10,138,102,.16)", textStyle: { color: c.axis } },
    categoryAxis: { axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false }, axisLabel, nameTextStyle: { color: c.axis }, splitLine: { show: false } },
    valueAxis: { axisLine: { show: false }, axisTick: { show: false }, axisLabel, nameTextStyle: { color: c.axis }, splitLine: { lineStyle: { color: c.grid } } },
    bar: { itemStyle: { borderRadius: [4, 4, 0, 0] }, barMaxWidth: 28, barGap: "12%" },
    line: { symbol: "circle", symbolSize: 7, lineStyle: { width: 2 }, itemStyle: { borderWidth: 2, borderColor: c.surface } },
  };
}

export function registerChartThemes(echarts) {
  ["light", "dark"].forEach((mode) => echarts.registerTheme(chartThemeName(mode), build(mode)));
}
