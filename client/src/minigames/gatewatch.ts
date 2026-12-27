// Q7b.32 Gate watch: the drawing. The faces are the notice's woodcuts.
import { BEARDS, GOODS, HAIR, HATS, type Face, type Gate } from "@colony/shared/minigames/gatewatch";
import { art, BAD, box, CREAM, disc, fit, GOOD, ground, INK, line, meter, note, poly, text, type G, type View } from "./draw";

const HUE = ["#2c241e", "#b0522a", "#e0bc5a", "#a8a49c"];
function portrait(g: G, f: Face, x: number, y: number, k: number) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  // Painted pieces, all on one canvas (192 x 224), laid over each other.
  const lay = (name: string, dye?: string) => art(g, `gatewatch/${name}`, 0, 0, 84, 0, 1, false, dye);
  if (lay("face")) {
    if (f.hat !== 1) lay(`hair_${HAIR[f.hair]}`);
    if (f.beard) lay(f.beard === 2 ? "beard_full" : "beard_moustache", ["#5a4c42", "#c8693a", "#f0d078", "#d0ccc4"][f.hair]);
    if (f.scar) { lay("scar"); line(g, [{ x: 13, y: -2 }, { x: 9, y: 9 }], "#a02a1c", 2); }
    if (f.hat) lay(f.hat === 1 ? "hat_hood" : "hat_wide");
    g.restore();
    return;
  }
  if (f.hat !== 1) disc(g, 0, -8, 25, HUE[f.hair], INK);
  disc(g, 0, 0, 22, "#e8c09a", INK);
  if (f.hat === 1) { g.beginPath(); g.arc(0, -2, 27, Math.PI * 0.95, Math.PI * 2.05); g.lineWidth = 11; g.strokeStyle = "#5a6a3a"; g.stroke(); for (const d of [-1, 1]) disc(g, d * 9, -15, 4, HUE[f.hair]); }
  if (f.hat === 2) { g.beginPath(); g.ellipse(0, -17, 36, 7, 0, 0, Math.PI * 2); g.fillStyle = "#6e5436"; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); box(g, -16, -35, 32, 18, "#6e5436", INK, 6); }
  for (const d of [-1, 1]) disc(g, d * 8, -3, 2.6, INK);
  line(g, [{ x: 0, y: 0 }, { x: 2, y: 6 }], "#b88a62", 2.5);
  if (f.beard === 2) { poly(g, [{ x: -17, y: 8 }, { x: 17, y: 8 }, { x: 9, y: 28 }, { x: -9, y: 28 }], HUE[f.hair], INK); }
  if (f.beard >= 1) line(g, [{ x: -10, y: 11 }, { x: 0, y: 8 }, { x: 10, y: 11 }], f.beard === 2 ? INK : HUE[f.hair], f.beard === 2 ? 2 : 5);
  else line(g, [{ x: -6, y: 13 }, { x: 6, y: 13 }], "#8a4a3a", 2.5);
  if (f.scar) line(g, [{ x: 8, y: -12 }, { x: 15, y: 8 }], "#a02a1c", 3);
  g.restore();
}
function seal(g: G, n: number, x: number, y: number) {
  if (art(g, `gatewatch/seal_${["cross", "triangle", "ring", "dots"][n]}`, x, y, 50)) return;
  disc(g, x, y, 21, "#a8322a", "#6a1c18", 3);
  const c = "#ffd9b0";
  if (n === 0) line(g, [{ x: x - 9, y }, { x: x + 9, y }], c, 5), line(g, [{ x, y: y - 9 }, { x, y: y + 9 }], c, 5);
  else if (n === 1) poly(g, [{ x, y: y - 11 }, { x: x + 10, y: y + 8 }, { x: x - 10, y: y + 8 }], c);
  else if (n === 2) disc(g, x, y, 9, "#00000000", c, 5);
  else { disc(g, x - 5, y - 4, 4, c); disc(g, x + 5, y - 4, 4, c); disc(g, x, y + 6, 4, c); }
}
const describe = (f: Face) => [`${HAIR[f.hair]} hair`, HATS[f.hat], BEARDS[f.beard], f.scar ? "a scar" : "no scar"];
export const view: View<Gate> = (g, s) => {
  ground(g, "stone");
  // The notice.
  fit(g, "gatewatch/notice", -12, 27, 282, 290) || box(g, 18, 52, 220, 246, "#f4e4bc", "#6e5436", 4, 4);
  text(g, "WANTED", 128, 70, 17, BAD, "center", true);
  portrait(g, s.wanted, 78, 125, 1.15);
  describe(s.wanted).forEach((q, i) => text(g, q, 182, 88 + i * 20, 13));
  line(g, [{ x: 30, y: 180 }, { x: 226, y: 180 }], "#a88856", 2);
  text(g, "Not to pass:", 72, 198, 14, BAD, "center", true);
  s.banned.forEach((q, i) => text(g, GOODS[q], 170, 198 + i * 19, 15, INK, "center", true));
  line(g, [{ x: 30, y: 230 }, { x: 226, y: 230 }], "#a88856", 2);
  text(g, "The true seal:", 106, 264, 14, INK, "center", true);
  seal(g, s.seal, 182, 264);
  const c = s.line[s.at];
  if (c) {
    note(g, `Comer ${s.at + 1} of ${s.line.length}`);
    const slide = Math.min(1, (s.each - s.left) * 4), x = 440 + (1 - slide) * 190;
    box(g, x - 170, 52, 350, 246, "#cbb892", INK, 6, 3);
    portrait(g, c.face, x - 90, 135, 1.7);
    describe(c.face).forEach((q, i) => text(g, q, x + 70, 82 + i * 22, 15));
    text(g, "Carries:", x - 120, 218, 14, INK, "center", true);
    c.goods.forEach((q, i) => { const gx = x - 38 + i * 78, shown = art(g, `gatewatch/goods_${GOODS[q].replace(" ", "_")}`, gx, 206, 38); text(g, GOODS[q], gx, shown ? 233 : 218, shown ? 13 : 15); });
    text(g, "Papers sealed:", x - 60, 264, 14, INK, "center", true);
    seal(g, c.seal, x + 60, 264);
    meter(g, 250, 304, 140, s.left / s.each, "", "#d9a020");
  }
  for (const [x, q, col] of [[160, "1  Let them in", GOOD], [480, "2  Hold them", BAD]] as const) { box(g, x - 130, 314, 260, 42, col, CREAM, 8, 3); text(g, q, x, 336, 17, CREAM, "center", true); }
  if (s.last && s.time - s.last.time < 1) text(g, s.last.ok ? (s.last.kind === "honest" ? "Right" : `A ${s.last.kind}, caught!`) : s.last.kind === "honest" ? "That one was honest" : `A ${s.last.kind} got past!`, 530, 30, 17, s.last.ok ? "#d8f0a0" : "#ffb8a0", "center", true);
};
