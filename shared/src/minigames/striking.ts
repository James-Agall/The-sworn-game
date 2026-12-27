// Q7b.28 Striking: line the die up over the blank, then strike once.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { makeNeedle, needleQuality, stepNeedle, tap, type Needle } from "./parts.js";

export const BLANK = { x: 320, y: 215, r: 62 };
export interface Striking { die: { x: number; y: number }; sway: number[]; time: number; set?: number; blow: Needle; struck?: number; tol: number }
export const game: MiniGame<Striking> = {
  id: "striking", item: "Q7b.28", label: "Striking coins", tiles: [TileType.Mint], skill: "trading", seconds: 20, pays: "grade",
  help: ["Line up: move the heavy die over the blank with the mouse. It swings, so wait for it, then click (or Space).", "Strike once: press while the hammer's mark is in the green.", "A clean strike makes Good coins (x1.25 gold) or Fine ones (x1.5)."],
  init: (rng, cfg) => ({ die: { x: rng.pick([190, 450]), y: 120 }, sway: [rng.range(0, 6), rng.range(0, 6)], time: 0, blow: makeNeedle(rng, 1.15, 0.13 * cfg.ease), tol: 26 * cfg.ease }),
  step(s, io) {
    s.time += MINI_DT;
    if (s.set !== undefined) return stepNeedle(s.blow);
    // The die hangs from the press: it trails the hand and swings.
    const x = io.x + 20 * Math.sin(s.time * 2.6 + s.sway[0]), y = io.y + 13 * Math.sin(s.time * 3.4 + s.sway[1]);
    s.die.x += (x - s.die.x) * 0.16;
    s.die.y += (y - s.die.y) * 0.16;
  },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a") return;
    if (s.set === undefined) { if (s.time > 0.6) s.set = clamp(1.12 - Math.hypot(s.die.x - BLANK.x, s.die.y - BLANK.y) / s.tol, 0, 1); }
    else if (s.struck === undefined) s.struck = Math.min(1, needleQuality(s.blow) * 1.08);
  },
  done: (s) => s.struck !== undefined,
  score: (s) => 100 * (0.5 * (s.set ?? 0) + 0.5 * (s.struck ?? 0)),
  bot(s, _t, io) {
    if (s.set === undefined) return [["move", BLANK.x, BLANK.y], ...tap(io, s.time > 1.5 && Math.hypot(s.die.x - BLANK.x, s.die.y - BLANK.y) < 4)];
    return tap(io, s.struck === undefined && Math.abs(s.blow.pos - (s.blow.from + s.blow.to) / 2) < 0.025);
  },
};
