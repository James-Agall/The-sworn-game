// Q7b.14 Hunting: read the tracks, creep up with the wind in your face, and take one clean shot.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export interface Trail { x: number; y: number; a: number; fresh: number }
export interface Hunting {
  phase: "track" | "stalk" | "end"; trails: Trail[]; right: number; read: number; time: number;
  wind: number; deer: { x: number; y: number; face: number; t: number }; you: { x: number; y: number }; alarm: number; shot?: { x: number; y: number; q: number }; result?: "clean" | "wounded" | "missed" | "fled"; steady: number; ease: number; after: number;
}
export const SHOT_RANGE = 210;
// The heart: a little behind the shoulder.
export const heart = (s: Hunting) => ({ x: s.deer.x + s.deer.face * 12, y: s.deer.y + 3 });
// How much of your scent the wind carries to the deer, 0-1.
export const scent = (s: Hunting) => {
  const dx = s.deer.x - s.you.x, dy = s.deer.y - s.you.y, d = Math.hypot(dx, dy) || 1;
  return clamp((Math.cos(Math.atan2(dy, dx) - s.wind) - 0.25) / 0.75, 0, 1) * clamp(1.5 - d / 380, 0.2, 1);
};
export const game: MiniGame<Hunting> = {
  id: "hunting", item: "Q7b.14", label: "Hunting", tiles: [TileType.HunterHut], skill: "hunting", seconds: 60, pays: "other",
  help: ["Tracks: hooves point the way the deer went, and fresh prints are sharp and dark. Click the freshest trail.", "Stalk: you creep towards the mouse while you hold the button. Far from you is fast and loud.", "Keep downwind: if the wind blows from you to the deer, it smells you.", "In range, press Space (or 1) with the mouse on its heart. A clean kill gives a Fine hide; a wounded deer runs."],
  init(rng, cfg) {
    const right = rng.int(0, 2), base = rng.range(-0.3, 0.3);
    const trails = [0, 1, 2].map((i) => ({ x: 150 + i * 170, y: 215 + rng.range(-25, 25), a: -Math.PI / 2 + (i - 1) * 0.6 + base, fresh: i === right ? rng.range(0.88, 1) : rng.range(0.25, 0.68) }));
    const deer = { x: rng.range(380, 560), y: rng.range(90, 240), face: rng.pick([-1, 1]), t: rng.range(2, 4) };
    // A wind whose lee side lies in the wood, so there is always a way up to the deer.
    let wind = 0, n = 0, x = 0, y = 0;
    do { wind = rng.range(-Math.PI, Math.PI); x = deer.x + Math.cos(wind) * 190; y = deer.y + Math.sin(wind) * 190; } while ((x < 40 || x > 600 || y < 60 || y > 350) && n++ < 200);
    return { phase: "track", trails, right, read: 0, time: 0, wind, deer, you: { x: 60, y: 330 }, alarm: 0, steady: 0, ease: cfg.ease, after: 0 };
  },
  step(s, io, t) {
    s.time += MINI_DT;
    if (s.phase === "end") { s.after += MINI_DT; if (s.result !== "clean") { s.deer.x += s.deer.face * 260 * MINI_DT; } return; }
    if (s.phase !== "stalk") return;
    let loud = 0;
    if (io.held.has("a")) {
      const dx = io.x - s.you.x, dy = io.y - s.you.y, d = Math.hypot(dx, dy);
      if (d > 5) { const v = clamp(d * 0.55, 18, 95); s.you.x += (dx / d) * v * MINI_DT; s.you.y += (dy / d) * v * MINI_DT; loud = clamp((v - 45) / 50, 0, 1); s.steady = 0; }
    } else s.steady = Math.min(1, s.steady + MINI_DT);
    const gap = Math.hypot(s.deer.x - s.you.x, s.deer.y - s.you.y), close = clamp(1.5 - gap / 260, 0, 1);
    s.alarm = clamp(s.alarm + (0.3 * scent(s) + 0.55 * loud * close + (gap < 70 ? 0.5 : 0) - 0.07) * (MINI_DT / s.ease), 0, 1);
    // It grazes, turns, lifts its head.
    s.deer.t -= MINI_DT;
    if (s.deer.t <= 0) { s.deer.t = 3; s.deer.face = -s.deer.face; }
    s.deer.x += s.deer.face * 6 * MINI_DT;
    if (s.alarm >= 1 || s.time > 55) { s.phase = "end"; s.result = "fled"; }
    void t;
  },
  input(s, i) {
    if (i.e !== "down") return;
    if (s.phase === "track" && i.k === "a") {
      const k = s.trails.findIndex((q) => Math.abs(i.x - q.x) < 80);
      if (k < 0) return;
      // The wrong trail leads up on it badly: it has half heard you already.
      s.read = k === s.right ? 1 : 0;
      s.alarm = s.read ? 0 : 0.4;
      s.time = 0;
      s.phase = "stalk";
      return;
    }
    if (s.phase !== "stalk" || i.k !== "1") return;
    const h = heart(s), gap = Math.hypot(s.deer.x - s.you.x, s.deer.y - s.you.y), off = Math.hypot(i.x - h.x, i.y - h.y) + clamp(gap / SHOT_RANGE - 1, 0, 3) * 26 + (1 - s.steady) * 9;
    s.shot = { x: i.x, y: i.y, q: off };
    s.result = off <= 11 * s.ease ? "clean" : off <= 34 ? "wounded" : "missed";
    if (s.result !== "clean" && i.x < s.deer.x) s.deer.face = 1;
    s.phase = "end";
  },
  done: (s) => s.after > 1.4,
  score: (s) => (s.result === "clean" ? 86 + 14 * s.read : s.result === "wounded" ? 40 : s.phase === "stalk" ? 10 : 5),
  bot(s, t, io) {
    if (s.phase === "track") return t > 10 ? [["down", "a", s.trails[s.right].x, s.trails[s.right].y]] : [];
    if (s.phase === "end") return [];
    const h = heart(s), gap = Math.hypot(s.deer.x - s.you.x, s.deer.y - s.you.y);
    if (io.held.has("1")) return [["up", "1"]];
    if (gap < SHOT_RANGE - 6) return s.steady < 1 ? (io.held.has("a") ? [["up", "a"]] : [["move", h.x, h.y]]) : [["down", "1", h.x, h.y]];
    // Round to the lee side of the deer, then in.
    const lee = { x: s.deer.x + Math.cos(s.wind) * 190, y: s.deer.y + Math.sin(s.wind) * 190 };
    const to = { x: clamp(lee.x, 20, 620), y: clamp(lee.y, 40, 360) }, dx = to.x - s.you.x, dy = to.y - s.you.y, d = Math.hypot(dx, dy) || 1, k = Math.min(d, 80);
    return [["move", s.you.x + (dx / d) * k, s.you.y + (dy / d) * k], ...(io.held.has("a") ? [] : [["down", "a"] as ["down", "a"]])];
  },
};
