// uiScale.ts (Q5.7): Settings > Interface size. The desktop app zooms its whole page (desktop/preload.cjs), so every
// panel, tooltip and breakpoint keeps working; the world is drawn at that many more pixels and shown as large as before.
// A browser has the same thing itself (Ctrl and + or -) and remembers it for the page, so there the setting says so.
import type { Application } from "pixi.js";

const PREF = "sworn.uiScale";
export const UI_SCALES = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
const desktop = (window as unknown as { swornDesktop?: { setScale(f: number): void } }).swornDesktop;

let scale = 1;
if (desktop) {
  try { const v = Number(localStorage.getItem(PREF)); if (UI_SCALES.includes(v)) scale = v; } catch { /* default */ }
  desktop.setScale(scale);
}
export const uiScale = () => scale;
let game: Application | null = null;
export function scaleCanvas(app: Application) { game = app; }

export function setupUiScale() {
  const select = document.getElementById("set-ui-scale") as HTMLSelectElement;
  const note = document.getElementById("set-ui-scale-note")!;
  if (!desktop) {
    select.hidden = true;
    note.textContent = "In a browser: Ctrl and + or \u2212. It is remembered for this page.";
    return;
  }
  select.replaceChildren(...UI_SCALES.map((s) => new Option(`${Math.round(s * 100)}%`, String(s), s === 1, s === scale)));
  select.addEventListener("change", () => {
    scale = Number(select.value);
    try { localStorage.setItem(PREF, String(scale)); } catch { /* until the app closes */ }
    desktop.setScale(scale);
    if (game) game.renderer.resize(window.innerWidth, window.innerHeight, scale);
  });
}
