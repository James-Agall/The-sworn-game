// Q7b.29 Sparring: the drawing. The sergeant is the game's own militia sprite.
import { current, type Move, type Sparring } from "@colony/shared/minigames/sparring";
import { art, CREAM, disc, ground, INK, meter, note, sprite, text, type View } from "./draw";

const COLOR: Record<Move, string> = { swing: "#d0402c", guard: "#4a78b8", lunge: "#e0a828" };
const SAY: Record<Move, string> = { swing: "Swing: parry (Space)", guard: "Guard up: break it (Right)", lunge: "Lunge: shove (Left)" };
export const view: View<Sparring> = (g, s, _io, t) => {
  ground(g, "dirt");
  disc(g, 320, 235, 175, "#b48a5866", "#6e543688", 6);
  const b = current(s), on = b && s.time >= b.at - b.wind, left = b ? b.at - s.time : 9, x = 320, y = 195;
  note(g, s.counter ? "An opening: strike! (Space)" : on ? SAY[b!.move] : "Watch the sergeant...");
  const wind = on ? 1 - Math.max(0, left) / b!.wind : 0;
  const frame = !on || b!.move !== "swing" ? "/sprites/knight.png" : `/sprites/knightAttack${Math.min(3, Math.floor((b!.feint && wind < 0.75 ? wind * 0.6 : wind) * 4))}.png`;
  // Painted: the blow from above only shows once it is really coming; a feint hangs back.
  const said = s.last && s.time - s.last.time < 0.35 ? s.last.text : "", rise = b?.feint && wind < 0.75 ? 0.45 : 0.25;
  const pose = /Counter/.test(said) ? "hit" : s.counter ? "open" : on && b!.move === "lunge" && wind > 0.35 ? "lunge" : on && b!.move === "swing" && wind > rise ? "high" : said && !on ? "low" : "idle";
  art(g, `sparring/sergeant_${pose}`, x, y - 8 + 2 * Math.sin(t * 3) + (pose === "lunge" ? 14 * wind : 0), 196 + (pose === "lunge" ? 26 * wind : 0)) || sprite(g, frame, x + (on && b!.move === "lunge" ? -30 * wind : 0), y + (on && b!.move === "lunge" ? 26 * wind : 0) + 2 * Math.sin(t * 3), 130, s.counter ? 0.16 : 0);
  if (on) {
    // The ring closes on the moment to answer.
    const r = 60 + Math.max(0, left) * 95;
    disc(g, x, y, 60, "#00000000", CREAM, 3);
    disc(g, x, y, r, "#00000000", COLOR[b!.move], 7);
    if (b!.move === "guard") { disc(g, x - 26, y + 18, 26, "#8a5a30", INK, 4); disc(g, x - 26, y + 18, 8, "#c8c4ba", INK); }
  }
  if (s.last && s.time - s.last.time < 0.7) text(g, s.last.text, 320, 92 - (s.time - s.last.time) * 14, 24, /Perfect|Good|Counter/.test(s.last.text) ? "#e2ffb0" : "#ffb8a0", "center", true);
  art(g, "sparring/own_shield", 255, 350, 120);
  meter(g, 20, 354, 160, s.beats.filter((q) => q.q !== undefined).length / s.beats.length, "The bout");
  text(g, `Counters ${s.counters}`, 400, 358, 16, CREAM, "center", true);
  text(g, `Taken ${s.hurt}`, 540, 358, 16, CREAM, "center", true);
};
