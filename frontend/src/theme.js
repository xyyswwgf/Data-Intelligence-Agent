import { useSyncExternalStore } from "react";

/**
 * 外观（浅色 / 深色 / 跟随系统）
 *
 * 用户的选择存在 localStorage，解析后的结果写到 <html data-theme>，样式变量按它切换。
 * main.jsx 在渲染前调用 initTheme()，避免首屏先闪一下浅色。
 */
const KEY = "datamind.theme";
const media = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const listeners = new Set();

export const THEME_OPTIONS = [
  { id: "auto", label: "跟随系统" },
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
];

function read() {
  try {
    const saved = localStorage.getItem(KEY);
    return THEME_OPTIONS.some((t) => t.id === saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

let preference = read();
const resolve = () => (preference === "auto" ? (media?.matches ? "dark" : "light") : preference);

function apply() {
  document.documentElement.dataset.theme = resolve();
  listeners.forEach((fn) => fn());
}

export function initTheme() {
  apply();
  media?.addEventListener("change", () => preference === "auto" && apply());
}

export function setTheme(next) {
  preference = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // 隐私模式下只在本次访问生效
  }
  apply();
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useThemePreference = () => useSyncExternalStore(subscribe, () => preference);
export const useResolvedTheme = () => useSyncExternalStore(subscribe, resolve);
