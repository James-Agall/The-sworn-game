// Q7b.13 Felling: the drawing, seen from above.
import { TRUNK, landing, type Felling } from "@colony/shared/minigames/felling";
import { art, CREAM, disc, drawRhythm, fit, ground, icon, INK, line, note, poly, sprite, text, type View } from "./draw";

export const view: View<Felling> = (g, s, io) => {
  ground(g, "grass");
  const { x, y, len } = TRUNK, at = (a: number, r: number, off = 0) => ({ x: x + Math.cos(a) * r - Math.sin(a) * off, y: y + Math.sin(a) * r + Math.cos(a) * off });
  line(g, [at(s.path, 60), at(s.path, 420)], "#b08d5a", 44);
  for (const o of [-9, 9]) line(g, [at(s.path, 60, o), at(s.path, 420, o)], "#8a6a42", 3);
  for (const q of s.things) {
    const p = at(q.a, 104);
    if (q.kind === "hut" ? art(g, "felling/hut_top", p.x, p.y, 88) : art(g, "felling/person_top", p.x, p.y, 42)) continue;
    if (q.kind === "hut") sprite(g, "/sprites/cottage.png", p.x, p.y, 76);
    else sprite(g, "/sprites/lumberjack.png", p.x, p.y, 44);
  }
  const aim = s.notch ?? Math.atan2(io.y - y, io.x - x);
  if (s.fall !== undefined) {
    const k = Math.min(1, s.time / 0.7), a = s.fall, l = landing(s);
    note(g, l === "path" ? "Right on the cart path!" : l === "clear" ? "Down, in the clear" : "Look out!");
    // Drawn lying to the right, its foot on the stump, and turned to where it fell.
    const long = (len + 42) * (0.35 + 0.65 * k), mid = at(a, long / 2 + 4);
    if (!fit(g, "felling/fallen_tree", mid.x - long / 2, mid.y - 36, long, 72, { angle: a })) line(g, [at(a, 8), at(a, 8 + len * k)], "#6b4c2e", 20), Array.from({ length: 7 }, (_, i) => { const p = at(a, 60 + (len - 50) * k * (0.4 + i * 0.1), i % 2 ? 16 : -16); disc(g, p.x, p.y, 24, i % 2 ? "#4f7a34" : "#62903f"); });
  } else {
    if (s.notch === undefined) {
      note(g, "Where should it fall? Click to cut the notch");
      line(g, [at(aim, 30), at(aim, len + 20)], "#fff1cf", 4, [9, 7]);
      poly(g, [at(aim, len + 38), at(aim, len + 16, 11), at(aim, len + 16, -11)], "#fff1cf", INK);
    }
    if (!art(g, "felling/crown_top", x, y, 116, 0, 0.72)) for (let i = 0; i < 9; i++) disc(g, x + Math.cos(i * 0.7) * 26, y + Math.sin(i * 0.7) * 26, 22, i % 2 ? "#4f7a3499" : "#62903f99");
  }
  if (!art(g, "felling/trunk_top", x, y, 42)) disc(g, x, y, 17, "#c79a5e", "#6b4c2e", 5), disc(g, x, y, 8, "#00000000", "#a67c4b");
  if (s.notch !== undefined) poly(g, [at(aim, 20, 8), at(aim, 20, -8), at(aim, 6)], INK);
  // The wind.
  text(g, s.wind > 0 ? "Wind: swings it clockwise" : "Wind: swings it the other way", 110, 60, 13, CREAM);
  if (s.notch !== undefined && s.fall === undefined) {
    note(g, "Chop on the beat");
    const l = s.chop.last, hit = l && s.chop.time - l.time < 0.15;
    sprite(g, icon("tool_axe"), x + 40 - (hit ? 16 : 0), y - 30, 56, hit ? -0.7 : 0.1);
    drawRhythm(g, s.chop, 335, ["Chop"]);
  }
};
