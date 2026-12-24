// Q7b.11 Orchard: shake the branches and catch the fruit in the basket; let rotten fruit and wasps fall.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export interface Fall { x: number; y: number; v: number; kind: "fruit" | "rotten" | "wasp"; spin: number }
export interface Orchard { branches: { x: number; y: number; loads: Fall["kind"][][]; shake: number }[]; falls: Fall[]; x: number; got: number; total: number; bad: number; time: number; wide: number; limit: number }
export const BASKET_Y = 335;
export const game: MiniGame<Orchard> = {
  id: "orchard", item: "Q7b.11", label: "Shaking the orchard", tiles: [TileType.Orchard], skill: "foraging", seconds: 50, pays: "yield",
  help: ["The basket follows your mouse.", "Click (or Space) to shake the branch above the basket, then catch what falls.", "Let brown, rotten fruit and wasps go past: each one caught spoils some of the basket.", "Shake every branch bare before the time is up."],
  init(rng, cfg) {
    const branches = [100, 210, 320, 430, 540].map((x) => ({
      x, y: 95 + rng.range(-14, 14), shake: 0,
      loads: Array.from({ length: 3 }, () => rng.shuffle(["fruit", "fruit", "fruit", rng() < 0.65 ? "rotten" : "fruit", rng() < 0.45 ? "wasp" : "fruit"] as Fall["kind"][]).slice(0, 4)),
    }));
    return { branches, falls: [], x: 320, got: 0, bad: 0, total: branches.flatMap((b) => b.loads.flat()).filter((k) => k === "fruit").length, time: 0, wide: 38 * cfg.ease, limit: 45 };
  },
  step(s, io) {
    s.time += MINI_DT;
    s.x += clamp(io.x - s.x, -420 * MINI_DT, 420 * MINI_DT);
    for (const b of s.branches) b.shake = Math.max(0, b.shake - MINI_DT);
    for (const f of s.falls) {
      f.v += 95 * MINI_DT;
      const was = f.y;
      f.y += f.v * MINI_DT;
      if (was < BASKET_Y && f.y >= BASKET_Y && Math.abs(f.x - s.x) <= s.wide) { if (f.kind === "fruit") s.got++; else s.bad++; f.y = 999; }
    }
    s.falls = s.falls.filter((f) => f.y < 400);
  },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a") return;
    const b = s.branches.reduce((a, q) => (Math.abs(q.x - s.x) < Math.abs(a.x - s.x) ? q : a));
    const load = b.shake > 0 ? undefined : b.loads.shift();
    if (!load) return;
    b.shake = 0.6;
    load.forEach((kind, k) => s.falls.push({ x: b.x + (k - 1.5) * 23, y: b.y + 20 - k * 26 * (k % 2 ? 1 : 1.6), v: 40, kind, spin: k }));
  },
  done: (s) => s.time > s.limit || (!s.falls.length && s.branches.every((b) => !b.loads.length)),
  score: (s) => 100 * clamp((s.got / s.total) * 1.15 - s.bad * 0.05, 0, 1),
  bot(s, t, io) {
    if (io.held.has("a")) return [["up", "a"]];
    const low = s.falls.filter((f) => f.kind === "fruit" && f.y < BASKET_Y).sort((a, b) => b.y - a.y)[0];
    if (low) {
      // Aside of anything bad about to land with it.
      const bad = s.falls.find((f) => f.kind !== "fruit" && f.y > BASKET_Y - 90 && f.y < BASKET_Y && Math.abs(f.x - low.x) < s.wide * 1.9);
      return [["move", bad ? low.x + (low.x > bad.x ? 1 : -1) * Math.max(0, s.wide + 4 - Math.abs(low.x - bad.x)) : low.x, BASKET_Y]];
    }
    const b = s.branches.find((q) => q.loads.length);
    return b ? [["move", b.x, BASKET_Y], ...(Math.abs(s.x - b.x) < 6 && t % 3 === 0 ? [["down", "a"] as ["down", "a"]] : [])] : [];
  },
};
