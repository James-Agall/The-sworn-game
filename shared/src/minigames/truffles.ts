// Q7b.10 Truffle hunt: lead a pig through the wood. It snuffles harder the nearer a truffle is; dig before it eats the find.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export interface Truffle { x: number; y: number; state: "hidden" | "found" | "eaten"; eat: number }
export interface Truffles { list: Truffle[]; trees: { x: number; y: number; s: number }[]; pig: { x: number; y: number; face: number }; time: number; holes: { x: number; y: number; t: number }[]; dig: number; ph: number; reach: number; limit: number; patience: number }
export const near = (s: Truffles) => {
  let best: Truffle | undefined, d = Infinity;
  for (const t of s.list) if (t.state === "hidden") { const q = Math.hypot(t.x - s.pig.x, t.y - s.pig.y); if (q < d) { d = q; best = t; } }
  return { t: best, d };
};
// How hard the pig snuffles, 0 cold .. 1 on top of one.
export const snuffle = (s: Truffles) => { const { d } = near(s); return clamp(1 - (d - 8) / 210, 0, 1) ** 1.6; };
export const game: MiniGame<Truffles> = {
  id: "truffles", item: "Q7b.10", label: "Truffle hunt", tiles: [TileType.PigSty], skill: "foraging", seconds: 60, pays: "other",
  help: ["The pig follows your mouse, nose down. Warmer: it snuffles harder and its tail goes round.", "When it stops and roots, click (or Space) at once to dig there.", "Dig too late and the pig eats the truffle; dig in the wrong place and you lose time.", "Truffles sell dearly at the hunters' and farmers' stores."],
  init(rng, cfg) {
    const list: Truffle[] = [];
    while (list.length < 5) { const x = rng.range(60, 580), y = rng.range(70, 330); if (list.every((t) => Math.hypot(t.x - x, t.y - y) > 110) && Math.hypot(x - 320, y - 200) > 60) list.push({ x, y, state: "hidden", eat: 0 }); }
    return {
      list, trees: Array.from({ length: 13 }, () => ({ x: rng.range(20, 620), y: rng.range(60, 360), s: rng.range(60, 95) })), pig: { x: 320, y: 200, face: 1 },
      time: 0, holes: [], dig: 0, ph: rng.range(0, 6), reach: 24 * cfg.ease, limit: 45, patience: 1.9 * cfg.ease,
    };
  },
  step(s, io) {
    s.time += MINI_DT;
    s.dig = Math.max(0, s.dig - MINI_DT);
    if (s.dig > 0) return;
    const p = s.pig, dx = io.x + 14 * Math.sin(s.time * 1.7 + s.ph) - p.x, dy = io.y + 14 * Math.cos(s.time * 1.3 + s.ph) - p.y, d = Math.hypot(dx, dy);
    const { t, d: gap } = near(s), v = (gap < 22 ? 30 : 95) * MINI_DT;
    if (d > 6) { p.x += (dx / d) * v; p.y += (dy / d) * v; p.face = dx < 0 ? -1 : 1; }
    // On top of one it roots, and soon eats.
    if (t && gap < 22) { t.eat += MINI_DT; if (t.eat > s.patience) t.state = "eaten"; }
  },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a" || s.dig > 0) return;
    s.dig = 0.8;
    s.holes.push({ x: s.pig.x, y: s.pig.y, t: s.time });
    const { t, d } = near(s);
    if (t && d <= s.reach) t.state = "found"; else s.dig = 1.8;
  },
  done: (s) => s.time > s.limit || s.list.every((t) => t.state !== "hidden"),
  score: (s) => (100 * s.list.filter((t) => t.state === "found").length) / s.list.length,
  bot(s, t, io) {
    const q = near(s);
    if (io.held.has("a")) return [["up", "a"]];
    return q.t ? [["move", q.t.x, q.t.y], ...(q.d < 14 && s.dig <= 0 && t % 2 === 0 ? [["down", "a"] as ["down", "a"]] : [])] : [];
  },
};
