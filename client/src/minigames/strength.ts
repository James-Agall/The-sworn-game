// Q7b.36 The contest of strength: the drawing.
import { HOLD, LIFTS, type Strength } from "@colony/shared/minigames/strength";
import { art, BAD, box, CREAM, disc, GOOD, ground, INK, line, meter, note, sprite, text, type View } from "./draw";

export const view: View<Strength> = (g, s, io, t) => {
  ground(g, "grass");
  sprite(g, "/sprites/festival/bunting.png", 110, 80, 60);
  sprite(g, "/sprites/festival/bunting.png", 530, 80, 60);
  const up = s.up >= 1;
  note(g, up ? "Hold it level!" : "Heave: Left, Right, Left, Right");
  const y = 285 - 150 * s.up, a = up ? s.tilt * 0.6 : 0.05 * Math.sin(t * 12) * s.up;
  // The posts it is measured against, and the line to clear.
  for (const x of [200, 440]) line(g, [{ x, y: 320 }, { x, y: 110 }], "#6e5436", 9);
  line(g, [{ x: 200, y: 165 }, { x: 440, y: 165 }], up ? "#c9f28a" : "#fff1cf88", 3, [8, 6]);
  art(g, `strength/lifter${up ? 3 : s.up < 0.2 ? 0 : s.up < 0.55 ? 1 : 2}`, 320, 326 - 87, 174);
  sprite(g, "/sprites/festival/strength_stone.png", 320 + (up ? s.tilt * 34 : 0), y, 80 + s.lift * 14, a) || disc(g, 320, y, 40, "#8f8a80", INK, 4);
  if (up) {
    const w = 0.28 * s.ease;
    box(g, 170, 332, 300, 16, "#e8d6ac", INK, 6);
    box(g, 320 - 150 * w, 332, 300 * w, 16, GOOD, undefined, 4);
    disc(g, 320 + 150 * Math.max(-1, Math.min(1, s.tilt)), 340, 11, Math.abs(s.tilt) < w ? "#ffe08a" : BAD, INK, 3);
    text(g, `${Math.min(HOLD, Math.floor(s.held) + 1)}`, 320, 80, 34, "#ffe08a", "center", true);
  } else {
    const next = s.last === "l" ? "r" : "l";
    for (const [k, x, q] of [["l", 235, "Left"], ["r", 405, "Right"]] as const) { box(g, x - 55, 324, 110, 34, next === k ? "#ffe08a" : "#a88856", io.held.has(k) ? CREAM : INK, 8, 3); text(g, q, x, 342, 16, INK, "center", true); }
  }
  meter(g, 20, 130, 130, s.up, "Lift");
  meter(g, 490, 130, 130, s.left / 14, "Breath", "#d9a020");
  text(g, `Stone ${Math.min(LIFTS, s.lift + 1)} of ${LIFTS}`, 85, 175, 15, CREAM, "center", true);
};
