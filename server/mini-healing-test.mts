// Q7b.33: good hands bring more of the wounded round; the right treatment matters.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { cotAt } from "@colony/shared/minigames/healing";
import { itemCount } from "./src/items.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { colonists } from "./src/state.js";
import { BX, BY, bench, finishTest, lastOf, now, ok, playRound, px } from "./mini-lab.mts";

ok([1, 2, 3, 4, 5].every((seed) => botRound(MINI_GAMES.healing, { seed, ease: 1, data: { patients: 14 } }, 1).score() >= 90), "good play saves nearly all of fourteen");
// Bandages for everything.
const bandage = (cfg: any) => {
  const r = new MiniRound(MINI_GAMES.healing, cfg);
  while (!r.over) {
    if (r.s.on === undefined) { r.push("up", "a", 0, 0); const q = r.s.list.find((k: any) => k.state === "lying"); if (q && r.t % 10 === 0) r.push("down", "a", cotAt(q.cot).x, cotAt(q.cot).y); }
    r.step();
  }
  return r;
};
let p = bench(TileType.MedicineChest, { inside: false });
handleMiniGame(p, { op: "start", game: "healing", tx: BX, ty: BY }, now());
ok(lastOf("refused")?.why, `nobody hurt: ${lastOf("refused")?.why}`);
const ward = (play?: any) => {
  p = bench(TileType.MedicineChest, { inside: false });
  for (let i = 0; i < 10; i++) colonists.set(`w${i}`, { id: `w${i}`, clan: 0, kind: "militia", postX: 0, postY: 0, hp: 8 + i, maxHp: 100, x: px(BX), y: px(BY) } as any);
  const had = itemCount("herbs"), r = playRound(p, "healing", play ? { play } : {});
  return { up: [...colonists.values()].filter((c) => c.hp > 60).length, herbs: had - itemCount("herbs"), text: r.text };
};
const well = ward(), badly = ward(bandage);
ok(well.up === 10 && badly.up < well.up, `${well.text} Against: ${badly.text}`);
ok(well.herbs === 10, "herbs from the stores go into it");
finishTest();
