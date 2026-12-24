// Q7b.23: what the Kiln fires is graded by the score.
import { TileType } from "@colony/shared/protocol";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("pottery");
const grades = [1, 0].map((good) => {
  const p = bench(TileType.Kiln);
  restock("tableware");
  const r = playRound(p, "pottery", { recipe: "tableware", good });
  ok(gradeOf("tableware") === r.grade, `score ${r.score}: tableware of grade ${r.grade}`);
  return r.grade;
});
ok(grades[0] > grades[1], "better work, better goods");
finishTest();
