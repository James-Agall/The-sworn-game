// Q7b.31 Siege engines: the drawing.
import { ARM, GROUND, PEGS, SHOTS, type Siege } from "@colony/shared/minigames/siege";
import { art, box, CREAM, disc, drawNeedle, fit, ground, INK, line, meter, note, poly, sprite, text, tool, windFlag, type View } from "./draw";

export const view: View<Siege> = (g, s, _io, t) => {
  if (s.fit) {
    ground(g, "wood");
    const n = s.done.length;
    note(g, `Joint ${Math.min(PEGS, n + 1)} of ${PEGS}: drive it home in the green`);
    sprite(g, "/sprites/catapultLoad0.png", 320, 165, 190, 0, 0.35 + (0.65 * n) / PEGS);
    for (let i = 0; i < PEGS; i++) {
      const x = 145 + i * 50, y = 275, q = s.done[i], up = q === undefined ? 18 : (1 - q) * 14;
      const joint = fit(g, `siege/joint${q !== undefined && q > 0.5 ? 1 : 0}`, x - 22, y - 4, 44, 36);
      if (!joint) box(g, x - 18, y, 36, 24, "#a67c4b", INK, 3);
      if (!joint || !fit(g, "siege/peg", x - 6, y - up - 8, 12, 32)) box(g, x - 5, y - up, 10, 22, q === undefined ? "#e0c088" : q > 0.5 ? "#8fb04a" : "#b8603c", INK, 2);
      if (i === n) tool(g, "hammer", x + 8, y - 40 - 6 * Math.abs(Math.sin(t * 4)), 0.5);
    }
    if (s.pegs[n]) drawNeedle(g, s.pegs[n], 120, 330, 400);
    return;
  }
  if (!ground(g, "sky")) box(g, 0, GROUND, 640, 80, "#7f8f4f", undefined, 0);
  note(g, s.fly ? "Away!" : `Stone ${Math.min(SHOTS, s.shots.length + 1)} of ${SHOTS}: hold to wind, let go to loose`);
  const { x, w } = s.target;
  (s.shots.some((q) => q > 0.5) && fit(g, "siege/wall_breached", x - 32, GROUND - 52, 64, 56)) || sprite(g, "/sprites/stoneWall.png", x, GROUND - 24, 60) || box(g, x - 30, GROUND - 52, 60, 52, "#8f8a80", INK, 3, 3);
  line(g, [{ x: x - w, y: GROUND + 8 }, { x: x + w, y: GROUND + 8 }], "#d0402c", 4);
  s.lands.forEach((q, i) => { art(g, "siege/boulder", q, GROUND + 2, 20) || disc(g, q, GROUND + 4, 7, "#4b3a28", INK); text(g, `${i + 1}`, q, GROUND + 22, 13, CREAM); });
  for (let i = 0; i < s.trail.length; i += 3) disc(g, s.trail[i].x, s.trail[i].y, 2, "#39291d88");
  if (s.fly && !art(g, "siege/boulder", s.fly.x, s.fly.y, 26, t * 5)) disc(g, s.fly.x, s.fly.y, 9, "#77736b", INK, 3);
  sprite(g, s.fly ? "/sprites/catapultFire2.png" : `/sprites/catapultLoad${Math.min(2, Math.floor(s.power * 3))}.png`, ARM.x - 12, ARM.y - 28, 84);
  if (!s.fly) {
    const a = s.angle, l = 60 + s.power * 90, ex = ARM.x + Math.cos(a) * l, ey = ARM.y - 40 - Math.sin(a) * l;
    line(g, [{ x: ARM.x, y: ARM.y - 40 }, { x: ex, y: ey }], "#fff1cf", 4, [8, 6]);
    disc(g, ex, ey, 6, "#fff1cf", INK);
  }
  const dir = Math.sign(s.wind) || 1, len = 10 + Math.abs(s.wind) * 1.3;
  if (!windFlag(g, 320, 134, 84, Math.min(1, Math.abs(s.wind) / 40), dir)) line(g, [{ x: 320, y: 130 }, { x: 320, y: 60 }], "#6e5436", 5), poly(g, [{ x: 320, y: 60 }, { x: 320 + dir * len, y: 72 + 3 * Math.sin(t * 8) }, { x: 320, y: 82 }], "#b8402c", INK);
  text(g, `Wind ${Math.abs(Math.round(s.wind))}`, 320, 145, 14, INK, "center", true);
  meter(g, 20, 356, 180, s.power, "Wound", s.power > 0.85 ? "#d0702c" : undefined);
  text(g, `${s.shots.filter((q) => q > 0).length} on the mark`, 560, 358, 16, CREAM, "center", true);
};
