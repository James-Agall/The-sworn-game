// Q7b.16 Net hauling: the drawing: the sea cut open below the jetty, the net on its rope and the swell running past.
import { STRAIN_AT, type NetHaul } from "@colony/shared/minigames/nethaul";
import { BAD, box, BROWN, disc, GOOD, ground, INK, line, meter, note, poly, text, type G, type View } from "./draw";

const TOP = 158, ROPE_X = 300;
// A small silver fish, nose to the right (dir 1) or left (-1).
function silver(g: G, x: number, y: number, dir: number, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  poly(g, [[-12, 0], [-19, -6], [-17, 0], [-19, 6], [-12, 0], [-4, -6], [6, -5], [13, 0], [6, 5], [-4, 6]].map(([a, b]) => ({ x: x + a * dir, y: y + b })), "#dbe6e8", INK, 1.5);
  disc(g, x + 8 * dir, y - 1, 1.3, INK);
  g.restore();
}
export const view: View<NetHaul> = (g, s, io, t) => {
  ground(g, "water");
  const lift = s.swell * 26, wave = (x: number) => TOP - lift + 7 * Math.sin(x / 46 + t * 2) + 4 * Math.sin(x / 21 - t * 1.4);
  // The sky over the water, down to the swell.
  g.beginPath(); g.moveTo(0, 0);
  for (let x = 0; x <= 640; x += 10) g.lineTo(x, wave(x));
  g.lineTo(640, 0); g.closePath(); g.fillStyle = "#c7d6d2"; g.fill();
  line(g, Array.from({ length: 65 }, (_, i) => ({ x: i * 10, y: wave(i * 10) })), "#eef6f2", 4);
  // The jetty and its winding post.
  for (const x of [150, 218]) box(g, x, 104, 14, 290, "#5d452b", INK, 3);
  box(g, 0, 88, 246, 18, "#8d6536", INK, 3);
  for (let x = 34; x < 240; x += 34) line(g, [{ x, y: 90 }, { x, y: 104 }], "#5d452b", 2);
  box(g, 212, 56, 16, 34, BROWN, INK, 3);
  // The rope and the net.
  const hauling = io.held.has("a"), shake = s.strain > 0.6 ? 3 * Math.sin(t * 42) : 0, y = 312 - s.up * 170, x = ROPE_X + shake + 8 * Math.sin(t * 1.1);
  line(g, [{ x: 222, y: 62 }, { x: ROPE_X - 6, y: 70 }, { x, y: y - 44 }], s.strain > 0.75 ? BAD : "#e8d3a0", hauling ? 4 : 3);
  const w = 58, bag = (k: number) => ({ x: x + w * Math.cos(k), y: y - 6 + 50 * Math.sin(k) });
  const outline = [{ x, y: y - 46 }, ...Array.from({ length: 13 }, (_, i) => bag((i * Math.PI) / 12))];
  poly(g, outline, "#2f4f5c55");
  const fish = Math.round(s.fish * 9);
  for (let i = 0; i < fish; i++) silver(g, x + [-30, 0, 30, -20, 12, -4, 20, -14, 6][i], y + [-4, -8, -2, 12, 10, 24, 22, 32, 36][i] + 2 * Math.sin(t * 6 + i), i % 2 ? 1 : -1);
  g.save(); g.beginPath(); for (const p of outline) g.lineTo(p.x, p.y); g.clip();
  for (let i = -8; i <= 8; i++) { line(g, [{ x: x + i * 14 - 60, y: y - 50 }, { x: x + i * 14 + 60, y: y + 50 }], "#e8d3a0aa", 1.5); line(g, [{ x: x + i * 14 + 60, y: y - 50 }, { x: x + i * 14 - 60, y: y + 50 }], "#e8d3a0aa", 1.5); }
  g.restore();
  line(g, outline, "#e8d3a0", 3, [], true);
  for (const k of [0, Math.PI]) { const p = bag(k); disc(g, p.x, p.y, 6, "#b5713a", INK); }
  // Those that got out of a torn net.
  const gone = s.time - s.tornAt;
  if (gone < 1.4) for (let i = 0; i < 3; i++) silver(g, x + 74 + gone * 130 + i * 26, y + 10 + i * 18, 1, 1 - gone / 1.4);
  note(g, gone < 1.2 ? "A mesh tears!" : s.swell < STRAIN_AT ? "The swell slackens: haul" : "It lifts: let the rope lie");
  meter(g, 470, 200, 130, s.strain, "Strain", s.strain > 0.6 ? BAD : GOOD);
  meter(g, 470, 250, 130, s.up, "Hauled up", GOOD);
  meter(g, 470, 300, 130, s.fish, "Catch", GOOD);
  text(g, hauling ? "Hauling" : "Holding", 535, 352, 15, "#fff1cf", "center", true);
};
