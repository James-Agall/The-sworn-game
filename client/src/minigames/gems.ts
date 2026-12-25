// Q7b.27 Gem cutting: the drawing.
import { FACETS, GEM, sparkle, wheelAngle, type Gems } from "@colony/shared/minigames/gems";
import { art, CREAM, disc, fit, GOOD, ground, INK, line, meter, note, poly, text, type View } from "./draw";

export const view: View<Gems> = (g, s, io, t) => {
  ground(g, "dark");
  const a = wheelAngle(io), k = sparkle(s, a), n = 14;
  note(g, k > 0.9 ? "It flares: cut!" : "Find where the stone flares");
  const at = (i: number, r: number) => ({ x: GEM.x + Math.cos((i / n) * Math.PI * 2 + s.turn) * r, y: GEM.y + Math.sin((i / n) * Math.PI * 2 + s.turn) * r });
  art(g, `gems/grinding_wheel${Math.floor(t * 8) % 2}`, 88, 225, 150);
  g.save();
  g.translate(GEM.x, GEM.y);
  g.rotate(s.turn);
  const stone = fit(g, `gems/gem${s.q.length < FACETS / 3 ? 0 : s.q.length < FACETS ? 1 : 2}`, -96, -92, 192, 184);
  g.restore();
  if (!stone) poly(g, Array.from({ length: n }, (_, i) => at(i, i % 2 ? 84 : 92)), "#2f6f8f", "#bfe6f2", 3);
  for (let i = 0; i < n; i++) {
    const lit = 0.12 + 0.5 * k * Math.max(0, Math.cos((i / n) * Math.PI * 2 + s.turn - a));
    poly(g, [{ ...GEM }, at(i, 84), at(i + 1, 84)], `rgba(214,244,255,${lit})`, stone ? "#d6f4ff22" : "#8fd0e455", 1);
  }
  s.q.forEach((q, i) => { const b = s.facets[i] + s.turn; line(g, [{ x: GEM.x + Math.cos(b) * 46, y: GEM.y + Math.sin(b) * 46 }, { x: GEM.x + Math.cos(b) * 80, y: GEM.y + Math.sin(b) * 80 }], q > 0.7 ? "#fff8d0" : "#1b3a48", 5); });
  if (k > 0.3) for (let i = 0; i < 4; i++) {
    const r = (30 + 60 * k) * (0.8 + 0.2 * Math.sin(t * 20 + i)), b = a + (i * Math.PI) / 2;
    line(g, [{ x: GEM.x + Math.cos(a) * 60, y: GEM.y + Math.sin(a) * 60 }, { x: GEM.x + Math.cos(a) * 60 + Math.cos(b) * r, y: GEM.y + Math.sin(a) * 60 + Math.sin(b) * r }], `rgba(255,255,235,${k})`, 3);
  }
  const w = { x: GEM.x + Math.cos(a) * 122, y: GEM.y + Math.sin(a) * 122 };
  disc(g, w.x, w.y, 27, "#a39a8c", INK, 3);
  for (let i = 0; i < 6; i++) disc(g, w.x + Math.cos(t * 16 + i) * 17, w.y + Math.sin(t * 16 + i) * 17, 2.5, "#6b645a");
  meter(g, 30, 345, 150, s.left / s.per, "Time for this facet", "#d9a020");
  for (let i = 0; i < FACETS; i++) disc(g, 400 + i * 24, 350, 8, i < s.q.length ? (s.q[i] > 0.7 ? GOOD : "#a02a1c") : "#fff4d844", INK);
  text(g, "Facets", 365, 350, 13, CREAM, "center", true);
};
