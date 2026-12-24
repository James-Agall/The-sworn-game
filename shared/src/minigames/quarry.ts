// Q7b.18 Quarry: read the grain, set the wedges along one line of it, then drive them home evenly.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, makeNeedle, needleQuality, stepNeedle, tap, type Needle, type Pt } from "./parts.js";

export const BLOCK = { x: 320, y: 195, w: 420, h: 220 };
export const WEDGES = 5;
export interface Quarry { grain: number; mark: Pt; set: { x: number; y: number; q: number }[]; drive: Needle; blows: number[]; time: number; tol: number; make: () => Needle }
// The line of the split: through the chalk mark, along the grain.
export const wedgeAt = (s: Quarry, i: number) => { const k = (i - (WEDGES - 1) / 2) * 62; return { x: s.mark.x + Math.cos(s.grain) * k, y: s.mark.y + Math.sin(s.grain) * k }; };
export const offLine = (s: Quarry, p: Pt) => Math.abs((p.x - s.mark.x) * Math.sin(s.grain) - (p.y - s.mark.y) * Math.cos(s.grain));
export const game: MiniGame<Quarry> = {
  id: "quarry", item: "Q7b.18", label: "Splitting stone", tiles: [TileType.RockMinePost], skill: "mining", seconds: 40, pays: "yield",
  help: ["Read the grain: the fine streaks all run one way.", "Set five wedges by clicking along one line of the grain, through the chalk mark, well spread out.", "Then drive each home: press Space (or click) in the green.", "A clean split gives bonus stone and a cut block that makes the Mason's next carving better."],
  init(rng, cfg) {
    const make = () => makeNeedle(rng, 0.95, 0.17 * cfg.ease);
    return { grain: rng.range(-0.55, 0.55), mark: { x: 320 + rng.range(-40, 40), y: 195 + rng.range(-35, 35) }, set: [], drive: make(), blows: [], time: 0, tol: 20 * cfg.ease, make };
  },
  step(s) { s.time += MINI_DT; if (s.set.length >= WEDGES) stepNeedle(s.drive); },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a") return;
    if (s.set.length < WEDGES) {
      if (Math.abs(i.x - BLOCK.x) > BLOCK.w / 2 || Math.abs(i.y - BLOCK.y) > BLOCK.h / 2) return;
      // Bunched wedges split nothing.
      const gap = Math.min(...s.set.map((w) => Math.hypot(w.x - i.x, w.y - i.y)), 99);
      s.set.push({ x: i.x, y: i.y, q: clamp(1.15 - offLine(s, i) / s.tol, 0, 1) * clamp(gap / 42, 0, 1) });
    } else if (s.blows.length < WEDGES) { s.blows.push(Math.min(1, needleQuality(s.drive) * 1.1)); s.drive = s.make(); }
  },
  done: (s) => s.blows.length >= WEDGES || s.time > 45,
  score: (s) => 100 * (0.55 * (s.set.length ? avg(s.set.map((w) => w.q)) * (s.set.length / WEDGES) : 0) + (0.45 * s.blows.reduce((a, b) => a + b, 0)) / WEDGES),
  bot(s, t, io) {
    if (s.set.length < WEDGES) { const p = wedgeAt(s, s.set.length); return tap(io, t % 12 === 0, "a", p.x, p.y); }
    return tap(io, Math.abs(s.drive.pos - (s.drive.from + s.drive.to) / 2) < 0.03);
  },
};
