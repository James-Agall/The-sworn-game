// Q7b.35 Bell ringing: ring the changes. The tower calls a sequence, you ring it back, and it grows by one.
import { TileType } from "../protocol.js";
import { MINI_DT, type MiniGame } from "./engine.js";

export const BELLS = 4, FIRST = 3, LAST = 9;
export const bellX = (i: number) => 140 + i * 120;
export interface Ringing { order: number[]; n: number; phase: "call" | "ring"; clock: number; at: number; lives: number; best: number; rung: { bell: number; time: number; ok: boolean } | undefined; time: number; beat: number }
export const calling = (s: Ringing) => { const k = Math.floor(s.clock / s.beat); return s.phase === "call" && k >= 0 && k < s.n && s.clock - k * s.beat < s.beat * 0.72 ? s.order[k] : undefined; };
export const game: MiniGame<Ringing> = {
  id: "bells", item: "Q7b.35", label: "Ringing the changes", tiles: [TileType.ChurchPost], skill: "speech", seconds: 100, pays: "other",
  help: ["Listen: the bells swing in an order.", "Ring them back in the same order: keys 1 to 4, or click the bells.", "Each round the change is one bell longer, and a little quicker. Two slips are forgiven.", "Good ringing cheers the whole town, most of all on a holy day or at a festival."],
  init: (rng, cfg) => {
    const order: number[] = [];
    while (order.length < LAST) { const b = rng.int(0, BELLS - 1); if (order.length < 2 || order[order.length - 1] !== b || order[order.length - 2] !== b) order.push(b); }
    return { order, n: FIRST, phase: "call", clock: -0.8, at: 0, lives: 2, best: 0, rung: undefined, time: 0, beat: 0.62 * cfg.ease };
  },
  step(s) {
    s.time += MINI_DT;
    s.clock += MINI_DT;
    if (s.phase === "call" && s.clock >= s.n * s.beat) { s.phase = "ring"; s.at = 0; s.clock = 0; }
    // Too long a silence is a slip.
    else if (s.phase === "ring" && s.clock > 4) slip(s);
  },
  input(s, i) {
    if (i.e !== "down" || s.phase !== "ring" || s.lives < 0) return;
    const b = i.k === "a" ? [0, 1, 2, 3].find((k) => Math.abs(bellX(k) - i.x) < 55) ?? -1 : ["1", "2", "3", "4"].indexOf(i.k);
    if (b < 0) return;
    const ok = s.order[s.at] === b;
    s.rung = { bell: b, time: s.time, ok };
    if (!ok) return slip(s);
    s.clock = 0;
    if (++s.at < s.n) return;
    s.best = s.n;
    s.n++;
    s.beat *= 0.96;
    s.phase = "call";
    s.clock = -0.7;
  },
  done: (s) => s.lives < 0 || s.best >= LAST,
  score: (s) => (100 * Math.max(0, s.best - FIRST + 1)) / (LAST - FIRST + 1) - (2 - Math.max(0, s.lives)) * 2,
  bot(s, t, io) {
    for (const k of ["1", "2", "3", "4"] as const) if (io.held.has(k)) return [["up", k]];
    return s.phase === "ring" && t % 6 === 0 ? [["down", (["1", "2", "3", "4"] as const)[s.order[s.at]]]] : [];
  },
};
function slip(s: Ringing) { s.lives--; s.phase = "call"; s.clock = -0.9; s.at = 0; }
