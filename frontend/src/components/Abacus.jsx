import { useEffect, useState } from "react";

/**
 * 算盘：本产品的标志性图形。珠子的位置真实表示一个数，不是装饰。
 *
 * 每档上二珠（一珠当五）、下五珠（一珠当一）；靠梁的珠子计数、用铜色，离梁的珠子不计、用暗色。
 */
const COL = 24;
const BEAD_W = 20;
const BEAD_H = 9;
const STEP = BEAD_H + 1.5;
const GAP = 11; // 每一区留给珠子移动的空档
const PAD = 7;
const TOP = PAD;
const BEAM_Y = TOP + STEP * 2 + GAP;
const BEAM_H = 5;
const LOWER_Y = BEAM_Y + BEAM_H;
const HEIGHT = LOWER_Y + STEP * 5 + GAP + PAD;

function Bead({ x, y, on, delay }) {
  return (
    <g className={`bead ${on ? "on" : ""}`} style={{ transform: `translate(${x}px, ${y}px)`, transitionDelay: `${delay}ms` }}>
      <rect width={BEAD_W} height={BEAD_H} rx={BEAD_H / 2} />
      <line x1={3.5} x2={BEAD_W - 3.5} y1={BEAD_H / 2} y2={BEAD_H / 2} />
    </g>
  );
}

function Rod({ index, digit }) {
  const left = PAD + index * COL;
  const x = left + (COL - BEAD_W) / 2;
  const fives = digit >= 5 ? 1 : 0;
  const ones = digit % 5;
  const delay = index * 45;
  return (
    <g>
      <line className="rod" x1={left + COL / 2} x2={left + COL / 2} y1={PAD - 2} y2={HEIGHT - PAD + 2} />
      {[0, 1].map((i) => {
        const on = i >= 2 - fives; // 上珠向下靠梁
        const y = on ? BEAM_Y - STEP * (2 - i) : TOP + STEP * i;
        return <Bead key={`u${i}`} x={x} y={y} on={on} delay={delay} />;
      })}
      {[0, 1, 2, 3, 4].map((i) => {
        const on = i < ones; // 下珠向上靠梁
        const y = LOWER_Y + 1.5 + STEP * i + (on ? 0 : GAP - 1.5);
        return <Bead key={`l${i}`} x={x} y={y} on={on} delay={delay} />;
      })}
    </g>
  );
}

export default function Abacus({ value, rods = 7, className = "", label }) {
  // 先归零再拨到目标值，打开页面时能看到珠子拨动
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setShown(value), 120);
    return () => clearTimeout(timer);
  }, [value]);

  const digits = String(Math.max(0, Math.floor(shown || 0))).padStart(rods, "0").slice(-Math.max(rods, String(value || 0).length));
  const width = PAD * 2 + digits.length * COL;
  return (
    <svg className={`abacus ${className}`} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label || `算盘：${value}`}>
      <rect className="frame" x={1.5} y={1.5} width={width - 3} height={HEIGHT - 3} rx={7} />
      {digits.split("").map((d, i) => <Rod key={digits.length - i} index={i} digit={Number(d)} />)}
      <rect className="beam" x={1.5} y={BEAM_Y} width={width - 3} height={BEAM_H} />
    </svg>
  );
}

/** 品牌标记：三档小算盘。thinking 时珠子上下拨动，表示助手正在计算 */
export function BrandMark({ size = 32, thinking = false }) {
  return (
    <svg className={`brand-mark ${thinking ? "thinking" : ""}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect className="plate" width="32" height="32" rx="8" />
      {[8.5, 16, 23.5].map((x) => <line key={x} className="rod" x1={x} x2={x} y1="5" y2="27" />)}
      <line className="beam" x1="4.5" x2="27.5" y1="12.5" y2="12.5" />
      {[[8.5, 8.8, 0], [16, 6.6, 1], [23.5, 8.8, 2]].map(([x, y, i]) => (
        <rect key={`u${x}`} className={`pip up p${i}`} x={x - 3} y={y - 1.6} width="6" height="3.4" rx="1.7" />
      ))}
      {[[8.5, 23.6, 0], [16, 16.4, 1], [23.5, 20, 2]].map(([x, y, i]) => (
        <rect key={`l${x}`} className={`pip p${i}`} x={x - 3} y={y - 1.6} width="6" height="3.4" rx="1.7" />
      ))}
    </svg>
  );
}
