// Q7b.27 Gem cutting: turn the stone until its light flares, then cut the facet there.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame, type MiniIo } from "./engine.js";

export const GEM = { x: 320, y: 195 };
export const FACETS = 9;
export interface Gems { facets: number[]; q: number[]; turn: number; spin: number; time: number; left: number; per: number; width: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const wheelAngle = (io: Pick<MiniIo, "x" | "y">) => Math.atan2(io.y - GEM.y, io.x - GEM.x);
// Where the next facet lies now (the stone turns in its clamp), and how it catches the light at angle a (0-1).
export const facetAt = (s: Gems) => wrap(s.facets[s.q.length] + s.turn);
export const sparkle = (s: Gems, a: number) => (s.q.length >= FACETS ? 0 : clamp(1.04 - (Math.abs(wrap(a - facetAt(s))) / s.width) ** 2 * 0.5, 0, 1));
export const game: MiniGame<Gems> = {
  id: "gems", item: "Q7b.27", label: "Gem cutting", tiles: [TileType.LuxuryWorkshop], skill: "building", seconds: 55, pays: "grade",
  help: ["Move the cutting wheel round the stone with the mouse and watch it glitter.", "Each facet has one true angle: the stone flares brightest there. Click (or Space) to cut.", "The stone turns slowly in its clamp, and each facet has only a few seconds.", "The more the gem sparkles, the more its buyers pay."],
  init: (rng, cfg) => ({ facets: Array.from({ length: FACETS }, () => rng.range(-Math.PI, Math.PI)), q: [], turn: 0, spin: rng.pick([-1, 1]) * rng.range(0.22, 0.34), time: 0, left: 6 * cfg.ease, per: 6 * cfg.ease, width: 0.17 * cfg.ease }),
  step(s) {
    s.time += MINI_DT;
    s.turn += s.spin * MINI_DT;
    s.left -= MINI_DT;
    if (s.left <= 0 && s.q.length < FACETS) { s.q.push(0); s.left = s.per; }
  },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a" || s.q.length >= FACETS) return;
    s.q.push(sparkle(s, wheelAngle(i)));
    s.left = s.per;
  },
  done: (s) => s.q.length >= FACETS,
  score: (s) => (100 * s.q.reduce((a, b) => a + b, 0)) / FACETS,
  bot(s, t, io) {
    const a = facetAt(s), x = GEM.x + Math.cos(a) * 130, y = GEM.y + Math.sin(a) * 130;
    return [["move", x, y], ...tap(io, t % 60 === 50, x, y)];
  },
};
const tap = (io: MiniIo, now: boolean, x: number, y: number): (["up", "a"] | ["down", "a", number, number])[] => (io.held.has("a") ? [["up", "a"]] : now ? [["down", "a", x, y]] : []);
