// Q7b.12 Stables: the drawing. The horse is the game's own sprite; the rider's part is the lance and the reins.
import { BREAK_SECONDS, LANCE_X, targetX, type Stables } from "@colony/shared/minigames/stables";
import { art, BAD, box, CREAM, disc, fit, GOLD, GOOD, ground, INK, line, meter, note, poly, sprite, text, type View } from "./draw";

export const view: View<Stables> = (g, s, io, t) => {
  if (!s.joust && s.time < BREAK_SECONDS) {
    ground(g, "dirt");
    const buck = s.bucks.find((b) => s.time >= b.at - 0.15 && s.time < b.at + 0.5);
    note(g, buck ? (buck.push > 0 ? "It bucks right: lean left!" : "It bucks left: lean right!") : "Stay upright");
    let fence = true;
    for (let i = 0; i < 5; i++) fence = fit(g, "stables/fence", i * 137 - 24, 62, 160, 76) && fence;
    if (!fence) {
    for (let i = 0; i < 9; i++) box(g, 20 + i * 72, 78, 10, 60, "#6e5436", INK, 2);
    line(g, [{ x: 0, y: 95 }, { x: 640, y: 95 }], "#8a6a42", 8);
    line(g, [{ x: 0, y: 122 }, { x: 640, y: 122 }], "#8a6a42", 8);
    }
    sprite(g, "/sprites/animals/animal_horse_brown.png", 320 + (buck ? 10 * Math.sin(t * 24) : 0), 215 - (buck ? 14 * Math.abs(Math.sin(t * 9)) : 0), 170, buck ? 0.12 * Math.sign(buck.push) : 0);
    // How far you are out of the saddle.
    g.beginPath();
    g.arc(320, 330, 150, Math.PI * 1.18, Math.PI * 1.82);
    g.strokeStyle = CREAM;
    g.lineWidth = 12;
    g.stroke();
    g.beginPath();
    g.arc(320, 330, 150, Math.PI * (1.5 - 0.32 * 0.3 * s.ease), Math.PI * (1.5 + 0.32 * 0.3 * s.ease));
    g.strokeStyle = GOOD;
    g.stroke();
    const a = Math.PI * (1.5 + 0.32 * Math.max(-1, Math.min(1, s.lean)));
    disc(g, 320 + Math.cos(a) * 150, 330 + Math.sin(a) * 150, 13, Math.abs(s.lean) < 0.3 * s.ease ? GOLD : BAD, INK, 3);
    const hand = io.held.has("l") ? -1 : io.held.has("r") ? 1 : Math.max(-1, Math.min(1, (io.x - 320) / 130));
    line(g, [{ x: 320, y: 345 }, { x: 320 + hand * 90, y: 345 }], GOLD, 8);
    text(g, "Your lean", 320, 364, 13, CREAM, "center", true);
    meter(g, 20, 350, 150, s.time / BREAK_SECONDS, "Nearly broken in");
    if (s.thrown) text(g, `Thrown ${s.thrown}`, 580, 350, 15, "#ffc9b8", "center", true);
    return;
  }
  ground(g, "grass");
  note(g, "Put the point through each ring; strike the shield square");
  for (let i = 0; i < 12; i++) { const x = ((i * 70 - s.ride * 260) % 840 + 840) % 840 - 80; line(g, [{ x, y: 340 }, { x: x + 34, y: 340 }], "#ffffff44", 4); }
  for (const q of s.targets) {
    const x = targetX(s, q);
    if (x < -40 || x > 700) continue;
    // The quintain is one painted piece, its shield on the mark; the ring hangs from a post beside the lane.
    const post = q.kind !== "ring" && fit(g, "stables/quintain", x - 34, q.y - 48, 126, 118);
    line(g, [{ x: x + (post ? 0 : 26), y: post ? q.y + 60 : 60 }, { x: x + (post ? 0 : 26), y: 345 }], "#6e5436", 8);
    if (!post) line(g, [{ x: x + 26, y: q.y - 38 }, { x, y: q.y - 38 }], "#6e5436", 6);
    const hit = q.q !== undefined && q.q > 0.35;
    if (q.kind === "ring") { if (!hit && !art(g, "stables/ring", x, q.y - 12, 62)) { line(g, [{ x, y: q.y - 30 }, { x, y: q.y - 15 }], INK, 2); disc(g, x, q.y, 16, "#00000000", GOLD, 5); } }
    else if (post) { if (hit) disc(g, x, q.y, 9, "#7aa24a", INK); }
    else { poly(g, [{ x: x - 15, y: q.y - 24 }, { x: x + 15, y: q.y - 24 }, { x: x + 12, y: q.y + 12 }, { x, y: q.y + 26 }, { x: x - 12, y: q.y + 12 }], hit ? "#7aa24a" : "#a03a2c", INK, 3); disc(g, x, q.y, 6, CREAM, INK); }
    if (q.q !== undefined) text(g, q.q > 0.8 ? "Clean" : q.q > 0.35 ? "Hit" : q.kind === "ring" ? "Missed" : "Swung round!", x, q.y - 50, 14, CREAM, "center", true);
  }
  sprite(g, "/sprites/animals/animal_horse_brown.png", 90, 262 + 5 * Math.abs(Math.sin(s.ride * 9)), 130);
  const reach = Math.hypot(LANCE_X - 70, s.lance - 232);
  if (fit(g, "stables/lance", (70 + LANCE_X) / 2 - reach / 2, (232 + s.lance) / 2 - 8, reach, 16, { angle: Math.atan2(s.lance - 232, LANCE_X - 70) })) return;
  line(g, [{ x: 70, y: 232 }, { x: LANCE_X, y: s.lance }], INK, 9);
  line(g, [{ x: 70, y: 232 }, { x: LANCE_X, y: s.lance }], "#d8b27a", 6);
  disc(g, LANCE_X, s.lance, 5, "#d8dade", INK);
};
