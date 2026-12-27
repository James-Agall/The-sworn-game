// Q7b.15 Foraging: pick the herbs and mushrooms on the list from among look-alikes; a poisonous one spoils the basket.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

// A plant as drawn: its kind, cap or leaf colour, spots, ring. A look-alike differs from its twin in one thing.
export interface Kind { name: string; type: "mushroom" | "herb"; color: number; spots: boolean; ring: boolean; good: boolean; twin: string }
export const KINDS: Kind[] = [
  { name: "Penny bun", type: "mushroom", color: 0, spots: false, ring: false, good: true, twin: "Devil's bolete" },
  { name: "Devil's bolete", type: "mushroom", color: 1, spots: false, ring: false, good: false, twin: "Penny bun" },
  { name: "Meadow cap", type: "mushroom", color: 2, spots: false, ring: true, good: true, twin: "Death cap" },
  { name: "Death cap", type: "mushroom", color: 2, spots: true, ring: true, good: false, twin: "Meadow cap" },
  { name: "Yarrow", type: "herb", color: 3, spots: true, ring: false, good: true, twin: "Hemlock" },
  { name: "Hemlock", type: "herb", color: 3, spots: true, ring: true, good: false, twin: "Yarrow" },
  { name: "Comfrey", type: "herb", color: 4, spots: false, ring: false, good: true, twin: "Foxglove" },
  { name: "Foxglove", type: "herb", color: 5, spots: false, ring: false, good: false, twin: "Comfrey" },
];
export interface Plant { x: number; y: number; k: number; s: number; picked?: boolean }
export interface Foraging { plants: Plant[]; time: number; good: number; bad: number; total: number; reach: number; limit: number; last?: { x: number; y: number; ok: boolean; time: number } }
export const game: MiniGame<Foraging> = {
  id: "foraging", item: "Q7b.15", label: "Foraging", tiles: [TileType.ForagerHut], skill: "foraging", seconds: 45, pays: "yield",
  help: ["Pick what is on the list at the top; leave its poisonous twin beside it alone.", "Look closely: a spotted cap, a purple stem or a redder hue tells them apart.", "One poisonous pick spoils a good part of the basket.", "Herbs go to the stores, for the infirmary and the healer's tent."],
  init(rng, cfg) {
    const plants: Plant[] = [];
    for (let i = 0; i < 30; i++) {
      let x = 0, y = 0, tries = 0;
      do { x = rng.range(35, 605); y = rng.range(130, 350); } while (plants.some((p) => Math.hypot(p.x - x, p.y - y) < 46) && tries++ < 60);
      const pair = rng.int(0, 3) * 2;
      plants.push({ x, y, k: pair + (rng() < 0.42 ? 1 : 0), s: rng.range(0.85, 1.15) });
    }
    plants.sort((a, b) => a.y - b.y);
    return { plants, time: 0, good: 0, bad: 0, total: plants.filter((p) => KINDS[p.k].good).length, reach: 25, limit: 26 * cfg.ease };
  },
  step(s) { s.time += MINI_DT; },
  input(s, i) {
    if (i.e !== "down" || i.k !== "a") return;
    const p = s.plants.filter((q) => !q.picked && Math.hypot(q.x - i.x, q.y - 8 - i.y) < s.reach).sort((a, b) => Math.hypot(a.x - i.x, a.y - 8 - i.y) - Math.hypot(b.x - i.x, b.y - 8 - i.y))[0];
    if (!p) return;
    p.picked = true;
    const ok = KINDS[p.k].good;
    if (ok) s.good++; else s.bad++;
    s.last = { x: p.x, y: p.y, ok, time: s.time };
  },
  done: (s) => s.time > s.limit || s.good >= s.total,
  score: (s) => 100 * clamp(s.good / s.total - s.bad * 0.2, 0, 1),
  bot(s, t, io) {
    if (io.held.has("a")) return [["up", "a"]];
    const p = s.plants.find((q) => !q.picked && KINDS[q.k].good);
    return p && t % 14 === 0 ? [["down", "a", p.x, p.y - 8]] : [];
  },
};
