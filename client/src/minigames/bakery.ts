// Q7b.4 Bakery: the drawing.
import { MINI_W } from "@colony/shared/minigames";
import { baked, type Bakery } from "@colony/shared/minigames/bakery";
import { art, box, CREAM, disc, drawRhythm, fit, ground, icon, INK, note, sprite, text, type View } from "./draw";

// Dough -> golden -> burnt.
const crust = (v: number) => {
  const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",")})`;
  const [dough, gold, dark] = [[240, 226, 196], [205, 137, 52], [48, 30, 20]];
  return v < 1 ? mix(dough, gold, Math.max(0, v) ** 2.2) : mix(gold, dark, Math.min(1, (v - 1) * 4));
};
export const view: View<Bakery> = (g, s, io) => {
  ground(g, s.oven ? "dark" : "bench");
  if (!s.oven) {
    note(g, "Knead the dough on the beat");
    const l = s.knead.last, push = l && s.knead.time - l.time < 0.18 ? 1 : 0;
    g.save();
    g.translate(MINI_W / 2, 150);
    g.scale(1 + push * 0.16, 1 - push * 0.22);
    disc(g, 0, 6, 72, "#00000022");
    const done = s.knead.beats.filter((b) => b.hit !== undefined).length / s.knead.beats.length;
    if (!art(g, `bakery/dough${push ? 1 : done < 0.4 ? 0 : done < 0.8 ? 2 : 3}`, 0, 0, 150)) {
      disc(g, 0, 0, 70, "#ecdcb8", "#b79a66", 3);
      disc(g, -20, -18, 16, "#fff7e066");
    }
    g.restore();
    sprite(g, icon("item_flour"), 120, 150, 64);
    drawRhythm(g, s.knead, 285, ["Knead"]);
    return;
  }
  note(g, "Pull each loaf when it is golden");
  fit(g, "bakery/oven_inside", -110, 44, 860, 330) || box(g, 60, 110, MINI_W - 120, 190, "#1c120d", "#7a5a42", 26, 8);
  const glow = g.createRadialGradient(MINI_W / 2, 310, 20, MINI_W / 2, 310, 300);
  glow.addColorStop(0, "#ff8a2a88");
  glow.addColorStop(1, "#ff8a2a00");
  g.fillStyle = glow;
  g.fillRect(60, 110, MINI_W - 120, 190);
  s.loaves.forEach((l, i) => {
    text(g, String(i + 1), l.x, 330, 16, CREAM, "center", true);
    if (l.q !== undefined) return text(g, l.q > 0.8 ? "Golden" : l.q > 0.4 ? "Fair" : s.time > l.golden ? "Burnt" : "Doughy", l.x, l.y, 14, CREAM);
    const v = baked(s, l), rise = Math.min(1, v);
    if (Math.hypot(io.x - l.x, io.y - l.y) < 46) disc(g, l.x, l.y, 46, "#fff1cf33", CREAM, 2);
    // Pale, then the golden crust comes through, then the black.
    if (art(g, `bakery/loaf${v < 1 ? 0 : 1}`, l.x, l.y, 84)) { art(g, `bakery/loaf${v < 1 ? 1 : 2}`, l.x, l.y, 84, 0, v < 1 ? Math.max(0, v) ** 2.2 : Math.min(1, (v - 1) * 4)); return; }
    g.save();
    g.translate(l.x, l.y);
    g.scale(1, 0.6 + 0.25 * rise);
    disc(g, 0, 0, 34 + 6 * rise, crust(v), INK);
    g.restore();
    for (const dx of [-14, 0, 14]) box(g, l.x + dx - 2, l.y - 12, 4, 18, "#00000033", undefined, 2);
  });
};
