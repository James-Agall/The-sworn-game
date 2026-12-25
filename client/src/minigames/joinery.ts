// Q7b.24 Joinery: the drawing.
import { JOINTS, type Joinery } from "@colony/shared/minigames/joinery";
import { box, CREAM, disc, drawNeedle, drawRhythm, fit, ground, INK, line, note, text, tool, type View } from "./draw";

export const view: View<Joinery> = (g, s) => {
  ground(g, "bench");
  const sawing = s.saw.beats.some((b) => b.hit === undefined), done = s.saw.beats.filter((b) => b.hit !== undefined).length / s.saw.beats.length;
  if (sawing) {
    note(g, "Push (Right) and pull (Left) in time");
    if (!fit(g, "joinery/plank", 110, 95, 420, 90)) box(g, 110, 95, 420, 90, "#c89a60", INK, 4, 3);
    for (let i = 0; i < 4; i++) line(g, [{ x: 115, y: 110 + i * 20 }, { x: 525, y: 114 + i * 20 }], "#8d653555", 2);
    line(g, [{ x: 320, y: 95 }, { x: 320, y: 185 }], INK, 2, [6, 6]);
    line(g, [{ x: 320, y: 95 }, { x: 320, y: 95 + 90 * done }], "#2a1c12", 5);
    const l = s.saw.last, k = l ? Math.max(0, 1 - (s.saw.time - l.time) * 4) * (l.lane ? -1 : 1) : 0;
    g.save();
    g.translate(320 + k * 55, 95 + 90 * done - 14);
    g.rotate(-0.12);
    if (!fit(g, "joinery/saw", -125, -36, 250, 64, { flip: true })) {
    box(g, -130, -12, 220, 26, "#c4c7c9", INK, 3);
    for (let i = 0; i < 22; i++) line(g, [{ x: -128 + i * 10, y: 14 }, { x: -123 + i * 10, y: 20 }, { x: -118 + i * 10, y: 14 }], INK, 1.5);
    box(g, 88, -22, 48, 44, "#7a4e2a", INK, 10);
    }
    g.restore();
    drawRhythm(g, s.saw, 260, ["Right", "Left"]);
    return;
  }
  note(g, "Set the joint as the tenon lines up");
  const off = (s.joint.pos - (s.joint.from + s.joint.to) / 2) * 95;
  if (!fit(g, "joinery/mortise", 330, 87, 210, 120)) box(g, 330, 95, 210, 120, "#b7844d", INK, 4, 3), box(g, 330, 135, 70, 40, "#3a2616", INK, 2);
  if (!fit(g, "joinery/tenon", 90, 95 + off, 238, 120)) box(g, 90, 95 + off, 180, 120, "#c89a60", INK, 4, 3), box(g, 268, 137 + off, 58, 36, "#d8ae76", INK, 2);
  tool(g, "hammer", 70, 175 + off, -0.9);
  drawNeedle(g, s.joint, 120, 290, 400);
  for (let i = 0; i < JOINTS; i++) disc(g, 272 + i * 32, 345, 10, i < s.q.length ? (s.q[i] > 0.7 ? "#7aa24a" : "#b98d3a") : "#fff4d855", INK);
  text(g, "Joints", 230, 345, 14, CREAM, "center", true);
};
