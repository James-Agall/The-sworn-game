// Q7b.17 Mining: strike the weak spots by their cracks, follow the vein, prop the roof before it gives. Deeper down a
// blow may break into a nest.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export const FACE = { x: 60, y: 70, cell: 52, cols: 10, rows: 5 };
export interface Cell { hard: number; ore: boolean; open: boolean; nest: boolean }
export interface Mining { cells: Cell[]; layer: number; strikes: number; ore: number; vein: number; roof: number; props: number; time: number; nest: boolean; caved: boolean; hit?: { i: number; time: number }; ease: number }
export const sample = { layer: 2 };
const at = (c: number, r: number) => r * FACE.cols + c;
const beside = (i: number) => { const c = i % FACE.cols, r = Math.floor(i / FACE.cols); return [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]].filter(([x, y]) => x >= 0 && y >= 0 && x < FACE.cols && y < FACE.rows).map(([x, y]) => at(x, y)); };
// The bottom row is open to you; from there a block can be reached beside any opened one.
export const reachable = (s: Mining, i: number) => !s.cells[i].open && (i >= at(0, FACE.rows - 1) || beside(i).some((j) => s.cells[j].open));
// What shows on a block: glitter if there is ore in it and it lies beside an opened one; scratching if a nest does.
export const glitter = (s: Mining, i: number) => s.cells[i].ore && (reachable(s, i) || s.cells[i].open);
export const scratching = (s: Mining, i: number) => s.cells[i].nest && !s.cells[i].open && beside(i).some((j) => s.cells[j].open);
export const game: MiniGame<Mining> = {
  id: "mining", item: "Q7b.17", label: "Working the vein", tiles: [TileType.IronMinePost], skill: "mining", seconds: 60, pays: "yield",
  help: ["Click a block to strike it. The more cracks, the fewer blows it needs. You have a set number of blows.", "Glitter shows ore: follow the vein from block to block.", "Every opened block weakens the roof. Press 1 to set a timber prop before it gives.", "On the second level and below, scratching behind a block means a nest: break in and there will be a fight."],
  init(rng, cfg) {
    const layer = cfg.data?.layer ?? 1, cells: Cell[] = Array.from({ length: FACE.cols * FACE.rows }, () => ({ hard: rng.pick([1, 2, 3, 3, 4]), ore: false, open: false, nest: false }));
    // One vein wanders up from the bottom row.
    let c = rng.int(2, FACE.cols - 3), r = FACE.rows - 1, n = 0;
    while (n < 13) {
      if (!cells[at(c, r)].ore) { cells[at(c, r)].ore = true; n++; }
      const k = rng(), dc = k < 0.38 ? -1 : k < 0.76 ? 1 : 0;
      if (dc) c = clamp(c + dc, 0, FACE.cols - 1); else r = clamp(r + (rng() < 0.7 ? -1 : 1), 0, FACE.rows - 1);
    }
    if (layer >= 2) { const free = cells.map((q, i) => i).filter((i) => !cells[i].ore && i < at(0, FACE.rows - 1) && beside(i).some((j) => cells[j].ore)); if (free.length) cells[rng.pick(free)].nest = true; }
    return { cells, layer, strikes: Math.round(38 * (0.8 + 0.2 * cfg.ease)), ore: 0, vein: 13, roof: 1, props: 3, time: 0, nest: false, caved: false, ease: cfg.ease };
  },
  step(s) {
    s.time += MINI_DT;
    s.roof -= (0.012 / s.ease) * MINI_DT;
    if (s.roof <= 0) s.caved = true;
  },
  input(s, i) {
    if (i.e !== "down") return;
    if (i.k === "1") { if (s.props > 0 && s.roof < 0.9) { s.props--; s.roof = Math.min(1, s.roof + 0.5); } return; }
    if (i.k !== "a") return;
    const c = Math.floor((i.x - FACE.x) / FACE.cell), r = Math.floor((i.y - FACE.y) / FACE.cell);
    if (c < 0 || r < 0 || c >= FACE.cols || r >= FACE.rows || s.strikes <= 0) return;
    const j = at(c, r), q = s.cells[j];
    if (!reachable(s, j)) return;
    s.strikes--;
    q.hard--;
    s.hit = { i: j, time: s.time };
    if (q.hard > 0) return;
    q.open = true;
    s.roof -= 0.105 / s.ease;
    if (q.ore) s.ore++;
    if (q.nest) s.nest = true;
  },
  done: (s) => s.caved || s.nest || s.strikes <= 0 || s.ore >= s.vein || s.time > 60,
  score: (s) => 100 * clamp((s.ore / s.vein) * 1.05 - (s.caved ? 0.35 : 0), 0, 1),
  bot(s, t, io) {
    if (io.held.has("a")) return [["up", "a"]];
    if (io.held.has("1")) return [["up", "1"]];
    if (t % 9) return [];
    if (s.roof < 0.4 && s.props > 0) return [["down", "1"]];
    const go = s.cells.map((_, i) => i).filter((i) => reachable(s, i) && !s.cells[i].nest), ore = go.filter((i) => s.cells[i].ore).sort((a, b) => s.cells[a].hard - s.cells[b].hard);
    const j = ore[0] ?? go.sort((a, b) => s.cells[a].hard - s.cells[b].hard)[0];
    return j === undefined ? [] : [["down", "a", FACE.x + ((j % FACE.cols) + 0.5) * FACE.cell, FACE.y + (Math.floor(j / FACE.cols) + 0.5) * FACE.cell]];
  },
};
