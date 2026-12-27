// Q7b.36 The contest of strength: heave the stone up by turns of the shoulders, then hold it level. Heavier each lift.
import { MINI_DT, clamp, type BotAct, type MiniGame } from "./engine.js";
import { avg } from "./parts.js";

export const LIFTS = 3, HOLD = 3;
export interface Strength { lift: number; up: number; last: "l" | "r" | ""; tilt: number; vel: number; held: number; steady: number; tries: number; left: number; q: number[]; time: number; ease: number; ph: number }
export const weight = (s: Strength) => 1 + s.lift * 0.28;
const over = (s: Strength, q: number) => { s.q.push(q); s.lift++; s.up = 0; s.held = 0; s.steady = 0; s.tilt = s.vel = 0; s.left = 14; s.last = ""; };
export const game: MiniGame<Strength> = {
  id: "strength", item: "Q7b.36", label: "Lifting the stone", tiles: [], skill: "building", seconds: 60, pays: "other",
  help: ["Heave: press Left (A) and Right (D) by turns, fast, until the stone is overhead.", "Then hold it: it leans, so press the other way to keep it level until the crowd counts three.", "Three stones, each heavier. The steadier the hold, the better the lift counts."],
  init: (rng, cfg) => ({ lift: 0, up: 0, last: "", tilt: 0, vel: 0, held: 0, steady: 0, tries: 0, left: 14, q: [], time: 0, ease: cfg.ease, ph: rng.range(0, 6) }),
  step(s, io) {
    s.time += MINI_DT;
    s.left -= MINI_DT;
    if (s.left <= 0) return over(s, 0);
    if (s.up < 1) { s.up = Math.max(0, s.up - 0.16 * weight(s) * MINI_DT); return; }
    const hand = io.held.has("l") ? -1 : io.held.has("r") ? 1 : 0;
    s.vel += (1.5 * Math.sin(s.time * 1.9 + s.ph) * weight(s) + s.tilt * 1.4 + hand * 4.4) * MINI_DT;
    s.vel *= 0.95;
    s.tilt += s.vel * MINI_DT;
    s.held += MINI_DT;
    if (Math.abs(s.tilt) < 0.28 * s.ease) s.steady += MINI_DT;
    if (Math.abs(s.tilt) > 1) return over(s, 0.25 * (s.held / HOLD));
    if (s.held >= HOLD) over(s, clamp(0.35 + 0.7 * (s.steady / HOLD), 0, 1));
  },
  input(s, i) {
    if (i.e !== "down" || s.up >= 1 || (i.k !== "l" && i.k !== "r") || i.k === s.last) return;
    s.last = i.k;
    s.up = Math.min(1, s.up + 0.085 / weight(s));
  },
  done: (s) => s.lift >= LIFTS,
  score: (s) => (100 * (avg(s.q) * s.q.length)) / LIFTS,
  bot(s, t, io): BotAct[] {
    const turn = (want: "l" | "r" | "") => (["l", "r"] as const).flatMap((k): BotAct[] => (io.held.has(k) && k !== want ? [["up", k]] : !io.held.has(k) && k === want ? [["down", k]] : []));
    if (s.up < 1) return t % 4 ? [] : turn(io.held.has("l") ? "r" : "l");
    const lean = s.tilt + s.vel * 0.4;
    return turn(lean > 0.06 ? "l" : lean < -0.06 ? "r" : "");
  },
};
