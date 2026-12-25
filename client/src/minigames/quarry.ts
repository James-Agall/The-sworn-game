// Q7b.18 Quarry: the drawing.
import { BLOCK, WEDGES, type Quarry } from "@colony/shared/minigames/quarry";
import { box, disc, drawNeedle, fit, ground, INK, line, note, poly, tool, type View } from "./draw";

export const view: View<Quarry> = (g, s, io) => {
  ground(g, "dirt");
  const { x, y, w, h } = BLOCK, setting = s.set.length < WEDGES;
  note(g, setting ? `Set wedge ${s.set.length + 1} of ${WEDGES}: one line, along the grain` : "Drive the wedges: strike in the green");
  fit(g, s.blows.length >= WEDGES ? "quarry/block_split" : "quarry/block", x - w / 2, y - h / 2, w, h) || box(g, x - w / 2, y - h / 2, w, h, "#b9b2a2", INK, 6, 4);
  g.save();
  g.beginPath();
  g.rect(x - w / 2 + 3, y - h / 2 + 3, w - 6, h - 6);
  g.clip();
  // The grain: broken streaks, all one way.
  for (let i = 0; i < 90; i++) {
    const a = x - w / 2 + ((i * 97) % w), b = y - h / 2 + ((i * 61) % h), l = 14 + ((i * 13) % 26);
    line(g, [{ x: a, y: b }, { x: a + Math.cos(s.grain) * l, y: b + Math.sin(s.grain) * l }], i % 3 ? "#5d574fcc" : "#ece6d8cc", 2);
  }
  const drove = s.blows.length / WEDGES;
  if (drove > 0) line(g, [{ x: s.mark.x - Math.cos(s.grain) * 260 * drove, y: s.mark.y - Math.sin(s.grain) * 260 * drove }, { x: s.mark.x + Math.cos(s.grain) * 260 * drove, y: s.mark.y + Math.sin(s.grain) * 260 * drove }], "#2c241c", 2 + drove * 4);
  g.restore();
  for (const k of [0, Math.PI / 2]) line(g, [{ x: s.mark.x - Math.cos(k + 0.8) * 9, y: s.mark.y - Math.sin(k + 0.8) * 9 }, { x: s.mark.x + Math.cos(k + 0.8) * 9, y: s.mark.y + Math.sin(k + 0.8) * 9 }], "#fffef4", 4);
  s.set.forEach((q, i) => {
    const down = i < s.blows.length ? 8 : 0;
    fit(g, "quarry/wedge", q.x - 9, q.y - 30 + down, 18, 34) || poly(g, [{ x: q.x - 6, y: q.y - 20 + down }, { x: q.x + 6, y: q.y - 20 + down }, { x: q.x, y: q.y + 4 }], "#6b6a6c", INK);
    if (i === s.blows.length && !setting) disc(g, q.x, q.y - 10, 18, "#00000000", "#ffe08a", 3);
  });
  if (setting) { fit(g, "quarry/wedge", io.x - 9, io.y - 30, 18, 34, { alpha: 0.75 }) || poly(g, [{ x: io.x - 6, y: io.y - 20 }, { x: io.x + 6, y: io.y - 20 }, { x: io.x, y: io.y + 4 }], "#6b6a6caa", INK); return; }
  const q = s.set[Math.min(s.blows.length, WEDGES - 1)];
  tool(g, "hammer", q.x + 4, q.y - 34, 0.5);
  drawNeedle(g, s.drive, 120, 338, 400);
};
