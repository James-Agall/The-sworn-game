// Q7b.28 Striking: the drawing.
import { BLANK, type Striking } from "@colony/shared/minigames/striking";
import { GOLD, INK, box, disc, drawNeedle, ground, note, sprite, station, text, type View } from "./draw";

export const view: View<Striking> = (g, s) => {
  ground(g, "bench");
  sprite(g, station("coinPress"), 555, 170, 170);
  const { x, y, r } = BLANK, off = Math.hypot(s.die.x - x, s.die.y - y);
  box(g, x - 95, y - 10, 190, 110, "#6b6a6c", INK, 10, 3);
  disc(g, x, y, r, "#e3b548", INK, 3);
  disc(g, x, y, r - 9, "#f0c95e", "#a87a1c");
  if (s.set === undefined) {
    note(g, "Bring the die over the blank, then click");
    disc(g, x, y, 5, INK);
    disc(g, s.die.x, s.die.y, r, "#5b5a5e99", off < s.tol * 0.4 ? "#c9f28a" : INK, 4);
    disc(g, s.die.x, s.die.y, 5, "#fff1cf", INK);
    return;
  }
  note(g, s.struck === undefined ? "Strike once, in the green" : s.struck > 0.7 ? "A clean strike" : "A weak strike");
  disc(g, s.die.x, s.die.y - (s.struck === undefined ? 46 : 0), r, "#5b5a5edd", INK, 4);
  text(g, "S", s.die.x, s.die.y - (s.struck === undefined ? 46 : 0), 44, GOLD, "center", true);
  drawNeedle(g, s.blow, 120, 335, 400);
};
