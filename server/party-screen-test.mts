// Q4.1: the party screen. On a seeded world with own trained soldiers, hired mercenaries (one following the hero, one
// far from home) and a Keep hero: the screen's totals are the Towns window's figures exactly and its rows add up to
// them; dismissing an own soldier sends them back to the village with the gear, and stops the wage (the dawn bill
// drops by it); dismissing a mercenary removes them; promotion keeps its level, trainer and gold rules.
// In-process, seeded, no server.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { PROMOTIONS, TROOPS } from "@colony/shared/towns";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, players, state } from "./src/state.js";
import { clanIdAtIndex, withClan } from "./src/clans.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { spawnHeroColonist } from "./src/heroes.js";
import { hired } from "./src/townLedger.js";
import { armySnapshot, handleTownDismiss, handleTownPromote, townWagesDawn, townsSnapshot } from "./src/townRecruit.js";
import { armySoldiers, isAway } from "./src/armyUpkeep.js";
import { setSoldierLevel, soldierLevelOf } from "./src/soldierLevels.js";
import { setTile } from "./src/chunks.js";
import { ARMY_HOME_RANGE_TILES } from "./src/constants.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(11, (fn) => withClan(clans[0], fn));
const events: string[] = [];
const tc0 = state.townCenters[0];
const player = {
  id: "p", clan: 0, dead: false, profileKey: "profile:p", x: (tc0.x + 1) * TILE_SIZE, y: (tc0.y + 3) * TILE_SIZE,
  socket: { readyState: 1, OPEN: 1, send: (s: string) => { const m = JSON.parse(s); if (m.type === "event") events.push(m.text); } },
} as unknown as Player;
players.set("p", player);
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`);

withClan(clans[0], () => {
  const tc = state.townCenters[0];
  for (const c of [...colonists.values()]) if (c.kind !== "villager") colonists.delete(c.id);
  spawnHeroColonist("h0", "Ana", "champion", tc.x + 2, tc.y + 3);
  const own = (["militia", "spearman", "archer", "knight"] as const).map((k) => spawnColonistForPost(tc.x, tc.y, k)!);
  own[1].armourTier = 2; own[1].armourCond = 60; own[1].weaponTier = 2; own[1].weaponCond = 90;
  const merc = (kind: "militia" | "spearman" | "archer") => { const c = spawnColonistForPost(tc.x, tc.y, kind)!; hired.set(c.id, { clan: 0, kind, unpaid: 0 }); c.heroName = `Hired ${kind}`; return c; };
  const m1 = merc("militia"), m2 = merc("spearman"), m3 = merc("archer");
  m1.follow = player.profileKey;
  m3.x = (tc.x + ARMY_HOME_RANGE_TILES + 20) * TILE_SIZE;
  hired.get(m2.id)!.unpaid = 1;
  state.stock.gold = 1000;

  // 1. Same figures as the Towns window; rows add up to them.
  const towns = townsSnapshot(player), army = armySnapshot(player);
  assert.deepEqual(army.army, towns.army, "party screen totals are the Towns window's");
  assert.equal(army.army.soldiers, 7);
  const soldiers = army.members.filter((m) => m.kind !== "hero");
  assert.equal(soldiers.length, 7, "every soldier is listed");
  assert.ok(army.members.some((m) => m.kind === "hero" && m.name === "Ana"), "the Keep hero is listed");
  near(soldiers.reduce((n, m) => n + m.wage, 0), army.army.rows.reduce((n, r) => n + r.wages, 0), "row wages add up to the table");
  assert.equal(Math.ceil(soldiers.reduce((n, m) => n + m.wage, 0) - 1e-9), towns.wages, "row wages add up to the Towns wages a day");
  // Each row shows its food to a tenth; the whole army's is rounded up once.
  const rowFood = soldiers.reduce((n, m) => n + m.food, 0);
  assert.ok(Math.abs(rowFood - army.army.rows.reduce((n, r) => n + r.food, 0)) <= 0.05 * soldiers.length && rowFood <= towns.army.food + 0.05 * soldiers.length && rowFood > towns.army.food - 1 - 0.05 * soldiers.length, `row food (${rowFood}) adds up to the Towns food a day (${towns.army.food})`);
  for (const s of towns.soldiers) {
    const m = army.members.find((x) => x.id === s.id)!;
    assert.ok(m.mercenary, `${s.name} is marked hired`);
    assert.equal(m.wage, s.wage, `${s.name}: same wage in both`);
    assert.equal(m.unpaid, s.unpaid, `${s.name}: same unpaid days in both`);
    assert.equal(m.level, s.level);
    assert.deepEqual(m.promotions, s.promotions);
  }
  const row = (id: string) => army.members.find((m) => m.id === id)!;
  assert.equal(row(m1.id).place, "follow");
  assert.equal(row(m3.id).place, "away");
  assert.equal(row(own[0].id).place, "home");
  assert.equal(row(m2.id).unpaid, 1);
  assert.equal(row(own[0].id).wage, TROOPS.militia.wage / 2, "own soldiers draw half");
  assert.deepEqual([row(own[1].id).armour, row(own[1].id).armourCond, row(own[1].id).weapon, row(own[1].id).weaponCond], [2, 60, 2, 90], "gear condition shown");
  // Q4.13 the army strip is the screen's own numbers.
  {
    const st = army.strip;
    assert.deepEqual([st.foodDays, st.packDays, st.goldDays, st.soldiers], [army.army.foodDays, army.army.packDays, army.army.goldDays, army.army.soldiers], "strip days are the party screen's");
    // Q4b.6: a soldier away with no ammunition, repair kits or medicine is 3 x 5 points down.
    const gone = armySoldiers().filter((c) => isAway(c)).length;
    assert.equal(st.morale, Math.round(state.colonyHappiness - (15 * gone) / st.soldiers));
    assert.equal(st.wounded, 0);
    assert.equal(st.ammo, 0, "no ammunition packed: 0 days"); assert.equal(st.medicine, 0);
    own[0].hp = own[0].maxHp * 0.3;
    own[2].hp = own[2].maxHp * 0.9;
    const hurt = armySnapshot(player).strip;
    assert.equal(hurt.wounded, 1, "under half health counts as wounded");
    own[0].hp = own[0].maxHp;
  }
  console.log(`party screen: ${army.members.length} rows, food ${army.army.food} and wages ${army.army.wages} a day, same as the Towns window`);

  // 2. Dismiss an own soldier: back to the village, gear to the armoury (worn as it was), wage gone.
  const wagesBefore = army.army.wages, stockArmour = state.equipment.armour[1];
  const ownWage = row(own[1].id).wage;
  handleTownDismiss(player, own[1].id);
  assert.ok(!armySoldiers().some((c) => c.id === own[1].id), "dismissed soldier left the army");
  assert.equal(colonists.get(own[1].id)?.kind, "villager", "they are a villager again");
  assert.equal(state.equipment.armour[1], stockArmour + 1, "armour back in the armoury");
  const after = armySnapshot(player);
  assert.equal(after.army.soldiers, 6);
  assert.ok(!after.members.some((m) => m.id === own[1].id), "gone from the party screen");
  near(after.members.filter((m) => m.kind !== "hero").reduce((n, m) => n + m.wage, 0), soldiers.reduce((n, m) => n + m.wage, 0) - ownWage, "their wage stopped");
  // The dawn bill: what the remaining army costs.
  state.stock.gold = 1000;
  townWagesDawn(0);
  assert.equal(1000 - state.stock.gold, after.army.wages, `dawn bill is the screen's wages (${after.army.wages}, was ${wagesBefore})`);

  // 3. Dismiss a mercenary.
  handleTownDismiss(player, m3.id);
  assert.ok(!hired.has(m3.id) && !colonists.has(m3.id), "mercenary paid off and gone");
  assert.equal(armySnapshot(player).army.soldiers, 5);

  // 4. Promote: level, trainer building and gold rules.
  const p = PROMOTIONS.militia!.find((x) => x.to === "spearman")!;
  setSoldierLevel(m1, 1);
  let r = armySnapshot(player).members.find((m) => m.id === m1.id)!;
  assert.equal(r.promotions.find((x) => x.to === "spearman")?.blocked, `Needs level ${p.level}`);
  handleTownPromote(player, m1.id, "spearman");
  assert.equal(colonists.get(m1.id)?.kind, "militia", "not promoted below its level");
  setSoldierLevel(m1, p.level);
  r = armySnapshot(player).members.find((m) => m.id === m1.id)!;
  assert.equal(r.promotions.find((x) => x.to === "spearman")?.blocked, "Needs your own Militia Camp");
  let spot = -1;
  for (let dy = 4; dy < 12 && spot < 0; dy++) for (let dx = -6; dx < 6 && spot < 0; dx++) {
    const i = (tc.y + dy) * state.WORLD_TILES_X + tc.x + dx;
    if (state.tiles[i] === TileType.Empty && clanIdAtIndex(i) === 0) spot = i;
  }
  assert.ok(spot >= 0, "room for a Militia Camp");
  setTile(spot, TileType.MilitiaPost);
  state.stock.gold = p.cost - 1;
  r = armySnapshot(player).members.find((m) => m.id === m1.id)!;
  assert.equal(r.promotions.find((x) => x.to === "spearman")?.blocked, `Needs ${p.cost} gold`);
  state.stock.gold = p.cost + 5;
  r = armySnapshot(player).members.find((m) => m.id === m1.id)!;
  assert.equal(r.promotions.find((x) => x.to === "spearman")?.blocked, undefined, "promotion open");
  handleTownPromote(player, m1.id, "spearman");
  assert.equal(colonists.get(m1.id)?.kind, "spearman", "promoted");
  assert.equal(soldierLevelOf(colonists.get(m1.id)!), p.level, "keeps its level");
  assert.equal(state.stock.gold, 5, "paid the promotion");
  const promoted = armySnapshot(player);
  const pr = promoted.members.find((m) => m.id === m1.id)!;
  assert.equal(pr.kind, "spearman");
  assert.equal(pr.wage, TROOPS.spearman.wage, "draws the new kind's wage");
  assert.equal(pr.place, "follow", "still follows the hero");
  assert.deepEqual(promoted.army, townsSnapshot(player).army, "still the Towns window's figures");
  console.log("party screen: dismiss (own and hired) and promote work; wages follow");
});
process.exit(0);
