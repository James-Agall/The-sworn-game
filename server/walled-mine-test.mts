// F20, in-process: a wall drawn across a road becomes a gate there; drawn along a road it does not.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TileType } from "@colony/shared/protocol";
import { clans, gates, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { resetWorld } from "./src/saves.js";
import { seedDice } from "./src/repeatable.js";
import { handlePlaceStructure } from "./src/construction.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import type { Player } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
seedDice(19);
await resetWorld("normal", 160, false, false);
mobs.clear();
state.raidsEnabled = false;
state.instantBuild = true;
state.testUnlockAll = true;
for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 5000;
const tc = state.townCenters[0], at = (x: number, y: number) => state.tiles[tileIndex(x, y)];
// Open ground from the town to the mine, 26 tiles east, with a road between.
const M = { x: tc.x + 26, y: tc.y }, GATE = { x: M.x - 5, y: tc.y };
for (let y = tc.y - 12; y <= tc.y + 12; y++) for (let x = tc.x + 3; x <= M.x + 12; x++) setTile(tileIndex(x, y), TileType.Empty);
for (let x = tc.x + 2; x < M.x; x++) setTile(tileIndex(x, tc.y), TileType.Road);
setTile(tileIndex(M.x, M.y), TileType.IronOre);
const sent: any[] = [];
const hero = { id: "h", profileKey: "h", clan: 0, dead: false, hp: 100, x: (tc.x + 12.5) * TS, y: (tc.y + 3.5) * TS, input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (t: string) => sent.push(JSON.parse(t)) } } as unknown as Player;
players.set(hero.id, hero);
const wall = (tiles: [number, number][], tile = TileType.Wall) => withClan(clans[0], () => handlePlaceStructure(hero, tile, tiles.flat()));
const line = (x0: number, y0: number, x1: number, y1: number) => Array.from({ length: Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1 }, (_, k): [number, number] => [x0 + Math.sign(x1 - x0) * k, y0 + Math.sign(y1 - y0) * k]);

// F20.
const T = { x: tc.x + 9, y: tc.y };
wall(line(T.x, T.y - 4, T.x, T.y + 4));
ok(at(T.x, T.y) === TileType.Gate && [-4, -1, 1, 4].every((d) => at(T.x, T.y + d) === TileType.Wall), "a wall drawn across a road has a gate where they cross");
ok(sent.some((m) => /Where it crosses the road: a gate/.test(m.text ?? "")), "and the player is told");
wall(line(tc.x + 12, tc.y, tc.x + 16, tc.y));
ok(line(tc.x + 12, tc.y, tc.x + 16, tc.y).every(([x, y]) => at(x, y) === TileType.Road), "a wall drawn along a road leaves the road alone");
for (const [x, y] of [[tc.x + 12, 6], [tc.x + 12, 7], [tc.x + 13, 7], [tc.x + 13, 8]]) setTile(tileIndex(x, tc.y + y), TileType.Road);
wall(line(tc.x + 10, tc.y + 7, tc.x + 15, tc.y + 7), TileType.StoneWall);
ok(at(tc.x + 12, tc.y + 7) === TileType.Gate && at(tc.x + 13, tc.y + 7) === TileType.Gate && at(tc.x + 11, tc.y + 7) === TileType.StoneWall, "a road that bends under the wall gets its gates as well");

console.log(`ALL PASS (${passed})`);
process.exit(0);
