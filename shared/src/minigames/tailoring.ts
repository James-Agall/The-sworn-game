// Q7b.26 Tailoring: lay the pattern pieces on the cloth like a puzzle, then sew the seam in time.
import { TileType } from "../protocol.js";
import { MINI_DT, type MiniGame } from "./engine.js";
import { makeRhythm, pressRhythm, rhythmCue, rhythmDone, rhythmScore, stepRhythm, tap, type Rhythm } from "./parts.js";

export const CLOTH = { x: 40, y: 60, cell: 32, cols: 9, rows: 7 };
export interface Piece { w: number; h: number; home: { x: number; y: number }; col?: number; row?: number; sol: { col: number; row: number; w: number; h: number } }
export interface Tailoring { pieces: Piece[]; held?: number; grab: { x: number; y: number }; time: number; laid: boolean; seam: Rhythm; limit: number }
const cells = CLOTH.cols * CLOTH.rows;
export const pieceAt = (s: Tailoring, p: Piece, i: number, io: { x: number; y: number }) =>
  s.held === i ? { x: io.x - s.grab.x, y: io.y - s.grab.y } : p.col !== undefined ? { x: CLOTH.x + p.col * CLOTH.cell, y: CLOTH.y + p.row! * CLOTH.cell } : p.home;
// The cloth used well, 0-1.
export const used = (s: Tailoring) => s.pieces.reduce((a, p) => a + (p.col === undefined ? 0 : p.w * p.h), 0) / cells;
const fits = (s: Tailoring, i: number, col: number, row: number) => {
  const p = s.pieces[i];
  return col >= 0 && row >= 0 && col + p.w <= CLOTH.cols && row + p.h <= CLOTH.rows &&
    s.pieces.every((q, j) => j === i || q.col === undefined || col >= q.col + q.w || q.col >= col + p.w || row >= q.row! + q.h || q.row! >= row + p.h);
};
export const game: MiniGame<Tailoring> = {
  id: "tailoring", item: "Q7b.26", label: "Tailoring", tiles: [TileType.TailorShop], skill: "building", seconds: 80, pays: "grade",
  help: ["Lay the pieces: drag them onto the cloth so they all fit. Press 1 to turn the piece you hold.", "Every bare square is waste. A cloth cut to the last square makes extra garments.", "Press 2 when you have laid what you can.", "Sew: press Space (or click) as each stitch meets the line. Fine clothes keep warmer and sell for more."],
  init(rng, cfg) {
    // The cloth cut into rectangles: there is always a way to lay them all.
    let rects = [{ col: 0, row: 0, w: CLOTH.cols, h: CLOTH.rows }];
    while (rects.length < 8) {
      rects.sort((a, b) => b.w * b.h - a.w * a.h);
      const r = rects.shift()!, wide = r.w >= r.h, n = wide ? r.w : r.h, k = rng.int(Math.max(1, Math.floor(n * 0.35)), Math.max(1, Math.ceil(n * 0.6)));
      rects.push(wide ? { ...r, w: k } : { ...r, h: k }, wide ? { ...r, col: r.col + k, w: r.w - k } : { ...r, row: r.row + k, h: r.h - k });
    }
    rects = rng.shuffle(rects);
    return {
      pieces: rects.map((sol, i) => { const t = rng() < 0.4; const w = t ? sol.h : sol.w, h = t ? sol.w : sol.h;
        // The basket on the right; nothing hangs over the edge.
        return { w, h, sol, home: { x: Math.min(345 + (i % 3) * 95, 632 - w * CLOTH.cell), y: Math.min(50 + Math.floor(i / 3) * 105, 372 - h * CLOTH.cell) } }; }),
      grab: { x: 0, y: 0 }, time: 0, laid: false, seam: makeRhythm(rng, 22, 0.7, 0.19 * cfg.ease), limit: 55 * cfg.ease,
    };
  },
  step(s) {
    s.time += MINI_DT;
    if (s.laid) stepRhythm(s.seam);
    else if (s.pieces.every((p) => p.col !== undefined) || s.time > s.limit) { s.laid = true; s.held = undefined; }
  },
  input(s, i) {
    if (s.laid) { if (i.e === "down" && i.k === "a") pressRhythm(s.seam); return; }
    if (i.e === "down" && i.k === "2") { s.laid = true; s.held = undefined; return; }
    if (i.e === "down" && i.k === "1" && s.held !== undefined) {
      const p = s.pieces[s.held];
      [p.w, p.h] = [p.h, p.w];
      s.grab = { x: s.grab.y, y: s.grab.x };
    }
    if (i.e === "move" || i.k !== "a") return;
    if (i.e === "down") {
      const at = s.pieces.map((p, j) => ({ j, p, q: pieceAt(s, p, j, i) })).reverse().find(({ p, q }) => i.x >= q.x && i.y >= q.y && i.x <= q.x + p.w * CLOTH.cell && i.y <= q.y + p.h * CLOTH.cell);
      if (!at) return;
      s.held = at.j;
      s.grab = { x: i.x - at.q.x, y: i.y - at.q.y };
      at.p.col = at.p.row = undefined;
    } else if (s.held !== undefined) {
      const p = s.pieces[s.held], col = Math.round((i.x - s.grab.x - CLOTH.x) / CLOTH.cell), row = Math.round((i.y - s.grab.y - CLOTH.y) / CLOTH.cell);
      if (fits(s, s.held, col, row)) { p.col = col; p.row = row; }
      s.held = undefined;
    }
  },
  done: (s) => s.laid && rhythmDone(s.seam),
  score: (s) => 100 * (0.5 * used(s) + 0.5 * rhythmScore(s.seam)),
  bot(s, t, io) {
    if (s.laid) return tap(io, rhythmCue(s.seam) !== undefined);
    if (t % 10) return [];
    if (s.held !== undefined) {
      const p = s.pieces[s.held];
      if (p.w !== p.sol.w) return io.held.has("1") ? [["up", "1"]] : [["up", "1"], ["down", "1"]];
      return [["up", "1"], ["up", "a", CLOTH.x + p.sol.col * CLOTH.cell + s.grab.x, CLOTH.y + p.sol.row * CLOTH.cell + s.grab.y]];
    }
    // The topmost of the pile: nothing covers it.
    const p = s.pieces.filter((q) => q.col === undefined).pop();
    return p ? [["down", "a", p.home.x + 6, p.home.y + 6]] : [];
  },
};
