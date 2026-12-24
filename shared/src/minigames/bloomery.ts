// Q7b.21 Bloomery: pump the bellows to hold the heat by the flame's colour, then hammer the slag out of the bloom.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { heatCue, makeHeat, makeMarks, marksCue, marksDone, marksScore, stepHeat, stepMarks, strikeMarks, tap, type Heat, type Marks } from "./parts.js";

export const SMELT = 30;
export interface Bloomery { heat: Heat; time: number; slag: Marks; steel: boolean; drift: number }
export const sample = { steel: true };
export const game: MiniGame<Bloomery> = {
  id: "bloomery", item: "Q7b.21", label: "Smelting", tiles: [TileType.Bloomery], skill: "smelting", seconds: 60, pays: "grade",
  help: ["Hold Space (or the button) to work the bellows. Keep the flame orange-gold: the heat in the green band.", "Steel needs a tighter band than bronze or iron.", "Then hammer the bloom: click each glowing spot of slag as its ring closes on it.", "A steady heat and a clean bloom make Good and Fine metal."],
  init(rng, cfg) {
    const steel = !!cfg.data?.steel, half = (steel ? 0.06 : 0.095) * cfg.ease, mid = steel ? 0.76 : rng.range(0.58, 0.68);
    let at = 1.5;
    return {
      heat: makeHeat(mid - half, mid + half, 0.2), time: 0, steel, drift: rng.range(0, 6),
      slag: makeMarks(Array.from({ length: 14 }, () => ({ x: 320 + rng.range(-105, 105), y: 200 + rng.range(-50, 50), at: (at += rng.range(1, 1.5)) })), 0.42 * cfg.ease, 30),
    };
  },
  step(s, io) {
    s.time += MINI_DT;
    // The draught gusts, so the bellows never settle into one beat.
    if (s.time < SMELT) stepHeat(s.heat, io.held.has("a"), 0.9, 0.6, 0.16 * Math.sin(s.time * 0.9 + s.drift));
    else stepMarks(s.slag);
  },
  input(s, i) { if (i.e === "down" && i.k === "a" && s.time >= SMELT) strikeMarks(s.slag, i.x, i.y); },
  done: (s) => s.time >= SMELT && marksDone(s.slag),
  score: (s) => 100 * (0.55 * clamp(s.heat.inBand / (SMELT * 0.78), 0, 1) + 0.45 * clamp(marksScore(s.slag) * 1.05, 0, 1)),
  bot(s, _t, io) {
    if (s.time < SMELT) return heatCue(s.heat) !== io.held.has("a") ? [[io.held.has("a") ? "up" : "down", "a"]] : [];
    const m = marksCue(s.slag);
    return tap(io, !!m, "a", m?.x, m?.y);
  },
};
