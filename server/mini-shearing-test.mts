// Q7b.9: a whole fleece is Fine wool, and the Tailor's next garment is a grade better for it.
import { TileType } from "@colony/shared/protocol";
import { livestockForSave, restoreLivestock } from "./src/animals.js";
import { fineWool } from "./src/minigames/save.js";
import { state } from "./src/state.js";
import { BX, BY, bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

const herd = (mood = 60, n = 6) => {
  const p = bench(TileType.SheepPen, { inside: false }), key = `${BX},${BY}`;
  restoreLivestock({ nextId: 99, lastDay: 9, houses: [], animals: Array.from({ length: n }, (_, i) => ({ id: i + 1, species: "sheep", clan: 0, house: key, ageDays: 40, male: false, health: 100, happiness: mood, productDays: 9, productFrac: 0 })) } as any);
  return p;
};
const moods = () => livestockForSave().animals.map((a: any) => a.happiness);
skillShows("shearing");
let p = herd(), had = state.stock.wool;
const r = playRound(p, "shearing");
ok(state.stock.wool > had && r.grade === 3, r.text);
const fine = state.progress.minigames!.graded!.wool[1];
ok(fine === state.stock.wool - had, `${fine} of it noted as Fine wool`);
ok(moods().slice(0, 4).every((m: number) => m >= 60), "the sheep do not mind");
ok(fineWool(1, state.stock.wool) === 1, "a batch on Fine wool gains a grade");
ok(fineWool(fine + 50, state.stock.wool) === 0, "more wool than there is of it gains nothing");
p = herd();
had = state.stock.wool;
const bad = playRound(p, "shearing", { good: 0 });
ok(bad.grade < 3 && !state.progress.minigames?.graded?.wool, `torn: ${bad.text}`);
finishTest();
