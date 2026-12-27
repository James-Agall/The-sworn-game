// Q7b.14 Hunting: the drawing.
import { SHOT_RANGE, heart, scent, type Hunting } from "@colony/shared/minigames/hunting";
import { art, BAD, CREAM, disc, GOOD, ground, INK, line, meter, note, poly, sprite, text, type G, type View } from "./draw";

function print(g: G, x: number, y: number, a: number, dark: number, sharp: number) {
  if (art(g, `hunting/track${sharp > 0.8 ? 0 : 1}`, x, y, 26, a + Math.PI / 2, Math.min(1, dark + 0.12))) return;
  g.save();
  g.translate(x, y);
  g.rotate(a + Math.PI / 2);
  for (const k of [-1, 1]) {
    g.beginPath();
    g.ellipse(k * 5, 0, 4, 10, k * -0.16, 0, Math.PI * 2);
    g.fillStyle = `rgba(35,22,12,${dark})`;
    g.fill();
    if (sharp > 0.8) { g.strokeStyle = "rgba(20,10,4,0.9)"; g.lineWidth = 1.2; g.stroke(); }
  }
  g.restore();
}
export const view: View<Hunting> = (g, s, io, t) => {
  if (s.phase === "track") {
    ground(g, "dirt");
    note(g, "Which trail is the freshest? Click it");
    for (const q of s.trails) for (let i = -3; i <= 3; i++) {
      const d = i * 38, side = i % 2 ? 9 : -9;
      print(g, q.x + Math.cos(q.a) * d - Math.sin(q.a) * side, q.y + Math.sin(q.a) * d + Math.cos(q.a) * side, q.a, 0.25 + q.fresh * 0.6 - (q.fresh < 0.8 ? 0.12 * Math.abs(i % 2) : 0), q.fresh);
      if (q.fresh < 0.7) disc(g, q.x + Math.cos(q.a) * d + 5, q.y + Math.sin(q.a) * d, 3, "#93734c");
    }
    return;
  }
  ground(g, "grass");
  const d = s.deer, gap = Math.hypot(d.x - s.you.x, d.y - s.you.y);
  note(g, s.phase === "end" ? (s.result === "clean" ? "A clean kill" : s.result === "wounded" ? "Wounded: it runs" : s.result === "missed" ? "Missed" : "It is off!") : gap < SHOT_RANGE ? "In range: stand still, aim at the heart, press Space" : scent(s) > 0.45 ? "It can smell you: get round, downwind" : "Creep closer");
  for (let i = 0; i < 16; i++) sprite(g, i % 3 ? "/sprites/tallGrass.png" : "/sprites/bush3.png", (i * 173) % 640, 60 + ((i * 97) % 300), i % 3 ? 26 : 40, 0, 0.85);
  // Scent drifting off you.
  if (s.phase === "stalk") for (let i = 0; i < 7; i++) { const k = (t * 0.5 + i / 7) % 1; disc(g, s.you.x + Math.cos(s.wind + 0.25 * Math.sin(i * 3)) * k * 170, s.you.y + Math.sin(s.wind + 0.25 * Math.sin(i * 3)) * k * 170, 6 + 9 * k, `rgba(255,240,200,${0.26 * (1 - k)})`); }
  if (s.result === "clean") sprite(g, "/sprites/deerFallen.png", d.x, d.y, 62, 0, 1, d.face > 0);
  else sprite(g, s.phase === "end" ? `/sprites/deerRun${Math.floor(t * 10) % 4}.png` : `/sprites/deerGraze${s.alarm > 0.5 ? 0 : 1}.png`, d.x, d.y, 62, 0, 1, d.face > 0);
  if (s.alarm > 0.5 && s.phase === "stalk") text(g, "!", d.x, d.y - 46, 26, "#ffdf7a", "center", true);
  if (!art(g, "hunting/hunter_top", s.you.x, s.you.y, 46, Math.atan2(d.y - s.you.y, d.x - s.you.x) + Math.PI / 2)) disc(g, s.you.x, s.you.y, 12, "#4a5a2c", INK, 3), disc(g, s.you.x, s.you.y, 5, "#7c8f4a");
  disc(g, s.you.x, s.you.y, SHOT_RANGE, "#00000000", gap < SHOT_RANGE ? "#c9f28a88" : "#fff1cf44", 2);
  if (s.phase === "stalk" && gap < SHOT_RANGE) {
    const h = heart(s), r = 11 * s.ease + (1 - s.steady) * 9;
    disc(g, io.x, io.y, r, "#00000000", Math.hypot(io.x - h.x, io.y - h.y) < 11 * s.ease ? "#c9f28a" : CREAM, 2);
    line(g, [{ x: io.x - r - 5, y: io.y }, { x: io.x + r + 5, y: io.y }], CREAM, 1.5);
    line(g, [{ x: io.x, y: io.y - r - 5 }, { x: io.x, y: io.y + r + 5 }], CREAM, 1.5);
  }
  if (s.shot && s.after < 0.35) line(g, [{ x: s.you.x, y: s.you.y }, s.shot], "#fff1cf", 2);
  const c = { x: 590, y: 70 }, w = s.wind;
  disc(g, c.x, c.y, 26, "#fff4d8cc", INK);
  line(g, [{ x: c.x - Math.cos(w) * 18, y: c.y - Math.sin(w) * 18 }, { x: c.x + Math.cos(w) * 12, y: c.y + Math.sin(w) * 12 }], INK, 4);
  poly(g, [{ x: c.x + Math.cos(w) * 22, y: c.y + Math.sin(w) * 22 }, { x: c.x + Math.cos(w + 2.5) * 11, y: c.y + Math.sin(w + 2.5) * 11 }, { x: c.x + Math.cos(w - 2.5) * 11, y: c.y + Math.sin(w - 2.5) * 11 }], INK);
  text(g, "Wind", c.x, c.y + 38, 13, CREAM, "center", true);
  meter(g, 20, 352, 150, s.alarm, "Its alarm", s.alarm > 0.6 ? BAD : GOOD);
};
