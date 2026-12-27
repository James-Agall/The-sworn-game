// Q7b.22 Forge: the drawing.
import { HEATS, QUENCH, type Forge } from "@colony/shared/minigames/forge";
import { box, CREAM, disc, drawMarks, fit, flame, ground, icon, INK, note, pointer, poly, puff, sprite, text, tool, type View } from "./draw";

// The colour of iron at heat v.
export const ironColor = (v: number) => {
  const stops: [number, number[]][] = [[0, [74, 70, 72]], [0.3, [110, 38, 26]], [0.55, [205, 66, 24]], [0.75, [245, 146, 40]], [0.9, [255, 218, 110]], [1, [255, 250, 225]]];
  const i = Math.max(1, stops.findIndex(([at]) => at >= v)), [a, p] = stops[i - 1], [b, q] = stops[i], t = (v - a) / (b - a);
  return `rgb(${p.map((c, k) => Math.round(c + (q[k] - c) * t)).join(",")})`;
};
function gauge(g: CanvasRenderingContext2D, v: number, want: number, half: number) {
  for (let i = 0; i < 60; i++) box(g, 60, 70 + i * 4, 28, 4.5, ironColor(1 - i / 60), undefined, 0);
  g.strokeStyle = "#8ed04a";
  g.lineWidth = 3;
  g.strokeRect(54, 70 + (1 - Math.min(1, want + half)) * 240, 40, half * 2 * 240);
  poly(g, [{ x: 98, y: 70 + (1 - v) * 240 }, { x: 114, y: 62 + (1 - v) * 240 }, { x: 114, y: 78 + (1 - v) * 240 }], CREAM, INK);
}
export const view: View<Forge> = (g, s, io, t) => {
  ground(g, "dark");
  const v = s.phase === "quench" ? s.cool : s.v;
  // The painted bar passes from one heat to the next: grey, red, orange, yellow-white.
  const at = Math.max(0, Math.min(3, v < 0.45 ? v / 0.45 : v < 0.72 ? 1 + (v - 0.45) / 0.27 : 2 + (v - 0.72) / 0.2)), lo = Math.min(2, Math.floor(at));
  const bar = (x: number, y: number) => {
    const part = (n: number, alpha: number) => fit(g, `forge/bar${n}`, x - 415, y - 66, 577, 116, { alpha });
    if (part(lo, 1)) { part(lo + 1, at - lo); return; }
    box(g, x - 150, y - 15, 300, 30, ironColor(v), INK, 6);
    box(g, x + 146, y - 7, 90, 14, "#5b5a5e", INK, 4);
  };
  if (s.phase === "heat") {
    note(g, `Heat ${s.n + 1} of ${HEATS}: let go when the colour is right`);
    if (!fit(g, `forge/coals${s.v > 0.75 ? 2 : io.held.has("a") || s.v > 0.35 ? 1 : 0}`, 190, 178, 290, 150)) disc(g, 330, 235, 120, "#1a0f0a", "#5a4636", 8), Array.from({ length: 26 }, (_, i) => disc(g, 240 + ((i * 47) % 180), 215 + ((i * 29) % 70), 13, i % 3 ? "#7a2414" : io.held.has("a") ? "#f2872a" : "#b8421a"));
    bar(330, 225);
    if (io.held.has("a")) for (let i = 0; i < 8; i++) { const h = 40 + 20 * Math.sin(t * 14 + i); if (i > 4) break; flame(g, 250 + i * 42, 262, h + 12, t, i) || poly(g, [{ x: 240 + i * 24, y: 260 }, { x: 252 + i * 24, y: 260 - h }, { x: 264 + i * 24, y: 260 }], "#ff9a3088"); }
    gauge(g, s.v, s.want, s.half);
    return;
  }
  if (s.phase === "strike") {
    note(g, "Strike each mark as its ring closes");
    sprite(g, icon("item_anvil"), 320, 280, 170);
    bar(320, 202);
    drawMarks(g, s.marks, "#fff6d0");
    const hit = s.marks.last && s.marks.time - s.marks.last.time < 0.16;
    if (hit && s.marks.last!.q > 0) for (let i = 0; i < 9; i++) disc(g, s.marks.last!.x + Math.cos(i * 0.7) * 26, s.marks.last!.y + Math.sin(i * 0.7) * 20, 2.5, "#ffe9a0");
    tool(g, "hammer", io.x, io.y + (hit ? 18 : -6), hit ? -0.35 : 0.3);
    pointer(g, io);
    return;
  }
  note(g, s.quench === undefined ? "Quench as the colour meets the green" : s.quench > 0.7 ? "A clean quench" : "It hisses badly");
  fit(g, "forge/quench_trough", 190, 238, 280, 128) || box(g, 200, 250, 260, 100, "#4a6f85", INK, 14, 5);
  bar(320, s.quench === undefined ? 170 : 275);
  if (s.quench !== undefined) for (let i = 0; i < 10; i++) { const up = (t * 60 + i * 17) % 80; puff(g, 220 + i * 24, 235 - up, up / 80, 54) || disc(g, 220 + i * 24, 235 - up, 14, "#ffffff44"); }
  gauge(g, s.cool, QUENCH, s.half);
  text(g, "Press!", 330, 120, 18, Math.abs(s.cool - QUENCH) < s.half ? "#c9f28a" : "#ffffff33", "center", true);
};
