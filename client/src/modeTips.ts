// modeTips.ts (Q5.11): the first-use tip of strategy mode and of campaign mode: a small card under the goal, and its
// button lit up, when the server says the moment has come (server/src/modeTips.ts) or the player opens that mode
// before it. One at a time; closing it (or taking up its offer) puts it away for this game.
import type { ModeTip, ProgressionSnapshot } from "@colony/shared/protocol";
import { openGuide } from "./guide/guidePanel";
import { keyName } from "./keymap";

const TIPS: Record<ModeTip, { title: string; button: string; page: string; text: () => string[] }> = {
  strategy: {
    title: "Strategy mode", button: "strategy-btn", page: "strategy",
    text: () => [
      `${keyName("Tab")} lifts you above the town, and ${keyName("Tab")} brings you back to your hero.`,
      "From up there you build, paint zones, set who works where and give soldiers orders. Walking keys or the screen edges move the view, scrolling zooms.",
    ],
  },
  campaign: {
    title: "Campaign mode", button: "campaign-btn", page: "campaign",
    text: () => [
      `Your soldiers can travel with you: Shift+${keyName("M")} opens the world map. Choose a place, then Set out, and your hero and army walk there while the town carries on.`,
      `Pack food first: Shift+${keyName("P")} shows everyone in your army and what they carry.`,
    ],
  },
};

export function setupModeTips(deps: { send: (m: { type: "modeTipSeen"; tip: ModeTip }) => void; open: Record<ModeTip, () => void>; inMode: (id: ModeTip) => boolean; busy: () => boolean }) {
  const style = document.createElement("style");
  style.textContent = `#mode-tip{position:fixed;right:44px;bottom:240px;z-index:60;width:300px;box-sizing:border-box;padding:12px 14px;border:1px solid var(--ink,#3a2a1a);border-radius:4px;background:var(--parch-1,#2a2722);color:var(--ink,#efe8da);box-shadow:0 6px 18px #0007;font:14px/1.4 var(--font-sans)}
#mode-tip[hidden]{display:none}#mode-tip h3{margin:0 0 6px;font-size:16px}#mode-tip p{margin:0 0 8px}#mode-tip div{display:flex;gap:6px;flex-wrap:wrap}
.mode-tip-lit{outline:2px solid #f1c40f;outline-offset:2px}`;
  document.head.append(style);
  const card = document.createElement("section");
  card.id = "mode-tip";
  card.hidden = true;
  card.setAttribute("role", "status");
  card.addEventListener("pointerdown", (e) => e.stopPropagation());
  document.body.append(card);
  let shown: ModeTip | null = null;
  const seen = new Set<ModeTip>();

  const put = (id: ModeTip | null) => {
    if (shown) document.getElementById(TIPS[shown].button)?.classList.remove("mode-tip-lit");
    shown = id;
    card.hidden = !id;
    if (!id) return;
    const t = TIPS[id];
    document.getElementById(t.button)?.classList.add("mode-tip-lit");
    const h = document.createElement("h3"), acts = document.createElement("div");
    h.textContent = t.title;
    const button = (label: string, on: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cmd-btn";
      b.textContent = label;
      b.addEventListener("click", () => {
        seen.add(id);
        deps.send({ type: "modeTipSeen", tip: id });
        put(null);
        on();
      });
      acts.append(b);
    };
    if (!deps.inMode(id)) button("Show me", deps.open[id]);
    button("Read more", () => openGuide(t.page));
    button("Got it", () => {});
    card.replaceChildren(h, ...t.text().map((s) => { const p = document.createElement("p"); p.textContent = s; return p; }), acts);
  };

  return {
    // Every snapshot: cheap unless something changes.
    update(p: ProgressionSnapshot | undefined) {
      const left = (p?.modeTips ?? []).filter((t) => !seen.has(t.id));
      if (shown && !left.some((t) => t.id === shown)) put(null);
      if (shown || deps.busy()) return;
      const next = left.find((t) => deps.inMode(t.id)) ?? left.find((t) => t.due);
      if (next) put(next.id);
    },
    // Another world: the server tells which are left there.
    reset() { seen.clear(); put(null); },
  };
}
