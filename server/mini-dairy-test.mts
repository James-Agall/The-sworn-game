// Q7b.6: cheese by the score; a wheel turned on three days ends a grade higher, one left lying does not.
import { TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { itemCount } from "./src/items.js";
import { checkMiniSessions, handleMiniGame } from "./src/minigames/index.js";
import { miniSave, sanitizeMini } from "./src/minigames/save.js";
import { state } from "./src/state.js";
import { BX, BY, bench, finishTest, gradeOf, lastOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("dairy");
skillShows("wheels", { wheels: 4 });
const day = () => { state.cycleTick += GAME_DAY_TICKS; checkMiniSessions(); };
const make = (good: number) => {
  for (let seed = 7; ; seed++) {
    const p = bench(TileType.Dairy, { seed });
    restock("cheese");
    const r = playRound(p, "dairy", { recipe: "cheese", good });
    if (r.grade < 3) return { p, r };
  }
};
let { p, r } = make(0.4);
const wheels = miniSave().wheels!;
ok(wheels.length === 1 && wheels[0].grade === r.grade && itemCount("cheese") === 0, `the round's ${wheels[0].n} wheels (grade ${r.grade}) lie on the rack`);
for (let i = 0; i < 3; i++) {
  playRound(p, "wheels");
  handleMiniGame(p, { op: "open", tx: BX, ty: BY });
  ok(lastOf("offer").offers.find((o: any) => o.game === "wheels").why !== "", `day ${i + 1}: turned once, no more today`);
  state.progress.minigames = sanitizeMini(JSON.parse(JSON.stringify(state.progress.minigames)));
  day();
}
ok(gradeOf("cheese") === r.grade + 1 && !miniSave().wheels, `three days of turning: cheese of grade ${gradeOf("cheese")}`);
({ p, r } = make(0.4));
for (let i = 0; i < 6; i++) day();
ok(gradeOf("cheese") === r.grade && !miniSave().wheels, "wheels left lying come off the rack as they were");
finishTest();
