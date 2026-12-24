// Q7b.23 Shaping, the glass: the drawing.
import { PIPE, glassY, type Glass } from "@colony/shared/minigames/glass";
import { BAD, GOOD, INK, box, disc, ground, meter, note, pointer, sprite, station, text, type View } from "./draw";
import { drawShape } from "./pottery";

export const view: View<Glass> = (g, s, io) => {
  ground(g, "dark");
  sprite(g, station("glassFurnace"), 85, 205, 190);
  note(g, s.sag > 0.5 ? "It sags! Turn the pipe" : "Blow to the dashed line, and keep turning");
  box(g, PIPE.x - 8, 40, 16, 70, "#8d8a86", INK, 3);
  for (let i = 0; i < 3; i++) box(g, PIPE.x - 8, 46 + ((i * 20 + s.turn * 30) % 60), 16, 4, "#5f5c59", undefined, 0);
  drawShape(g, s.shape, PIPE.x, glassY, "#f2a04acc", "#ffe7b8aa", -s.sag * 5);
  if (io.held.has("a")) disc(g, PIPE.x, io.y, 16, "#fff4d066");
  meter(g, 440, 345, 170, s.sag, "Sag", s.sag > 0.5 ? BAD : GOOD);
  box(g, 24, 338, 92, 26, "#fff4d8dd", INK);
  text(g, "1  Done", 70, 351, 14);
  pointer(g, io);
};
