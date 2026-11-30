// theme.js — light/dark theme toggle, remembered in localStorage.
// index.html applies the saved theme before first paint; this module wires the button.

const KEY = "mm-theme";
const listeners = [];

export function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Register a callback run after the theme changes (graphs re-read their colours). */
export function onThemeChange(fn) {
  listeners.push(fn);
}

export function initTheme(button) {
  const label = () => {
    button.textContent = currentTheme() === "dark" ? "☀️ Light" : "🌙 Dark";
  };
  label();
  button.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* private mode: ignore */ }
    label();
    listeners.forEach((fn) => fn(next));
  });
}
