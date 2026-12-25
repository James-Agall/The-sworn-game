// Q7b.10 Truffle hunt: the drawing.
import { near, snuffle, type Truffles } from "@colony/shared/minigames/truffles";
import { art, CREAM, disc, ground, INK, line, meter, note, sprite, text, type View } from "./draw";

export const view: View<Truffles> = (g, s, io, t) => {
  ground(g, "grass");
  const w = snuffle(s), rooting = near(s).d < 22 && s.dig <= 0;
  for (const h of s.holes) art(g, "truffles/hole", h.x, h.y + 8, 34) || disc(g, h.x, h.y + 8, 15, "#3a2a1a", "#5a4228", 3);
  s.list.forEach((q) => { if (q.state !== "hidden") { art(g, "truffles/truffle", q.x, q.y + 4, 26, 0, q.state === "found" ? 1 : 0.45) || disc(g, q.x, q.y + 6, 9, q.state === "found" ? "#4a3426" : "#8a7a5a", INK); } });
  const p = s.pig;
  const items = [...s.trees.map((q) => ({ y: q.y, draw: () => void sprite(g, "/sprites/tree.png", q.x, q.y - q.s * 0.4, q.s, 0, Math.hypot(q.x - p.x, q.y - q.s * 0.4 - p.y) < q.s * 0.6 ? 0.45 : 1) })), { y: p.y, draw: () => {
    const shake = (w * 3 + (rooting ? 3 : 0)) * Math.sin(t * (14 + w * 22));
    if (!((rooting || s.dig > 0) && art(g, `truffles/pig_dig${Math.floor(t * 7) % 3}`, p.x, p.y - 8, 48, 0, 1, p.face < 0))) sprite(g, "/sprites/animals/animal_pig.png", p.x + shake, p.y - 8, 46, rooting ? 0.18 * p.face : 0, 1, p.face > 0);
    for (let i = 0; i < Math.round(w * 6); i++) { const k = (t * 1.8 + i * 0.17) % 1; disc(g, p.x + p.face * (26 + k * 22), p.y - 2 - k * 16 + ((i * 7) % 11) - 5, 3 + k * 4, `rgba(255,245,220,${0.7 * (1 - k)})`); }
  } }];
  items.sort((a, b) => a.y - b.y).forEach((q) => q.draw());
  line(g, [{ x: p.x, y: p.y - 6 }, { x: (p.x + io.x) / 2, y: (p.y + io.y) / 2 + 14 }, { x: io.x, y: io.y }], "#6e5436aa", 2);
  for (const q of s.list) if (q.state !== "hidden") text(g, q.state === "found" ? "found" : "eaten", q.x, q.y + 28, 13, CREAM, "center", true);
  note(g, s.dig > 0 ? "Digging..." : rooting ? "It roots: dig now!" : w > 0.6 ? "Hot! It snuffles hard" : w > 0.25 ? "Warmer" : "Cold");
  meter(g, 20, 350, 150, w, "Snuffling", "#d9802a");
  meter(g, 470, 350, 150, 1 - s.time / s.limit, "Daylight", "#d9a020");
};
