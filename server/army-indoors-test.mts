// Q4.3: at most 20 units go into a dungeon or building with the hero, the rest of the army waits at the entrance.
// In-process, on a hand-built open map (no server), stepped like army-march-test.mts.
//   30 soldiers at a cave: 20 inside, 10 outside near the door while the hero is in; all 30 back with it on leaving.
//   With an adventure companion the hero takes 19 and the companion (20 in all); the 20th waits, and goes in when
//   there is room. In a room each has a place of its own where the room is big enough.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { ARMY_MARCH_BEHIND_TILES, GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { battleRegiments, buildingHp, buildingLevel, colonists, commandedTargets, hearths, heroProfiles, mobs, orderGroupOfUnit, orderGroups, players, regiments, respawnQueue, sites, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { updateOrderGroups } from "./src/orders.js";
import { updateSquadMarch } from "./src/units.js";
import { updateBattleBrains, updateFormationMarch } from "./src/battle.js";
import { separateBodies } from "./src/pathfinding.js";
import { enterInterior, exitInterior, updateInteriors } from "./src/interiors.js";
import { mineRecAt, updateMines } from "./src/mines.js";
import { clanById, withClan } from "./src/clans.js";
import { armySnapshot } from "./src/townRecruit.js";
import { lifeOf } from "./src/herolife.js";
import * as F from "./src/followers.js";
import type { Colonist, Player } from "./src/types.js";

const W = 120, H = 80, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
Math.random = rng(4303);

let hero: Player;
function freshWorld() {
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H) });
  for (const m of [colonists, mobs, players, hearths, buildingHp, buildingLevel, regiments, sites, orderGroups, battleRegiments, commandedTargets, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = [{ x: 10, y: 10, level: 1, hp: 1000, maxHp: 1000, clan: 0 } as any];
  setTile(10 * W + 10, T.TownCenter);
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100;
  F.resetFollowers();
  hero = {
    id: "hero1", profileKey: "indoors-test-hero", clan: 0, dead: false, hp: 100, creativeGod: true, x: px(60), y: px(44), input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: () => {} },
  } as unknown as Player;
  players.set(hero.id, hero);
  lifeOf(hero).pack = {};
}
function tick() {
  state.cycleTick++; state.spellTick++;
  updateOrderGroups(); F.stepArmyMarch(); updateSquadMarch(); updateFormationMarch(); updateBattleBrains();
  for (const c of [...colonists.values()]) updateColonist(c, 1 / TICK_RATE);
  F.stepFollowersInside();
  separateBodies(); updateInteriors(); updateMines();
}
const run = (seconds: number) => { for (let i = 0; i < seconds * TICK_RATE; i++) tick(); };
const tiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TS;
function army(n: number): Colonist[] {
  return withClan(clanById(0)!, () => Array.from({ length: n }, (_, i) => {
    const c = spawnSoldierAt((["militia", "spearman", "archer", "knight"] as const)[i % 4] as any, px(56 + (i % 8)), px(45 + Math.floor(i / 8)), 0)!;
    F.joinHeroArmy(c, hero);
    return c;
  }));
}
const inRoom = (list: Colonist[]) => list.filter((c) => F.followerInside(c.id));
// Nothing in the cave to fight: this is about who goes in.
const emptyCave = (x: number, y: number) => { for (const l of mineRecAt(x, y)!.layers) l.mobs.length = 0; };

// ---- 30 at a cave ----
freshWorld();
setTile(40 * W + 60, T.CaveEntrance);
const men = army(30);
run(6);
ok(men.filter((c) => c.follow).length === 20 && men.filter((c) => c.marchWith).length === 10, "30 soldiers at a cave: 20 follow, 10 march behind");
const why = enterInterior(hero, 60, 40);
ok(why === "" && hero.interior && mineRecAt(60, 40), `the hero goes into the cave ${why}`);
emptyCave(60, 40);
run(8);
const outside = men.filter((c) => colonists.has(c.id));
ok(inRoom(men).length === 20 && F.INDOOR_PARTY_MAX === 20, `${inRoom(men).length} are inside with it`);
ok(outside.length === 10 && outside.every((c) => c.marchWith === hero.profileKey), `${outside.length} are outside`);
run(20);
const far = Math.max(...outside.map((c) => tiles(c, hero)));
ok(inRoom(men).length === 20 && far <= ARMY_MARCH_BEHIND_TILES + 6, `half a minute on they still wait at the entrance (furthest ${far.toFixed(1)} tiles)`);
const spots = new Set(inRoom(men).map((c) => { const a = F.followerInside(c.id)!; return `${Math.round(a.x)},${Math.round(a.y)}`; }));
ok(spots.size >= 10, `the 20 inside spread out over ${spots.size} tiles`);
{
  const s = armySnapshot(hero), n = (p: string) => s.members.filter((m) => m.place === p).length;
  ok(n("indoors") === 20 && n("march") === 10, `party screen: ${n("indoors")} indoors, ${n("march")} marching`);
}
exitInterior(hero);
run(8);
ok(men.every((c) => colonists.has(c.id)) && !inRoom(men).length, "the hero leaves: all 30 are on the map");
ok(men.filter((c) => c.follow === hero.profileKey).length === 20 && men.filter((c) => c.marchWith === hero.profileKey).length === 10, "still 20 following and 10 marching");
const back = Math.max(...men.map((c) => tiles(c, hero)));
ok(back <= ARMY_MARCH_BEHIND_TILES + 6, `all back together (furthest ${back.toFixed(1)} tiles from the hero)`);

// ---- With an adventure companion: 20 in all ----
freshWorld();
setTile(40 * W + 60, T.CaveEntrance);
const party = army(20);
const actor = withClan(clanById(0)!, () => spawnSoldierAt("knight", px(60), px(46), 0)!);
colonists.delete(actor.id);
actor.adventureOwner = hero.profileKey;
heroProfiles.get(hero.profileKey)!.companion = { version: 1, castId: "test", role: "guard", command: "follow", actor } as any;
run(4);
enterInterior(hero, 60, 40);
emptyCave(60, 40);
run(8);
ok(inRoom(party).length === 19, `with a companion ${inRoom(party).length} followers go in (20 units in all)`);
const waits = party.find((c) => colonists.has(c.id))!;
ok(waits.follow === hero.profileKey && tiles(waits, hero) <= 10, `the last waits at the door (${tiles(waits, hero).toFixed(1)} tiles)`);
F.removeFollower(inRoom(party)[0].id);
run(3);
ok(!!F.followerInside(waits.id), "one leaves service inside: there is room, and the one waiting goes in");
exitInterior(hero);
heroProfiles.get(hero.profileKey)!.companion = undefined;

console.log(`army-indoors: ${passed} passed`);
process.exit(0);
