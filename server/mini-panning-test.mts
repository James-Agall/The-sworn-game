// Q7b.19: more dust from the same ore for a steady swirl.
import { TileType } from "@colony/shared/protocol";
import { itemCount } from "./src/items.js";
import { bench, finishTest, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("panning");
const run = (good: number) => { const p = bench(TileType.StampMill); restock(); const had = itemCount("goldDust"); const r = playRound(p, "panning", { recipe: "goldDust", good }); return { r, n: itemCount("goldDust") - had }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `dust: ${well.n} against ${badly.n}. ${well.r.text}`);
finishTest();
