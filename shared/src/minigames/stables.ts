// Q7b.12 Stables: break a wild horse by leaning against its bucking, then ride the course: rings on the lance, and the
// quintain's shield struck square. The same course is the joust at a festival (Q7b.36).
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg } from "./parts.js";

export const BREAK_SECONDS = 16;
export interface Target { at: number; y: number; kind: "ring" | "quintain"; q?: number }
export interface Stables { time: number; lean: number; vel: number; bucks: { at: number; push: number }[]; steady: number; thrown: number; ride: number; targets: Target[]; lance: number; joust: boolean; ease: number }
export const LANCE_X = 250, PACE = 260;
export const targetX = (s: Stables, t: Target) => LANCE_X + (t.at - s.ride) * PACE;
export const sample = { joust: false };
export const game: MiniGame<Stables> = {
  id: "stables", item: "Q7b.12", label: "Breaking and tilting", tiles: [TileType.Stables], skill: "farming", seconds: 50, pays: "other",
  help: ["Break the horse: it bucks to one side, you lean to the other. Hold Left or Right (A, D), or move the mouse to a side, and stay upright.", "Then tilt: the lance follows the mouse. Put its point through each ring.", "Strike the quintain's shield in the middle, or its weight swings round on you.", "Horsemen who train while the drill is fresh start with more experience."],
  init(rng, cfg) {
    const bucks: Stables["bucks"] = [];
    for (let at = 1; at < BREAK_SECONDS - 0.6; at += rng.range(0.85, 1.5)) bucks.push({ at, push: (rng() < 0.5 ? -1 : 1) * rng.range(1.0, 1.6) });
    let at = 2;
    const n = cfg.data?.joust ? 12 : 10;
    const targets = Array.from({ length: n }, (_, i): Target => ({ at: (at += rng.range(1.25, 1.75)), y: rng.range(110, 290), kind: i % 4 === 3 ? "quintain" : "ring" }));
    return { time: 0, lean: 0, vel: 0, bucks, steady: 0, thrown: 0, ride: 0, targets, lance: 200, joust: !!cfg.data?.joust, ease: cfg.ease };
  },
  step(s, io) {
    s.time += MINI_DT;
    if (!s.joust && s.time < BREAK_SECONDS) {
      const buck = s.bucks.find((b) => s.time >= b.at && s.time < b.at + 0.5);
      const hand = io.held.has("l") ? -1 : io.held.has("r") ? 1 : clamp((io.x - 320) / 130, -1, 1);
      s.vel += ((buck ? buck.push * 3.4 : 0) + hand * 4.6 + s.lean * 1.1) * MINI_DT;
      s.vel *= 0.94;
      s.lean += s.vel * MINI_DT;
      if (Math.abs(s.lean) < 0.3 * s.ease) s.steady += MINI_DT;
      if (Math.abs(s.lean) > 1) { s.thrown++; s.lean = s.vel = 0; }
      return;
    }
    const was = s.ride;
    s.ride += MINI_DT;
    const jolt = 7 * Math.sin(s.ride * 9);
    s.lance += clamp(io.y + jolt - s.lance, -330 * MINI_DT, 330 * MINI_DT);
    for (const t of s.targets) if (t.q === undefined && was < t.at && s.ride >= t.at) t.q = clamp(1.15 - Math.abs(s.lance - t.y) / ((t.kind === "ring" ? 17 : 22) * s.ease), 0, 1);
  },
  input() {},
  done: (s) => s.targets.every((t) => t.q !== undefined),
  score: (s) => {
    const tilt = avg(s.targets.map((t) => t.q ?? 0));
    return 100 * (s.joust ? tilt : 0.4 * clamp((s.steady / BREAK_SECONDS) * 1.25 - 0.15 * s.thrown, 0, 1) + 0.6 * tilt);
  },
  bot(s) {
    if (!s.joust && s.time < BREAK_SECONDS) return [["move", 320 - clamp(s.lean * 2.6 + s.vel * 1.2, -1, 1) * 130, 200]];
    const t = s.targets.find((q) => q.q === undefined);
    return t ? [["move", LANCE_X, t.y]] : [];
  },
};
