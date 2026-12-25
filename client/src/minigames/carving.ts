// Q7b.25 Carving: the drawing.
import type { Carving } from "@colony/shared/minigames/carving";
import { art, BAD, CREAM, disc, fit, GOLD, GOOD, ground, INK, line, note, poly, text, tool, type View } from "./draw";

export const view: View<Carving> = (g, s, io) => {
  ground(g, "stone");
  note(g, s.from ? "Let go when the ring meets the mark" : `Strike point ${Math.min(s.pts.length, s.q.length + 1)}`);
  // The block, and the figure coming out of it.
  const k = s.q.length / s.pts.length;
  if (!fit(g, `carving/block${k < 0.3 ? 0 : k < 0.65 ? 1 : k < 1 ? 2 : 3}`, 210, 48, 220, 316)) {
  poly(g, [{ x: 200, y: 62 }, { x: 442, y: 56 }, { x: 452, y: 350 }, { x: 190, y: 354 }], "#cfc8b8", INK, 4);
  disc(g, 320, 118, 34, `rgba(245,240,226,${0.15 + 0.7 * k})`, `rgba(90,80,66,${k})`);
  poly(g, [{ x: 280, y: 158 }, { x: 360, y: 158 }, { x: 388, y: 318 }, { x: 252, y: 318 }], `rgba(245,240,226,${0.15 + 0.7 * k})`, `rgba(90,80,66,${k})`);
  }
  s.pts.forEach((p, i) => {
    if (i < s.q.length) return disc(g, p.x, p.y, 7, s.q[i] > 0.6 ? GOOD : BAD);
    const now = i === s.q.length;
    disc(g, p.x, p.y, now ? 17 : 13, now ? GOLD : "#8d8675", INK);
    text(g, String(i + 1), p.x, p.y + 1, now ? 15 : 12, now ? INK : CREAM, "center", true);
  });
  s.cracks.forEach((c, i) => art(g, `carving/crack${i % 2}`, c.x, c.y, 52, i * 0.9) || line(g, [{ x: c.x - 16, y: c.y - 12 }, { x: c.x - 3, y: c.y - 3 }, { x: c.x + 4, y: c.y + 5 }, { x: c.x + 18, y: c.y + 10 }], "#2c241c", 3));
  if (s.from) {
    const need = s.need[s.q.length] ?? 1;
    disc(g, s.from.x, s.from.y, 20 + need * 45, "#00000000", "#5f8a2f", 2 + s.tol * 45);
    disc(g, s.from.x, s.from.y, 20 + s.power * 45, "#00000000", Math.abs(s.power - need) < s.tol ? "#d8f7a4" : CREAM, 3);
  }
  if (s.last && s.time - s.last.time < 0.5) text(g, s.last.q > 0.8 ? "Clean" : s.last.q > 0.3 ? "Rough" : "Cracked", s.last.x, s.last.y - 28, 15, CREAM, "center", true);
  tool(g, "chisel", io.x, io.y, 0.2);
};
