// Q7b.34 Haggling: the drawing.
import { BAR, look, offerAt, type Haggling } from "@colony/shared/minigames/haggling";
import { art, BAD, box, CREAM, disc, GOLD, GOOD, ground, INK, line, meter, note, sprite, text, type View } from "./draw";

export const view: View<Haggling> = (g, s, io, t) => {
  ground(g, "wood");
  art(g, `haggling/merchant${s.over === "gone" ? 3 : s.over === "deal" ? 0 : s.mood < 0.3 ? 2 : s.mood < 0.6 ? 1 : 0}`, 104, 126, 180, 0, 1, s.over !== "gone") || sprite(g, "/sprites/festival/stall_red.png", 110, 130, 130);
  note(g, s.over === "deal" ? "A deal!" : s.over === "gone" ? "No deal" : `Haggling with ${s.name}`);
  box(g, 200, 52, 410, 58, "#fff4d8", INK, 12, 3);
  text(g, `"${s.say}"`, 405, 81, 16, INK, "center", true);
  text(g, look(s), 405, 132, 15, CREAM);
  const shake = s.mood < 0.25 && !s.over ? 2 * Math.sin(t * 30) : 0;
  meter(g, 300 + shake, 172, 210, s.mood, "Mood", s.mood < 0.25 ? BAD : s.mood < 0.5 ? "#d9a020" : GOOD);
  // The price: asking price at the left, a steal at the right.
  const { x, w, y } = BAR, px = (v: number) => x + w * v;
  box(g, x - 6, y - 16, w + 12, 32, "#e8d6ac", INK, 8, 3);
  box(g, x, y - 10, w * s.ask, 20, "#8fb04a", undefined, 5);
  for (let i = 0; i <= 10; i++) line(g, [{ x: px(i / 10), y: y + 8 }, { x: px(i / 10), y: y + 14 }], INK, 1.5);
  if (s.offers) { disc(g, px(s.mine), y, 9, "#c98a2b", INK); text(g, "your offer", px(s.mine), y + 30, 13, CREAM); }
  disc(g, px(s.ask), y, 12, GOLD, INK, 3);
  text(g, "their price", px(s.ask), y - 30, 14, CREAM, "center", true);
  if (!s.over && Math.abs(io.y - y) < 50) line(g, [{ x: px(offerAt(io.x)), y: y - 22 }, { x: px(offerAt(io.x)), y: y + 22 }], "#fff1cf", 3, [5, 4]);
  text(g, `${(s.ask * s.width * 100).toFixed(1)}% off so far`, 320, 298, 15, CREAM);
  for (const [bx, q, c] of [[160, "1  Shake on it", GOOD], [480, "2  Walk away", BAD]] as const) { box(g, bx - 130, 318, 260, 44, c, CREAM, 8, 3); text(g, q, bx, 341, 17, CREAM, "center", true); }
};
