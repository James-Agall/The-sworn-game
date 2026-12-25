// Q7b.8 Milking: the drawing.
import type { Milking } from "@colony/shared/minigames/milking";
import { art, BAD, box, drawRhythm, fit, GOOD, ground, icon, line, meter, note, sprite, type View } from "./draw";

export const view: View<Milking> = (g, s, _io, t) => {
  ground(g, "wood");
  note(g, s.mood < 0.45 ? "She stamps: slow down" : "Left, right, in time");
  sprite(g, "/sprites/animals/animal_cow.png", 300 + (s.mood < 0.45 ? 4 * Math.sin(t * 30) : 0), 150, 190);
  art(g, `milking/bucket${s.milk < 0.3 ? 0 : s.milk < 0.75 ? 1 : 2}`, 330, 234, 74) || sprite(g, icon("item_milk_pail"), 330, 232, 58);
  const l = s.r.last;
  if (l && l.q > 0 && s.r.time - l.time < 0.2 && !fit(g, "milking/milk_jet", 319 + l.lane * 14, 178, 8, 44)) line(g, [{ x: 322 + l.lane * 14, y: 188 }, { x: 330, y: 222 }], "#fffef6", 3);
  box(g, 470, 90, 60, 130, "#8a6a3e", undefined, 8);
  const h = Math.min(1, s.milk) * 116;
  box(g, 476, 214 - h, 48, h, "#fffdf2", undefined, 4);
  meter(g, 60, 110, 130, s.mood, "Her mood", s.mood < 0.45 ? BAD : GOOD);
  drawRhythm(g, s.r, 285, ["Left", "Right"]);
};
