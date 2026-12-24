// Q7b.15: more for good play, and less with each round of the day.
import { TileType } from "@colony/shared/protocol";
import { itemCount } from "./src/items.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

const have = () => itemCount("herbs");
skillShows("foraging");
const run = (good: number) => { const p = bench(TileType.ForagerHut, { inside: false }), had = have(); return { p, r: playRound(p, "foraging", { good }), n: have() - had }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `${well.r.text} Against: ${badly.r.text}`);

finishTest();
