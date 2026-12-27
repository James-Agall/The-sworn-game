// Q7b.30 Archery Range: the drawing.
import { size, type Archery } from "@colony/shared/minigames/archery";
import { art, box, CREAM, disc, fit, ground, INK, line, meter, note, poly, text, windFlag, type View } from "./draw";

export const view: View<Archery> = (g, s, _io, t) => {
  if (!ground(g, "sky")) box(g, 0, 215, 640, 165, "#7f9c4f", undefined, 0);
  const n = Math.min(s.shots.length, s.butts.length - 1), last = s.shots[s.shots.length - 1], fresh = last && s.time - last.time < 0.9;
  const k = fresh ? last.butt : n, b = s.butts[k], r = size(b);
  note(g, fresh ? (last.q > 0.9 ? "In the gold!" : last.q > 0 ? "On the butt" : "Wide") : `Butt ${n + 1} of ${s.butts.length}: ${Math.round(b.dist)} paces`);
  const butt = fit(g, "archery/target", b.x - r, b.y - r, r * 2, r * 2.54);
  if (!butt) {
  line(g, [{ x: b.x - r * 0.6, y: b.y + r * 0.7 }, { x: b.x - r * 0.9, y: b.y + r * 1.5 }], "#6e5436", 7);
  line(g, [{ x: b.x + r * 0.6, y: b.y + r * 0.7 }, { x: b.x + r * 0.9, y: b.y + r * 1.5 }], "#6e5436", 7);
  ["#e8d8a8", "#3b3b46", "#4a78b8", "#c8402c", "#f0c030"].forEach((c, i) => disc(g, b.x, b.y, r * (1 - i * 0.2), c, i ? undefined : INK, 3));
  }
  for (const q of s.shots) if (q.butt === k) {
    const f = Math.min(1, (s.time - q.time) / 0.25), x = 320 + (q.x - 320) * f, y = 390 + (q.y - 390) * f;
    if (fit(g, "archery/arrow", x - 5, y, 10, 22 + 60 * (1 - f))) continue;
    line(g, [{ x, y }, { x: x + 3, y: y + 12 + 26 * (1 - f) }], "#4b3018", 4);
    poly(g, [{ x: x - 3, y: y + 10 }, { x: x + 9, y: y + 10 }, { x: x + 3, y: y + 18 }], "#fff4d8", INK, 1);
  }
  // The flag: longer and stiffer the harder it blows.
  const w = b.wind, len = 14 + Math.abs(w) * 17, dir = Math.sign(w) || 1;
  if (!windFlag(g, 560, 200, 112, Math.min(1, Math.abs(w) / 2.4), dir)) line(g, [{ x: 560, y: 200 }, { x: 560, y: 90 }], "#6e5436", 5), poly(g, [{ x: 560, y: 92 }, { x: 560 + dir * len, y: 100 + 3 * Math.sin(t * 8) + (30 - Math.abs(w) * 9) }, { x: 560, y: 114 }], "#b8402c", INK);
  text(g, `Wind ${Math.abs(w).toFixed(1)} ${w < 0 ? "left" : "right"}`, 560, 74, 14, INK, "center", true);
  if (!fresh) {
    const { x, y } = s.aim, ready = s.draw >= 1;
    disc(g, x, y, 13, "#00000000", ready ? "#fff1cf" : "#fff1cf88", 2.5);
    line(g, [{ x: x - 20, y }, { x: x - 6, y }], CREAM, 2.5);
    line(g, [{ x: x + 6, y }, { x: x + 20, y }], CREAM, 2.5);
    line(g, [{ x, y: y - 20 }, { x, y: y - 6 }], CREAM, 2.5);
    line(g, [{ x, y: y + 6 }, { x, y: y + 20 }], CREAM, 2.5);
  }
  const pull = Math.min(1, s.draw) * 34;
  // Painted from the side: it leans toward the butt, the arms coming up from below the picture.
  const right = b.x > 320;
  if (!art(g, `archery/bow${fresh || s.draw < 0.08 ? 0 : s.draw < 0.8 ? 1 : 2}`, right ? 300 : 340, 336, 190, right ? -Math.PI / 4 : Math.PI / 4, 1, right)) {
  line(g, [{ x: 262, y: 352 }, { x: 282, y: 330 }, { x: 320, y: 322 }, { x: 358, y: 330 }, { x: 378, y: 352 }], "#7a4e2a", 8);
  line(g, [{ x: 262, y: 352 }, { x: 320, y: 352 + pull * 0.8 }, { x: 378, y: 352 }], CREAM, 2);
  if (!fresh) line(g, [{ x: 320, y: 352 + pull * 0.8 }, { x: 320, y: 306 + pull * 0.8 }], "#4b3018", 4);
  }
  meter(g, 20, 354, 150, Math.min(1, s.draw), s.draw > 2.6 ? "Arm shaking!" : "Draw", s.draw > 2.6 ? "#a02a1c" : undefined);
};
