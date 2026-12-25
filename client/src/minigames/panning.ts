// Q7b.19 Panning: the drawing.
import { PAN, PANS, type Panning } from "@colony/shared/minigames/panning";
import { art, BAD, box, CREAM, disc, fit, GOOD, ground, INK, meter, note, text, type View } from "./draw";

export const view: View<Panning> = (g, s, _io, t) => {
  ground(g, "water");
  note(g, s.speed > s.hi ? "Too fast: the gold washes out!" : s.speed < s.lo ? "Swirl faster" : "Good: the sand is coming off");
  const { x, y, r } = PAN, slosh = Math.min(16, s.speed * 2);
  disc(g, x + 5, y + 8, r + 6, "#00000033");
  if (!fit(g, "panning/pan", x - r - 8, y - r - 8, r * 2 + 16, r * 2 + 16)) disc(g, x, y, r + 6, "#6b6a6c", INK, 4), disc(g, x, y, r - 6, "#4c4b4e");
  const cx = x + Math.cos(s.angle) * slosh, cy = y + Math.sin(s.angle) * slosh;
  const heap = (r - 16) * (0.55 + 0.45 * s.sand);
  fit(g, "panning/sand", cx - heap, cy - heap * 0.86, heap * 2, heap * 1.72, { alpha: 0.25 + 0.75 * s.sand }) || disc(g, cx, cy, heap, `rgba(196,164,110,${0.25 + 0.7 * s.sand})`);
  for (let i = 0; i < Math.round(26 * s.gold); i++) { const a = i * 2.4 + s.angle * 0.35, d = 12 + ((i * 29) % 58); art(g, `panning/gold_flake${i % 3}`, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 11) || disc(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.6, i % 3 ? "#f4c84a" : "#ffe9a0"); }
  if (s.speed > s.hi) for (let i = 0; i < 6; i++) { const k = (t * 2 + i / 6) % 1, a = s.angle + i * 0.3; disc(g, x + Math.cos(a) * (r + k * 50), y + Math.sin(a) * (r + k * 50), 3, `rgba(244,200,74,${1 - k})`); }
  // The speed, with the good band.
  const top = 9, bx = 70, by = 90, tall = 220, yy = (v: number) => by + tall * (1 - Math.min(1, v / top));
  box(g, bx, by, 26, tall, "#fff4d8dd", INK);
  g.fillStyle = "#7aa24a";
  g.fillRect(bx + 2, yy(s.hi), 22, yy(s.lo) - yy(s.hi));
  g.fillStyle = BAD;
  g.fillRect(bx - 6, yy(s.speed) - 2, 38, 4);
  text(g, "Speed", bx + 13, by + tall + 16, 13, CREAM, "center", true);
  meter(g, 480, 120, 130, s.sand, "Sand left", "#c4a46e");
  meter(g, 480, 170, 130, s.gold, "Gold kept", "#e0ae2c");
  meter(g, 480, 220, 130, s.left / 17, "Time", GOOD);
  text(g, `Pan ${Math.min(PANS, s.pan + 1)} of ${PANS}`, 545, 270, 16, CREAM, "center", true);
};
