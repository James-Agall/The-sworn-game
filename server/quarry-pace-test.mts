// A Quarry digs QUARRY_SPEED times as fast as its dig time says: rock over a stretch of ticks, one miner.
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { spawnColonistForPost, updateStationaryMiner } from "./src/colonists.js";
import { effectiveChopTicks } from "./src/economy.js";
import { QUARRY_SPEED } from "./src/constants.js";
import { tileIndex } from "./src/tiles.js";
import { workSpeed } from "./src/progression.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const tc = state.townCenters[0], x = tc.x + 6, y = tc.y + 6;
  setTile(tileIndex(x, y), TileType.RockMinePost);
  const miner = spawnColonistForPost(x, y, "rockMiner");
  const dig = effectiveChopTicks(x, y) / workSpeed(miner);
  miner.chopTicksRemaining = effectiveChopTicks(x, y);
  state.stock.rock = 0;
  for (let t = 0; t < dig * 60; t++) updateStationaryMiner(miner, 0.05);
  const digs = state.stock.rock;
  assert.ok(QUARRY_SPEED === 1.5 && digs >= 85 && digs <= 91, `${digs} rock`);
  console.log(`PASS ${digs} rock in the time 60 took before`);
});
process.exit(0);
