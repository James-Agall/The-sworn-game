// Q7b.33 Healer's tent: the drawing. The wounded lie under blankets; the wound shows on the badge and the blanket.
import { TREAT, WOUNDS, cotAt, type Healing } from "@colony/shared/minigames/healing";
import { art, BAD, box, CREAM, disc, fit, GOOD, ground, INK, line, meter, note, text, type G, type View } from "./draw";

const HUE = ["#c8402c", "#f2ead6", "#6a9a3c"];
function badge(g: G, k: number, x: number, y: number, r = 15) {
  if (art(g, `healing/${r > 13 ? "wound" : "treat"}_${(r > 13 ? ["cut", "break", "fever"] : ["bandage", "splint", "herbs"])[k]}`, x, y, r * 2.7)) return;
  disc(g, x, y, r, HUE[k], INK, 2.5);
  if (k === 0) line(g, [{ x: x - 6, y: y - 6 }, { x: x + 6, y: y + 6 }], "#fff4e0", 4);
  else if (k === 1) line(g, [{ x: x - 8, y: y + 2 }, { x: x - 1, y: y - 4 }, { x: x + 1, y: y + 4 }, { x: x + 8, y: y - 2 }], INK, 3.5);
  else for (const d of [-1, 1]) line(g, [{ x, y: y + 7 }, { x: x + d * 6, y: y - 5 }], "#e8f8c0", 4);
}
export const view: View<Healing> = (g, s, io, t) => {
  ground(g, "cloth");
  note(g, `${TREAT[s.pick]} in hand: hold it on the patient`);
  for (let i = 0; i < 6; i++) { const p = cotAt(i); if (fit(g, "healing/cot", p.x - 74, p.y - 46, 148, 92)) continue; box(g, p.x - 72, p.y - 34, 144, 68, "#8a6a42", INK, 8, 3); box(g, p.x - 66, p.y - 28, 132, 56, "#d8ccb0", undefined, 6); }
  for (const p of s.list) {
    if (p.state !== "lying") continue;
    const at = cotAt(p.cot!), k = WOUNDS.indexOf(p.wound), low = p.left / p.most < 0.35;
    if (!fit(g, `healing/patient${p.work > 0 ? 1 : p.left / p.most < 0.15 ? 2 : 0}`, at.x - 74, at.y - 46, 148, 92)) {
    disc(g, at.x - 46, at.y, 17, "#e2b890", INK);
    line(g, [{ x: at.x - 51, y: at.y - 2 }, { x: at.x - 46, y: at.y - 1 }], INK, 2.5);
    line(g, [{ x: at.x - 43, y: at.y - 1 }, { x: at.x - 38, y: at.y - 2 }], INK, 2.5);
    box(g, at.x - 26, at.y - 24, 88, 48, "#6f86a0", INK, 8);
    }
    badge(g, k, at.x + 18, at.y + (low ? 2 * Math.sin(t * 20) : 0));
    box(g, at.x - 60, at.y - 54, 120, 9, "#e8dcc0", INK, 3);
    box(g, at.x - 60, at.y - 54, 120 * Math.max(0, p.left / p.most), 9, low ? BAD : GOOD, undefined, 3);
    if (p.work > 0) { g.beginPath(); g.arc(at.x + 18, at.y, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.work)); g.strokeStyle = "#ffe08a"; g.lineWidth = 6; g.stroke(); }
  }
  TREAT.forEach((q, i) => { const x = 130 + i * 190; box(g, x - 84, 292, 168, 40, s.pick === i ? "#fff1cf" : "#b89a68", INK, 8, s.pick === i ? 4 : 2); badge(g, i, x - 60, 312, 12); text(g, `${i + 1}  ${q}`, x + 14, 313, 16, INK, "center", true); });
  badge(g, s.pick, io.x + 16, io.y + 16, 10);
  const saved = s.list.filter((p) => p.state === "saved").length, lost = s.list.filter((p) => p.state === "lost").length;
  box(g, 0, 338, 640, 42, "#2a1c1299", undefined, 0);
  text(g, `Saved ${saved}${lost ? `, lost ${lost}` : ""} of ${s.list.length}`, 120, 358, 16, CREAM, "center", true);
  meter(g, 440, 358, 170, (saved + lost) / s.list.length, "Seen to");
};
