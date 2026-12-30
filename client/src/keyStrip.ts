// keyStrip.ts (F9, FIXES-2026-12-28): the few keys of the mode you are in, in a small list under the header. F1 hides it
// and shows it again (remembered). The names follow the player's own keys (keymap.ts).
import { keyHint, onKeysChanged } from "./keymap";

const PREF = "sworn.keystrip";
type Row = [keys: string, what: string, when?: () => boolean];
const troops = () => !document.getElementById("squad-hotbar")?.hidden;
export const STRIP: Record<"adventure" | "strategy", Row[]> = {
  adventure: [
    ["W A S D", "walk"], ["E", "talk, gather, open"], ["Left click", "strike, use the tool"],
    ["F H C", "troops: follow, hold, charge", troops], ["`", "character and pack"], ["Tab", "strategy mode"],
  ],
  strategy: [
    ["W A S D", "move the view"], ["Left click", "pick (your hero too)"], ["Right click", "order, or put away"],
    ["Shift+Space", "play or pause"], ["Esc", "close every window"], ["Tab", "back to your hero"],
  ],
};

export function setupKeyStrip() {
  const el = document.createElement("div");
  el.id = "key-strip";
  el.setAttribute("aria-label", "Keys");
  const style = document.createElement("style");
  style.textContent = `#key-strip{position:fixed;left:12px;top:calc(var(--colony-header-bottom,90px) + 2px);z-index:8;pointer-events:none;padding:5px 9px;border-radius:4px;background:#241b10b8;color:#f3e6c6;font:12px/1.55 var(--font-sans)}
#key-strip[hidden],body.interior-mode #key-strip,body.campaign-mode #key-strip{display:none}
#key-strip b{display:inline-block;min-width:74px;color:#ffe09a;font-weight:600}
body.strategy-mode #key-strip{top:calc(var(--manage-top) + 34px)}
body.strategy-mode.stockpile-open #key-strip{left:304px}
body.strategy-mode:not(.stockpile-open) #key-strip{left:44px}`;
  document.head.append(style);
  document.body.append(el);
  let on = true;
  try { on = localStorage.getItem(PREF) !== "off"; } catch { /* private mode: shown */ }
  let shown = "";
  const draw = (force = false) => {
    el.hidden = !on || !document.getElementById("main-menu")?.hidden;
    if (el.hidden) return;
    const rows = STRIP[document.body.classList.contains("strategy-mode") ? "strategy" : "adventure"].filter(([, , when]) => !when || when());
    const sig = rows.map(([k]) => k).join();
    if (sig === shown && !force) return;
    shown = sig;
    el.replaceChildren(...[...rows, [".", "goals: hide, show"] as Row, ["F1", "hide these keys"] as Row].map(([k, what]) => {
      const row = document.createElement("div"), b = document.createElement("b");
      b.textContent = keyHint(k);
      row.append(b, ` ${what}`);
      return row;
    }));
  };
  window.setInterval(draw, 300);
  onKeysChanged(() => draw(true));
  window.addEventListener("keydown", (e) => {
    if (e.key !== "F1" || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    on = !on;
    try { localStorage.setItem(PREF, on ? "on" : "off"); } catch { /* until the page closes */ }
    draw();
  });
}
