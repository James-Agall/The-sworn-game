// Q7b.23 Shaping, at the Glassworks: blow the hot glass out to the outline and keep the pipe turning.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { makeOutline, shapeScore, workShape, type Shape } from "./parts.js";

export const PIPE = { x: 320, top: 105, end: 325 };
const N = 8;
export interface Glass { time: number; shape: Shape; sag: number; bad: number; lastX: number; turn: number; done: boolean; hot: number }
export const glassY = (i: number, n = N) => PIPE.end + ((PIPE.top - PIPE.end) * i) / (n - 1);
export const game: MiniGame<Glass> = {
  id: "glass", item: "Q7b.23", label: "Blowing glass", tiles: [TileType.Glassworks], skill: "pottery", seconds: 45, pays: "grade",
  help: ["Hold the button (or Space) to blow. The glass swells where the mouse is, high or low.", "Glass can't be blown smaller again: stop at the dashed outline.", "Keep the pipe turning: move the mouse from side to side, or the glass sags.", "Press 1 when it fits. Better glass, bottles and panes come of a close fit."],
  init: (rng) => ({ time: 0, shape: { r: Array(N).fill(24), want: makeOutline(rng, N, 40, 125), min: 20, max: 140 }, sag: 0, bad: 0, lastX: 320, turn: 0, done: false, hot: 1 }),
  step(s, io) {
    s.time += MINI_DT;
    const moved = Math.min(24, Math.abs(io.x - s.lastX));
    s.lastX = io.x;
    s.turn += moved * 0.02;
    s.sag = clamp(s.sag + 0.32 * MINI_DT - moved * 0.004, 0, 1);
    if (s.sag > 0.5) s.bad += MINI_DT;
    if (io.held.has("a")) workShape(s.shape, io.y, PIPE.end, PIPE.top, s.shape.max, 42);
    if (s.time > 42) s.done = true;
  },
  input(s, i) { if (i.e === "down" && i.k === "1" && s.time > 6) s.done = true; },
  done: (s) => s.done,
  score: (s) => 100 * clamp(shapeScore(s.shape, 3.4) - 0.5 * clamp(s.bad / 12, 0, 1), 0, 1),
  bot(s, t, io) {
    // Works up from the end; the breath spreads, so it stops a little short of the line.
    const i = s.shape.want.findIndex((w, k) => s.shape.r[k] < w - 2.5);
    const x = 320 + 60 * Math.sin(t * 0.25);
    if (i < 0) return [["down", "1"]];
    return [["move", x, glassY(i)], ...(io.held.has("a") ? [] : [["down", "a"] as ["down", "a"]])];
  },
};
