// Q7b.20: good play gets more charcoal from the same wood; an unplugged flame loses wood.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { itemCount } from "./src/items.js";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("charcoal");
const burn = (idle: boolean) => {
  const p = bench(TileType.CharcoalBurner);
  restock("charcoal");
  const wood = state.stock.wood;
  const r = playRound(p, "charcoal", { recipe: "charcoal", ...(idle ? { play: (cfg: any) => { const q = new MiniRound(MINI_GAMES.charcoal, cfg); while (!q.over) q.step(); return q; } } : {}) });
  return { score: r.score, made: itemCount("charcoal"), wood: wood - state.stock.wood };
};
const good = burn(false), idle = burn(true);
ok(good.made > idle.made, `well kept: ${good.made} charcoal from ${good.wood} wood; left alone: ${idle.made}`);
ok(idle.wood > good.wood, `flames left to burn cost wood (${idle.wood} against ${good.wood})`);
finishTest();
