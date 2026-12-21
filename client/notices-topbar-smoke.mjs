#!/usr/bin/env node
// Q1.6: event notices (toasts) do not overlap the top bar (stats panel, menu row, Progression bar) at 1366 x 768.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/notices-topbar-smoke.mjs --out <screenshot dir> [--port 31976]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "notices-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31976")), width: 1366, height: 768, shotDir: OUT });
const { page, check, shot } = g;
const event = (category, text) => page.evaluate((m) => window.__ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "event", ...m }) })), { category, text });

for (const [c, t] of [["build", "Cottage finished"], ["raid", "Raiders sighted at the north road"], ["milestone", "Your settlement has reached ten people"], ["upgrade", "Farm upgraded to level 2"], ["dawn", "Dawn breaks over the settlement"], ["death", "A villager has died of the cold"]]) await event(c, t);
await sleep(600);
await shot("notices-1366x768.png");
// Every fixed / absolute HUD box in the upper part of the screen, against each toast.
const res = await page.evaluate(() => {
  const vw = innerWidth, vh = innerHeight;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const toasts = [...document.querySelectorAll("#event-feed .event-toast")].filter((e) => getComputedStyle(e).display !== "none").map((e) => ({ text: e.textContent, ...box(e) }));
  const tops = [];
  for (const e of document.body.querySelectorAll("*")) {
    if (e.closest("#event-feed") || e.id === "event-feed" || e.tagName === "CANVAS") continue;
    const cs = getComputedStyle(e);
    if (cs.position !== "fixed" && cs.position !== "absolute") continue;
    if (e.hidden || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0 || cs.pointerEvents === "none") continue;
    const b = box(e);
    if (b.r - b.l < 2 || b.b - b.t < 2 || b.t > 240 || b.b < 0 || (b.r - b.l > vw * 0.9 && b.b - b.t > vh * 0.9)) continue;
    // Only the outermost HUD box counts (a child of a fixed box is inside it already).
    if (e.parentElement?.closest("[id]") && [...tops].some((t) => t.el === e.parentElement?.closest("[id]"))) continue;
    tops.push({ el: e, id: e.id || e.className || e.tagName, ...b });
  }
  const hits = [];
  for (const t of toasts) for (const o of tops) {
    if (o.id === "hero-hotbar" || o.id === "squad-hotbar") continue;
    if (t.l < o.r && t.r > o.l && t.t < o.b && t.b > o.t) hits.push(`"${t.text}" [${Math.round(t.l)},${Math.round(t.t)},${Math.round(t.r)},${Math.round(t.b)}] over ${o.id} [${Math.round(o.l)},${Math.round(o.t)},${Math.round(o.r)},${Math.round(o.b)}]`);
  }
  return { toasts: toasts.length, bars: tops.map((o) => o.id), hits };
});
console.log(JSON.stringify({ toasts: res.toasts, bars: res.bars }));
check(res.toasts >= 4, `several notices are showing (${res.toasts})`);
check(res.hits.length === 0, `no notice overlaps a top-bar box ${res.hits.join(" ; ")}`);
await g.finish();
