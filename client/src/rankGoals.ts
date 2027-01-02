// rankGoals.ts (F25, FIXES-2026-12-28): the list on the goal card of what makes the town a Village, then a Town
// (shared/src/ranks.ts), ticking off as it is done. "." hides the whole card and shows it again (remembered).
import { RANK_NAMES, type RankView } from "@colony/shared/ranks";
import { setTownRank } from "./game/townCard";

const PREF = "sworn.goals";
export function setupRankGoals() {
  const card = document.getElementById("goal-tracker")!;
  const box = document.createElement("div");
  box.id = "rank-goals";
  box.hidden = true;
  const style = document.createElement("style");
  style.textContent = `#rank-goals{pointer-events:auto;margin-bottom:7px;padding-bottom:6px;border-bottom:1px dashed var(--wood-dark)}
body.strategy-mode #goal-tracker{z-index:30}
#rank-goals[hidden],body.goals-off #goal-tracker{display:none}
#rank-goals ul{list-style:none;margin:4px 0 0;padding:0}
#rank-goals li{display:flex;gap:6px;font-size:13px;line-height:1.35;padding:1px 0}
#rank-goals li b{width:12px;font-weight:700}
#rank-goals li span{flex:1}
#rank-goals li i{font-style:normal;color:var(--ink-soft)}
#rank-goals li.done{color:var(--mood-good)}
#rank-goals li.done span{text-decoration:line-through}`;
  document.head.append(style);
  card.prepend(box);
  let off = false;
  try { off = localStorage.getItem(PREF) === "off"; } catch { /* private mode: shown */ }
  document.body.classList.toggle("goals-off", off);
  window.addEventListener("keydown", (e) => {
    if (e.key !== "." || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !document.getElementById("main-menu")?.hidden) return;
    if (e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))) return;
    off = !off;
    document.body.classList.toggle("goals-off", off);
    try { localStorage.setItem(PREF, off ? "off" : "on"); } catch { /* until the page closes */ }
  });
  let shown = "";
  return (v: RankView | undefined) => {
    const sig = JSON.stringify(v ?? null);
    if (sig === shown) return;
    shown = sig;
    box.hidden = !v;
    if (!v) return;
    const head = document.createElement("div"), left = document.createElement("span"), right = document.createElement("span");
    head.className = "goal-heading";
    setTownRank(RANK_NAMES[v.rank]);
    const next = RANK_NAMES[v.rank + 1];
    left.textContent = next ? `${RANK_NAMES[v.rank]}, next: ${next}` : `${RANK_NAMES[v.rank]}: the highest rank`;
    right.textContent = v.goals.length ? `${v.goals.filter((g) => g.progress >= g.target).length} / ${v.goals.length}` : "";
    head.append(left, right);
    const list = document.createElement("ul");
    for (const g of v.goals) {
      const li = document.createElement("li"), tick = document.createElement("b"), what = document.createElement("span"), n = document.createElement("i");
      const done = g.progress >= g.target;
      li.className = done ? "done" : "";
      li.title = g.hint;
      tick.textContent = done ? "✓" : "○";
      what.textContent = g.label;
      n.textContent = done || g.target === 1 ? "" : `${g.progress}/${g.target}`;
      li.append(tick, what, n);
      list.append(li);
    }
    box.replaceChildren(head, list);
    box.title = v.opens.length ? `A ${next} can build: ${v.opens.join(", ")}` : "";
  };
}
