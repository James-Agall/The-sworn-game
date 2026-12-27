// Q7b.26: waste and grade follow the play; Fine clothes beat the cold better and sell higher.
import { TileType } from "@colony/shared/protocol";
import { garmentWearPerDay, warmlyDressed } from "@colony/shared/winter";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { itemCount } from "./src/items.js";
import { gradedWorth } from "./src/minigames/save.js";
import { state } from "./src/state.js";
import { bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("tailoring");
const sew = (play?: (cfg: any) => MiniRound) => {
  const p = bench(TileType.TailorShop);
  restock("coat");
  const r = playRound(p, "tailoring", { recipe: "coat", play });
  return { n: itemCount("coat"), grade: gradeOf("coat"), score: r.score };
};
const full = sew();
// Half the pieces laid, then sewn perfectly.
const wasteful = sew((cfg) => {
  const g = MINI_GAMES.tailoring, r = new MiniRound(g, cfg);
  while (!r.over) {
    const s = r.s as any;
    if (!s.laid && s.held === undefined && s.pieces.filter((p: any) => p.col !== undefined).length >= 4) r.push("down", "2", r.io.x, r.io.y);
    for (const a of g.bot(r.s, r.t, r.io)) a[0] === "move" ? r.push("move", undefined, a[1], a[2]) : r.push(a[0], a[1], a[2] ?? r.io.x, a[3] ?? r.io.y);
    r.step();
  }
  return r;
});
ok(full.n > wasteful.n && full.grade > wasteful.grade, `a cloth well laid: ${full.n} coats of grade ${full.grade}; a wasteful one: ${wasteful.n} of grade ${wasteful.grade}`);
const coat = (grade: number) => ({ coat: { grade, cond: 1 } }), tunic = (grade: number) => ({ tunic: { grade, cond: 1 } });
ok(garmentWearPerDay(3, true) === garmentWearPerDay(1, true) / 2 && warmlyDressed(coat(3)), "a Fine coat lasts twice as many winter days");
ok(warmlyDressed(tunic(3)) && !warmlyDressed(tunic(1)), "a Fine tunic alone keeps the cold out, a Poor one doesn't");
const p = bench(TileType.TailorShop), had = state.stock.clothes;
playRound(p, "tailoring", { recipe: `artisan:${TileType.TailorShop}` });
const made = state.stock.clothes - had;
ok(made > 0 && gradedWorth("clothes", made, state.stock.clothes) === made * 1.5 && gradedWorth("clothes", 1, state.stock.clothes) === 1, `${made} Fine clothes sell for half as much again, once`);
finishTest();
