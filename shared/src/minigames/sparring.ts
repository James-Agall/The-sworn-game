// Q7b.29 Training yard: read the sergeant. A swing is parried as it lands, a raised guard is broken, a lunge is shoved
// aside; each good answer opens a counter blow. The same bout is the festival tourney (Q7b.36).
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame, type MiniKey } from "./engine.js";
import { avg } from "./parts.js";

export type Move = "swing" | "guard" | "lunge";
export const ANSWER: Record<Move, MiniKey> = { swing: "a", guard: "r", lunge: "l" };
export interface Beat { move: Move; at: number; wind: number; feint?: boolean; q?: number; wrong?: boolean }
export interface Sparring { beats: Beat[]; time: number; window: number; counter?: { until: number; done?: boolean }; counters: number; hurt: number; last?: { text: string; time: number } }
export const current = (s: Sparring) => s.beats.find((b) => b.q === undefined);
const settle = (s: Sparring, b: Beat, q: number, text: string) => {
  b.q = q;
  s.last = { text, time: s.time };
  if (q > 0) s.counter = { until: s.time + 0.55 };
  else s.hurt++;
};
export const game: MiniGame<Sparring> = {
  id: "sparring", item: "Q7b.29", label: "Sparring", tiles: [TileType.MilitiaPost], skill: "hunting", seconds: 60, pays: "other",
  help: ["A swing (red): parry with Space (or click) as the ring closes.", "A raised guard (blue): break it with Right (D). A lunge (gold): shove it aside with Left (A).", "A good answer opens the sergeant: strike at once with Space for the counter.", "Pulled swings start slow, then stop short: wait for the ring."],
  init(rng, cfg) {
    let at = 1.6;
    const beats = Array.from({ length: 16 }, (_, i): Beat => {
      const wind = rng.range(0.7, 1.15) * (1 - i * 0.012);
      const b = { move: rng.pick(["swing", "swing", "guard", "lunge"] as Move[]), at: at + wind, wind, feint: i > 4 && rng() < 0.25 };
      at += wind + rng.range(0.95, 1.4);
      return b;
    });
    return { beats, time: 0, window: 0.2 * cfg.ease, counters: 0, hurt: 0 };
  },
  step(s) {
    s.time += MINI_DT;
    if (s.counter && s.time > s.counter.until) s.counter = undefined;
    const b = current(s);
    if (b && s.time > b.at + s.window) settle(s, b, 0, b.move === "swing" ? "Hit!" : b.move === "guard" ? "Too slow!" : "Knocked back!");
  },
  input(s, i) {
    if (i.e !== "down") return;
    if (s.counter && i.k === "a") { if (!s.counter.done) { s.counters++; s.last = { text: "Counter!", time: s.time }; } s.counter = undefined; return; }
    const b = current(s);
    if (!b || s.time < b.at - b.wind || !["a", "l", "r"].includes(i.k)) return;
    const off = Math.abs(s.time - b.at);
    if (i.k !== ANSWER[b.move]) return settle(s, b, 0, "Wrong answer!");
    settle(s, b, off <= s.window ? 1 - 0.45 * (off / s.window) : 0, off <= s.window * 0.45 ? "Perfect" : off <= s.window ? "Good" : "Too soon!");
  },
  done: (s) => !current(s) && !s.counter,
  score: (s) => 100 * clamp(0.72 * avg(s.beats.map((b) => b.q ?? 0)) + (0.3 * s.counters) / s.beats.length, 0, 1),
  bot(s, _t, io) {
    for (const k of ["a", "l", "r"] as const) if (io.held.has(k)) return [["up", k]];
    if (s.counter) return [["down", "a"]];
    const b = current(s);
    return b && Math.abs(s.time - b.at) <= MINI_DT * 0.6 ? [["down", ANSWER[b.move]]] : [];
  },
};
