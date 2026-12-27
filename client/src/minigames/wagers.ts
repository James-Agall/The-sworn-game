// Q7b.3 Dice and cards: the drawing.
import { NATURES, ROUNDS, isDice, type Wagers } from "@colony/shared/minigames/wagers";
import { art, BAD, box, CREAM, disc, fit, GOOD, ground, INK, note, text, type G, type View } from "./draw";

const NAME = (n: number) => (n === 14 ? "A" : n === 13 ? "K" : n === 12 ? "Q" : n === 11 ? "J" : `${n}`);
function card(g: G, x: number, y: number, n: number | null) {
  if (fit(g, n === null ? "wagers/card_back" : "wagers/card_blank", x - 36, y - 54, 72, 108)) {
    if (n === null) return;
    // Odd red, even dark, as ever; the suits only dress the card.
    const color = n % 2 ? "#a02a1c" : INK, suit = `wagers/suit_${["cup", "sword", "coin", "staff"][n % 4]}`;
    text(g, NAME(n), x, y - 12, 34, color, "center", true);
    art(g, suit, x, y + 24, 26);
    text(g, NAME(n), x - 23, y - 39, 14, color, "center", true);
    return;
  }
  box(g, x - 34, y - 48, 68, 96, n === null ? "#7a3a2c" : "#fff8e6", INK, 7, 3);
  if (n === null) { for (let i = 0; i < 3; i++) disc(g, x, y - 26 + i * 26, 9, "#00000000", "#e0b06a", 3); return; }
  text(g, NAME(n), x, y, 34, n % 2 ? "#a02a1c" : INK, "center", true);
  text(g, NAME(n), x - 22, y - 34, 14, n % 2 ? "#a02a1c" : INK, "center", true);
}
function die(g: G, x: number, y: number, n: number) {
  if (art(g, `wagers/die${n}`, x, y, 48)) return;
  box(g, x - 20, y - 20, 40, 40, "#f4ead0", INK, 7, 2);
  const at = [[0, 0], [-10, -10], [10, 10], [10, -10], [-10, 10], [-10, 0], [10, 0]];
  for (const i of [[], [0], [1, 2], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]][n]) disc(g, x + at[i][0], y + at[i][1], 4, INK);
}
const choice = (g: G, x: number, s: string) => { box(g, x - 130, 312, 260, 44, "#6e5436", "#e0c088", 8, 3); text(g, s, x, 335, 17, CREAM, "center", true); };
export const view: View<Wagers> = (g, s, _io, t) => {
  ground(g, "wood");
  disc(g, 320, 190, 172, "#7a5230", INK, 5);
  const dice = isDice(s), shown = s.wait > 0;
  text(g, `${s.name}, ${NATURES[s.nature].say}`, 320, 58, 15, CREAM, "center", true);
  if (dice) {
    note(g, shown ? s.last : `Beat ${s.target}, not over 21`);
    s.dice.forEach((d, i) => die(g, 320 - (s.dice.length - 1) * 23 + i * 46, 190, d));
    text(g, `Your dice: ${s.sum}`, 320, 245, 18, CREAM, "center", true);
    text(g, `Theirs: ${s.target}`, 320, 128, 18, CREAM, "center", true);
    choice(g, 160, "1  Throw another");
    choice(g, 480, "2  Stand");
  } else {
    note(g, shown ? s.last : s.hand.bets ? "They bet. Call or fold?" : "They check. Show your card");
    // The twitch: the back of their card trembles.
    card(g, 260 + (s.hand.twitch && !shown ? 3 * Math.sin(t * 38) * (Math.sin(t * 3) > 0 ? 1 : 0) : 0), 160, shown ? s.hand.theirs : null);
    card(g, 380, 200, s.hand.mine);
    text(g, "Theirs", 260, 224, 14, CREAM);
    text(g, "Yours", 380, 264, 14, CREAM);
    if (s.hand.bets) for (let i = 0; i < 3; i++) art(g, "wagers/chip", 190, 172 - i * 9, 34) || disc(g, 190, 170 - i * 7, 12, "#e0b030", INK);
    choice(g, 160, s.hand.bets ? "1  Call" : "1  Show");
    choice(g, 480, s.hand.bets ? "2  Fold" : "2  Show");
  }
  text(g, `Round ${Math.min(ROUNDS, s.round + 1)} of ${ROUNDS}`, 70, 110, 14, CREAM);
  text(g, `${s.chips >= 0 ? "+" : ""}${s.chips} gold`, 570, 110, 20, s.chips >= 0 ? "#d8f0a0" : "#ffb8a0", "center", true);
  if (shown && s.result) disc(g, 570, 140, 7, s.result > 0 ? GOOD : BAD, INK);
};
