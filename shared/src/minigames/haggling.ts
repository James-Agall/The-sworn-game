// Q7b.34 Haggling: offer and counter, with an eye on the merchant's mood. Walking away is a bluff: a merchant who still
// likes you calls you back with a better price; one who does not lets you go. What the best deal is worth (the most off
// the price) comes from the server, within the rule that no buying and selling back ever pays (shared/src/shops.ts).
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export const sample = { name: "the merchant", width: 0.05, opinion: 20 };
export const BAR = { x: 110, w: 420, y: 250 };
// Prices run 0 (their asking price) .. 1 (the least they could ever take).
export interface Haggling { name: string; width: number; ask: number; floor: number; mood: number; mine: number; time: number; say: string; over?: "deal" | "gone"; walked: boolean; offers: number; after: number }
export const offerAt = (x: number) => clamp((x - BAR.x) / BAR.w, 0, 1);
const close = (s: Haggling, how: "deal" | "gone", say: string) => { s.over = how; s.say = say; };
// Their face gives away how near the floor they are.
export const look = (s: Haggling) => (s.mood < 0.25 ? "They redden and grip the counter" : s.floor - s.ask < 0.12 ? "They wring their hands: there is little left to give" : s.mood > 0.65 ? "They smile and lean in" : "They look you over");
export const game: MiniGame<Haggling> = {
  id: "haggling", item: "Q7b.34", label: "Haggling", tiles: [], skill: "speech", seconds: 60, pays: "other",
  help: ["The bar is the price: their asking price on the left, a steal on the right. Click it to make an offer.", "Each offer, they come some way towards you. A shameless one spoils their mood.", "Press 1 (or the left button) to shake hands on their price, 2 to walk away.", "Walking away is a bluff: if they still like you they call you back, once, with a better price."],
  init(rng, cfg) {
    const d = { ...sample, ...cfg.data };
    return { name: d.name, width: d.width, ask: 0, floor: rng.range(0.62, 0.95), mood: clamp(0.62 + d.opinion / 300 + 0.1 * (cfg.ease - 1), 0, 1), mine: 0, time: 0, say: "What will you give me?", walked: false, offers: 0, after: 0 };
  },
  step(s) { s.time += MINI_DT; if (s.over) s.after += MINI_DT; else s.mood = Math.max(0, s.mood - 0.004 * MINI_DT); },
  input(s, i) {
    if (i.e !== "down" || s.over) return;
    const k = i.k === "a" && i.y > 310 ? (i.x < 320 ? "1" : "2") : i.k;
    if (k === "1") return close(s, "deal", "Done! Your hand on it.");
    if (k === "2") {
      if (s.walked || s.mood < 0.35) return close(s, "gone", "Go, then. I have other buyers.");
      s.walked = true;
      s.ask += (s.floor - s.ask) * 0.6;
      s.mood -= 0.12;
      s.say = "Wait, wait! Come back. For you, a little less.";
      return;
    }
    if (k !== "a" || Math.abs(i.y - BAR.y) > 50) return;
    const o = offerAt(i.x), gap = o - s.ask;
    s.mine = o;
    s.offers++;
    if (gap <= 0.02) { s.ask = Math.max(s.ask, o); return close(s, "deal", "Done! I can live with that."); }
    // Too greedy an offer insults; a fair step draws them on.
    s.mood -= 0.05 + Math.max(0, gap - 0.3) * 0.9 + (o > s.floor ? 0.08 : 0);
    if (s.mood <= 0) return close(s, "gone", "Enough! You insult me.");
    if (o <= s.floor) s.ask += Math.min(gap, (s.floor - s.ask) * 0.38 + 0.03);
    else s.ask += (s.floor - s.ask) * 0.3;
    s.ask = Math.min(s.ask, s.floor);
    s.say = gap > 0.4 ? "Are you mad? I have mouths to feed!" : s.floor - s.ask < 0.12 ? "That is my last word, near enough." : "Hm. Meet me a little nearer.";
  },
  done: (s) => s.after > 1,
  // How near their floor the price was shaken on; nothing if the deal fell through.
  score: (s) => (s.over === "gone" ? 0 : 100 * clamp((s.ask / s.floor) * (s.over ? 1.04 : 0.8), 0, 1)),
  bot(s, t, io) {
    for (const k of ["1", "2", "a"] as const) if (io.held.has(k)) return [["up", k]];
    if (t % 15 || s.over) return [];
    if (s.floor - s.ask < 0.06) return [["down", "1"]];
    if (s.mood < 0.42 && !s.walked && s.mood >= 0.36) return [["down", "2"]];
    if (s.mood < 0.16) return [["down", "1"]];
    return [["down", "a", BAR.x + BAR.w * Math.min(1, s.ask + 0.28), BAR.y]];
  },
};
