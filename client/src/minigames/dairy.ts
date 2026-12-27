// Q7b.6 Dairy: the drawing.
import { VAT, type Dairy } from "@colony/shared/minigames/dairy";
import { art, box, BROWN, CREAM, disc, drawTrace, fit, GOOD, ground, INK, line, note, pointer, sprite, station, text, type View } from "./draw";

export const view: View<Dairy> = (g, s, io) => {
  ground(g, "bench");
  sprite(g, station("cheeseRack"), 80, 200, 150);
  if (s.cut < s.cuts.length) {
    note(g, "Cut the curd along the line");
    box(g, VAT.x - 14, VAT.y - 14, VAT.w + 28, VAT.h + 28, "#8a6a3e", INK, 12, 3);
    box(g, VAT.x, VAT.y, VAT.w, VAT.h, "#f7efd4", "#d9c98f", 6);
    for (const c of s.cuts.slice(0, s.cut)) line(g, c.pts.slice(0, c.at), "#c9b98a", 4);
    drawTrace(g, s.cuts[s.cut]);
    art(g, "dairy/curd_vat", 565, 300, 84);
    art(g, "dairy/curd_knife", io.x, io.y + 58, 120) || pointer(g, io, 6, INK);
    pointer(g, io, 3, INK);
    return;
  }
  const p = s.press, y = 90 + p.v * 60;
  note(g, `Press the cheese: let go in the green (${p.q.length} of 3)`);
  // The wheel goes down into the tub as the screw bears on it.
  if (fit(g, "dairy/cheese_wheel_fresh", 272, 168 + p.v * 34, 96, 62)) fit(g, "dairy/cheese_press", 215, 44, 210, 276);
  else {
  box(g, 225, 60, 14, 250, BROWN, INK);
  box(g, 401, 60, 14, 250, BROWN, INK);
  box(g, 314, 40, 12, y - 40, "#7c776d", INK);
  box(g, 250, y, 140, 26, "#a67c4b", INK);
  box(g, 262, y + 26, 116, 290 - y - 26, "#f4e3a6", "#b89a4a", 8, 3);
  box(g, 215, 290, 210, 24, "#a67c4b", INK);
  }
  box(g, 480, 70, 28, 240, "#fff4d8", BROWN);
  g.fillStyle = "#7aa24a";
  g.fillRect(482, 310 - p.hi * 240, 24, (p.hi - p.lo) * 240);
  g.fillStyle = "#a02a1c";
  g.fillRect(474, 308 - p.v * 240, 40, 4);
  text(g, "Weight", 494, 330, 13, CREAM, "center", true);
  p.q.forEach((q, i) => disc(g, 545 + i * 26, 190, 10, q > 0.7 ? GOOD : "#b98d3a", INK));
};
