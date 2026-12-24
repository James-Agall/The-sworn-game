// Q7b.24: furniture by the score; a house furnished with better pieces is more comfortable.
import { TileType } from "@colony/shared/protocol";
import { homeComfortHappiness, noteHome, sanitizeMini } from "./src/minigames/save.js";
import { colonyHappinessParts } from "./src/colonists.js";
import { state } from "./src/state.js";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("joinery");
const grades = [1, 0].map((good) => {
  const p = bench(TileType.CarpentersShop);
  restock("chair");
  const r = playRound(p, "joinery", { recipe: "chair", good });
  ok(gradeOf("chair") === r.grade, `score ${r.score}: chairs of grade ${r.grade}`);
  return r.grade;
});
bench(TileType.CarpentersShop);
ok(homeComfortHappiness() === 0, "no upgraded homes: nothing");
noteHome("1,1", [grades[1], grades[1]]);
const plain = homeComfortHappiness();
noteHome("1,1", [grades[0], grades[0]]);
state.progress.minigames = sanitizeMini(JSON.parse(JSON.stringify(state.progress.minigames)));
ok(homeComfortHappiness() > plain && colonyHappinessParts().comfort === homeComfortHappiness(), `happiness +${homeComfortHappiness()} with the better chairs, +${plain} with the worse`);
finishTest();
