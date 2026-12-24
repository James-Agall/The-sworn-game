// Q7b.30: wind and distance change the hits; the range's archers gain XP.
import { TileType } from "@colony/shared/protocol";
import { drift } from "@colony/shared/minigames/archery";
import { colonists } from "./src/state.js";
import { BX, BY, bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("archery");
const b = (dist: number, wind: number) => drift({ x: 0, y: 0, dist, wind });
ok(b(60, 0).y > b(30, 0).y * 3 && b(60, 2).x > b(30, 2).x * 2 && b(30, -2).x < 0, "farther drops more, wind carries, most of all far off");
const p = bench(TileType.ArcherPost, { inside: false });
const man = (id: string, x: number) => { const c = { id, clan: 0, kind: "archer", postX: x, postY: BY, hp: 50, maxHp: 50, x: 0, y: 0 } as any; colonists.set(id, c); return c; };
const mine = man("a", BX), away = man("b", BX + 9);
const r = playRound(p, "archery");
ok(mine.soldierXp >= 40 && !away.soldierXp, r.text);
const had = mine.soldierXp;
playRound(p, "archery", { good: 0 });
ok(mine.soldierXp - had < had, "poor practice teaches less");
finishTest();
