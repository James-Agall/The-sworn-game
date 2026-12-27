// Q7b.18: more for good play, and less with each round of the day.
import { TileType } from "@colony/shared/protocol";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

const have = () => state.stock.rock;
skillShows("quarry");
const run = (good: number) => { const p = bench(TileType.RockMinePost, { inside: false }), had = have(); return { p, r: playRound(p, "quarry", { good }), n: have() - had }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `${well.r.text} Against: ${badly.r.text}`);
run(1);
ok(state.progress.minigames?.blocks === 1, "a clean split leaves a cut block for the Mason");
finishTest();
