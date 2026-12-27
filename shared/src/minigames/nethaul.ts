// Q7b.16 Net hauling: haul while the swell slackens, hold while it lifts. Hauling against it strains the net until a mesh
// tears and part of the catch is gone; a net left hanging loses fish slowly.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { tap } from "./parts.js";

export const STRAIN_AT = 0.5; // hauling against a swell stronger than this strains the net
const HAUL = 0.045, TEAR = 0.12, LEAK = 0.0012, SLIP = 0.22; // (SLIP: fish shaken out of a net dragged against the swell)
export interface NetHaul { ph: number; ph2: number; pace: number; time: number; swell: number; up: number; strain: number; fish: number; tears: number; tornAt: number; ease: number }
// The swell's pull now, 0 (slack) to 1.
const pull = (s: NetHaul) => 0.5 + 0.5 * Math.sin(s.ph + s.pace * s.time + 0.9 * Math.sin(s.ph2 + s.pace * 0.37 * s.time));
export const game: MiniGame<NetHaul> = {
  id: "nethaul", item: "Q7b.16", label: "Hauling the net", tiles: [TileType.Dock], skill: "fishing", seconds: 75, pays: "yield",
  help: ["Hold the button (or Space) to haul the net up.", "Haul while the swell slackens and let go as it lifts: pulling against it strains the net.", "A strained net tears, and part of the catch swims out. Don't dawdle either: a hanging net loses fish."],
  init(rng, cfg) {
    const s: NetHaul = { ph: rng.range(0, 6.28), ph2: rng.range(0, 6.28), pace: rng.range(2.5, 3.1), time: 0, swell: 0, up: 0, strain: 0, fish: 1, tears: 0, tornAt: -9, ease: cfg.ease };
    s.swell = pull(s);
    return s;
  },
  step(s, io) {
    s.time += MINI_DT;
    s.swell = pull(s);
    const against = Math.max(0, s.swell - STRAIN_AT);
    if (io.held.has("a")) {
      s.up = Math.min(1, s.up + HAUL * (1 - 0.8 * s.swell) * MINI_DT * 1.6);
      s.strain += against > 0 ? ((0.3 + 2.6 * against) / s.ease) * MINI_DT : -0.3 * MINI_DT;
      s.fish -= (SLIP * against * MINI_DT) / s.ease;
    } else {
      s.up = Math.max(0, s.up - 0.02 * against * MINI_DT);
      s.strain -= 0.6 * MINI_DT;
    }
    s.strain = Math.max(0, s.strain);
    s.fish = Math.max(0, s.fish - LEAK * MINI_DT);
    if (s.strain < 1) return;
    Object.assign(s, { strain: 0.35, fish: Math.max(0, s.fish - TEAR), up: Math.max(0, s.up - 0.05), tears: s.tears + 1, tornAt: s.time });
  },
  input() {},
  done: (s) => s.up >= 1,
  // A net only part of the way up holds part of its catch.
  score: (s) => 100 * clamp(s.fish * (s.up >= 1 ? 1 : 0.8 * s.up), 0, 1),
  bot: (s, _t, io) => { const go = s.swell < STRAIN_AT && s.strain < 0.75; return go === io.held.has("a") ? [] : go ? tap(io, true) : [["up", "a"]]; },
};
