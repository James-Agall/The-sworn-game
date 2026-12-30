// Raid muster (people.ts musterAgainstRaids): a town with fewer soldiers than the raiders at it arms its own villagers, who
// go back to their work when the raid is over. Never those with Fighting off, never where soldiers match the raiders, and
// not again that night once the player sends them home.
import assert from "node:assert/strict";
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, mobs, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { handleCallVillagers, updateVillageLevy } from "./src/people.js";
import { spawnRaid } from "./src/raids.js";
import { rankCount } from "./src/ranks.js";
import { RAID_MUSTER_PER_RAIDER } from "./src/constants.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const tc = state.townCenters[0];
  const levied = () => [...colonists.values()].filter((c) => c.callUp);
  const jobs = () => [...colonists.values()].filter((c) => c.person).map((c) => `${c.id} ${c.kind}`).sort().join();
  const before = jobs(), people = [...colonists.values()].filter((c) => c.person).length;
  spawnRaid(1);
  const band = [...mobs.values()].filter((m) => m.raidClan === 0);
  assert.ok(band.length > 0);
  for (const m of mobs.values()) if (m.raidClan !== 0) mobs.delete(m.id);
  const place = (n: number) => { for (const m of band) { m.x = (tc.x + n) * TILE_SIZE; m.y = tc.y * TILE_SIZE; } };

  place(60); updateVillageLevy();
  assert.equal(levied().length, 0, "nobody while the raid is far off");
  const keeper = [...colonists.values()].find((c) => c.person && c.kind === "villager")!;
  keeper.person!.work = { ...keeper.person!.work, fighting: 0 };
  place(10); updateVillageLevy();
  const want = Math.min(band.length * RAID_MUSTER_PER_RAIDER, people - 1);
  assert.equal(levied().length, want);
  assert.ok(levied().every((c) => c.kind === "militia") && !levied().some((c) => c.id === keeper.id), "not the one with Fighting off");
  updateVillageLevy();
  assert.equal(levied().length, want, "no more than needed");
  assert.equal(rankCount("soldiers"), 0, "villagers with spears do not count as recruited soldiers");
  console.log(`PASS ${band.length} raiders at the town and no soldiers: ${want} villagers take up spears`);

  place(60); updateVillageLevy();
  assert.equal(levied().length, 0);
  assert.equal(jobs(), before, "the same people, back at the same work");
  console.log("PASS the raid gone, they go back to their work");

  const hero = { id: "h", profileKey: "h", clan: 0, x: tc.x * 32, y: tc.y * 32, dead: false, socket: { readyState: 3, OPEN: 1, send() {} } };
  place(10); updateVillageLevy();
  assert.ok(levied().length);
  handleCallVillagers(hero as never, tc.x, tc.y, true); updateVillageLevy();
  assert.equal(levied().length, 0);
  console.log("PASS sent home by the player, they stay home that night");

  state.cycleTick += 13 * 60 * TICK_RATE;
  const guards = band.map(() => spawnColonistForPost(tc.x, tc.y, "militia", 1, true));
  updateVillageLevy();
  assert.equal(levied().length, 0);
  colonists.delete(guards[0].id); updateVillageLevy();
  assert.ok(levied().length > 0 && levied().length <= RAID_MUSTER_PER_RAIDER);
  console.log("PASS soldiers enough: nobody is called; one short: two villagers fill in");

});
process.exit(0);
