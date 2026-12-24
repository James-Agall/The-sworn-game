// Q7b.32: a caught scout puts off the next raid by a day; fines for the rest; the honest must be let through.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { miniEffect } from "./src/minigames/save.js";
import { raidGroups, state } from "./src/state.js";
import { raidPutOff } from "./src/sim.js";
import { bench, finishTest, ok, playRound } from "./mini-lab.mts";

ok([1, 2, 3, 4, 5].every((seed) => botRound(MINI_GAMES.gatewatch, { seed, ease: 1 }, 1).score() === 100), "the notice is always enough to tell");
const all = (k: "1" | "2") => (cfg: any) => { const r = new MiniRound(MINI_GAMES.gatewatch, cfg); while (!r.over) { r.push("up", k, 9, 9); r.push("down", k, 9, 9); r.step(); } return r; };
let p = bench(TileType.CityWatch, { inside: false }), gold = state.stock.gold;
const open = playRound(p, "gatewatch", { play: all("1") });
ok(open.score === 60 && !miniEffect("raidDelay") && state.stock.gold === gold, `an open gate: ${open.text}`);
const shut = playRound(p, "gatewatch", { play: all("2") }), took = state.stock.gold - gold;
p = bench(TileType.CityWatch, { inside: false });
gold = state.stock.gold;
const good = playRound(p, "gatewatch");
ok(state.stock.gold - gold > took && shut.score === 40, `${good.text} Holding everybody pays ${took}`);
ok(raidPutOff() && !raidPutOff() && raidGroups.size === 0, "one raid is put off, the next is not");
playRound(p, "gatewatch");
state.cycleTick += 3 * GAME_DAY_TICKS;
ok(!raidPutOff(), "an old catch does not help for ever");
finishTest();
