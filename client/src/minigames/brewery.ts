// Q7b.5 Brewery: the drawing.
import { foam, type Brewery } from "@colony/shared/minigames/brewery";
import { art, BAD, box, CREAM, disc, drawHeat, fit, flame, GOLD, GOOD, ground, icon, INK, note, poly, sprite, station, text, type View } from "./draw";

export const view: View<Brewery> = (g, s, io, t) => {
  ground(g, "stone");
  const f = foam(s), hot = s.heat.v;
  note(g, f > 0.3 ? "The foam is rising: hops when it touches the line (1)" : io.held.has("a") ? "Stoking the fire" : "Keep the heat in the green");
  drawHeat(g, s.heat, 70, 70, 240);
  // The copper, the mash and its foam.
  const vat = fit(g, "brewery/vat", 190, 122, 260, 226);
  if (!vat) poly(g, [{ x: 200, y: 110 }, { x: 440, y: 110 }, { x: 415, y: 270 }, { x: 225, y: 270 }], "#a8602f", INK, 4);
  if (!vat) poly(g, [{ x: 208, y: 150 }, { x: 432, y: 150 }, { x: 412, y: 262 }, { x: 228, y: 262 }], "#c99a4a");
  const top = 150 - f * 62;
  if (!vat || !fit(g, `brewery/foam${f < 0.35 ? 0 : f < 0.8 ? 1 : 2}`, 264, top - 14, 112, 160 - top + (f < 0.8 ? 0 : 34))) {
    box(g, 208, top, 224, 156 - top, "#f6ecd0", undefined, 10);
    for (let i = 0; i < 12; i++) disc(g, 222 + i * 18, top + 3 + 3 * Math.sin(t * 5 + i), 10, "#fff8e4");
  }
  g.fillStyle = f > 0.95 ? GOLD : BAD;
  g.fillRect(196, 86, 248, 3);
  text(g, "hops", 470, 88, 13, CREAM);
  if (!vat) for (let i = 0; i < 7; i++) disc(g, 240 + ((i * 53) % 160), 250 - ((t * 40 * (0.4 + hot) + i * 31) % 95), 3 + (i % 3), "#fff3c066");
  // The fire under it.
  if (vat) for (let i = 0; i < 4; i++) flame(g, 291 + i * 19, 344, 20 + hot * 34, t, i);
  else for (let i = 0; i < 9; i++) {
    const h = 14 + hot * 44 + 8 * Math.sin(t * 11 + i * 2), x = 232 + i * 22;
    poly(g, [{ x: x - 10, y: 322 }, { x, y: 322 - h }, { x: x + 10, y: 322 }], i % 2 ? "#e8792a" : "#f5b63c");
  }
  if (io.held.has("a")) sprite(g, icon("item_bellows"), 180, 306, 58, 0.15 * Math.sin(t * 14));
  sprite(g, station("cellarRack"), 560, 225, 150);
  art(g, "brewery/hops", 470, 116, 44);
  s.hops.forEach((h, i) => disc(g, 510 + i * 30, 345, 10, h.q === undefined ? "#fff4d855" : h.q > 0.6 ? GOOD : BAD, INK));
};
