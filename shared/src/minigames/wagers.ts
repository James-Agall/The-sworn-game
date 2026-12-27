// Q7b.3 Tavern games: three throws of the dice (press your luck against a set total) and three hands of cards against a
// townsman who bluffs by their nature. Small stakes in chips; the server pays them out in gold, capped.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame, type Rng } from "./engine.js";

export type Nature = "bold" | "honest" | "timid" | "sly";
// How often each kind bets high on a poor hand, and how often it shows (a twitch) when it does.
export const NATURES: Record<Nature, { bluff: number; tell: number; say: string }> = {
  bold: { bluff: 0.6, tell: 0.75, say: "bold: bets big on anything" },
  honest: { bluff: 0.08, tell: 0.95, say: "honest: rarely bluffs" },
  timid: { bluff: 0.2, tell: 0.95, say: "timid: hands shake on a bluff" },
  sly: { bluff: 0.5, tell: 0.45, say: "sly: bluffs, and hides it well" },
};
export const sample = { name: "Old Tam", nature: "bold" as Nature };
export const ROUNDS = 6, STAKE = 2;
export interface Hand { mine: number; theirs: number; bets: boolean; twitch: boolean }
export interface Wagers { name: string; nature: Nature; round: number; chips: number; most: number; target: number; sum: number; dice: number[]; rolls: number[]; hand: Hand; hands: Hand[]; targets: number[]; wait: number; last: string; time: number; result?: number }
export const isDice = (s: Wagers) => s.round % 2 === 0;
const makeHand = (rng: Rng, n: Nature): Hand => {
  const mine = rng.int(2, 14), theirs = rng.int(2, 14), bluff = theirs < 9 && rng() < NATURES[n].bluff;
  return { mine, theirs, bets: theirs >= 9 || bluff, twitch: bluff ? rng() < NATURES[n].tell : rng() < 0.08 };
};
function end(s: Wagers, won: number, text: string) {
  s.chips += won;
  s.last = text;
  s.wait = 1.4;
  s.result = won;
}
export const game: MiniGame<Wagers> = {
  id: "wagers", item: "Q7b.3", label: "Dice and cards", tiles: [TileType.Tavern], skill: "speech", seconds: 90, pays: "other",
  help: ["Dice: beat their total. 1 (or click left) throws another die, 2 (or click right) stands. Over 21 you lose the throw.", "Cards: the higher card wins. If they bet, 1 calls the bet and 2 folds.", "Watch their hands: a twitch often means a bluff, and some folk bluff more than others.", "Winning, or buying a round when you lose, loosens tongues: you hear a rumour, and it is true."],
  init(rng, cfg) {
    const { name, nature } = { ...sample, ...cfg.data };
    const hands = Array.from({ length: ROUNDS / 2 }, () => makeHand(rng, nature)), targets = Array.from({ length: ROUNDS / 2 }, () => rng.int(14, 18));
    return { name, nature, round: 0, chips: 0, most: 0, target: targets[0], targets, sum: 0, dice: [], rolls: Array.from({ length: 60 }, () => rng.int(1, 6)), hand: hands[0], hands, wait: 0, last: "", time: 0 };
  },
  step(s) {
    s.time += MINI_DT;
    if (s.wait <= 0) return;
    s.wait -= MINI_DT;
    if (s.wait > 0) return;
    s.round++;
    s.sum = 0;
    s.dice = [];
    s.result = undefined;
    s.target = s.targets[Math.floor(s.round / 2)] ?? 0;
    s.hand = s.hands[Math.floor(s.round / 2)] ?? s.hand;
  },
  input(s, i) {
    if (i.e !== "down" || s.wait > 0 || s.round >= ROUNDS) return;
    const k = i.k === "1" || i.k === "2" ? i.k : i.k === "a" ? (i.x < 320 ? "1" : "2") : "";
    if (!k) return;
    if (isDice(s)) {
      if (k === "1") {
        const d = s.rolls.shift()!;
        s.dice.push(d);
        s.sum += d;
        if (s.sum > 21) end(s, -STAKE, `${s.sum}: too many!`);
        else if (s.sum === 21) end(s, STAKE + 1, "Twenty-one!");
      } else if (s.dice.length) end(s, s.sum > s.target ? STAKE : s.sum === s.target ? 0 : -STAKE, `${s.sum} against ${s.target}`);
      return;
    }
    const h = s.hand;
    if (!h.bets) end(s, h.mine > h.theirs ? 1 : h.mine === h.theirs ? 0 : -1, `They only check: ${h.mine} against ${h.theirs}`);
    else if (k === "2") end(s, -1, `You fold. They had ${h.theirs}`);
    else end(s, h.mine > h.theirs ? STAKE + 1 : h.mine === h.theirs ? 0 : -STAKE - 1, `You call: ${h.mine} against ${h.theirs}`);
  },
  done: (s) => s.round >= ROUNDS,
  // Even: 50. Every chip won or lost: 7.
  score: (s) => 50 + s.chips * 7,
  // Good play by what can be seen: the total, the card, the twitch, the nature.
  bot(s, t, io) {
    for (const k of ["1", "2"] as const) if (io.held.has(k)) return [["up", k]];
    if (t % 12 || s.wait > 0) return [];
    if (isDice(s)) return [["down", s.sum <= Math.max(15, s.target) && s.sum <= s.target ? "1" : "2"]];
    const { mine, twitch } = s.hand;
    return [["down", twitch || mine >= (NATURES[s.nature].bluff > 0.4 ? 10 : 12) ? "1" : "2"]];
  },
};
