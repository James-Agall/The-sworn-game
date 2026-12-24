// Q7b.31: a well fitted engine is done sooner; the hero's stones fall on the enemy.
import { TileType } from "@colony/shared/protocol";
import { handleMiniGame } from "./src/minigames/index.js";
import { resourceKey } from "./src/tiles.js";
import { colonists, mobs, siegeWorkshops } from "./src/state.js";
import { BX, BY, bench, finishTest, lastOf, now, ok, playRound, px, skillShows } from "./mini-lab.mts";

skillShows("siege", { fit: true });
skillShows("siege", { fit: false });
let p = bench(TileType.SiegeWorkshop, { inside: false });
siegeWorkshops.clear();
handleMiniGame(p, { op: "start", game: "siege", tx: BX, ty: BY }, now());
ok(lastOf("refused")?.why, `nothing on the stocks: ${lastOf("refused")?.why}`);
const fit = (good: number) => { p = bench(TileType.SiegeWorkshop, { inside: false }); siegeWorkshops.set(resourceKey(BX, BY), { building: "catapult", ticksLeft: 600 }); const r = playRound(p, "siege", { good }); return { t: siegeWorkshops.get(resourceKey(BX, BY))!.ticksLeft, r }; };
const well = fit(1), badly = fit(0);
ok(well.t < 300 && badly.t > well.t, `${well.r.text} ${well.t} ticks left against ${badly.t}`);
// In the field, beside the clan's own catapult.
const field = (good: number) => {
  p = bench(TileType.SiegeWorkshop, { inside: false });
  siegeWorkshops.clear();
  p.x = px(10); p.y = px(10);
  colonists.set("k", { id: "k", clan: 0, kind: "catapult", postX: BX, postY: BY, hp: 80, maxHp: 80, x: px(11), y: px(10), castleLevel: 1 } as any);
  mobs.set("m", { id: "m", kind: "bandit", hp: 9000, maxHp: 9000, x: px(15), y: px(10), path: [], groupId: "g", siteId: null, passive: false } as any);
  const r = playRound(p, "siege", { good, at: [10, 10] });
  return { hurt: 9000 - mobs.get("m")!.hp, text: r.text };
};
handleMiniGame(p, { op: "start", game: "siege", tx: BX, ty: BY }, now());
ok(/fitted already/.test(lastOf("refused")?.why ?? ""), "an engine is fitted once");
const a = field(1);
ok(colonists.get("k")!.attackCooldownTicks >= 5 * 60, "the engine must be wound again after the hero's stones");
const b = field(0);
ok(a.hurt > 0 && a.hurt > b.hurt, `${a.text} ${a.hurt.toFixed(0)} damage against ${b.hurt.toFixed(0)}`);
mobs.clear();
handleMiniGame(p, { op: "start", game: "siege", tx: 10, ty: 10 }, now());
ok(/range/.test(lastOf("refused")?.why ?? ""), `nobody there: ${lastOf("refused")?.why}`);
finishTest();
