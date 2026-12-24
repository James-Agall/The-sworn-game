// Q7b.5 Brewery: hold the mash in a heat band with wood and bellows, and add the hops as the foam reaches the line.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg, heatCue, makeHeat, stepHeat, tap, type Heat } from "./parts.js";

export const HOPS = 3;
export interface Brewery { heat: Heat; time: number; rests: { until: number; mid: number }[]; half: number; hops: { at: number; q?: number }[]; window: number }
const LENGTH = 50;
// The foam climbs for four seconds up to the line (1) and falls back after it.
export const foam = (s: Brewery) => {
  const h = s.hops.find((q) => q.q === undefined);
  return h ? clamp(1 - Math.abs(h.at - s.time) / 4, 0, 1) : 0;
};
export const game: MiniGame<Brewery> = {
  id: "brewery", item: "Q7b.5", label: "Brewing", tiles: [TileType.Brewery], skill: "baking", seconds: LENGTH, pays: "grade",
  help: ["Hold Space (or the button) to stoke the fire; let go to let it die down. Keep the heat in the green band.", "The mash rests at a new heat now and then: the band moves.", "Press 1 (or Down) to add hops when the foam touches the line, three times.", "Better ale sells for more. A bad batch sours, and half of it goes down the drain."],
  init(rng, cfg) {
    const mid = rng.range(0.4, 0.5), half = 0.07 * cfg.ease;
    return {
      heat: makeHeat(mid - half, mid + half, 0.15), half, time: 0, window: 0.7 * cfg.ease,
      rests: [{ until: 17, mid }, { until: 33, mid: rng.range(0.55, 0.65) }, { until: 99, mid: rng.range(0.7, 0.78) }],
      hops: [rng.range(12, 15), rng.range(26, 30), rng.range(41, 45)].map((at) => ({ at })),
    };
  },
  step(s, io) {
    s.time += MINI_DT;
    const r = s.rests.find((q) => s.time < q.until)!;
    s.heat.lo = r.mid - s.half;
    s.heat.hi = r.mid + s.half;
    stepHeat(s.heat, io.held.has("a"));
    for (const h of s.hops) if (h.q === undefined && s.time > h.at + s.window * 2) h.q = 0;
  },
  input(s, i) {
    if (i.e !== "down" || (i.k !== "1" && i.k !== "d")) return;
    const h = s.hops.find((q) => q.q === undefined);
    if (h && s.time > h.at - 5) h.q = clamp(1.15 - Math.abs(h.at - s.time) / (s.window * 2), 0, 1);
  },
  // The mash takes a few seconds to warm at the start and at each rest: 70% of the time in the band is a perfect hold.
  score: (s) => 100 * (0.6 * clamp(s.heat.inBand / (LENGTH * 0.7), 0, 1) + 0.4 * avg(s.hops.map((h) => h.q ?? 0))),
  bot(s, _t, io) {
    const want = heatCue(s.heat), h = s.hops.find((q) => q.q === undefined);
    return [...(want !== io.held.has("a") ? [[want ? "down" : "up", "a"] as ["down" | "up", "a"]] : []), ...tap(io, !!h && Math.abs(s.time - h.at) < 0.03, "1")];
  },
};
