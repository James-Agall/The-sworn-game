// Q3.0b: an owner on every town, task force and trader wagon, in a new game (two clans) and in an upgraded version-2
// save. In-process on a seeded world, no server.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, sites, state, tradingPosts } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { foundClan } from "./src/clanFounding.js";
import { handleAssignTaskForce, isCommandable } from "./src/orders.js";
import { refreshTradingPost, scanTradingPosts } from "./src/wagons.js";
import { captureSite } from "./src/sites.js";
import { applyWorld, saveFileFor, saveText } from "./src/saves.js";
import { migrateSave } from "./src/saveMigrations.js";
import { SAVE_VERSION } from "./src/constants.js";
import type { Player, SaveFile } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(7, (fn) => withClan(clans[0], fn));

// A second clan founded by player "p2", a task force in each clan, a trader wagon, a fort rebuilt by clan 0.
const p2 = { clan: 0, color: 0x3a7bd5, profileKey: "p2" } as unknown as Player;
const clan1 = foundClan(p2);
assert.ok(clan1, "a second clan has room");
for (const clan of clans) {
  withClan(clan, () => {
    const tc = state.townCenters.find((t) => (t.clan ?? 0) === clan.id)!;
    const ids = [0, 1].map(() => spawnColonistForPost(tc.x, tc.y, "militia")).filter(isCommandable).map((c) => c.id);
    assert.ok(ids.length, `clan ${clan.id} has units for a task force`);
    handleAssignTaskForce(1, ids, clan.id ? "p2" : "p1");
  });
}
withClan(clans[0], () => {
  const tc = state.townCenters[0];
  setTile(tileIndex(tc.x + 4, tc.y + 4), TileType.GoldShop);
  scanTradingPosts();
  for (const key of tradingPosts.keys()) refreshTradingPost(key);
});
const fort = [...sites.values()].find((s) => s.faction !== "human") ?? [...sites.values()][0];
assert.ok(fort, "the world has a site");
withClan(clans[0], () => captureSite(fort, { clan: 0, profile: "p1" }));

function checkOwners(label: string, profiles: boolean) {
  assert.ok(state.townCenters.length >= 2, `${label}: both clans' Town Centers`);
  const ids = new Set(state.townCenters.map((tc) => tc.id));
  assert.equal(ids.size, state.townCenters.length, `${label}: Town Center ids are unique`);
  for (const tc of state.townCenters) {
    assert.match(tc.id, /^tc:\d+$/, `${label}: Town Center id`);
    assert.equal(tc.owner?.clan, tc.clan ?? 0, `${label}: Town Center ${tc.id} owned by its clan`);
  }
  if (profiles) assert.equal(state.townCenters.find((tc) => tc.clan === clan1!.id)?.owner?.profile, "p2", `${label}: founder's profile`);
  assert.ok(sites.size > 0);
  for (const s of sites.values()) {
    assert.ok("owner" in s && !("capturedBy" in s), `${label}: site ${s.id} has owner, no capturedBy`);
    assert.deepEqual(s.owner && s.owner.clan, s.captured ? 0 : null, `${label}: site ${s.id} owner`);
  }
  for (const clan of clans) {
    assert.ok(clan.taskForces.size > 0, `${label}: clan ${clan.id} task force kept`);
    for (const slot of clan.taskForces.keys()) {
      const o = clan.taskForceOwners.get(slot);
      assert.equal(o?.clan, clan.id, `${label}: clan ${clan.id} task force ${slot} owner`);
      if (profiles) assert.equal(o?.profile, clan.id ? "p2" : "p1");
    }
  }
  const wagons = [...colonists.values()].filter((c) => c.wagon);
  assert.ok(wagons.length > 0, `${label}: a trader wagon`);
  for (const w of wagons) assert.equal(w.wagon!.owner?.clan, w.clan ?? 0, `${label}: wagon ${w.id} owner`);
}
checkOwners("new game", true);

// The same world as a version-2 file: no ids or owners, capturedBy on the rebuilt fort. Upgraded, then loaded.
const file = JSON.parse(withClan(clans[0], () => saveText(saveFileFor("slot1")))) as SaveFile;
const old = file.state as any;
for (const tc of old.townCenters) { delete tc.id; delete tc.owner; }
for (const s of old.sites) { if (s.owner) s.capturedBy = s.owner.clan; delete s.owner; }
for (const c of old.colonists) if (c.wagon) delete c.wagon.owner;
delete old.taskForceOwners;
for (const sc of old.clans) delete sc.taskForceOwners;
assert.equal(file.version, SAVE_VERSION);
file.version = 2;
assert.equal(migrateSave(file, SAVE_VERSION), null);
assert.equal(file.version, SAVE_VERSION);
applyWorld(file.state);
checkOwners("old save", false);
console.log(`PASS owners: ${state.townCenters.length} Town Centers, ${sites.size} sites, ${clans.length} clans' task forces, wagons; version 2 save upgraded`);
