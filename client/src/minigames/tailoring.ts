// Q7b.26 Tailoring: the drawing.
import { CLOTH, pieceAt, used, type Tailoring } from "@colony/shared/minigames/tailoring";
import { box, CREAM, drawRhythm, fit, ground, INK, line, meter, note, text, tool, type View } from "./draw";

const DYES = ["#8c4a3a", "#3f6a7a", "#6f8240", "#a87a2e", "#6a4a78", "#487a68", "#9a5a6a", "#5a6478"];
const PIECES = ["piece_body", "piece_back", "piece_sleeve_l", "piece_sleeve_r", "piece_hood", "piece_pocket", "piece_collar", "piece_belt"];
export const view: View<Tailoring> = (g, s, io) => {
  ground(g, "bench");
  const { x, y, cell, cols, rows } = CLOTH;
  if (s.laid) {
    note(g, "Sew: a stitch on each beat");
    fit(g, "tailoring/cloth", 82, 72, 476, 146, { dye: "#b0654f" }) || box(g, 90, 80, 460, 130, "#8c4a3a", INK, 10, 3);
    const n = s.seam.beats.length, sewn = s.seam.beats.filter((b) => b.hit !== undefined).length;
    line(g, [{ x: 110, y: 145 }, { x: 530, y: 145 }], "#00000044", 3, [4, 6]);
    s.seam.beats.forEach((b, i) => { if (b.hit !== undefined) line(g, [{ x: 112 + (i * 416) / n, y: 145 + (b.hit ? 0 : 9) }, { x: 112 + ((i + 0.65) * 416) / n, y: 145 - (b.hit ? 0 : 7) }], b.hit ? CREAM : "#2a1712", 5); });
    tool(g, "needle", 112 + (sewn * 416) / n, 143, 0.2);
    drawRhythm(g, s.seam, 285, ["Stitch"]);
    return;
  }
  note(g, "Lay every piece on the cloth (1: turn, 2: cut)");
  fit(g, "tailoring/cloth", x - 9, y - 9, cols * cell + 18, rows * cell + 18) || box(g, x - 6, y - 6, cols * cell + 12, rows * cell + 12, "#eadfc0", INK, 4, 3);
  for (let i = 1; i < cols; i++) line(g, [{ x: x + i * cell, y }, { x: x + i * cell, y: y + rows * cell }], "#6e543622", 1);
  for (let i = 1; i < rows; i++) line(g, [{ x, y: y + i * cell }, { x: x + cols * cell, y: y + i * cell }], "#6e543622", 1);
  const order = s.pieces.map((p, i) => ({ p, i })).sort((a, b) => Number(a.i === s.held) - Number(b.i === s.held));
  for (const { p, i } of order) {
    const at = pieceAt(s, p, i, io), w = p.w * cell, h = p.h * cell;
    // The whole box counts as cloth: its colour behind, the cut piece on it.
    const name = PIECES[i % PIECES.length];
    box(g, at.x + 1, at.y + 1, w - 2, h - 2, DYES[i % DYES.length] + (s.held === i ? "d0" : ""), INK, 5);
    if (fit(g, `tailoring/${name}`, at.x + 5, at.y + 5, Math.max(4, w - 10), Math.max(4, h - 10))) continue;
    g.strokeStyle = "#fff4d888";
    g.lineWidth = 1.5;
    g.setLineDash([5, 4]);
    g.strokeRect(at.x + 6, at.y + 6, Math.max(1, w - 12), Math.max(1, h - 12));
    g.setLineDash([]);
  }
  meter(g, 40, 345, 200, used(s), "Cloth used");
  text(g, `${Math.max(0, Math.ceil(s.limit - s.time))} s`, 290, 350, 16, CREAM, "center", true);
};
