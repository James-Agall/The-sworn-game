// Q7b.23: what is blown is graded by the score, on the shaping part the Kiln uses too.
import { TileType } from "@colony/shared/protocol";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("glass");
const grades = [1, 0].map((good) => {
  const p = bench(TileType.Glassworks);
  restock("glassPanes");
  const r = playRound(p, "glass", { recipe: "glassPanes", good });
  ok(gradeOf("glassPanes") === r.grade, `score ${r.score}: glassPanes of grade ${r.grade}`);
  return r.grade;
});
ok(grades[0] > grades[1], "better work, better goods");
finishTest();
