// Q7b.9 Shearing: draw the shears round the fleece without nicking the sheep. The whole fleece in one piece is Fine wool.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { dragTrace, makeTrace, smoothPath, traceDone, traceScore, type Trace } from "./parts.js";

export interface Shearing { tr: Trace; time: number; limit: number; nicks: number; was: number }
export const game: MiniGame<Shearing> = {
  id: "shearing", item: "Q7b.9", label: "Shearing", tiles: [TileType.SheepPen], skill: "farming", seconds: 40, pays: "yield",
  help: ["Hold the button on the gold dot and draw the shears round the fleece.", "Stay on the line: straying nicks the sheep. Steady is better than quick, but the sheep won't sit all day.", "A fleece taken whole is Fine wool, and the Tailor's work comes out a grade better for it."],
  init(rng, cfg) {
    const n = 11, knots = Array.from({ length: n }, (_, i) => { const a = Math.PI + (i / n) * Math.PI * 2; return { x: 320 + Math.cos(a) * 165 * rng.range(0.86, 1.08), y: 200 + Math.sin(a) * 105 * rng.range(0.84, 1.1) }; });
    return { tr: makeTrace(smoothPath(knots, 9, true), 14 * cfg.ease), time: 0, limit: 32 * cfg.ease, nicks: 0, was: 0 };
  },
  step(s, io) {
    s.time += MINI_DT;
    if (io.held.has("a")) dragTrace(s.tr, io.x, io.y);
    s.nicks = s.tr.slips;
  },
  input() {},
  done: (s) => traceDone(s.tr) || s.time > s.limit,
  score: (s) => 100 * clamp(traceScore(s.tr), 0, 1),
  bot(s, _t, io) {
    const p = s.tr.pts[Math.min(s.tr.at + 1, s.tr.pts.length - 1)];
    return [["move", p.x, p.y], ...(io.held.has("a") ? [] : [["down", "a", p.x, p.y] as ["down", "a", number, number]])];
  },
};
