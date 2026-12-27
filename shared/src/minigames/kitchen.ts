// Q7b.2 Tavern kitchen: orders come in as tickets that lose patience. Fetch, chop, cook, serve; never burn it. The
// innkeeper works beside you: slower, but they chop what lies on the board and lift a pot that is ready.
import { DISHES as BOOK, type CommonDishId } from "../cooking.js";
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export type Stage = "raw" | "chopped" | "cooked" | "burnt";
// A dish on the evening's menu: what it needs doing; id, n: one from the recipe book (cooking.ts), and how many the stores
// can spare the goods for.
export interface MenuDish { name: string; chop: boolean; cook: boolean; icon: string; id?: CommonDishId; n?: number }
export const BOOK_DISHES: Record<CommonDishId, { chop: boolean; cook: boolean; icon: string }> = {
  meatPie: { chop: true, cook: true, icon: "icons/item_flatbread" },
  peasePottage: { chop: false, cook: true, icon: "icons/item_gruel" },
  turnipStew: { chop: true, cook: true, icon: "icons/work_cooking" },
  pumpkinBread: { chop: true, cook: true, icon: "icons/item_bread" },
  fruitTart: { chop: true, cook: true, icon: "icons/item_flatbread" },
};
export const bookDish = (id: CommonDishId, n: number): MenuDish => ({ id, n, name: BOOK[id].label, ...BOOK_DISHES[id] });
// The dishes of the house, from plain food: always on the menu, or filling it.
export const DISHES: readonly MenuDish[] = [
  { name: "Pottage", chop: true, cook: true, icon: "crops/crop_wheat_stage5" },
  { name: "Roast", chop: false, cook: true, icon: "rabbitIdle" },
  { name: "Cheese board", chop: true, cook: false, icon: "icons/item_flatbread" },
];
export const menuOf = (book: MenuDish[]) => [...book, ...DISHES].slice(0, Math.max(DISHES.length, book.length + 1));
export const STATIONS = ["shelf", "board", "hearth", "counter"] as const;
export const STATION_X = [80, 235, 400, 560] as const;
export const ORDERS = 10;
export interface Food { dish: number; stage: Stage; work: number }
export interface Ticket { dish: number; at: number; patience: number; q?: number; made?: boolean }
export interface Kitchen { menu: MenuDish[]; tickets: Ticket[]; x: number; hand?: Food; board?: Food; pots: (Food | undefined)[]; time: number; helper: number; ease: number; burnt: number }
export const COOK = 4.5, CHOP = 1.1;
const ready = (s: Kitchen, f: Food) => f.stage === "cooked" || (f.stage === "chopped" && !s.menu[f.dish].cook);
export const waiting = (s: Kitchen) => s.tickets.filter((t) => t.q === undefined && t.at <= s.time);
export const burnAt = (s: Kitchen) => COOK + 4 * s.ease;
export const stationAt = (s: Kitchen) => { const i = STATION_X.findIndex((x) => Math.abs(x - s.x) < 46); return i < 0 ? undefined : STATIONS[i]; };
// What the shelf hands over next: the oldest order nobody has started.
export const nextUp = (s: Kitchen) => waiting(s).find((t) => !t.made);
// What a click does here, if anything.
function act(s: Kitchen) {
  const at = stationAt(s), h = s.hand;
  if (at === "shelf" && !h) { const t = nextUp(s); if (t) { t.made = true; s.hand = { dish: t.dish, stage: "raw", work: 0 }; } }
  else if (at === "shelf" && h) { again(s, h.dish); s.hand = undefined; }
  else if (at === "board") {
    if (h && !s.board && h.stage === "raw" && s.menu[h.dish].chop) { s.board = h; s.hand = undefined; }
    else if (!h && s.board?.stage === "chopped") { s.hand = s.board; s.board = undefined; }
  } else if (at === "hearth") {
    const free = s.pots.findIndex((p) => !p);
    if (h && free >= 0 && s.menu[h.dish].cook && h.stage === (s.menu[h.dish].chop ? "chopped" : "raw")) { s.pots[free] = { ...h, work: 0 }; s.hand = undefined; }
    else if (!h) {
      const i = [0, 1].filter((k) => s.pots[k] && s.pots[k]!.work >= COOK).sort((a, b) => s.pots[b]!.work - s.pots[a]!.work)[0];
      if (i === undefined) return;
      const f = s.pots[i]!;
      s.pots[i] = undefined;
      if (f.stage === "burnt") { s.burnt++; again(s, f.dish); } else s.hand = { ...f, stage: "cooked" };
    }
  } else if (at === "counter" && h && ready(s, h)) {
    const t = waiting(s).filter((q) => q.dish === h.dish)[0];
    if (!t) return;
    t.q = clamp(0.45 + 0.75 * (1 - (s.time - t.at) / t.patience), 0.45, 1);
    s.hand = undefined;
  }
}
// The dish is lost: its order must be started afresh.
function again(s: Kitchen, dish: number) { const t = s.tickets.find((q) => q.q === undefined && q.made && q.dish === dish); if (t) t.made = false; }
export const game: MiniGame<Kitchen> = {
  id: "kitchen", item: "Q7b.2", label: "Tavern kitchen", tiles: [TileType.Tavern], skill: "baking", seconds: 100, pays: "other",
  help: ["You go where the mouse points: shelf, board, hearth, counter. Click (or Space) to take, put down, lift or serve.", "Each order says what it needs: chop, cook, or both. Hold the button at the board to chop.", "Dishes from your recipe book use up their goods and sell dearer than plain food.", "A pot left too long burns. The innkeeper chops too, only slowly.", "Quick orders pay gold and tips; late and burnt ones cost the house its name, and guests with it."],
  init(rng, cfg) {
    let at = 1;
    const menu = menuOf(cfg.data?.menu ?? []), left = menu.map((d) => d.n ?? Infinity);
    const order = () => { const dish = rng.pick(menu.map((_, i) => i).filter((i) => left[i] > 0)); left[dish]--; return dish; };
    const tickets = Array.from({ length: ORDERS }, () => { const t = { dish: order(), at, patience: 24 * cfg.ease }; at += rng.range(3.6, 6); return t; });
    return { menu, tickets, x: 320, pots: [undefined, undefined], time: 0, helper: 0, ease: cfg.ease, burnt: 0 };
  },
  step(s, io) {
    s.time += MINI_DT;
    s.x += clamp(io.x - s.x, -330 * MINI_DT, 330 * MINI_DT);
    const b = s.board;
    if (b && b.stage === "raw") {
      b.work += MINI_DT * (stationAt(s) === "board" && io.held.has("a") ? 1 : 0.22);
      if (b.work >= CHOP) b.stage = "chopped";
    }
    for (const p of s.pots) if (p) { p.work += MINI_DT; if (p.work > burnAt(s)) p.stage = "burnt"; }
    for (const t of s.tickets) if (t.q === undefined && s.time > t.at + t.patience) t.q = 0;
  },
  input(s, i) { if (i.e === "down" && i.k === "a") act(s); },
  done: (s) => s.tickets.every((t) => t.q !== undefined),
  score: (s) => 100 * clamp((s.tickets.reduce((a, t) => a + (t.q ?? 0), 0) / ORDERS) * 1.12 - s.burnt * 0.03, 0, 1),
  bot(s, t, io) {
    const go = (k: number, press: boolean) => {
      const there = Math.abs(s.x - STATION_X[k]) < 30;
      return [["move", STATION_X[k], 260] as ["move", number, number], ...(io.held.has("a") ? (press && k === 1 && s.board?.stage === "raw" ? [] : [["up", "a"] as ["up", "a"]]) : there && press && t % 3 === 0 ? [["down", "a"] as ["down", "a"]] : [])];
    };
    const h = s.hand;
    if (h) {
      if (ready(s, h)) return go(3, true);
      if (h.stage === "raw" && s.menu[h.dish].chop) return go(1, !s.board);
      return go(2, s.pots.some((p) => !p));
    }
    if (s.pots.some((p) => p && p.work >= COOK - 0.6)) return go(2, s.pots.some((p) => p && p.work >= COOK));
    if (s.board) return go(1, true);
    if (nextUp(s) && s.pots.some((p) => !p)) return go(0, true);
    return go(s.pots.some((p) => p) ? 2 : 0, false);
  },
};
