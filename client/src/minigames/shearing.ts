// Q7b.9 Shearing: the drawing.
import type { Shearing } from "@colony/shared/minigames/shearing";
import { BAD, INK, disc, drawTrace, ground, icon, meter, note, poly, sprite, type View } from "./draw";

export const view: View<Shearing> = (g, s, io) => {
  ground(g, "wood");
  note(g, s.tr.off ? "Steady! You nick her" : "Follow the edge of the fleece");
  // Head and legs behind, the fleece over them.
  for (const x of [235, 275, 370, 410]) poly(g, [{ x: x - 7, y: 270 }, { x: x + 7, y: 270 }, { x: x + 5, y: 345 }, { x: x - 5, y: 345 }], "#4b3d35", INK);
  disc(g, 500, 165, 36, "#4b3d35", INK, 3);
  disc(g, 512, 156, 5, "#fff8e8", INK);
  poly(g, [{ x: 478, y: 138 }, { x: 452, y: 128 }, { x: 474, y: 156 }], "#4b3d35", INK);
  poly(g, s.tr.pts, "#efe6d2", "#c9bb9c", 3);
  s.tr.pts.forEach((p, i) => { if (i % 6 === 0) disc(g, 320 + (p.x - 320) * 0.72, 200 + (p.y - 200) * 0.72, 17, "#fbf5e6", "#dccfb4", 1.5); });
  for (let i = 0; i < 9; i++) disc(g, 320 + Math.cos(i * 0.7) * 60, 200 + Math.sin(i * 0.7) * 36, 18, "#fbf5e6", "#dccfb4", 1.5);
  drawTrace(g, s.tr);
  for (let i = 0; i < s.nicks; i++) disc(g, 40 + i * 20, 60, 6, BAD, INK);
  sprite(g, icon("item_shears"), io.x + 16, io.y - 16, 44);
  meter(g, 440, 350, 170, 1 - s.time / s.limit, "Her patience", "#d9a020");
};
