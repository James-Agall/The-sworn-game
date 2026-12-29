// F19 and F20, in-process with the whole simulation: the player walls in a mine a short walk outside town with the
// ordinary tools. A wall drawn across the road becomes a gate there; drawn along a road it does not. Miners go in and
// out through the gate, their ore reaches the town's stores, and militia on a patrol zone fight the bandits who come.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, gates, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex, tileOfPixel } from "./src/tiles.js";
import { stepSimulation } from "./src/sim.js";
import { resetWorld } from "./src/saves.js";
import { spawnMobAt, spawnSoldierAt } from "./src/creative.js";
import { seedDice } from "./src/repeatable.js";
import { handlePlaceStructure, handleSetTile } from "./src/construction.js";
import { handleZoneEdit, watchZones } from "./src/zones.js";
import { handleWatchAction } from "./src/watch.js";
import { findPath } from "./src/pathfinding.js";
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

// F19: a ring round the mine; its west side crosses the road.
withClan(clans[0], () => handleSetTile(hero, M.x, M.y, TileType.IronMinePost, true));
wall([...line(M.x - 5, M.y - 5, M.x + 5, M.y - 5), ...line(M.x + 5, M.y - 4, M.x + 5, M.y + 5), ...line(M.x + 4, M.y + 5, M.x - 5, M.y + 5), ...line(M.x - 5, M.y + 4, M.x - 5, M.y - 4)]);
ok(at(M.x, M.y) === TileType.IronMinePost && at(GATE.x, GATE.y) === TileType.Gate, "a ring of wall round the mine, with its gate on the road");
ok(findPath({ x: tc.x + 2, y: tc.y }, { x: M.x - 1, y: M.y })?.some((p) => p.x === GATE.x && p.y === GATE.y), "the way to the mine goes through the gate");
const miners = () => [...colonists.values()].filter((c) => c.kind === "ironMiner" && c.hp > 0);
ok(miners().length > 0, "somebody from the town takes the work");
const ores = () => ["iron", "coal", "copper", "tin", "silver", "goldOre", "rock"].reduce((a, k) => a + ((state.stock as any)[k] ?? 0), 0);
const within = (c: { x: number; y: number }, r: number) => { const p = tileOfPixel(c.x, c.y); return Math.max(Math.abs(p.x - M.x), Math.abs(p.y - M.y)) <= r; };
// Runs the world; `peace`: nobody comes. Counts the miners' crossings of the wall and where they made them.
const crossed = { in: 0, out: 0, atGate: 0 }, was = new Map<string, boolean>();
function run(ticks: number, peace: boolean, until = () => false) {
  for (let t = 0; t < ticks && !until(); t++) {
    stepSimulation();
    if (peace) for (const m of mobs.values()) mobs.delete(m.id);
    for (const c of miners()) {
      const inside = within(c, 4);
      if (was.has(c.id) && inside !== was.get(c.id)) { crossed[inside ? "in" : "out"]++; const p = tileOfPixel(c.x, c.y); if (p.y === GATE.y && Math.abs(p.x - GATE.x) <= 1) crossed.atGate++; }
      was.set(c.id, inside);
    }
  }
}
const start = ores();
run(GAME_DAY_TICKS * 2, true);
ok(crossed.in >= 2 && crossed.out >= 2 && crossed.atGate === crossed.in + crossed.out, `over two days they go in and out, each time by the gate (${crossed.in} in, ${crossed.out} out)`);
ok(ores() > start, `and their ore is in the town's stores (${ores() - start})`);

// The patrol zone over it, with militia of the City Watch.
const WATCH = { x: tc.x + 14, y: tc.y - 6 };
withClan(clans[0], () => handleSetTile(hero, WATCH.x, WATCH.y, TileType.CityWatch, true));
ok(at(WATCH.x, WATCH.y) === TileType.CityWatch, "a City Watch in the town");
const area: number[] = [];
for (let y = M.y - 6; y <= M.y + 6; y++) for (let x = M.x - 6; x <= M.x + 6; x++) area.push(x, y);
handleZoneEdit(hero, { op: "paint", kind: "watch", tiles: area });
const zone = watchZones(0).at(-1)!;
const men = [0, 1, 2, 3].map((k) => spawnSoldierAt("militia", (GATE.x - 4.5) * TS, (GATE.y - 1.5 + k) * TS, 0)!);
const answer = handleWatchAction(hero, { op: "assign", tileX: WATCH.x, tileY: WATCH.y, zoneId: zone.id, ids: men.map((m) => m.id) });
ok(men.every((m) => m.watch?.zoneId === zone.id), `four militia on patrol there: ${answer}`);
const inZone = () => men.filter((m) => colonists.has(m.id) && within(m, 7)).length;
run(GAME_DAY_TICKS / 4, true);
ok(inZone() === 4, "they keep to the zone");
// Working hours, the miner at his work; bandits come up the road.
run(GAME_DAY_TICKS, true, () => miners().some((c) => within(c, 1)));
const digging = miners().length, gangs = [0, 1, 2].map((k) => spawnMobAt("banditClubman", GATE.x - 9, GATE.y - 1 + k)!);
let fought = 0;
run(GAME_DAY_TICKS / 2, false, () => { fought += men.some((m) => m.targetMobId && gangs.some((g) => g.id === m.targetMobId)) ? 1 : 0; for (const m of mobs.values()) if (!gangs.includes(m)) mobs.delete(m.id); return gangs.every((g) => !mobs.has(g.id)); });
ok(fought > 0 && gangs.every((g) => !mobs.has(g.id)), "the militia go for the bandits and beat them");
ok(miners().length === digging, "the miners live");
run(GAME_DAY_TICKS / 4, true);
ok(inZone() === men.filter((m) => colonists.has(m.id)).length, "and the men go back to their round");
console.log(`ALL PASS (${passed})`);
process.exit(0);
