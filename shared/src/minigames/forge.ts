// Q7b.22 Forge: heat the bar to the right colour, strike the glowing marks on the beat, three heats; then quench on time.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { makeMarks, marksCue, marksDone, marksScore, stepMarks, strikeMarks, tap, type Marks } from "./parts.js";

export const HEATS = 3;
// The colour (1 = white hot) to quench at.
export const QUENCH = 0.4;
export interface Forge { phase: "heat" | "strike" | "quench"; n: number; v: number; want: number; half: number; heats: number[]; marks: Marks; blows: number[]; cool: number; quench?: number; next: () => { want: number; marks: Marks } }
export const game: MiniGame<Forge> = {
  id: "forge", item: "Q7b.22", label: "Forging", tiles: [TileType.Blacksmith], skill: "smithing", seconds: 60, pays: "grade",
  help: ["Heat: hold Space (or the button) and let go when the bar's colour is in the green band.", "Strike: click each glowing mark as its ring closes. Three heats in all.", "Quench: press as the falling colour meets the line.", "Weapons and armour: Poor is flawed, Good is sound, Fine comes out a tier better."],
  init(rng, cfg) {
    const next = () => {
      let at = 0.9;
      return { want: rng.range(0.66, 0.84), marks: makeMarks(Array.from({ length: 6 }, () => ({ x: rng.range(205, 435), y: rng.range(188, 216), at: (at += rng.pick([0.62, 0.62, 0.95])) })), 0.3 * cfg.ease, 30) };
    };
    return { phase: "heat", n: 0, v: 0.1, half: 0.06 * cfg.ease, heats: [], blows: [], cool: 1, next, ...next() };
  },
  step(s, io) {
    if (s.phase === "heat") s.v = clamp(s.v + (io.held.has("a") ? 0.3 : -0.06) * MINI_DT, 0.05, 1);
    else if (s.phase === "strike") {
      stepMarks(s.marks);
      s.v = Math.max(0.2, s.v - 0.06 * MINI_DT);
      if (!marksDone(s.marks)) return;
      s.blows.push(marksScore(s.marks));
      s.n++;
      if (s.n >= HEATS) { s.phase = "quench"; s.cool = 1; } else Object.assign(s, s.next(), { phase: "heat" });
    } else if (s.quench === undefined) {
      s.cool -= 0.33 * MINI_DT;
      if (s.cool <= 0.02) s.quench = 0;
    }
  },
  input(s, i) {
    if (i.e === "move" || i.k !== "a") return;
    if (s.phase === "heat" && i.e === "up" && s.v > 0.3) {
      s.heats.push(clamp(1.2 - Math.abs(s.v - s.want) / (s.half * 1.7), 0, 1));
      s.phase = "strike";
    } else if (s.phase === "strike" && i.e === "down") strikeMarks(s.marks, i.x, i.y);
    else if (s.phase === "quench" && i.e === "down" && s.quench === undefined) s.quench = clamp(1.15 - Math.abs(s.cool - QUENCH) / (s.half * 2.2), 0, 1);
  },
  done: (s) => s.quench !== undefined,
  score: (s) => 100 * ((0.3 * s.heats.reduce((a, b) => a + b, 0) + 0.5 * Math.min(HEATS, s.blows.reduce((a, b) => a + b, 0) * 1.05)) / HEATS + 0.2 * (s.quench ?? 0)),
  bot(s, _t, io) {
    if (s.phase === "heat") return io.held.has("a") ? (s.v >= s.want - 0.005 ? [["up", "a"]] : []) : [["down", "a"]];
    if (s.phase === "quench") return tap(io, Math.abs(s.cool - QUENCH) < 0.008);
    const m = marksCue(s.marks);
    return tap(io, !!m, "a", m?.x, m?.y);
  },
};
