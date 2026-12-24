// Q7b.7 Harvest and sowing: walk the ripe field swinging the scythe, then walk the bare rows scattering seed. The server
// sends the field's real tiles, and cuts and sows them by the round (server/src/minigames/harvest.ts).
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";
import { avg } from "./parts.js";

// Field tiles in columns and rows from the field's corner; ripe: standing corn, else bare tilled soil to sow.
export interface FieldData { tiles: { x: number; y: number; ripe: boolean }[] }
export const sample: FieldData = { tiles: Array.from({ length: 24 }, (_, i) => ({ x: i % 6, y: Math.floor(i / 6), ripe: true })) };
// Corn stands, and seed falls, on a grid of STAND x STAND spots in each tile.
export const STAND = 4;
export interface Harvest {
  tiles: FieldData["tiles"]; size: number; ox: number; oy: number; x: number; y: number; phase: "cut" | "sow"; time: number;
  cut: boolean[]; seed: number[]; swing: number; face: number; reach: number; cutTime: number; par: number; swings: number; limit: number;
}
export const SWING = 0.34;
const SPEED = 175, SEED_NEED = 0.5;
export const spot = (s: Harvest, i: number, k: number) => {
  const t = s.tiles[i], c = s.size / STAND;
  return { x: s.ox + t.x * s.size + ((k % STAND) + 0.5) * c, y: s.oy + t.y * s.size + (Math.floor(k / STAND) + 0.5) * c };
};
const N = STAND * STAND;
export const tileCut = (s: Harvest, i: number) => { let n = 0; for (let k = 0; k < N; k++) if (s.cut[i * N + k]) n++; return n / N; };
// How evenly tile i is sown: 0 bare .. 1 no gaps.
export const tileSown = (s: Harvest, i: number) => { let n = 0; for (let k = 0; k < N; k++) n += Math.min(1, s.seed[i * N + k] / SEED_NEED); return n / N; };
const bare = (s: Harvest, i: number) => !s.tiles[i].ripe || tileCut(s, i) >= 0.5;
export const game: MiniGame<Harvest> = {
  id: "harvest", item: "Q7b.7", label: "Harvest and sowing", tiles: [TileType.BarnPost], skill: "farming", seconds: 70, pays: "other",
  help: ["Your reaper walks towards the mouse. Hold the button to swing: every stalk the scythe sweeps falls at once.", "Leave no stalk standing and be quick: a clean cut gives bonus grain.", "Then hold the button to scatter seed as you walk the bare rows. Press 1 to go on, and to finish.", "Even sowing gives a better next crop; gaps come up as thin patches."],
  init(_rng, cfg) {
    const d = (cfg.data as FieldData) ?? sample, w = Math.max(...d.tiles.map((t) => t.x)) + 1, h = Math.max(...d.tiles.map((t) => t.y)) + 1;
    const size = Math.min(72, Math.floor(Math.min(600 / w, 310 / h))), n = d.tiles.length, ripe = d.tiles.filter((t) => t.ripe).length;
    return {
      tiles: d.tiles, size, ox: 320 - (w * size) / 2, oy: 205 - (h * size) / 2, x: 320, y: 360, phase: ripe ? "cut" : "sow", time: 0,
      cut: Array(n * N).fill(false), seed: Array(n * N).fill(0), swing: 0, face: -Math.PI / 2, reach: clamp(size * 0.95, 30, 60) * (0.85 + 0.15 * cfg.ease), cutTime: 0,
      par: (3 + (ripe * size * size) / 11000) * cfg.ease, swings: 0, limit: 34 * cfg.ease,
    };
  },
  step(s, io) {
    s.time += MINI_DT;
    const dx = io.x - s.x, dy = io.y - s.y, d = Math.hypot(dx, dy), v = SPEED * MINI_DT;
    if (d > 3) { s.face = Math.atan2(dy, dx); s.x += (dx / d) * Math.min(d, v); s.y += (dy / d) * Math.min(d, v); }
    if (s.phase === "cut") {
      s.cutTime += MINI_DT;
      s.swing = Math.max(0, s.swing - MINI_DT);
      if (io.held.has("a") && s.swing <= 0) {
        s.swing = SWING;
        s.swings++;
        // The blade sweeps a wide arc in front.
        s.tiles.forEach((t, i) => {
          if (!t.ripe) return;
          for (let k = 0; k < N; k++) {
            const p = spot(s, i, k), r = Math.hypot(p.x - s.x, p.y - s.y);
            if (r <= s.reach && (r < 14 || Math.cos(Math.atan2(p.y - s.y, p.x - s.x) - s.face) > -0.2)) s.cut[i * N + k] = true;
          }
        });
      }
      if (s.time > s.limit || s.tiles.every((t, i) => !t.ripe || tileCut(s, i) === 1)) { s.phase = "sow"; s.time = 0; }
    } else if (io.held.has("a")) {
      s.tiles.forEach((_, i) => {
        if (!bare(s, i)) return;
        for (let k = 0; k < N; k++) { const p = spot(s, i, k), r = Math.hypot(p.x - s.x, p.y - s.y); if (r < s.reach * 0.75) s.seed[i * N + k] += MINI_DT * 2.6 * (1 - r / (s.reach * 0.95)); }
      });
    }
  },
  input(s, i) { if (i.e === "down" && i.k === "1" && s.time > 2) { if (s.phase === "cut") { s.phase = "sow"; s.time = 0; } else s.time = 1e4; } },
  done: (s) => s.phase === "sow" && (s.time > s.limit || s.tiles.every((_, i) => !bare(s, i) || tileSown(s, i) >= 1)),
  score(s) {
    const ripe = s.tiles.map((_, i) => i).filter((i) => s.tiles[i].ripe), sown = avg(s.tiles.map((_, i) => (bare(s, i) ? tileSown(s, i) : 0)));
    return 100 * (ripe.length ? 0.55 * cleanCut(s) + 0.45 * sown : sown);
  },
  bot(s, t, io) {
    if (t % 3) return [];
    // To the nearest spot still to do, a little past it.
    let best: { x: number; y: number } | undefined, bd = Infinity;
    s.tiles.forEach((q, i) => {
      if (s.phase === "cut" ? !q.ripe : !bare(s, i)) return;
      for (let k = 0; k < N; k++) {
        if (s.phase === "cut" ? s.cut[i * N + k] : s.seed[i * N + k] >= SEED_NEED) continue;
        const p = spot(s, i, k), d = Math.hypot(p.x - s.x, p.y - s.y);
        if (d < bd) { bd = d; best = p; }
      }
    });
    return [...(best ? [["move", best.x, best.y] as ["move", number, number]] : []), ...(io.held.has("a") ? [] : [["down", "a"] as ["down", "a"]])];
  },
};
// The cut: no stalks missed, and quick. 0-1.
export function cleanCut(s: Harvest): number {
  const ripe = s.tiles.map((_, i) => i).filter((i) => s.tiles[i].ripe);
  if (!ripe.length) return 0;
  const clean = avg(ripe.map((i) => tileCut(s, i)));
  return clean ** 2 * clamp(1.15 - Math.max(0, s.cutTime - s.par) / (s.par * 3), 0.4, 1);
}
