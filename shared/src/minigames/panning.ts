// Q7b.19 Panning: swirl the pan with the mouse; too slow washes nothing off, too fast loses the flakes.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg } from "./parts.js";

export const PAN = { x: 320, y: 205, r: 118 };
export const PANS = 3;
export interface Panning { sand: number; gold: number; pan: number; q: number[]; angle: number; speed: number; lo: number; hi: number; time: number; left: number }
const next = (s: Panning) => { s.q.push(clamp(s.gold * (1 - s.sand * 0.8), 0, 1)); s.pan++; s.sand = 1; s.gold = 1; s.left = 17; s.speed = 0; };
export const game: MiniGame<Panning> = {
  id: "panning", item: "Q7b.19", label: "Panning", tiles: [TileType.StampMill], skill: "mining", seconds: 50, pays: "yield",
  help: ["Swirl: move the mouse round and round the pan. Keep the speed in the green.", "Too slow and the sand stays; too fast and the gold goes over the rim with it.", "Press 1 to tip out a clean pan and take the next. Three pans in all.", "Careful panning finds more dust in the same ore."],
  init: (rng, cfg) => ({ sand: 1, gold: 1, pan: 0, q: [], angle: 0, speed: 0, lo: 4.6 - 0.5 * cfg.ease + rng.range(-0.3, 0.3), hi: 6.4 + 0.8 * cfg.ease, time: 0, left: 17 }),
  step(s, io) {
    s.time += MINI_DT;
    s.left -= MINI_DT;
    const dx = io.x - PAN.x, dy = io.y - PAN.y, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy) > 14 ? Math.abs(Math.atan2(Math.sin(a - s.angle), Math.cos(a - s.angle))) : 0;
    s.angle = a;
    s.speed += (d / MINI_DT - s.speed) * 0.09;
    // The last of the sand comes off slowest.
    if (s.speed >= s.lo) s.sand = Math.max(0, s.sand - MINI_DT * (s.speed > s.hi ? 0.16 : 0.115));
    if (s.speed > s.hi) s.gold = Math.max(0, s.gold - MINI_DT * 0.1 * (1 + (s.speed - s.hi) * 0.5));
    if (s.left <= 0 || s.sand <= 0) next(s);
  },
  input(s, i) { if (i.e === "down" && i.k === "1" && s.sand < 0.5) next(s); },
  done: (s) => s.q.length >= PANS,
  score: (s) => 100 * (s.q.length ? (avg(s.q) * s.q.length) / PANS : 0),
  bot: (s, t) => { const a = (t / 30) * ((s.lo + s.hi) / 2); return [["move", PAN.x + Math.cos(a) * 80, PAN.y + Math.sin(a) * 80]]; },
};
