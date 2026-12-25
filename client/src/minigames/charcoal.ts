// Q7b.20 Charcoal clamp: the drawing.
import { smokeOf, type Clamp } from "@colony/shared/minigames/charcoal";
import { BAD, box, CREAM, disc, fit, flame, ground, INK, meter, note, poly, puff, text, type View } from "./draw";

export const view: View<Clamp> = (g, s, io, t) => {
  ground(g, "grass");
  note(g, s.vents.some((v) => smokeOf(v) === "flame") ? "A flame! Plug it" : "White: leave it. Blue: seal it. Flame: plug it fast");
  if (!fit(g, "charcoal/clamp", 25, 108, 590, 200)) {
  g.beginPath();
  g.ellipse(320, 300, 275, 185, 0, Math.PI, 0);
  g.fillStyle = "#4d4a2c";
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  for (let i = 0; i < 40; i++) {
    const a = Math.PI + (((i * 37) % 100) / 100) * Math.PI, r = 0.25 + ((i * 61) % 70) / 100;
    box(g, 320 + Math.cos(a) * 262 * r - 14, 300 + Math.sin(a) * 172 * r - 5, 28, 10, i % 2 ? "#5f6a33" : "#6d5a34", "#00000033", 3, 1);
  }
  }
  s.vents.forEach((v, i) => {
    const k = smokeOf(v);
    fit(g, `charcoal/vent${k === "sealed" ? 1 : 0}`, v.x - 31, v.y - 19, 62, 38) || disc(g, v.x, v.y, 20, k === "sealed" ? "#6d5a34" : "#17100c", INK, 3);
    if (k === "white" || k === "blue") {
      const n = k === "white" ? 7 : 4;
      for (let j = 0; j < n; j++) {
        const up = (t * 26 + j * 19) % 105;
        if (k === "white" && puff(g, v.x + Math.sin(t * 1.6 + j + i) * (3 + up * 0.1), v.y - 12 - up, up / 110, 44 + up * 0.25, 0.95 - up / 160)) continue;
        disc(g, v.x + Math.sin(t * 1.6 + j + i) * (3 + up * 0.1), v.y - 12 - up, k === "white" ? 9 + up * 0.13 : 4 + up * 0.05, k === "white" ? `rgba(245,243,235,${0.75 - up / 150})` : `rgba(80,130,205,${0.85 - up / 130})`);
      }
      if (k === "blue") fit(g, `charcoal/smoke_blue${Math.floor(t * 6 + i) % 4}`, v.x - 17, v.y - 116, 34, 108, { dye: "#7fb2ff" });
    } else if (k === "flame" && !flame(g, v.x, v.y + 8, 62 + 8 * Math.sin(t * 17 + i), t, i)) {
      const h = 46 + 12 * Math.sin(t * 17 + i);
      poly(g, [{ x: v.x - 18, y: v.y + 6 }, { x: v.x - 5, y: v.y - h }, { x: v.x + 4, y: v.y - h * 0.6 }, { x: v.x + 18, y: v.y + 6 }], "#f0701e");
      poly(g, [{ x: v.x - 9, y: v.y + 6 }, { x: v.x, y: v.y - h * 0.55 }, { x: v.x + 9, y: v.y + 6 }], "#ffd65a");
    }
    text(g, k === "sealed" ? (v.q! > 0.6 ? "good" : v.q! > 0.2 ? "raw" : "ash") : String(i + 1), v.x, v.y + 34, 14, CREAM, "center", true);
    if (Math.hypot(io.x - v.x, io.y - v.y) < 38) disc(g, v.x, v.y, 26, "#00000000", CREAM);
  });
  meter(g, 440, 350, 170, s.burned * 2, "Wood burned", BAD);
};
