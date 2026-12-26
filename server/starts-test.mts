// Q6.5: each start scenario gives its listed gear, people and town state; the ordinary start is unchanged; the reign goal is
// known, met when it should be, and saved. In-process, seeded.
import assert from "node:assert/strict";

import "./src/starts.js";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { reignGoal } from "./src/starts.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { stepSimulation } from "./src/sim.js";
import { isSoldierKind } from "./src/unitKinds.js";
import { followersOf } from "./src/followers.js";
import { heroProfileOf } from "./src/heroes.js";
import { heroAnimalInteract, isMounted, dismountHero, livestockDebug } from "./src/animals.js";
import { structureHp } from "./src/combat.js";
import { captureSite, relationOf } from "./src/sites.js";
import { handleHeroAction, lifeOf } from "./src/herolife.js";
import { earlyRaidBuildingMult, raidDay } from "./src/raids.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { peopleDawnForClan } from "./src/people.js";
import { seedDice } from "./src/repeatable.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: 0, y: 0, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: () => {} },
} as unknown as Player;
players.set(p.id, p);
state.testRaidsDisabled = true;
const own = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === 0);
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
async function begin(rules: unknown, solo = false) { seedDice(65); await resetWorld("normal", 256, false, solo, rules); }
const buildings = () => { let n = 0; const tc = state.townCenters[0]; for (let y = tc.y - 12; y <= tc.y + 12; y++) for (let x = tc.x - 12; x <= tc.x + 12; x++) { const hp = structureHp(x, y); if (hp && !(x === tc.x && y === tc.y)) { n++; assert.ok(hp.hp <= hp.max * 0.4, `burned: ${hp.hp} of ${hp.max}`); } } return n; };

await begin(undefined);
const plain = { people: own().filter((c) => c.person).length, wood: state.stock.wood, towns: state.townCenters.length };
assert.deepEqual(plain, { people: 10, wood: 80, towns: 1 });
assert.equal(in0(reignGoal), null);
console.log("PASS the ordinary start is unchanged");

await begin({ start: "wanderer" });
assert.equal(state.townCenters.length, 0); assert.equal(own().filter((c) => c.person).length, 0); assert.equal(state.stock.gold, 30); assert.ok(state.solo);
assert.deepEqual(in0(reignGoal), { text: "found a town of your own, or take one", done: false });
console.log("PASS the wanderer: alone, 30 gold, no town");

await begin({ start: "knight" });
assert.equal(state.townCenters.length, 0);
assert.equal(own().filter((c) => isSoldierKind(c.kind)).length, 5);
assert.equal(followersOf(p).length, 5, "they follow");
const worn = heroProfileOf(p).equipment;
assert.ok(worn.weapon && worn.head && worn.chest && worn.offhand, "iron from head to hand");
for (let i = 0; i < 60; i++) stepSimulation();
in0(() => heroAnimalInteract(p));
assert.ok(isMounted(p), "a horse stands ready to ride");
dismountHero(p, true);
for (let i = 0; i < 60; i++) stepSimulation();
const horses = () => livestockDebug().animals.filter((a) => a.species === "horse" && a.clan === 0 && a.outdoors);
assert.equal(horses().length, 1, "and waits where he left it");
applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
for (let i = 0; i < 40; i++) stepSimulation();
assert.equal(horses().length, 1, "saved with the world");
assert.equal(state.rules.start, "knight");
assert.equal(followersOf(p).length, 5, "still five men");
console.log("PASS the knight: a horse, iron gear, five soldiers, no home");

await begin({ start: "wanderer" });
{
  const life = lifeOf(p); life.pack.wood = 15; life.pack.rock = 8;
  in0(() => handleHeroAction(p, "foundCamp"));
  assert.equal(state.townCenters.length, 1, "a camp from one full pack");
  assert.equal(in0(reignGoal)!.done, true);
  const age = () => in0(() => raidDay(Math.floor(state.cycleTick / GAME_DAY_TICKS)));
  const dawn = () => { state.cycleTick += GAME_DAY_TICKS; in0(() => peopleDawnForClan()); };
  for (const f of ["grain", "meat", "fruit"] as const) state.stock[f] = 0; // nobody new comes
  const roll = Math.random; Math.random = () => 0.999;
  for (let i = 0; i < 9; i++) dawn();
  assert.equal(age(), 0, "nine days on, still first-night raids");
  assert.ok(earlyRaidBuildingMult({ prowl: "wolves" } as never) < 1, "a prowling pack goes easy on it too");
  for (let i = 0; i < 7; i++) dawn();
  Math.random = roll;
  assert.equal(earlyRaidBuildingMult({ prowl: "wolves" } as never), 1);
  assert.ok(age() >= 4, `after ten days they grow: ${age()}`);
}
console.log("PASS a small camp meets gentle raids for ten days");

await begin({ start: "exile" });
assert.equal(own().filter((c) => c.person).length, 5); assert.equal(state.stock.wood, 40);
assert.equal(state.townCenters.length, 1); assert.equal(buildings(), 4);
{
  const n = own().filter((c) => c.person).length;
  const roll = Math.random; Math.random = () => 0.999; // no births, no chance arrivals
  in0(() => peopleDawnForClan());
  assert.equal(own().filter((c) => c.person).length, n + 1, "a settler joins a young camp at dawn");
  for (const f of ["grain", "meat", "fruit"] as const) state.stock[f] = 0;
  in0(() => peopleDawnForClan());
  Math.random = roll;
  assert.equal(own().filter((c) => c.person).length, n + 1, "but not a hungry one");
}
const seat = sites.get(state.rules.seat!)!;
assert.ok(seat.sighted && relationOf(0, seat.id) <= -50, "the rival is known and hates you");
assert.ok(in0(reignGoal)!.text.includes(seat.name)); assert.equal(in0(reignGoal)!.done, false);
applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
assert.equal(state.rules.seat, seat.id, "the seat is saved");
const again = sites.get(seat.id)!;
in0(() => captureSite(again, { clan: 0 }));
assert.equal(in0(reignGoal)!.done, true, "met once it is yours");
console.log("PASS the exiled lord: half a town, five people, a rival in the old seat");
console.log("ALL PASS");
process.exit(0);
