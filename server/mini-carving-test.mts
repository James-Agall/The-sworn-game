// Q7b.25: Fine carvings raise happiness; clumsy ones don't.
import { TileType } from "@colony/shared/protocol";
import { computeColonyHappiness } from "./src/colonists.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("carving");
const rise = (good: number) => {
  const p = bench(TileType.MasonsYard), before = computeColonyHappiness();
  for (let i = 0; i < 2; i++) playRound(p, "carving", { recipe: `artisan:${TileType.MasonsYard}`, good });
  return computeColonyHappiness() - before;
};
const [fine, poor] = [rise(1), rise(0)];
ok(fine === 2 && poor === 0, `two Fine carvings: happiness +${fine}; two spoiled ones: +${poor}`);
finishTest();
