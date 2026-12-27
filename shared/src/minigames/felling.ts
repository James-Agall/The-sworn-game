// Q7b.13 Felling: cut the notch to choose where the tree falls, then chop in time. Onto the cart path saves hauling;
// onto the hut or a woodman is a mishap.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { makeRhythm, pressRhythm, rhythmCue, rhythmDone, rhythmScore, stepRhythm, tap, type Rhythm } from "./parts.js";

export const TRUNK = { x: 320, y: 185, len: 130 };
export interface Felling { path: number; things: { a: number; kind: "hut" | "man" }[]; notch?: number; chop: Rhythm; fall?: number; time: number; drift: number; wind: number }
export const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export type Landing = "path" | "clear" | "mishap";
export const landing = (s: Felling): Landing => {
  const a = s.fall ?? s.notch ?? 0;
  return s.things.some((t) => Math.abs(turn(a, t.a)) < 0.3) ? "mishap" : Math.abs(turn(a, s.path)) < 0.24 ? "path" : "clear";
};
export const game: MiniGame<Felling> = {
  id: "felling", item: "Q7b.13", label: "Felling a great tree", tiles: [TileType.LumberjackPost], skill: "woodcutting", seconds: 40, pays: "yield",
  help: ["Aim the notch: move the mouse to where the tree should fall and click (or Space).", "Onto the cart path is best: less hauling, more wood. Keep clear of the hut and the woodman.", "Then chop on the beat. Ragged chopping lets the wind swing the tree off your line.", "A tree on somebody's head is no bonus at all."],
  init(rng, cfg) {
    const path = rng.range(-Math.PI, Math.PI), things: Felling["things"] = [];
    for (const kind of ["hut", "man", "man"] as const) { let a = 0; do a = rng.range(-Math.PI, Math.PI); while (Math.abs(turn(a, path)) < 0.62 || things.some((t) => Math.abs(turn(a, t.a)) < 0.7)); things.push({ a, kind }); }
    return { path, things, chop: makeRhythm(rng, 24, 0.8, 0.2 * cfg.ease), time: 0, drift: 0, wind: rng.pick([-1, 1]) };
  },
  step(s) {
    if (s.notch === undefined) return;
    if (!rhythmDone(s.chop)) return stepRhythm(s.chop);
    s.fall ??= s.notch + s.wind * (1 - rhythmScore(s.chop)) * 1.1;
    s.time += MINI_DT;
  },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a") return;
    if (s.notch === undefined) s.notch = Math.atan2(i.y - TRUNK.y, i.x - TRUNK.x);
    else if (!rhythmDone(s.chop)) pressRhythm(s.chop);
  },
  done: (s) => s.time > 1.6,
  score: (s) => {
    if (s.notch === undefined) return 0;
    const l = landing(s), r = rhythmScore(s.chop);
    return 100 * clamp(l === "mishap" ? 0.25 * r : 0.62 * r + (l === "path" ? 0.38 : 0.15), 0, 1);
  },
  bot: (s, _t, io) => (s.notch === undefined ? tap(io, true, "a", TRUNK.x + Math.cos(s.path) * 120, TRUNK.y + Math.sin(s.path) * 120) : tap(io, !rhythmDone(s.chop) && rhythmCue(s.chop) !== undefined)),
};
