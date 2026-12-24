// Q7b.29 Sparring: the drawing. The sergeant is the game's own militia sprite.
import { current, type Move, type Sparring } from "@colony/shared/minigames/sparring";
import { CREAM, INK, disc, ground, meter, note, sprite, text, type View } from "./draw";

const COLOR: Record<Move, string> = { swing: "#d0402c", guard: "#4a78b8", lunge: "#e0a828" };
const SAY: Record<Move, string> = { swing: "Swing: parry (Space)", guard: "Guard up: break it (Right)", lunge: "Lunge: shove (Left)" };
export const view: View<Sparring> = (g, s, _io, t) => {
  ground(g, "dirt");
  disc(g, 320, 235, 175, "#b48a58", "#6e5436", 6);
  disc(g, 320, 235, 160, "#c49a66");
  const b = current(s), on = b && s.time >= b.at - b.wind, left = b ? b.at - s.time : 9, x = 320, y = 195;
  note(g, s.counter ? "An opening: strike! (Space)" : on ? SAY[b!.move] : "Watch the sergeant...");
  const wind = on ? 1 - Math.max(0, left) / b!.wind : 0;
  const frame = !on || b!.move !== "swing" ? "/sprites/knight.png" : `/sprites/knightAttack${Math.min(3, Math.floor((b!.feint && wind < 0.75 ? wind * 0.6 : wind) * 4))}.png`;
  sprite(g, frame, x + (on && b!.move === "lunge" ? -30 * wind : 0), y + (on && b!.move === "lunge" ? 26 * wind : 0) + 2 * Math.sin(t * 3), 130, s.counter ? 0.16 : 0);
  if (on) {
    // The ring closes on the moment to answer.
    const r = 60 + Math.max(0, left) * 95;
    disc(g, x, y, 60, "#00000000", CREAM, 3);
    disc(g, x, y, r, "#00000000", COLOR[b!.move], 7);
    if (b!.move === "guard") { disc(g, x - 26, y + 18, 26, "#8a5a30", INK, 4); disc(g, x - 26, y + 18, 8, "#c8c4ba", INK); }
  }
  if (s.last && s.time - s.last.time < 0.7) text(g, s.last.text, 320, 92 - (s.time - s.last.time) * 14, 24, /Perfect|Good|Counter/.test(s.last.text) ? "#e2ffb0" : "#ffb8a0", "center", true);
  meter(g, 20, 354, 160, s.beats.filter((q) => q.q !== undefined).length / s.beats.length, "The bout");
  text(g, `Counters ${s.counters}`, 400, 358, 16, CREAM, "center", true);
  text(g, `Taken ${s.hurt}`, 540, 358, 16, CREAM, "center", true);
};
