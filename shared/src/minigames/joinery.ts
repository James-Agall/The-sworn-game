// Q7b.24 Joinery: saw along the line, push and pull in rhythm, then set each joint home.
import { TileType } from "../protocol.js";
import type { MiniGame } from "./engine.js";
import { makeNeedle, makeRhythm, needleQuality, pressRhythm, rhythmCue, rhythmDone, rhythmScore, stepNeedle, stepRhythm, tap, type Needle, type Rhythm } from "./parts.js";

export const JOINTS = 4;
export interface Joinery { saw: Rhythm; joint: Needle; q: number[]; make: () => Needle }
export const game: MiniGame<Joinery> = {
  id: "joinery", item: "Q7b.24", label: "Joinery", tiles: [TileType.CarpentersShop], skill: "woodcutting", seconds: 45, pays: "grade",
  help: ["Saw: Right (D) to push and Left (A) to pull, each as its beat meets the line.", "Fit: press Space (or click) as the tenon lines up with the mortise, four joints.", "Better beds, tables and chairs make a home more comfortable when it is upgraded."],
  init(rng, cfg) {
    const saw = makeRhythm(rng, 30, 0.66, 0.2 * cfg.ease), make = () => makeNeedle(rng, 0.85, 0.17 * cfg.ease);
    saw.beats.forEach((b, i) => (b.lane = i % 2));
    return { saw, joint: make(), q: [], make };
  },
  step(s) { if (!rhythmDone(s.saw)) stepRhythm(s.saw); else stepNeedle(s.joint); },
  input(s, i) {
    if (i.e !== "down") return;
    if (!rhythmDone(s.saw)) { if (i.k === "r") pressRhythm(s.saw, 0); else if (i.k === "l") pressRhythm(s.saw, 1); return; }
    if (i.k !== "a" || s.q.length >= JOINTS) return;
    s.q.push(Math.min(1, needleQuality(s.joint) * 1.1));
    s.joint = s.make();
  },
  done: (s) => s.q.length >= JOINTS,
  score: (s) => 100 * (0.6 * rhythmScore(s.saw) + (0.4 * s.q.reduce((a, b) => a + b, 0)) / JOINTS),
  bot(s, _t, io) {
    const c = rhythmDone(s.saw) ? undefined : rhythmCue(s.saw);
    if (io.held.has("r") || io.held.has("l")) return [["up", io.held.has("r") ? "r" : "l"]];
    if (c !== undefined) return [["down", c ? "l" : "r"]];
    return tap(io, rhythmDone(s.saw) && Math.abs(s.joint.pos - (s.joint.from + s.joint.to) / 2) < 0.03);
  },
};
