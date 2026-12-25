// Q7b.23 Shaping: the drawings of the wheel and of a turned shape (the glass uses it too).
import { CENTRE_SECONDS, WHEEL, bandY, type Pottery } from "@colony/shared/minigames/pottery";
import type { Shape } from "@colony/shared/minigames/parts";
import { box, disc, fit, GOOD, ground, INK, line, meter, note, pointer, poly, sprite, station, text, type G, type View } from "./draw";

export function drawShape(g: G, s: Shape, cx: number, yOf: (i: number, n?: number) => number, fill: string, shine: string, skew = 0) {
  const side = (r: number[], k: number) => r.map((v, i) => ({ x: cx + v * k + skew * i, y: yOf(i, r.length) }));
  const [l, r] = [side(s.r, -1), side(s.r, 1)];
  poly(g, [...l, ...r.slice().reverse()], fill, INK, 3);
  line(g, s.r.map((v, i) => ({ x: cx - v * 0.55 + skew * i, y: yOf(i, s.r.length) })), shine, 7);
  for (const k of [-1, 1]) line(g, side(s.want, k), "#fffbe0", 3, [9, 7]);
}
// Both hands about the clay, `apart` from its middle.
const hands = (g: G, x: number, y: number, apart: number) =>
  fit(g, "pottery/hands", x - apart - 58, y - 34, 62, 100, { part: [0, 0, 0.45, 1] }) && fit(g, "pottery/hands", x + apart - 4, y - 34, 62, 100, { part: [0.55, 0, 1, 1] });
export const view: View<Pottery> = (g, s, io, t) => {
  ground(g, "wood");
  const table = fit(g, "pottery/wheel_table", 133, 271, 480, 230);
  if (!table) {
  sprite(g, station("potteryWheel"), 575, 230, 130);
  g.fillStyle = "#5d4a38";
  g.beginPath();
  g.ellipse(WHEEL.x, WHEEL.foot + 10, 190, 26, 0, 0, Math.PI * 2);
  g.fill();
  }
  for (let i = 0; i < 4; i++) { const a = t * 9 + (i * Math.PI) / 2; line(g, [{ x: WHEEL.x + Math.cos(a) * 120, y: WHEEL.foot + 10 + Math.sin(a) * 16 }, { x: WHEEL.x + Math.cos(a) * 180, y: WHEEL.foot + 10 + Math.sin(a) * 24 }], "#ffffff33", 3); }
  if (s.time < CENTRE_SECONDS) {
    note(g, "Keep your hands on the clay until it runs true");
    const on = Math.hypot(io.x - s.clay.x, io.y - s.clay.y) < s.tol;
    disc(g, s.clay.x, s.clay.y + 14, 62, "#00000022");
    if (!fit(g, "pottery/clay0", s.clay.x - 66, s.clay.y - 48, 132, 96)) disc(g, s.clay.x, s.clay.y, 58, "#b5714a", INK, 3), disc(g, s.clay.x - 14, s.clay.y - 14, 18, "#d59a72");
    hands(g, io.x, io.y + 26, 34);
    disc(g, s.clay.x, s.clay.y, s.tol, "#00000000", on ? "#c9f28a" : "#fff1cf", 3);
    meter(g, 40, 345, 200, s.on / (CENTRE_SECONDS * 0.85), "Centred", GOOD);
    pointer(g, io, 9);
    return;
  }
  note(g, "Pull the walls to the dashed line (1: done)");
  drawShape(g, s.shape, WHEEL.x, bandY, "#b5714a", "#d59a7288");
  if (io.held.has("a")) { if (!hands(g, WHEEL.x, io.y + 22, Math.abs(io.x - WHEEL.x))) for (const k of [-1, 1]) disc(g, WHEEL.x + k * Math.abs(io.x - WHEEL.x), io.y, 12, "#e8bd93", INK); }
  else pointer(g, io);
  box(g, 24, 338, 92, 26, "#fff4d8dd", INK);
  text(g, "1  Done", 70, 351, 14);
};
