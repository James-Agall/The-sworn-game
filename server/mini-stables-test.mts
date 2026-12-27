// Q7b.12: the horsemen here gain XP, and new cavalry starts with more while the drill is fresh.
import { TileType } from "@colony/shared/protocol";
import { colonists } from "./src/state.js";
import { drillStart } from "./src/soldierLevels.js";
import { BX, BY, bench, finishTest, ok, playRound, spread } from "./mini-lab.mts";

const s = spread("stables");
ok(s.worst >= 80 && s.bad < s.good - 8, `stables: good play scores ${s.good.toFixed(0)}, careless play ${s.bad.toFixed(0)}`);
const man = (id: string, kind: string) => { const c = { id, clan: 0, kind, postX: BX, postY: BY, hp: 50, maxHp: 50, x: 0, y: 0 } as any; colonists.set(id, c); return c; };
const p = bench(TileType.Stables, { inside: false }), rider = man("r", "cavalry"), foot = man("f", "militia");
const r = playRound(p, "stables");
ok(rider.soldierXp > 40 && !foot.soldierXp, r.text);
const fresh = man("n", "cavalry"), footman = man("m", "militia");
drillStart(fresh);
drillStart(footman);
ok(fresh.soldierXp > 40 && !footman.soldierXp, `a new horseman starts with ${fresh.soldierXp} XP, a footman with none`);
finishTest();
