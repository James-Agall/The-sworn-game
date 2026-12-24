// Q7b.2: an evening serves ten orders; the hero beats the innkeeper alone; the house's name brings visitors.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { state } from "./src/state.js";
import { fameVisitors, miniSave } from "./src/minigames/save.js";
import { visitorCap } from "./src/visitors.js";
import { bench, finishTest, ok, playRound } from "./mini-lab.mts";

const runs = [1, 2, 3, 4, 5, 6].map((seed) => botRound(MINI_GAMES.kitchen, { seed, ease: 1 }, 1));
ok(runs.every((r) => r.score() >= 85 && r.s.tickets.every((t: any) => t.q > 0)), "good play serves all ten orders");
const idle = (cfg: any) => { const r = new MiniRound(MINI_GAMES.kitchen, cfg); while (!r.over) r.step(); return r; };
ok(idle({ seed: 1, ease: 1 }).score() < 5, "the innkeeper alone serves nobody in time");
// Takes everything to the hearth and forgets it.
const p = bench(TileType.Tavern, { inside: false }), cap = () => visitorCap(0, { x: 16, y: 24, level: 1 } as any, [{ w: 1 }]), before = cap();
const gold = state.stock.gold, food = state.stock.grain;
const r = playRound(p, "kitchen");
ok(state.stock.gold > gold + 40 && state.stock.grain === food - 10, r.text);
playRound(p, "kitchen");
ok(fameVisitors() >= 1 && cap() > before, `its name brings guests: ${before} -> ${cap()} at a time`);
const fame = miniSave().fame!;
playRound(p, "kitchen", { play: idle });
ok(miniSave().fame! < fame, "a bad evening costs the name");
state.stock.grain = state.stock.meat = state.stock.fruit = 0;
finishTest();
