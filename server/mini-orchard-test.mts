// Q7b.11: more for good play, and less with each round of the day.
import { TileType } from "@colony/shared/protocol";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

const have = () => state.stock.fruit;
skillShows("orchard");
const run = (good: number) => { const p = bench(TileType.Orchard, { inside: false }), had = have(); return { p, r: playRound(p, "orchard", { good }), n: have() - had }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `${well.r.text} Against: ${badly.r.text}`);
const p = run(1).p;
let last = 0;
for (let i = 0; i < 5; i++) { const had = have(); playRound(p, "orchard"); last = have() - had; }
ok(last === 0, "the sixth round of the day brings nothing");
finishTest();
