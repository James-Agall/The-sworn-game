// Q3.14: companion roles. Keep heroes take the quartermaster, steward and captain roles (one each); a skilled
// quartermaster wastes less of the army's food than an unskilled one; each role's skills rise with practice; a hero
// who falls leaves the role empty with a notice; roles and heroes survive save and load, and a version-3 save keeps
// its heroes. In-process on a seeded world, no server.
import assert from "node:assert/strict";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, heroProfiles, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { applyDailyFoodConsumption, queueRespawn, spawnColonistForPost } from "./src/colonists.js";
import { spawnHeroColonist } from "./src/heroes.js";
import { handleAssignTaskForce, isCommandable } from "./src/orders.js";
import { heroRoleLevel, quartermasterFoodMult, roleHolder, rolesDawn } from "./src/companionRoles.js";
import { newTally } from "./src/stewardWords.js";
import { checkRoleHolders, setPartyRole } from "./src/partyLife.js";
import { logisticsOf } from "./src/armyUpkeep.js";
import { applyWorld, saveFileFor, saveText } from "./src/saves.js";
import { migrateSave } from "./src/saveMigrations.js";
import { HERO_KEY_PREFIX, SAVE_VERSION } from "./src/constants.js";
import type { SaveFile } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(11, (fn) => withClan(clans[0], fn));
const clan = clans[0];
const skills = (id: string): Record<string, number> => heroProfiles.get(HERO_KEY_PREFIX + id)!.life?.skills ?? {};

withClan(clan, () => {
  const tc = state.townCenters[0];
  const [ana, bram, cora] = ["Ana", "Bram", "Cora"].map((n, i) => spawnHeroColonist(`h${i}`, n, "champion", tc.x + 2 + i, tc.y + 3));
  for (let i = 0; i < 20; i++) spawnColonistForPost(tc.x, tc.y, "militia");
  // One dawn meal with plenty of grain only: what the army and the town eat.
  // Q3.4: food packed for the army (armyUpkeep.ts) is moved, not eaten, so it is left out.
  const meal = () => {
    Object.assign(state.stock, { grain: 100000, meat: 0, fruit: 0 });
    for (const c of colonists.values()) c.hp = c.maxHp;
    const pack0 = logisticsOf().pack;
    applyDailyFoodConsumption();
    return 100000 - state.stock.grain - (logisticsOf().pack - pack0);
  };

  // Quartermaster: none, an unskilled one (level 1), a skilled one (level 4).
  const none = meal();
  assert.ok(setPartyRole(clan, "quartermaster", ana.id).ok);
  assert.equal(roleHolder("quartermaster"), ana.id);
  const xp0 = skills(ana.id).trading ?? 0;
  const unskilled = meal();
  const practice = (skills(ana.id).trading ?? 0) - xp0;
  skills(ana.id).trading = skills(ana.id).farming = 700;
  assert.equal(heroRoleLevel(ana.id, "quartermaster"), 4);
  const skilled = meal();
  console.log(`army of 20 militia + town: food eaten at dawn ${none} (no quartermaster), ${unskilled} (level 1), ${skilled} (level 4); army ration x${quartermasterFoodMult()}`);
  assert.ok(unskilled < none, "an unskilled quartermaster saves a little");
  assert.ok(skilled < unskilled, "a skilled quartermaster wastes less food than an unskilled one");
  assert.equal(practice, 20, "a fed army of 20 is 20 XP of practice for each quartermaster skill");

  // One role per hero: Ana moved to steward leaves quartermaster empty; Bram takes it.
  assert.ok(setPartyRole(clan, "steward", ana.id).text.includes("no longer quartermaster"));
  assert.equal(roleHolder("quartermaster"), undefined);
  assert.ok(setPartyRole(clan, "quartermaster", bram.id).ok);
  // Captain: Cora leads task force 1 (5 militia).
  const ids = [...colonists.values()].filter((c) => c.kind === "militia" && isCommandable(c)).slice(0, 5).map((c) => c.id);
  handleAssignTaskForce(1, ids, "p1");
  assert.match(setPartyRole(clan, "captain", cora.id, 1).text, /task force 1/);
  assert.equal(state.clan.progress.roles?.captainSlot, 1);
  const stew0 = skills(ana.id).building ?? 0, cap0 = skills(cora.id).speech ?? 0;
  // Q4b.4: only a day the host is away is practice for the steward.
  state.clan.progress.steward = { objective: "steady", away: true, tally: newTally(), today: [], log: [] };
  rolesDawn();
  assert.equal((skills(ana.id).building ?? 0) - stew0, 20, "the steward practises each dawn");
  assert.equal((skills(cora.id).speech ?? 0) - cap0, 10, "the captain practises with the task force led");
  assert.equal(setPartyRole(clan, "captain", "nobody").ok, false, "only the clan's heroes take roles");
});

// Save and load keeps the roles and the heroes' skills; a version-3 save (no roles) keeps its heroes.
const file = JSON.parse(saveText(withClan(clan, () => saveFileFor("slot1")))) as SaveFile;
assert.equal(file.version, SAVE_VERSION);
applyWorld(structuredClone(file.state));
withClan(clans[0], () => {
  assert.equal(roleHolder("steward"), "h0");
  assert.equal(roleHolder("quartermaster"), "h1");
  assert.equal(roleHolder("captain"), "h2");
  assert.equal(state.clan.progress.roles?.captainSlot, 1);
  assert.equal(heroRoleLevel("h0", "quartermaster"), 4, "skills kept");
});
const old = structuredClone(file);
for (const c of [old.state, ...((old.state as any).clans ?? [])]) delete c.progress?.roles;
old.version = 3;
assert.equal(migrateSave(old, SAVE_VERSION), null);
applyWorld(old.state);
withClan(clans[0], () => {
  assert.equal(roleHolder("steward"), undefined, "old save: roles start empty");
  for (const id of ["h0", "h1", "h2"]) assert.ok(heroProfiles.get(HERO_KEY_PREFIX + id)?.heroName, `old save keeps hero ${id}`);
  assert.equal(heroRoleLevel("h0", "quartermaster"), 4, "old save keeps the heroes' skills");
});

// A hero who falls leaves the role empty.
applyWorld(structuredClone(file.state));
withClan(clans[0], () => {
  const bram = colonists.get("h1")!;
  queueRespawn(bram);
  colonists.delete(bram.id);
  checkRoleHolders();
  assert.equal(roleHolder("quartermaster"), undefined, "a fallen quartermaster's role is empty");
  assert.equal(roleHolder("steward"), "h0", "the other roles stay");
});
console.log("PASS companion roles: quartermaster saving, one role per hero, practice, captain's task force, save / load, old save, fallen hero");
