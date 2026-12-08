// The raid leader's choice of target (server/src/raidStrategy.ts) and that raids march on it.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { raidGroups, state } from "./src/state.js";
import { raidTargets, adviseRaidTarget } from "./src/raidStrategy.js";
import { raidMarchGoal } from "./src/raids.js";
import { findPath } from "./src/pathfinding.js";
import { LlmClient } from "./src/llm/client.js";
import type { Mob, RaidGroup } from "./src/types.js";
import { makeVillage } from "./talk-multi-lib.mjs";

makeVillage();
state.townCenters.length = 0;
state.townCenters.push({ x: 100, y: 100, level: 1 } as never);
state.tiles[100 * 200 + 100] = TileType.TownCenter;
state.tiles[40 * 200 + 40] = TileType.Market;
const targets = raidTargets({ x: 0, y: 0 }, 0);
assert.ok(targets.some((t) => t.id === "market") && targets.some((t) => t.id === "farms"), targets.map((t) => t.id).join());
console.log("PASS options are real buildings");

const group = { id: "g", memberIds: [] } as unknown as RaidGroup;
assert.equal(await adviseRaidTarget(group, { x: 0, y: 0 }, 0, new LlmClient({ mode: "off" })), null);
assert.equal(group.objective, undefined, "model off: nothing changes");
raidGroups.set("g", group);
group.objective = { x: 40, y: 40, tile: TileType.Market };
const goal = raidMarchGoal({ groupId: "g", x: 0, y: 0 } as unknown as Mob)!;
const [gx, gy] = [Math.floor(goal.x / TILE_SIZE), Math.floor(goal.y / TILE_SIZE)];
assert.ok(Math.max(Math.abs(gx - 40), Math.abs(gy - 40)) === 1, `beside the market, got ${gx},${gy}`);
assert.ok(findPath({ x: 5, y: 5 }, { x: gx, y: gy }), "the raiders can walk there");
state.tiles[40 * 200 + 40] = TileType.Empty;
const next = raidMarchGoal({ groupId: "g", x: 0, y: 0 } as unknown as Mob);
assert.ok(!next || Math.max(Math.abs(Math.floor(next.x / TILE_SIZE) - 40), Math.abs(Math.floor(next.y / TILE_SIZE) - 40)) > 1, "a razed target is dropped");
console.log("PASS raids march on the chosen building");
console.log("ALL PASS");
