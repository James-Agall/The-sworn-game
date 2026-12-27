// Q7b.8: more milk for good hands, and the cow remembers.
import { TileType } from "@colony/shared/protocol";
import { livestockForSave, restoreLivestock } from "./src/animals.js";
import { itemCount } from "./src/items.js";
import { BX, BY, bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";
import { handleMiniGame } from "./src/minigames/index.js";
import { lastOf, now } from "./mini-lab.mts";

const herd = (mood = 60, n = 6) => {
  const p = bench(TileType.LivestockBarn, { inside: false }), key = `${BX},${BY}`;
  restoreLivestock({ nextId: 99, lastDay: 9, houses: [], animals: Array.from({ length: n }, (_, i) => ({ id: i + 1, species: "cow", clan: 0, house: key, ageDays: 40, male: false, health: 100, happiness: mood, productDays: 9, productFrac: 0 })) } as any);
  return p;
};
const moods = () => livestockForSave().animals.map((a: any) => a.happiness);
skillShows("milking");
const run = (good: number) => { const p = herd(), had = itemCount("milk"), r = playRound(p, "milking", { good }); return { p, n: itemCount("milk") - had, mood: moods()[0], text: r.text }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `milk: ${well.n} against ${badly.n}`);
ok(well.mood > 60 && badly.mood < 60, `her mood: ${well.mood} against ${badly.mood}`);
playRound(well.p, "milking");
handleMiniGame(badly.p, { op: "start", game: "milking", tx: BX, ty: BY }, now());
herd(60, 0);
handleMiniGame(badly.p, { op: "start", game: "milking", tx: BX, ty: BY }, now() + 5000);
ok(lastOf("refused")?.why, `no cow, no round: ${lastOf("refused")?.why}`);
finishTest();
