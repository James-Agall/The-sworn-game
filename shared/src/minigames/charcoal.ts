// Q7b.20 Charcoal clamp: a turfed heap with six vents. White smoke: charring, leave it. Blue: done, seal it. A flame:
// plug it fast, or it eats the wood.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, tap } from "./parts.js";

export interface Vent { x: number; y: number; char: number; pace: number; flame: number; flames: number[]; q?: number }
export interface Clamp { vents: Vent[]; time: number; burned: number; window: number; plugged: number }
const DONE = 1;
export const smokeOf = (v: Vent) => (v.q !== undefined ? "sealed" : v.flame > 0 ? "flame" : v.char >= DONE ? "blue" : "white");
export const game: MiniGame<Clamp> = {
  id: "charcoal", item: "Q7b.20", label: "The charcoal clamp", tiles: [TileType.CharcoalBurner], skill: "charcoal", seconds: 60, pays: "yield",
  help: ["Read the smoke at each vent. Thick white: it is charring, leave it be.", "A flame: plug it fast (click it or press its number). Every moment it burns eats wood.", "Thin blue smoke: that part is done. Seal it before it burns to ash.", "A well-kept clamp gives more charcoal from the same wood."],
  init: (rng, cfg) => ({
    time: 0, burned: 0, plugged: 0, window: 3 * cfg.ease,
    vents: Array.from({ length: 6 }, (_, i) => {
      const done = rng.range(26, 50);
      return { x: 135 + i * 74, y: 205 - Math.sin(((i + 0.5) / 6) * Math.PI) * 85, char: 0, pace: 1 / done, flame: 0, flames: [rng.range(3, done * 0.3), rng.range(done * 0.35, done * 0.6), rng.range(done * 0.65, done - 3)] };
    }),
  }),
  step(s) {
    s.time += MINI_DT;
    for (const v of s.vents) {
      if (v.q !== undefined) continue;
      if (v.flames.length && s.time >= v.flames[0]) { v.flames.shift(); v.flame = MINI_DT; }
      if (v.flame > 0) {
        v.flame += MINI_DT;
        // The first moment is free; after it the wood goes fast.
        if (v.flame > 0.35 * s.window / 3) s.burned = Math.min(1, s.burned + MINI_DT * 0.12);
        if (v.flame > 7) { v.flame = 0; v.q = 0; }
      } else v.char += v.pace * MINI_DT;
      if (v.char > DONE + s.window * v.pace) v.q = 0;
    }
  },
  input(s, i) {
    if (i.e !== "down") return;
    const v = i.k === "a" ? s.vents.find((q) => Math.hypot(q.x - i.x, q.y - i.y) < 38) : s.vents[Number(i.k) - 1];
    if (!v || v.q !== undefined) return;
    if (v.flame > 0) { v.flame = 0; s.plugged++; }
    // Sealed on white: raw wood inside. On blue: the sooner the better.
    else v.q = v.char >= DONE ? clamp(1 - ((v.char - DONE) / v.pace / s.window) * 1.1 + 0.08, 0, 1) : v.char * v.char * 0.6;
  },
  done: (s) => s.vents.every((v) => v.q !== undefined),
  score: (s) => 100 * clamp(avg(s.vents.map((v) => v.q ?? 0)) * 1.03 - s.burned, 0, 1),
  bot(s, t, io) {
    const v = s.vents.find((q) => q.q === undefined && (q.flame > 0.1 || (q.flame === 0 && q.char >= DONE)));
    return tap(io, !!v && t % 4 === 0, "a", v?.x, v?.y);
  },
};
