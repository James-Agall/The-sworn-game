// Q7b.29: the yard's own soldiers who train with the hero gain XP that day.
import { TileType } from "@colony/shared/protocol";
import { colonists } from "./src/state.js";
import { BX, BY, bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("sparring");
const p = bench(TileType.MilitiaPost, { inside: false });
const man = (id: string, x: number) => { const c = { id, clan: 0, kind: "militia", postX: x, postY: BY, hp: 50, maxHp: 50, x: 0, y: 0 } as any; colonists.set(id, c); return c; };
const mine = man("a", BX), away = man("b", BX + 9);
const r = playRound(p, "sparring");
ok(mine.soldierXp >= 40 && !away.soldierXp, r.text);
const had = mine.soldierXp;
playRound(p, "sparring", { good: 0 });
ok(mine.soldierXp - had < had, "poor practice teaches less");
finishTest();
