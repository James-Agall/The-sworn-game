// Q7b.31 Siege engines: lay the catapult yourself (angle, wind-up, wind), or fit an engine's joints in the workshop.
// The server says which: beside an engine in the field it is the shooting, at the workshop the fitting.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, makeNeedle, needleQuality, stepNeedle, tap, type Needle } from "./parts.js";

export const sample = { fit: false };
export const PEGS = 8, SHOTS = 5, ARM = { x: 90, y: 300 }, GROUND = 300, PULL = 330;
export interface Fly { x: number; y: number; vx: number; vy: number }
export interface Siege { fit: boolean; pegs: Needle[]; done: number[]; target: { x: number; w: number }; wind: number; power: number; angle: number; fly?: Fly; trail: { x: number; y: number }[]; shots: number[]; lands: number[]; time: number; ease: number; winds: number[]; xs: number[] }
export const speedOf = (power: number) => 190 + PULL * power;
// Where a stone loosed at this angle and power comes down.
export function lands(angle: number, power: number, wind: number): number {
  let x = ARM.x, y = ARM.y - 40, vx = Math.cos(angle) * speedOf(power), vy = -Math.sin(angle) * speedOf(power);
  while (y < GROUND) { vx += wind * MINI_DT; vy += 330 * MINI_DT; x += vx * MINI_DT; y += vy * MINI_DT; }
  return x;
}
export const game: MiniGame<Siege> = {
  id: "siege", item: "Q7b.31", label: "Siege engines", tiles: [TileType.SiegeWorkshop], skill: "building", seconds: 75, pays: "other",
  help: ["In the workshop: drive each joint home. Press Space (or click) in the green; it gets quicker. A well fitted engine is done sooner.", "In the field: point the mouse where the arm should throw, hold the button to wind it back, let go to loose.", "Watch the flag: the wind carries the stone. Mark where it fell, and correct.", "Your stones hit what stands before the engine, as hard as you lay them."],
  init(rng, cfg) {
    const winds = Array.from({ length: SHOTS }, () => rng.range(-38, 38)), xs = Array.from({ length: SHOTS }, (_, i) => clamp(rng.range(300, 590) + i, 290, 595));
    return { fit: !!cfg.data?.fit, pegs: Array.from({ length: PEGS }, (_, i) => makeNeedle(rng, 0.7 + i * 0.1, 0.16 * cfg.ease)), done: [], target: { x: xs[0], w: 42 * cfg.ease }, wind: winds[0], power: 0, angle: 0.8, trail: [], shots: [], lands: [], time: 0, ease: cfg.ease, winds, xs };
  },
  step(s, io) {
    s.time += MINI_DT;
    if (s.fit) { if (s.pegs[s.done.length]) stepNeedle(s.pegs[s.done.length]); return; }
    if (s.fly) {
      const f = s.fly;
      f.vx += s.wind * MINI_DT;
      f.vy += 330 * MINI_DT;
      f.x += f.vx * MINI_DT;
      f.y += f.vy * MINI_DT;
      s.trail.push({ x: f.x, y: f.y });
      if (f.y < GROUND) return;
      s.shots.push(clamp(1.35 - Math.abs(f.x - s.target.x) / s.target.w, 0, 1));
      s.lands.push(f.x);
      s.fly = undefined;
      s.target.x = s.xs[s.shots.length] ?? s.target.x;
      s.wind = s.winds[s.shots.length] ?? s.wind;
      return;
    }
    s.angle = clamp(Math.atan2(ARM.y - 40 - io.y, io.x - ARM.x), 0.2, 1.35);
    if (io.held.has("a")) s.power = Math.min(1, s.power + MINI_DT / 1.8);
  },
  input(s, i) {
    if (s.fit) { if (i.e === "down" && i.k === "a" && s.pegs[s.done.length]) s.done.push(needleQuality(s.pegs[s.done.length])); return; }
    if (i.e !== "up" || i.k !== "a" || s.fly || s.shots.length >= SHOTS) return;
    if (s.power > 0.05) { const v = speedOf(s.power); s.fly = { x: ARM.x, y: ARM.y - 40, vx: Math.cos(s.angle) * v, vy: -Math.sin(s.angle) * v }; s.trail = []; }
    s.power = 0;
  },
  done: (s) => (s.fit ? s.done.length >= PEGS : s.shots.length >= SHOTS),
  score: (s) => 100 * (s.fit ? clamp((s.done.reduce((a, b) => a + b, 0) / PEGS) * 1.06, 0, 1) : (avg(s.shots) * s.shots.length) / SHOTS),
  bot(s, _t, io) {
    if (s.fit) { const n = s.pegs[s.done.length]; return tap(io, !!n && Math.abs(n.pos - (n.from + n.to) / 2) < 0.03); }
    if (s.fly) return [];
    const at: [number, number] = [ARM.x + 100, ARM.y - 40 - 100];
    if (!io.held.has("a")) return [["move", ...at], ["down", "a", ...at]];
    // Wind back until the stone would carry far enough.
    return lands(s.angle, Math.min(1, s.power + MINI_DT / 1.8), s.wind) >= s.target.x ? [["up", "a", ...at]] : [];
  },
};
