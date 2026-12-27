// Q7b.35 Bell ringing: the drawing.
import { BELLS, LAST, bellX, calling, type Ringing } from "@colony/shared/minigames/bells";
import { art, BAD, CREAM, disc, fit, GOLD, ground, INK, line, note, poly, text, type View } from "./draw";

export const view: View<Ringing> = (g, s, _io, t) => {
  ground(g, "stone");
  note(g, s.phase === "call" ? "Listen..." : `Ring it back: ${s.at} of ${s.n}`);
  fit(g, "bells/beam", 40, 50, 560, 36) || line(g, [{ x: 60, y: 70 }, { x: 580, y: 70 }], "#6b4c2e", 18);
  const call = calling(s);
  for (let i = 0; i < BELLS; i++) {
    const x = bellX(i), k = 1 - i * 0.1, mine = s.rung?.bell === i && s.time - s.rung.time < 0.3, on = call === i || (mine && s.phase === "ring"), a = on ? 0.28 * Math.sin(t * 16) : 0;
    g.save();
    g.translate(x, 78);
    g.rotate(a);
    // The painted bells hang from the top of their canvas, the deepest first.
    if (on || (mine && !s.rung!.ok)) disc(g, 0, 84 * k, 74 * k, on ? "#ffd86055" : "#a02a1c66");
    if (!art(g, `bells/bell_${BELLS - i}`, 0, 80, 168)) {
    line(g, [{ x: 0, y: 0 }, { x: 0, y: 32 }], INK, 6);
    disc(g, 0, 122 * k + 30, 9, "#6b4c2e", INK);
    poly(g, [{ x: -16 * k, y: 32 }, { x: 16 * k, y: 32 }, { x: 28 * k, y: 80 * k + 20 }, { x: 46 * k, y: 118 * k + 26 }, { x: -46 * k, y: 118 * k + 26 }, { x: -28 * k, y: 80 * k + 20 }], on ? "#ffd860" : mine && !s.rung!.ok ? BAD : GOLD, INK, 4);
    }
    g.restore();
    if (on) for (const d of [-1, 1]) for (let j = 1; j < 3; j++) { g.beginPath(); g.arc(x, 170, 50 + j * 14, d > 0 ? -0.5 : Math.PI - 0.5, d > 0 ? 0.5 : Math.PI + 0.5); g.strokeStyle = "#ffe9a088"; g.lineWidth = 4; g.stroke(); }
    fit(g, "bells/rope", x - 7, 236, 14, 76) || line(g, [{ x, y: 240 }, { x, y: 300 }], "#c8a878", 5);
    disc(g, x, 306, 15, "#a8322a", INK);
    text(g, `${i + 1}`, x, 307, 16, CREAM, "center", true);
  }
  text(g, `Longest change: ${s.best} of ${LAST}`, 140, 356, 16, CREAM, "center", true);
  text(g, `Slips left: ${Math.max(0, s.lives)}`, 520, 356, 16, CREAM, "center", true);
};
