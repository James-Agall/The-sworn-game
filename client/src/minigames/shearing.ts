// Q7b.9 Shearing: the drawing.
import type { Shearing } from "@colony/shared/minigames/shearing";
import { BAD, disc, drawTrace, fit, ground, icon, INK, meter, note, poly, sprite, type View } from "./draw";

export const view: View<Shearing> = (g, s, io) => {
  ground(g, "wood");
  note(g, s.tr.off ? "Steady! You nick her" : "Follow the edge of the fleece");
  // Head and legs behind, the fleece over them.
  const sheep = fit(g, "shearing/sheep_side", 60, 68, 470, 268), left = 1 - s.tr.at / s.tr.pts.length;
  if (sheep) {
    // The fleece comes away behind the shears, the middle of it last.
    const tuft = (i: number, x: number, y: number) => fit(g, `shearing/fleece_patch${i % 3}`, x - 42, y - 30, 84, 60, { flip: i % 2 > 0 });
    s.tr.pts.forEach((p, i) => { if (i % 5 === 0 && i >= s.tr.at) tuft(i / 5, 320 + (p.x - 320) * 0.82, 200 + (p.y - 200) * 0.8); });
    for (let i = 0; i < Math.ceil(14 * left); i++) tuft(i, 320 + Math.cos(i * 0.9) * (i % 2 ? 92 : 45), 200 + Math.sin(i * 0.9) * (i % 2 ? 52 : 24));
  } else {
  for (const x of [235, 275, 370, 410]) poly(g, [{ x: x - 7, y: 270 }, { x: x + 7, y: 270 }, { x: x + 5, y: 345 }, { x: x - 5, y: 345 }], "#4b3d35", INK);
  disc(g, 500, 165, 36, "#4b3d35", INK, 3);
  disc(g, 512, 156, 5, "#fff8e8", INK);
  poly(g, [{ x: 478, y: 138 }, { x: 452, y: 128 }, { x: 474, y: 156 }], "#4b3d35", INK);
  poly(g, s.tr.pts, "#efe6d2", "#c9bb9c", 3);
  s.tr.pts.forEach((p, i) => { if (i % 6 === 0) disc(g, 320 + (p.x - 320) * 0.72, 200 + (p.y - 200) * 0.72, 17, "#fbf5e6", "#dccfb4", 1.5); });
  for (let i = 0; i < 9; i++) disc(g, 320 + Math.cos(i * 0.7) * 60, 200 + Math.sin(i * 0.7) * 36, 18, "#fbf5e6", "#dccfb4", 1.5);
  }
  drawTrace(g, s.tr);
  for (let i = 0; i < s.nicks; i++) disc(g, 40 + i * 20, 60, 6, BAD, INK);
  sprite(g, icon("item_shears"), io.x + 16, io.y - 16, 44);
  meter(g, 440, 350, 170, 1 - s.time / s.limit, "Her patience", "#d9a020");
};
