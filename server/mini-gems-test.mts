// Q7b.27: the price follows the sparkle.
import { TileType } from "@colony/shared/protocol";
import { gradedWorth } from "./src/minigames/save.js";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("gems");
const worth = [1, 0].map((good) => {
  const p = bench(TileType.LuxuryWorkshop), had = state.stock.luxuryItems;
  const r = playRound(p, "gems", { recipe: `artisan:${TileType.LuxuryWorkshop}`, good }), made = state.stock.luxuryItems - had;
  const each = gradedWorth("luxuryItems", made, state.stock.luxuryItems) / made;
  ok(made > 0 && each === [1, 1.25, 1.5][r.grade - 1], `sparkle ${r.score}: ${made} pieces at x${each}`);
  return each;
});
ok(worth[0] > worth[1], "the brighter gem fetches more");
finishTest();
