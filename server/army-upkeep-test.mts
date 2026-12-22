// Q3.4: army upkeep. An army of 60 (30 hired from towns, 30 of your own trained, mixed kinds) shows its food and wages
// a day; your own draw half a mercenary's wage; riders eat more; unpaid soldiers leave (mercenaries after 2 dawns, your
// own desert after 3); soldiers away from home eat from the pack, and unfed ones leave after 2 dawns; mules and a
// quartermaster carry more and resupply faster; logistics survive save and load, and a version-4 save loads.
// In-process on a seeded world, no server.
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { TROOPS } from "@colony/shared/towns";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, heroProfiles, mobs, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { applyDailyFoodConsumption, spawnColonistForPost } from "./src/colonists.js";
import { spawnHeroColonist } from "./src/heroes.js";
import { hired } from "./src/townLedger.js";
import { townWagesDawn } from "./src/townRecruit.js";
import { soldierWage, armySoldiers, armyUpkeepView, buyLogistics, carryCapacity, logisticsOf, resupplyShare } from "./src/armyUpkeep.js";
import { setPartyRole } from "./src/partyLife.js";
import { heroRoleLevel } from "./src/companionRoles.js";
import { applyWorld, saveFileFor, saveText } from "./src/saves.js";
import { migrateSave } from "./src/saveMigrations.js";
import { ARMY_HOME_RANGE_TILES, FOOD_PER_COLONIST_PER_DAY, HERO_KEY_PREFIX, SAVE_VERSION } from "./src/constants.js";
import type { SaveFile } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(11, (fn) => withClan(clans[0], fn));
const clan = clans[0];
const KINDS = ["militia", "spearman", "archer", "pikeman", "knight", "cavalry"] as const;

withClan(clan, () => {
  const tc = state.townCenters[0];
  for (const c of [...colonists.values()]) if (c.kind !== "villager") colonists.delete(c.id);
  const ana = spawnHeroColonist("h0", "Ana", "champion", tc.x + 2, tc.y + 3);
  // 60 soldiers: 5 of each kind hired, 5 of each kind your own.
  for (const kind of KINDS) for (let i = 0; i < 10; i++) {
    const c = spawnColonistForPost(tc.x, tc.y, kind)!;
    if (i < 5) hired.set(c.id, { clan: 0, kind, unpaid: 0 });
  }
  const army = armySoldiers();
  assert.equal(army.length, 60);
  const v = armyUpkeepView();
  const wantWages = KINDS.reduce((n, k) => n + 5 * TROOPS[k].wage * 1.5, 0);
  assert.equal(v.wages, Math.ceil(wantWages), "wages: mercenaries full, your own half");
  const militia = v.rows.find((r) => r.kind === "militia")!, cavalry = v.rows.find((r) => r.kind === "cavalry")!;
  assert.equal(militia.hired, 5); assert.equal(militia.own, 5);
  assert.ok(cavalry.food > militia.food * 1.9, "riders eat for their horse too");
  console.log(`60 soldiers: food ${v.food} a day (${(v.food / FOOD_PER_COLONIST_PER_DAY).toFixed(1)} villagers' worth), wages ${v.wages} gold a day`);
  for (const r of v.rows) console.log(`  ${r.kind.padEnd(8)} hired ${r.hired} own ${r.own}: food ${r.food}, wages ${r.wages}`);

  // Wages at dawn: paid in full when the gold is there.
  state.stock.gold = 1000;
  townWagesDawn(0);
  assert.equal(state.stock.gold, 1000 - v.wages, "one dawn's wages for the whole army");

  // No gold: mercenaries leave after 2 dawns, your own desert after 3.
  state.stock.gold = 0;
  const mobsBefore = mobs.size;
  townWagesDawn(0);
  assert.equal(armySoldiers().length, 60, "a warning dawn: nobody leaves yet");
  townWagesDawn(0);
  assert.equal(armySoldiers().filter((c) => hired.has(c.id)).length, 0, "unpaid mercenaries go home after 2 dawns");
  assert.equal(armySoldiers().length, 30);
  townWagesDawn(0);
  assert.equal(armySoldiers().length, 0, "your own unpaid soldiers desert after 3 dawns");
  assert.ok(mobs.size >= mobsBefore + 30, "deserters turn on you, as before");

  // Away from home: 20 militia far off eat from the pack, not the stores.
  const away = Array.from({ length: 20 }, () => spawnColonistForPost(tc.x, tc.y, "militia")!);
  for (const c of away) { c.x = (tc.x + ARMY_HOME_RANGE_TILES + 10) * TILE_SIZE; c.y = tc.y * TILE_SIZE; }
  const l = logisticsOf();
  const cap = carryCapacity(20).total;
  l.pack = cap;
  const meal = () => {
    Object.assign(state.stock, { grain: 100000, meat: 0, fruit: 0 });
    for (const c of colonists.values()) c.hp = c.maxHp;
    applyDailyFoodConsumption();
  };
  const packs: number[] = [];
  for (let d = 0; d < 4; d++) { meal(); packs.push(Math.round(l.pack)); }
  console.log(`20 away, backs only (capacity ${Math.round(cap)}, resupply ${Math.round(resupplyShare() * 100)}%): pack after each dawn ${packs.join(", ")}`);
  assert.ok(packs[3] < packs[0], "without mules or a quartermaster the pack runs down");
  for (let d = 0; d < 6; d++) meal();
  assert.ok(armySoldiers().length < 20, "unfed soldiers away from home leave");

  // Mules and a quartermaster: more capacity, faster resupply.
  const before = carryCapacity(20).total, share0 = resupplyShare();
  state.stock.gold = 1000;
  assert.match(buyLogistics("mule"), /pack mule/);
  assert.match(buyLogistics("wagon"), /wagon/);
  assert.equal(state.stock.gold, 1000 - 40 - 150);
  assert.ok(carryCapacity(20).total > before);
  assert.ok(setPartyRole(clan, "quartermaster", ana.id).ok);
  heroRoleLevel(ana.id, "quartermaster"); // makes the hero's skill record
  const sk = heroProfiles.get(HERO_KEY_PREFIX + ana.id)!.life!.skills;
  sk.trading = sk.farming = 700;
  assert.equal(heroRoleLevel(ana.id, "quartermaster"), 4);
  assert.ok(resupplyShare() > share0, "a quartermaster resupplies faster");
  console.log(`with a level-4 quartermaster: resupply ${Math.round(resupplyShare() * 100)}% of capacity a dawn, ration x${armyUpkeepView().foodMult}`);
});

// Save and load keep the logistics; a version-4 save (none) loads with none.
const file = JSON.parse(saveText(withClan(clan, () => saveFileFor("slot1")))) as SaveFile;
assert.equal(file.version, SAVE_VERSION);
applyWorld(structuredClone(file.state));
withClan(clans[0], () => {
  assert.equal(logisticsOf().mules, 1);
  assert.equal(logisticsOf().wagons, 1);
});
const old = structuredClone(file);
for (const c of [old.state, ...((old.state as any).clans ?? [])]) delete c.progress?.logistics;
old.version = 4;
assert.equal(migrateSave(old, SAVE_VERSION), null);
applyWorld(old.state);
withClan(clans[0], () => assert.equal(logisticsOf().mules, 0, "old save: no mules"));

// Q3.5: a tavern fighter joins the same army as a Towns one: hired wage, same list, same leave rule.
{
  const { hireRecruit } = await import("./src/recruit/hire.js");
  const { tavernCandidates } = await import("./src/recruit/candidates.js");
  withClan(clan, () => {
    const tc = state.townCenters[0];
    for (const c of [...colonists.values()]) if (c.kind !== "villager") colonists.delete(c.id);
    hired.clear();
    const pool = [0, 7, 14, 21].flatMap((d) => tavernCandidates(7, "inn", d));
    assert.ok(pool.filter((c) => c.cls !== "healer").every((c) => !c.wage), "tavern soldiers ask no weekly wage");
    const cands = pool.filter((c) => c.cls !== "healer");
    assert.ok(cands.length >= 1, "a tavern fighter to hire");
    const p = { x: (tc.x + 2) * TILE_SIZE, y: (tc.y + 3) * TILE_SIZE, clan: 0, profileKey: "h0" } as never;
    assert.equal(hireRecruit(p, cands[0]), null);
    const tav = armySoldiers()[0];
    const towns = spawnColonistForPost(tc.x, tc.y, tav.kind as "knight")!;
    hired.set(towns.id, { clan: 0, kind: tav.kind as "knight", unpaid: 0 });
    assert.equal(soldierWage(tav), soldierWage(towns), "same daily wage as the Towns hire of that tier");
    assert.equal(soldierWage(tav), TROOPS[tav.kind as "knight"].wage, "the full TROOPS wage");
    const v = armyUpkeepView();
    assert.equal(v.soldiers, 2, "one army list");
    assert.equal(v.rows.reduce((n, r) => n + r.hired, 0), 2, "both listed as hired");
    assert.equal(hired.size, 2);
    state.stock.gold = 0;
    townWagesDawn(0); townWagesDawn(0);
    assert.equal(armySoldiers().length, 0, "both leave when unpaid");
    console.log("Q3.5: tavern and Towns hires share one army, wage rule and leave rule");
  });
}
console.log("army-upkeep-test: PASS");
process.exit(0);
