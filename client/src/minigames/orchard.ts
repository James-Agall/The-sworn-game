// Q7b.11 Orchard: the drawing.
import { BASKET_Y, type Orchard } from "@colony/shared/minigames/orchard";
import { art, box, CREAM, disc, fit, ground, INK, line, meter, note, poly, text, type View } from "./draw";

const fruit = (g: CanvasRenderingContext2D, x: number, y: number, kind: string, t: number) => {
  if (kind === "wasp" ? art(g, `orchard/wasp${Math.floor(t * 16) % 2}`, x, y, 32) : art(g, `orchard/apple${kind === "fruit" ? 0 : 1}`, x, y, 30)) return;
  if (kind === "wasp") {
    disc(g, x - 5, y - 8, 6, "#ffffff99");
    disc(g, x + 5, y - 8, 6, "#ffffff99");
    disc(g, x, y, 8, "#f0c030", INK);
    line(g, [{ x: x - 3, y: y - 7 }, { x: x - 3, y: y + 7 }], INK, 3);
    line(g, [{ x: x + 3, y: y - 7 }, { x: x + 3, y: y + 7 }], INK, 3);
    return;
  }
  disc(g, x, y, 11, kind === "fruit" ? "#cf3a2c" : "#6a5030", INK);
  if (kind === "fruit") { disc(g, x - 4, y - 4, 3, "#ffffff88"); line(g, [{ x, y: y - 10 }, { x: x + 3, y: y - 16 }], "#5a4228", 2); } else { disc(g, x + 3, y + 2, 4, "#3a2a18"); disc(g, x - 4, y - 3, 2.5, "#8f7a4a"); }
};
export const view: View<Orchard> = (g, s, _io, t) => {
  if (!ground(g, "sky")) box(g, 0, 320, 640, 60, "#6f8a45", undefined, 0);
  note(g, "Shake a branch (click), catch the good fruit");
  const wood = fit(g, "orchard/branch", -20, 34, 680, 74);
  if (!wood) line(g, [{ x: 0, y: 70 }, { x: 640, y: 62 }], "#6b4c2e", 20);
  s.branches.forEach((b) => {
    const k = b.shake > 0 ? 6 * Math.sin(t * 50) : 0;
    line(g, [{ x: b.x - 20, y: 66 }, { x: b.x + k, y: b.y }], "#6b4c2e", 9);
    if (!wood || !fit(g, "orchard/branch", b.x + k - 62, b.y - 38, 124, 74, { part: [0.55, 0, 1, 1] })) for (let i = 0; i < 7; i++) disc(g, b.x + k + Math.cos(i * 0.9) * 34, b.y + Math.sin(i * 0.9) * 19, 21, i % 2 ? "#5f8a3a" : "#74a048");
    b.loads.flat().slice(0, 8).forEach((q, i) => { if (q !== "wasp" && !art(g, `orchard/apple${q === "fruit" ? 0 : 1}`, b.x + k - 30 + (i % 4) * 20, b.y - 4 + Math.floor(i / 4) * 18, 19)) disc(g, b.x + k - 30 + (i % 4) * 20, b.y - 8 + Math.floor(i / 4) * 18, 6, q === "fruit" ? "#cf3a2c" : "#6a5030", INK, 1.5); });
  });
  for (const f of s.falls) fruit(g, f.x, f.y, f.kind, t);
  if (!fit(g, "orchard/basket", s.x - s.wide - 4, BASKET_Y - 46, s.wide * 2 + 8, 84)) {
  poly(g, [{ x: s.x - s.wide, y: BASKET_Y - 10 }, { x: s.x + s.wide, y: BASKET_Y - 10 }, { x: s.x + s.wide * 0.72, y: BASKET_Y + 26 }, { x: s.x - s.wide * 0.72, y: BASKET_Y + 26 }], "#b98a4a", INK, 3);
  for (let i = 1; i < 4; i++) line(g, [{ x: s.x - s.wide + i * 3, y: BASKET_Y - 10 + i * 9 }, { x: s.x + s.wide - i * 3, y: BASKET_Y - 10 + i * 9 }], "#7a5730", 1.5);
  }
  text(g, `${s.got} of ${s.total}${s.bad ? `, ${s.bad} bad` : ""}`, 80, 358, 16, CREAM, "center", true);
  meter(g, 480, 355, 140, 1 - s.time / s.limit, "Time", "#d9a020");
};
