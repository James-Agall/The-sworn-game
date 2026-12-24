// Q7b.8 Milking: left hand, right hand, in time. Rushing upsets the cow.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { makeRhythm, pressRhythm, rhythmCue, rhythmDone, rhythmScore, stepRhythm, type Rhythm } from "./parts.js";

export interface Milking { r: Rhythm; mood: number; milk: number; lastPress: number }
export const game: MiniGame<Milking> = {
  id: "milking", item: "Q7b.8", label: "Milking", tiles: [TileType.LivestockBarn], skill: "farming", seconds: 35, pays: "yield",
  help: ["Press Left (A) and Right (D) by turns, each as its beat meets the line.", "Don't rush: hands off the beat upset the cow, and an upset cow holds back her milk.", "Good milking gives more milk, and the cow is happier for it."],
  init(rng, cfg) {
    const r = makeRhythm(rng, 34, 0.72, 0.2 * cfg.ease);
    r.beats.forEach((b, i) => (b.lane = i % 2));
    return { r, mood: 1, milk: 0, lastPress: -9 };
  },
  step(s) { stepRhythm(s.r); s.mood = Math.min(1, s.mood + MINI_DT * 0.02); },
  input(s, i) {
    if (i.e !== "down" || (i.k !== "l" && i.k !== "r")) return;
    const q = pressRhythm(s.r, i.k === "l" ? 0 : 1);
    if (!q) s.mood = Math.max(0, s.mood - (s.r.time - s.lastPress < 0.3 ? 0.14 : 0.08));
    s.milk += (q * s.mood) / s.r.beats.length;
    s.lastPress = s.r.time;
  },
  done: (s) => rhythmDone(s.r),
  score: (s) => 100 * clamp(rhythmScore(s.r) * (0.4 + 0.6 * s.mood), 0, 1),
  bot(s, _t, io) {
    for (const k of ["l", "r"] as const) if (io.held.has(k)) return [["up", k]];
    const c = rhythmCue(s.r);
    return c === undefined ? [] : [["down", c ? "r" : "l"]];
  },
};
