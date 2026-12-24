// Q7b.30 Archery Range: shoot at the butts. The arrow drops with the distance and drifts with the wind; a drawn bow
// steadies for a moment, then the arm tires. The same butts serve the festival contest (Q7b.36).
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg } from "./parts.js";

export interface Butt { x: number; y: number; dist: number; wind: number }
export interface Shot { x: number; y: number; q: number; time: number; butt: number }
export interface Archery { butts: Butt[]; shots: Shot[]; draw: number; time: number; aim: { x: number; y: number }; ph: number; ease: number; rest: number }
// How big the target looks, and where an arrow lands off the point aimed at.
export const size = (b: Butt) => 62 * (30 / b.dist) ** 0.6;
export const drift = (b: Butt, draw = 1) => ({ x: b.wind * (b.dist / 30) ** 1.5 * 9, y: (b.dist / 30) ** 2 * 12 + (1 - Math.min(1, draw)) * 60 });
export const game: MiniGame<Archery> = {
  id: "archery", item: "Q7b.30", label: "Shooting at the butts", tiles: [TileType.ArcherPost], skill: "hunting", seconds: 70, pays: "other",
  help: ["Hold the button (or Space) to draw, let go to loose. A half-drawn arrow falls short.", "Aim over the mark: the farther the butt, the more the arrow drops.", "Aim into the wind: the flag shows how hard it blows, and a long shot drifts most.", "Loose within a couple of seconds: a held bow makes the arm shake."],
  init(rng, cfg) {
    const butts = Array.from({ length: 9 }, (_, i): Butt => ({ x: rng.range(170, 470), y: rng.range(170, 250), dist: [30, 45, 60][Math.floor(i / 3)] + rng.range(-5, 5), wind: rng.range(-3, 3) }));
    return { butts, shots: [], draw: 0, time: 0, aim: { x: 320, y: 200 }, ph: rng.range(0, 6), ease: cfg.ease, rest: 0 };
  },
  step(s, io) {
    s.time += MINI_DT;
    s.rest = Math.max(0, s.rest - MINI_DT);
    s.draw = io.held.has("a") && s.rest <= 0 ? s.draw + MINI_DT / 0.8 : 0;
    const shake = (s.draw > 0 ? 2.5 + Math.max(0, s.draw - 2.6) * 9 : 7) / s.ease;
    s.aim = { x: io.x + shake * Math.sin(s.time * 2.3 + s.ph), y: io.y + shake * Math.cos(s.time * 1.7 + s.ph) };
  },
  input(s, i) {
    if (i.e !== "up" || i.k !== "a" || s.draw <= 0) return;
    const n = s.shots.length, b = s.butts[n];
    if (!b || s.draw < 0.25) { s.draw = 0; return; }
    const d = drift(b, s.draw), x = s.aim.x + d.x, y = s.aim.y + d.y, off = Math.hypot(x - b.x, y - b.y) / (size(b) * (0.75 + 0.25 * s.ease));
    s.shots.push({ x, y, q: off > 1 ? 0 : clamp(1.12 - off, 0, 1), time: s.time, butt: n });
    s.draw = 0;
    s.rest = 0.9;
  },
  done: (s) => s.shots.length >= s.butts.length && s.rest <= 0.1,
  score: (s) => 100 * avg(s.butts.map((_, i) => s.shots[i]?.q ?? 0)),
  bot(s, _t, io) {
    const b = s.butts[s.shots.length];
    if (!b || s.rest > 0) return [];
    const d = drift(b), at: [number, number] = [b.x - d.x, b.y - d.y];
    return s.draw >= 1.4 ? [["up", "a", ...at]] : [["move", ...at], ...(io.held.has("a") ? [] : [["down", "a"] as ["down", "a"]])];
  },
};
