// Q7b.15 Foraging: the drawing.
import { KINDS, type Foraging, type Kind } from "@colony/shared/minigames/foraging";
import { art, BAD, box, CREAM, disc, GOOD, ground, INK, line, meter, sprite, text, type G, type View } from "./draw";

const COLORS = ["#8a5a30", "#a8402c", "#ece2c4", "#f7f3e4", "#6a62b4", "#b84a8c"];
export function plant(g: G, k: Kind, x: number, y: number, s: number) {
  if (art(g, `foraging/${k.name.toLowerCase().replace(/'/g, "").replace(/ /g, "_")}`, x, y - 8, 46 * s)) return;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  if (k.type === "mushroom") {
    box(g, -5, -10, 10, 19, k.color === 1 ? "#d98a6a" : "#f1e6cc", INK, 4, 1.5);
    if (k.ring) box(g, -8, -5, 16, 4, "#fff8e4", INK, 2, 1);
    g.beginPath();
    g.ellipse(0, -11, 16, 12, 0, Math.PI, 0);
    g.closePath();
    g.fillStyle = COLORS[k.color];
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
    if (k.spots) for (const [a, b] of [[-8, -15], [0, -19], [8, -15]]) disc(g, a, b, 2.4, "#8fa05a");
  } else {
    // A purple-blotched stem gives the hemlock away.
    line(g, [{ x: 0, y: 10 }, { x: 0, y: -14 }], k.ring ? "#8a3a7a" : "#4f7a34", 4);
    for (const d of [-1, 1]) line(g, [{ x: 0, y: 4 }, { x: d * 11, y: -3 }], "#4f7a34", 4);
    if (k.spots) for (let i = 0; i < 7; i++) disc(g, -12 + i * 4, -17 - 3 * Math.sin((i / 6) * Math.PI), 3.6, COLORS[k.color], "#b9b08a", 1);
    else for (let i = 0; i < 4; i++) disc(g, i % 2 ? 6 : -6, -20 + i * 7, 5, COLORS[k.color], INK, 1.5);
  }
  g.restore();
}
export const view: View<Foraging> = (g, s, io) => {
  ground(g, "grass");
  for (let i = 0; i < 18; i++) sprite(g, "/sprites/tallGrass.png", (i * 211) % 640, 120 + ((i * 83) % 250), 30, 0, 0.8);
  for (const p of s.plants) if (!p.picked) { plant(g, KINDS[p.k], p.x, p.y, p.s); if (Math.hypot(p.x - io.x, p.y - 8 - io.y) < s.reach) disc(g, p.x, p.y - 8, 23, "#00000000", CREAM); }
  box(g, 8, 6, 624, 82, "#fff4d8ee", "#6e5436");
  KINDS.forEach((k, i) => {
    const x = 48 + i * 78;
    plant(g, k, x, 42, 1);
    text(g, k.name, x, 66, 10.5, k.good ? GOOD : BAD, "center", true);
    text(g, k.good ? "pick" : "poison", x, 79, 10, k.good ? GOOD : BAD);
  });
  if (s.last && s.time - s.last.time < 0.6) text(g, s.last.ok ? "+1" : "Poison!", s.last.x, s.last.y - 30 - (s.time - s.last.time) * 30, 16, s.last.ok ? "#e2ffb0" : "#ffc0a8", "center", true);
  meter(g, 470, 358, 150, 1 - s.time / s.limit, "Daylight", "#d9a020");
  text(g, `${s.good} of ${s.total}`, 60, 360, 16, CREAM, "center", true);
};
