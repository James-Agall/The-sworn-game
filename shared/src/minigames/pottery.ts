// Q7b.23 Shaping, at the Kiln: centre the clay on the wheel, then pull its walls to the outline.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame, type MiniIo } from "./engine.js";
import { makeOutline, shapeScore, workShape, worstBand, type Shape } from "./parts.js";

export const WHEEL = { x: 320, foot: 300, rim: 100 };
export const CENTRE_SECONDS = 9;
export interface Pottery { time: number; clay: { x: number; y: number }; ph: number[]; on: number; tol: number; shape: Shape; done: boolean }
const N = 9, PULL_SECONDS = 13;
export const bandY = (i: number, n = N) => WHEEL.foot + ((WHEEL.rim - WHEEL.foot) * i) / (n - 1);
export const game: MiniGame<Pottery> = {
  id: "pottery", item: "Q7b.23", label: "Throwing pots", tiles: [TileType.Kiln], skill: "pottery", seconds: 40, pays: "grade",
  help: ["Centre: keep your hands (the mouse) on the wandering clay until it runs true.", "Pull: hold the button at a height and the wall there moves out or in to the mouse.", "Match the dashed outline. Press 1 when you are happy with it.", "The closer the walls, the better the pots, bricks and tableware."],
  init: (rng, cfg) => ({
    time: 0, clay: { x: WHEEL.x, y: 230 }, ph: [rng.range(0, 6), rng.range(0, 6)], on: 0, tol: 30 * cfg.ease, done: false,
    shape: { r: Array(N).fill(70), want: makeOutline(rng, N, 28, 125), min: 20, max: 135 },
  }),
  step(s, io) {
    s.time += MINI_DT;
    if (s.time < CENTRE_SECONDS) {
      const k = 1 - 0.75 * (s.on / CENTRE_SECONDS);
      s.clay.x = WHEEL.x + k * 95 * Math.sin(s.time * 1.5 + s.ph[0]);
      s.clay.y = 230 + k * 42 * Math.sin(s.time * 2.1 + s.ph[1]);
      if (Math.hypot(io.x - s.clay.x, io.y - s.clay.y) < s.tol) s.on += MINI_DT;
      return;
    }
    if (io.held.has("a")) workShape(s.shape, io.y, WHEEL.foot, WHEEL.rim, clamp(Math.abs(io.x - WHEEL.x), s.shape.min, s.shape.max), 60);
    if (s.time > CENTRE_SECONDS + PULL_SECONDS) s.done = true;
  },
  input(s, i) { if (i.e === "down" && i.k === "1" && s.time > CENTRE_SECONDS + 4) s.done = true; },
  done: (s) => s.done,
  score: (s) => 100 * (0.25 * clamp(s.on / (CENTRE_SECONDS * 0.85), 0, 1) + 0.75 * (s.time > CENTRE_SECONDS ? shapeScore(s.shape, 11) : 0)),
  bot: (s, t, io) => (s.time < CENTRE_SECONDS ? [["move", s.clay.x, s.clay.y]] : shapeBot(s.shape, WHEEL.x, bandY, t, io, "1")),
};
// The tests' hands: work the band that is furthest off.
export function shapeBot(s: Shape, x: number, yOf: (i: number, n?: number) => number, t: number, io: MiniIo, finish: "1"): (["move", number, number] | ["down" | "up", "a" | "1"])[] {
  if (t % 5) return [];
  const i = worstBand(s, 2);
  if (i < 0) return [["down", finish]];
  return [["move", x + s.want[i], yOf(i)], ...(io.held.has("a") ? [] : [["down", "a"] as ["down", "a"]])];
}
