// Q7b.25 Carving: tap the marked points of the block in order; hold each blow just long enough, or the stone cracks.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import type { Pt } from "./parts.js";

export interface Carving { pts: Pt[]; q: number[]; cracks: { x: number; y: number }[]; power: number; from?: Pt; need: number[]; tol: number; reach: number; time: number; last?: { x: number; y: number; q: number; time: number } }
const N = 14, POWER_PER_S = 1.1;
export const game: MiniGame<Carving> = {
  id: "carving", item: "Q7b.25", label: "Stone carving", tiles: [TileType.MasonsYard], skill: "mining", seconds: 45, pays: "grade",
  help: ["Strike the points in order: 1, 2, 3 and on.", "Press on a point and hold; let go when the ring fills to the mark. Too long and the stone cracks.", "A blow out of order or off its point cracks it too.", "Good and Fine carvings also stand in the town, and people are happier for them."],
  init(rng, cfg) {
    const pts: Pt[] = [];
    // The outline of a figure, chipped here and there along it, not all in a row.
    for (let i = 0; i < N; i++) { const a = -Math.PI / 2 + (i / N) * Math.PI * 2, r = rng.range(0.8, 1.05); pts.push({ x: 320 + Math.cos(a) * 95 * r, y: 205 + Math.sin(a) * 125 * r }); }
    return { pts: rng.shuffle(pts), q: [], cracks: [], power: 0, need: pts.map(() => rng.range(0.4, 0.8)), tol: 0.15 * cfg.ease, reach: 24, time: 0 };
  },
  step(s) {
    s.time += MINI_DT;
    if (s.from) s.power += POWER_PER_S * MINI_DT;
    // Well past the mark: the stone gives.
    if (s.from && s.power > (s.need[s.q.length] ?? 1) + s.tol * 2.2) { s.cracks.push(s.from); s.q.push(0); s.from = undefined; }
  },
  input(s, i) {
    if (i.e === "move" || i.k !== "a" || s.q.length >= N) return;
    if (i.e === "down") { s.from = { x: i.x, y: i.y }; s.power = 0; return; }
    const f = s.from, p = s.pts[s.q.length];
    s.from = undefined;
    if (!f || s.power < 0.12) return;
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    if (d > s.reach) { s.cracks.push(f); s.last = { ...f, q: 0, time: s.time }; return; }
    const q = clamp(1.1 - Math.max(0, Math.abs(s.power - s.need[s.q.length]) - s.tol * 0.3) / (s.tol * 1.4) - 0.2 * (d / s.reach), 0, 1);
    s.q.push(q);
    s.last = { ...p, q, time: s.time };
  },
  done: (s) => s.q.length >= N,
  score: (s) => 100 * clamp(s.q.reduce((a, b) => a + b, 0) / N - 0.05 * s.cracks.length, 0, 1),
  bot(s, t, io) {
    const p = s.pts[s.q.length];
    if (!p) return [];
    if (io.held.has("a")) return s.from ? (s.power >= s.need[s.q.length] - 0.02 ? [["up", "a"]] : []) : [["up", "a"]];
    return t % 8 === 0 ? [["down", "a", p.x, p.y]] : [];
  },
};
