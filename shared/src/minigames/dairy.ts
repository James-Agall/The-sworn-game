// Q7b.6 Dairy: cut the curd along a grid with the mouse, then press it: hold, and let go in the green.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, dragTrace, makeTrace, traceDone, traceScore, type Trace } from "./parts.js";

export const VAT = { x: 170, y: 70, w: 300, h: 240 };
export interface Dairy { cuts: Trace[]; cut: number; press: { v: number; lo: number; hi: number; n: number; q: number[] }; time: number }
const PRESSES = 3, CUT_SECONDS = 45;
export const game: MiniGame<Dairy> = {
  id: "dairy", item: "Q7b.6", label: "Cheese making", tiles: [TileType.Dairy], skill: "farming", seconds: 75, pays: "grade",
  help: ["Cut the curd: hold the button on the gold dot and draw along each line.", "Press it: hold Space (or the button) and let go while the weight is in the green, three times.", "The wheels are laid on the rack. Turn them on three days and they ripen a grade better."],
  init(rng, cfg) {
    const line = (v: boolean, f: number) => {
      const wob = () => rng.range(-7, 7);
      const pts = Array.from({ length: 28 }, (_, i) => i / 27);
      const [a, b] = [wob(), wob()];
      const at = (t: number) => a * Math.sin(t * Math.PI) + b * Math.sin(t * Math.PI * 2);
      return makeTrace(pts.map((t) => (v ? { x: VAT.x + VAT.w * f + at(t), y: VAT.y + VAT.h * t } : { x: VAT.x + VAT.w * t, y: VAT.y + VAT.h * f + at(t) })), 15 * cfg.ease);
    };
    const w = 0.14 * cfg.ease, lo = rng.range(0.55, 0.8 - w / 2);
    return { cuts: [line(true, 0.25), line(true, 0.5), line(true, 0.75), line(false, 1 / 3), line(false, 2 / 3)], cut: 0, press: { v: 0, lo, hi: lo + w, n: 0, q: [] }, time: 0 };
  },
  step(s, io) {
    s.time += MINI_DT;
    if (s.cut < s.cuts.length) {
      if (io.held.has("a")) dragTrace(s.cuts[s.cut], io.x, io.y);
      if (traceDone(s.cuts[s.cut]) || s.time > (CUT_SECONDS / s.cuts.length) * (s.cut + 1)) s.cut++;
      return;
    }
    if (io.held.has("a")) s.press.v = Math.min(1, s.press.v + MINI_DT * (0.45 + 0.12 * s.press.n));
    else if (s.press.v > 0) s.press.v = Math.max(0, s.press.v - MINI_DT * 1.5);
  },
  input(s, i) {
    if (i.e !== "up" || i.k !== "a" || s.cut < s.cuts.length || s.press.v < 0.15 || s.press.q.length >= PRESSES) return;
    const p = s.press, mid = (p.lo + p.hi) / 2, half = (p.hi - p.lo) / 2;
    p.q.push(clamp(1.1 - Math.max(0, Math.abs(p.v - mid) - half * 0.6) / (half * 1.6), 0, 1));
    p.n++;
  },
  done: (s) => s.press.q.length >= PRESSES,
  score: (s) => 100 * (0.6 * avg(s.cuts.map(traceScore)) + 0.4 * (s.press.q.reduce((a, b) => a + b, 0) / PRESSES)),
  bot(s, t, io) {
    if (s.cut < s.cuts.length) {
      const c = s.cuts[s.cut], p = c.pts[Math.min(c.at + 1, c.pts.length - 1)];
      return [["move", p.x, p.y], ...(io.held.has("a") ? [] : [["down", "a", p.x, p.y] as ["down", "a", number, number]])];
    }
    const mid = (s.press.lo + s.press.hi) / 2;
    if (io.held.has("a")) return s.press.v >= mid - 0.01 ? [["up", "a"]] : [];
    return s.press.v === 0 && t % 5 === 0 ? [["down", "a"]] : [];
  },
};
