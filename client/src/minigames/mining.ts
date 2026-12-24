// Q7b.17 Mining: the drawing.
import { FACE, glitter, reachable, scratching, type Mining } from "@colony/shared/minigames/mining";
import { BAD, CREAM, GOOD, INK, box, disc, ground, icon, line, meter, note, sprite, text, type View } from "./draw";

export const view: View<Mining> = (g, s, io, t) => {
  ground(g, "dark");
  note(g, s.nest ? "A nest!" : s.caved ? "The roof comes down!" : s.roof < 0.35 ? "The roof groans: set a prop (1)" : "Strike the cracked blocks, follow the glitter");
  const shake = s.roof < 0.35 ? 2 * Math.sin(t * 40) : 0;
  s.cells.forEach((q, i) => {
    const x = FACE.x + (i % FACE.cols) * FACE.cell + shake, y = FACE.y + Math.floor(i / FACE.cols) * FACE.cell, c = FACE.cell;
    if (q.open) { box(g, x, y, c, c, "#1a130f", "#2a201a", 2, 1); if (q.ore) for (let k = 0; k < 4; k++) disc(g, x + 14 + (k % 2) * 22, y + 16 + Math.floor(k / 2) * 18, 5, "#c98a3a", INK, 1); return; }
    const can = reachable(s, i);
    box(g, x + 1, y + 1, c - 2, c - 2, can ? ["#a49a8a", "#8f867a", "#7f776c", "#716a61"][q.hard - 1] ?? "#716a61" : "#544d47", can ? INK : "#3a332e", 6, 2);
    // Cracks: the fewer blows left, the more of them.
    if (can) for (let k = 0; k < 4 - q.hard; k++) line(g, [{ x: x + 10 + k * 13, y: y + 8 }, { x: x + 18 + k * 9, y: y + 22 }, { x: x + 9 + k * 13, y: y + 42 }], "#2c241c", 2.5);
    if (glitter(s, i)) for (let k = 0; k < 3; k++) { const a = 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + k * 2 + i)); disc(g, x + 14 + k * 12, y + 14 + ((k * 17) % 26), 3, `rgba(255,214,110,${a})`); }
    if (scratching(s, i)) { text(g, "scratch", x + c / 2, y + c / 2 + 2 * Math.sin(t * 25), 12, "#ff9a7a", "center", true); }
  });
  const hit = s.hit && s.time - s.hit.time < 0.15;
  sprite(g, icon("tool_pickaxe"), io.x + 16, io.y - 16, 46, hit ? -0.6 : 0.1);
  meter(g, 60, 350, 150, s.roof, "Roof", s.roof < 0.35 ? BAD : GOOD);
  text(g, `Blows ${s.strikes}`, 270, 355, 16, CREAM, "center", true);
  text(g, `Props ${s.props} (1)`, 380, 355, 16, CREAM, "center", true);
  text(g, `Ore ${s.ore} of ${s.vein}`, 510, 355, 16, "#ffd66e", "center", true);
};
