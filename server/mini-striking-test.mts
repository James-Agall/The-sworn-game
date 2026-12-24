// Q7b.28: the coins' quality, and so their gold, follows the strike.
import { TileType } from "@colony/shared/protocol";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("striking");
const gold = [1, 0].map((good) => {
  const p = bench(TileType.Mint), had = state.stock.gold;
  const r = playRound(p, "striking", { recipe: "coins", good });
  ok(state.stock.gold > had, `score ${r.score} (grade ${r.grade}): ${state.stock.gold - had} gold`);
  return state.stock.gold - had;
});
ok(gold[0] > gold[1], "a clean strike makes more gold of the same metal");
finishTest();
