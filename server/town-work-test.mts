// F4 / F6 (FIXES-2026-12-28): a new town of five, no jobs set. Within a day everybody works, on food first, then wood
// and stone, and the food lasts longer than in the same town with nobody working. A job set by the player stands.
import assert from "node:assert/strict";
process.env.SWORN_OWN_WORK = "1";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, forageRegrow, reservedResourceTiles, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { applyDailyFoodConsumption, foodDaysNow, newPerson, spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { handleWorkMode, handleWorkSet, workJobLabel, workTabFor } from "./src/work.js";
import { ownWorkType, resetOwnWork } from "./src/ownWork.js";
import { updateForageRegrow } from "./src/wildlife.js";
import { isNightNow } from "./src/tiles.js";
import { itemCount } from "./src/items.js";
import { FISH_IDS } from "@colony/shared/fish";
import type { Colonist, Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();

const food = () => Math.floor(state.stock.grain + state.stock.fruit + state.stock.meat) + FISH_IDS.reduce((n, f) => n + itemCount(f), 0);
async function town(works: boolean, stock: { grain: number; wood: number; rock: number }): Promise<Colonist[]> {
  process.env.SWORN_OWN_WORK = works ? "1" : "0";
  await generateWorld(1, (fn) => withClan(clans[0], fn));
  resetOwnWork();
  colonists.clear(); forageRegrow.clear(); reservedResourceTiles.clear();
  return withClan(clans[0], () => {
    Object.assign(state.stock, { fruit: 0, meat: 0, ...stock });
    const tc = state.townCenters[0];
    return Array.from({ length: 5 }, () => {
      const c = spawnColonistForPost(tc.x, tc.y, "villager");
      c.person = newPerson("immigrant");
      return c;
    });
  });
}
const kinds = new Map<string, number>(), busy = new Map<string, number>();
let dayTicks = 0;
function run(ticks: number) {
  withClan(clans[0], () => {
    for (let i = 0; i < ticks; i++) {
      state.cycleTick++;
      updateForageRegrow();
      for (const c of [...colonists.values()]) updateColonist(c, 1 / 20);
      if (isNightNow()) continue;
      dayTicks++;
      for (const c of colonists.values()) {
        const label = workJobLabel(c);
        if (label !== "Idle") busy.set(c.id, (busy.get(c.id) ?? 0) + 1);
        kinds.set(label, (kinds.get(label) ?? 0) + 1);
      }
    }
  });
}
const clear = () => { kinds.clear(); busy.clear(); dayTicks = 0; };
const days = () => withClan(clans[0], () => foodDaysNow());

// The same town twice: nobody working, then as the game plays.
const stock = { grain: 20, wood: 20, rock: 20 };
await town(false, stock);
state.cycleTick = 0; run(GAME_DAY_TICKS);
withClan(clans[0], () => applyDailyFoodConsumption());
const idleFood = food();
assert.equal([...kinds.keys()].join(), "Idle", "switched off they stay idle");
clear();

let five = await town(true, stock);
state.cycleTick = 0; run(GAME_DAY_TICKS);
withClan(clans[0], () => applyDailyFoodConsumption());
console.log({ idleFood, workedFood: food(), wood: state.stock.wood, rock: state.stock.rock, days: days(), kinds: Object.fromEntries(kinds), dayTicks });
for (const c of five) assert.ok((busy.get(c.id) ?? 0) > dayTicks * 0.8, `${c.person!.name} worked ${busy.get(c.id)} of ${dayTicks}`);
assert.ok(food() > idleFood, `the food lasts longer: ${food()} against ${idleFood}`);

// Hungry: most go for food. Fed: wood and stone, no food.
clear(); five = await town(true, { grain: 5, wood: 0, rock: 0 });
state.cycleTick = 0; run(200);
let out = five.map((c) => ownWorkType(c.id));
assert.ok(out.filter((t) => t === "hunting").length >= 3, `food first: ${out}`);
five = await town(true, { grain: 900, wood: 0, rock: 0 });
state.cycleTick = 0; run(200);
out = five.map((c) => ownWorkType(c.id));
assert.ok(out.length === 5 && out.every((t) => t === "woodcutting" || t === "mining") && out.includes("woodcutting"), `then wood and stone: ${out}`);

// The player's word stands (F6): one set to stone in a hungry town digs stone, one with everything off rests.
five = await town(true, { grain: 5, wood: 0, rock: 0 });
const p = { id: "h", profileKey: "h", clan: 0, socket: { readyState: 1, OPEN: 1, send: () => {} } } as unknown as Player;
withClan(clans[0], () => {
  handleWorkMode(p, true);
  handleWorkSet(p, { ids: [five[0].id], work: "mining", priority: 1 });
  for (const t of ["hunting", "woodcutting", "mining"]) handleWorkSet(p, { ids: [five[1].id], work: t, priority: 0 });
});
state.cycleTick = 0; run(200);
assert.equal(ownWorkType(five[0].id), "mining", "set to stone, digs stone");
assert.equal(ownWorkType(five[1].id), undefined, "set off, stays home");
assert.ok(five.slice(2).filter((c) => ownWorkType(c.id) === "hunting").length >= 2, "the others still see to the food");
assert.ok(withClan(clans[0], () => workTabFor(0)).rows.some((r) => /stone/i.test(r.job)), "the Work tab says so");
// Food for longer than the town needs: he digs on, the store being full does not stop a 1.
withClan(clans[0], () => Object.assign(state.stock, { grain: 900, wood: 900, rock: 900 }));
run(3000);
assert.equal(ownWorkType(five[0].id), "mining", "his job outlasts the need");
assert.equal(ownWorkType(five[2].id), undefined, "with everything in store the others rest");
console.log("PASS town-work");
process.exit(0);
