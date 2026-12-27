// Q7b.2: an evening serves ten orders; the hero beats the innkeeper alone; the house's name brings visitors.
import { TileType } from "@colony/shared/protocol";
import { DISHES } from "@colony/shared/cooking";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { itemCount } from "./src/items.js";
import { state } from "./src/state.js";
import { fameVisitors, miniSave } from "./src/minigames/save.js";
import { visitorCap } from "./src/visitors.js";
import { bench, finishTest, ok, playRound, restock } from "./mini-lab.mts";

const runs = [1, 2, 3, 4, 5, 6].map((seed) => botRound(MINI_GAMES.kitchen, { seed, ease: 1 }, 1));
ok(runs.every((r) => r.score() >= 85 && r.s.tickets.every((t: any) => t.q > 0)), "good play serves all ten orders");
const idle = (cfg: any) => { const r = new MiniRound(MINI_GAMES.kitchen, cfg); while (!r.over) r.step(); return r; };
ok(idle({ seed: 1, ease: 1 }).score() < 5, "the innkeeper alone serves nobody in time");
// Takes everything to the hearth and forgets it.
restock("flour");
const p = bench(TileType.Tavern, { inside: false }), cap = () => visitorCap(0, { x: 16, y: 24, level: 1 } as any, [{ w: 1 }]), before = cap();
const gold = state.stock.gold, food = state.stock.grain;
const r = playRound(p, "kitchen");
const book = r.round.s.tickets.filter((t: any) => r.round.s.menu[t.dish].id).length;
ok(state.stock.gold > gold + 40 && food - state.stock.grain === 10 - book && book > 0, r.text);
// The recipe book's dishes: from their own goods, never more than the stores can spare, and dearer.
{
  const q = bench(TileType.Tavern, { inside: false });
  state.progress.recipeBook = ["pumpkinBread", "turnipStew", "fruitTart", "peasePottage"];
  const has = () => ({ flour: itemCount("flour"), pumpkin: itemCount("pumpkin"), turnip: itemCount("turnip") }), was = has(), coin = state.stock.gold;
  const e = playRound(q, "kitchen"), s = e.round.s, made = (id: string) => s.tickets.filter((t: any) => t.q > 0 && s.menu[t.dish].id === id).length, now = has();
  ok(s.menu.length === 4 && s.menu[0].id === "pumpkinBread" && s.menu.every((d: any, i: number) => s.tickets.filter((t: any) => t.dish === i).length <= (d.n ?? 99)), `the menu: ${s.menu.map((d: any) => `${d.name}${d.n ? ` (${d.n})` : ""}`).join(", ")}`);
  ok(was.pumpkin - now.pumpkin === made("pumpkinBread") && was.turnip - now.turnip === 2 * made("turnipStew") && was.flour - now.flour === 2 * made("pumpkinBread") + 2 * made("meatPie"), `goods used: ${JSON.stringify(was)} to ${JSON.stringify(now)}`);
  const dear = state.stock.gold - coin;
  const plain = bench(TileType.Tavern, { inside: false });
  state.progress.recipeBook = undefined;
  restock("flour");
  const before = state.stock.gold;
  const f = playRound(plain, "kitchen");
  ok(f.round.s.menu.every((d: any) => !d.id) && dear > state.stock.gold - before, `${e.text} Plain food only: ${f.text}`);
  ok(Object.values(DISHES).filter((d) => d.price).every((d) => d.price! > 3), "every book dish sells dearer than plain food");
}
playRound(p, "kitchen");
ok(fameVisitors() >= 1 && cap() > before, `its name brings guests: ${before} -> ${cap()} at a time`);
const fame = miniSave().fame!;
playRound(p, "kitchen", { play: idle });
ok(miniSave().fame! < fame, "a bad evening costs the name");
state.stock.grain = state.stock.meat = state.stock.fruit = 0;
finishTest();
