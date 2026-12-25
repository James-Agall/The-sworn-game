// Q5.3 the first days' list: shown in a new game, each line ticks when done, kept in the save, gone at the end.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { evaluateGoals } from "./src/goals.js";
import { progressForSave, progressionSnapshot, restoreProgress } from "./src/progression.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { snapshotDirty } from "./src/items.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { spawnRaid } from "./src/raids.js";
import { nearestTownTavern } from "./src/tavernTip.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const list = () => { snapshotDirty.add(0); return progressionSnapshot().firstDays; };
  const ticked = () => { evaluateGoals(); return list()?.filter((g) => g.done).map((g) => g.label); };
  const tc = state.townCenters[0], tavern = nearestTownTavern()!;
  assert.equal(list()?.length, 4);
  assert.deepEqual(ticked(), [], "a new game starts with nothing ticked");
  assert.ok(list()!.every((g) => g.hint.length > 10) && list()![2].hint.includes(tavern.town), "each says how");
  console.log("PASS a new game shows four things to do: " + list()!.map((g) => g.label).join(", "));

  setTile(tileIndex(tc.x + 5, tc.y + 5), TileType.House);
  assert.deepEqual(ticked(), ["Build a house"]);
  spawnColonistForPost(tc.x + 7, tc.y + 5, "hunter");
  assert.equal(ticked()!.length, 2);
  setTile(tileIndex(tc.x + 5, tc.y + 5), TileType.Empty);
  assert.equal(ticked()!.length, 2, "a ticked goal stays ticked");
  const hero = { id: "h", profileKey: "h", clan: 0, x: tc.x * 32, y: tc.y * 32, dead: false, socket: { readyState: 3, OPEN: 1, send() {} } };
  players.set("h", hero as never);
  assert.equal(ticked()!.length, 2);
  Object.assign(hero, { x: (tavern.x + 3) * 32, y: tavern.y * 32 });
  assert.ok(ticked()!.includes("Find a tavern"));
  players.clear();
  console.log("PASS the house, the food worker and the tavern tick as they are done");

  const saved = JSON.parse(JSON.stringify(progressForSave(clans[0])));
  restoreProgress(clans[0], saved);
  assert.equal(ticked()!.length, 3, "kept in the save");
  spawnRaid(1);
  assert.ok([...mobs.values()].some((m) => m.raidClan === 0));
  assert.equal(ticked()!.length, 3, "not while the raid is on");
  state.cycleTick += GAME_DAY_TICKS;
  evaluateGoals();
  assert.equal(list(), undefined, "the list goes when all are done");
  assert.equal(state.progress.firstDays!.length, 4);
  console.log("PASS the first raid ticks at the dawn after it, and the list goes");
});
process.exit(0);
