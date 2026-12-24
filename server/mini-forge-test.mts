// Q7b.22: a weapon's quality follows the score: Fine a tier better, Good sound, Poor flawed.
import { TileType } from "@colony/shared/protocol";
import { heroProfileOf, stockConditions } from "./src/heroes.js";
import { FLAWED_GEAR_CONDITION, lifeOf } from "./src/herolife.js";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("forge");
const got = new Map<number, string>();
for (const good of [1, 0.75, 0.6, 0.45, 0]) {
  const p = bench(TileType.Blacksmith);
  void heroProfileOf(p); void lifeOf(p);
  restock();
  state.equipment.weapon.fill(0);
  if (state.clan.progress.spoils) delete state.clan.progress.spoils;
  const r = playRound(p, "forge", { recipe: "forge:weapon:2", good });
  const tier = state.equipment.weapon.findIndex((n) => n > 0) + 1, cond = stockConditions("weapon", tier)[0] ?? 100;
  got.set(r.grade, `${tier}/${cond}`);
}
ok(got.get(3) === "3/100", "Fine: a tier 2 blade comes out tier 3");
ok(got.get(1) === `2/${FLAWED_GEAR_CONDITION}`, `Poor: tier 2, condition ${FLAWED_GEAR_CONDITION}`);
ok(!got.has(2) || got.get(2) === "2/100", "Good: tier 2, as new");
finishTest();
