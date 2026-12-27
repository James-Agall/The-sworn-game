// Q7b.21: the grade of bloom and steel follows the score; steel needs a tighter heat.
import { TileType } from "@colony/shared/protocol";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows, spread } from "./mini-lab.mts";

skillShows("bloomery", { steel: false });
ok(spread("bloomery", { steel: true }).bad < spread("bloomery", { steel: false }).bad, "steel forgives less");
for (const item of ["ironBloom", "steel"] as const) {
  const grades = [1, -0.6].map((good) => {
    const p = bench(TileType.Bloomery, { level: 2 });
    p.id; restock(item);
    const r = playRound(p, "bloomery", { recipe: item, good });
    ok(gradeOf(item) === r.grade, `${item}: score ${r.score} gives grade ${r.grade}`);
    return r.grade;
  });
  ok(grades[0] === 3 && grades[1] < 3, `${item}: well smelted is Fine, careless work is not`);
}
finishTest();
