// Q7b.6 Dairy, the rack: flip each wheel of cheese as it tips over (a short round, once a day).
import { TileType } from "../protocol.js";
import type { MiniGame } from "./engine.js";
import { makeNeedle, needleQuality, stepNeedle, tap, type Needle } from "./parts.js";

export interface Wheels { n: Needle; left: number; q: number[]; all: number; make: () => Needle }
export const sample = { wheels: 6 };
export const game: MiniGame<Wheels> = {
  id: "wheels", item: "Q7b.6", label: "Turning the cheese wheels", tiles: [TileType.Dairy], skill: "farming", seconds: 40, pays: "other",
  help: ["Press Space (or click) while the mark is in the green to turn each wheel.", "A wheel turned well on three different days ripens a grade better.", "After six days the wheels come off the rack as they are."],
  init(rng, cfg) {
    const all = Math.max(1, Math.min(8, cfg.data?.wheels ?? 1)), make = () => makeNeedle(rng, 0.75, 0.17 * cfg.ease);
    return { n: make(), left: all, all, q: [], make };
  },
  step: (s) => stepNeedle(s.n),
  input(s, i) {
    if (i.e !== "down" || i.k !== "a" || s.left <= 0) return;
    s.q.push(needleQuality(s.n));
    s.left--;
    s.n = s.make();
  },
  done: (s) => s.left <= 0,
  score: (s) => (100 * s.q.reduce((a, b) => a + Math.min(1, b * 1.1), 0)) / s.all,
  bot: (s, _t, io) => tap(io, Math.abs(s.n.pos - (s.n.from + s.n.to) / 2) < 0.03),
};
