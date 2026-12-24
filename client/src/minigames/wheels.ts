// Q7b.6 Dairy, turning the wheels: the drawing.
import type { Wheels } from "@colony/shared/minigames/wheels";
import { INK, box, disc, drawNeedle, ground, note, text, type View } from "./draw";

export const view: View<Wheels> = (g, s) => {
  ground(g, "wood");
  note(g, "Turn each wheel as the mark crosses the green");
  for (let i = 0; i < s.all; i++) {
    const x = 125 + (i % 4) * 130, y = 105 + Math.floor(i / 4) * 95, done = i < s.q.length, now = i === s.q.length;
    box(g, x - 55, y + 28, 110, 8, "#6e5436");
    g.save();
    g.translate(x, y);
    if (now) g.rotate((s.n.pos - 0.5) * 0.9);
    g.scale(1, 0.55);
    disc(g, 0, 14, 44, "#b98a35", INK);
    disc(g, 0, 0, 44, done ? "#f2cf73" : "#e3b656", INK);
    g.restore();
    if (done) text(g, s.q[i] > 0.7 ? "turned" : "slipped", x, y - 4, 13);
  }
  drawNeedle(g, s.n, 120, 315, 400);
};
