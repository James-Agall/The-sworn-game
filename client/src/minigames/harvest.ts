// Q7b.7 Harvest and sowing: the drawing, the field seen from above.
import { STAND, SWING, spot, tileCut, type Harvest } from "@colony/shared/minigames/harvest";
import { box, disc, fit, ground, icon, INK, line, meter, note, sprite, type View } from "./draw";

export const view: View<Harvest> = (g, s, io, t) => {
  ground(g, "grass");
  const c = s.size / STAND;
  s.tiles.forEach((q, i) => {
    const x = s.ox + q.x * s.size, y = s.oy + q.y * s.size;
    let sown = 0;
    for (let k = 0; k < STAND * STAND; k++) if (s.seed[i * STAND * STAND + k] > 0.3) sown++;
    if (fit(g, `harvest/soil${sown > (STAND * STAND) / 2 ? 1 : 0}`, x, y, s.size, s.size)) return;
    box(g, x, y, s.size, s.size, "#7a5836", "#5f4328", 2, 1);
    for (let k = 1; k < STAND; k++) line(g, [{ x: x + 2, y: y + k * c }, { x: x + s.size - 2, y: y + k * c }], "#5f432888", 1.5);
  });
  s.tiles.forEach((q, i) => {
    for (let k = 0; k < STAND * STAND; k++) {
      const p = spot(s, i, k), n = i * STAND * STAND + k;
      if (q.ripe && !s.cut[n]) {
        const sway = 2 * Math.sin(t * 2 + p.x * 0.05), bent = n % 6 === 0;
        if (fit(g, `harvest/wheat${bent ? 1 : 0}`, p.x - c * 0.6 + sway, p.y - c * (bent ? 0.35 : 0.8), c * 1.2, c * (bent ? 0.9 : 1.35))) continue;
        line(g, [{ x: p.x, y: p.y + c * 0.5 }, { x: p.x + sway, y: p.y - c * 0.45 }], "#c99a2e", Math.max(2, c * 0.22));
        disc(g, p.x + sway, p.y - c * 0.5, Math.max(2, c * 0.24), "#ecc654");
      } else if (q.ripe && s.phase === "cut" && !fit(g, "harvest/stubble", p.x - c * 0.45, p.y - c * 0.1, c * 0.9, c * 0.42)) line(g, [{ x: p.x - c * 0.3, y: p.y + 2 }, { x: p.x + c * 0.3, y: p.y - 1 }], "#d9b45a99", 2);
      if (s.seed[n] > 0) for (let j = 0; j < Math.min(4, Math.ceil(s.seed[n] * 7)); j++) disc(g, p.x + ((j * 7) % 9) - 4, p.y + ((j * 5) % 9) - 4, 1.6, "#f4e3b0");
    }
  });
  const a = s.face;
  if (s.phase === "cut") {
    note(g, "Reap: hold to swing. Leave nothing standing (1: go on to sow)");
    if (s.swing > 0) {
      const k = 1 - s.swing / SWING;
      g.beginPath();
      g.arc(s.x, s.y, s.reach * 0.95, a + 1.7 - 3.4 * k, a + 1.7, false);
      g.strokeStyle = "#ffffffaa";
      g.lineWidth = 7;
      g.stroke();
      sprite(g, icon("tool_scythe"), s.x + Math.cos(a + 1.7 - 3.4 * k) * s.reach * 0.55, s.y + Math.sin(a + 1.7 - 3.4 * k) * s.reach * 0.55, 46, a + 1.7 - 3.4 * k + 0.8);
    } else sprite(g, icon("tool_scythe"), s.x + 6, s.y - 12, 44);
    const ripe = s.tiles.map((q, i) => (q.ripe ? tileCut(s, i) : -1)).filter((v) => v >= 0);
    meter(g, 20, 358, 170, ripe.reduce((p, q) => p + q, 0) / Math.max(1, ripe.length), "Reaped");
  } else {
    note(g, "Sow: hold to scatter, and leave no gaps (1: done)");
    sprite(g, icon("tool_seedbag"), s.x, s.y - 10, 40);
    if (io.held.has("a")) for (let i = 0; i < 9; i++) disc(g, s.x + Math.cos(i * 2.4 + t * 9) * s.reach * 0.7 * ((i % 4) / 4 + 0.2), s.y + Math.sin(i * 2.4 + t * 9) * s.reach * 0.7 * ((i % 4) / 4 + 0.2), 2, "#fff0c0");
    disc(g, s.x, s.y, s.reach * 0.75, "#00000000", "#fff1cf66");
  }
  meter(g, 450, 358, 170, 1 - (s.phase === "cut" ? s.cutTime : s.time) / s.limit, "Daylight", "#d9a020");
  disc(g, s.x, s.y + 14, 5, INK);
};
