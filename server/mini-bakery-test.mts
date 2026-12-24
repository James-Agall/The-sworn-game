// Q7b.4: the bread's grade follows the score and sets the strength of the meal.
import { TileType } from "@colony/shared/protocol";
import { lifeOf } from "./src/herolife.js";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("bakery");
const bake = (good: number) => {
  const p = bench(TileType.Bakery);
  restock("bread");
  const r = playRound(p, "bakery", { recipe: "bread", good }), meal = lifeOf(p).meals?.find((m) => m.kind === "stamina");
  ok(gradeOf("bread") === r.grade && meal?.grade === r.grade, `score ${r.score}: bread and meal of grade ${r.grade}`);
  return meal!;
};
const fine = bake(1), poor = bake(-0.6);
ok(fine.grade > poor.grade && fine.left > poor.left, "better bread makes a stronger, longer meal");
finishTest();
