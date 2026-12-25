// Q7b.28 Striking: the drawing.
import { BLANK, type Striking } from "@colony/shared/minigames/striking";
import { box, disc, drawNeedle, fit, GOLD, ground, INK, note, sprite, station, text, type View } from "./draw";

export const view: View<Striking> = (g, s) => {
  ground(g, "bench");
  sprite(g, station("coinPress"), 555, 170, 170);
  const { x, y, r } = BLANK, off = Math.hypot(s.die.x - x, s.die.y - y);
  const block = fit(g, "striking/anvil_block", x - 235, y - 48, 470, 330);
  if (!block) box(g, x - 95, y - 10, 190, 110, "#6b6a6c", INK, 10, 3);
  const centred = Math.hypot(s.die.x - x, s.die.y - y) < s.tol * 0.6;
  const coin = fit(g, `striking/coin${s.struck === undefined ? 0 : s.struck > 0.5 && centred ? 1 : 2}`, x - r, y - r, r * 2, r * 2);
  if (!coin) disc(g, x, y, r, "#e3b548", INK, 3), disc(g, x, y, r - 9, "#f0c95e", "#a87a1c");
  if (s.set === undefined) {
    note(g, "Bring the die over the blank, then click");
    disc(g, x, y, 5, INK);
    disc(g, s.die.x, s.die.y, r, "#5b5a5e99", off < s.tol * 0.4 ? "#c9f28a" : INK, 4);
    disc(g, s.die.x, s.die.y, 5, "#fff1cf", INK);
    fit(g, "striking/die", s.die.x + r + 6, s.die.y - 96, 54, 88, { alpha: 0.9 });
    return;
  }
  note(g, s.struck === undefined ? "Strike once, in the green" : s.struck > 0.7 ? "A clean strike" : "A weak strike");
  if (coin) { if (s.struck === undefined) fit(g, "striking/die", s.die.x - 42, s.die.y - 152, 84, 138); }
  else disc(g, s.die.x, s.die.y - (s.struck === undefined ? 46 : 0), r, "#5b5a5edd", INK, 4), text(g, "S", s.die.x, s.die.y - (s.struck === undefined ? 46 : 0), 44, GOLD, "center", true);
  drawNeedle(g, s.blow, 120, 335, 400);
};
