// In-process regression for companions that follow the hero (COMPANIONS-2026-11-29.md; server/src/followers.ts).
// No server, no sockets: a hand-built map, a stub hero moved by hand, followers stepped through the real
// updateColonist.
//   C  who may follow and the cap (6), the toggle off, a move order / a regiment order ends following
//   F  formation behind the hero, stopping when it stops
//   S  pace: never faster than the hero near it, full speed to catch up, placed beside the hero when far
//   D  defending the hero (the guard AI takes over: a mob attacking it, a hostile near it)
//   O  the owner offline: normal AI; the snapshot's follow field; save / load of `follow`
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { handleCommandMove, startGroupOrder } from "./src/orders.js";
import { createRaidMob } from "./src/raids.js";
import { unitStats } from "./src/units.js";
import { lifeOf } from "./src/herolife.js";
import * as F from "./src/followers.js";
import type { Colonist, Player } from "./src/types.js";

const W = 120, H = 80, TCX = 60, TCY = 40;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const sent: any[] = [];
let hero: Player;
function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS + 100;
  F.resetFollowers();
  sent.length = 0;
  hero = {
    id: "hero1", profileKey: "follow-test-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 6.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
  lifeOf(hero).pack = {};
}
function soldier(x: number, y: number, kind: Colonist["kind"] = "knight"): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  c.rallyX = c.x; c.rallyY = c.y; c.rallyTileX = x; c.rallyTileY = y;
  return c;
}
// One tick: the hero moves by (vx, vy) px/s, everyone through updateColonist.
function tick(vx = 0, vy = 0) {
  state.cycleTick++;
  hero.x += vx / TICK_RATE; hero.y += vy / TICK_RATE;
  for (const c of Array.from(colonists.values())) updateColonist(c, 1 / TICK_RATE);
  F.stepFollowersInside();
}
const toasts = () => sent.filter((m) => m.type === "event").map((m) => m.text as string);
const tilesTo = (c: Colonist, p: { x: number; y: number }) => Math.hypot(c.x - p.x, c.y - p.y) / TILE_SIZE;

// ---- C: who, the cap, off ----
freshWorld();
const eight = Array.from({ length: 8 }, (_, i) => soldier(TCX - 4 + i, TCY + 3, i % 2 ? "archer" : "knight"));
const peasant = soldier(TCX, TCY + 2, "villager");
F.handleFollow(hero, [...eight.map((c) => c.id), peasant.id], true);
const following = eight.filter((c) => c.follow === hero.profileKey);
ok(following.length === F.FOLLOW_MAX && !peasant.follow, `C: 8 soldiers asked: ${following.length} follow (cap ${F.FOLLOW_MAX}); a villager cannot`);
ok(toasts().at(-1)!.includes("6 now follow you (6 / 6)") && toasts().at(-1)!.includes("2 left behind"), `C: toast "${toasts().at(-1)}"`);
F.handleFollow(hero, [eight[6].id], true);
ok(!eight[6].follow && /party is full/.test(toasts().at(-1)!), "C: a seventh is refused: the party is full");
F.handleFollow(hero, [following[0].id], false);
ok(!following[0].follow && following[0].rallyX === following[0].x, "C: toggled off: stays where it stands");
handleCommandMove([following[1].id], following[1].x + 64, following[1].y);
ok(!following[1].follow, "C: a move order ends following");
startGroupOrder([following[2]], { kind: "hold" } as any);
tick();
ok(!following[2].follow, "C: a regiment order ends following");
ok(F.followOwnerId(following[3]).follow === hero.id && !F.followOwnerId(following[0]).follow, "C: the snapshot names the followed player");

// A recruited Keep hero follows too (and walks with the party).
freshWorld();
const keepHero = soldier(TCX - 3, TCY + 4, "hero");
keepHero.heroClass = "champion"; keepHero.heroName = "Aldric";
const ram = soldier(TCX - 2, TCY + 4, "batteringRam");
F.handleFollow(hero, [keepHero.id, ram.id], true);
ok(keepHero.follow === hero.profileKey && !ram.follow, "C: a Keep hero may follow; a siege engine may not");
for (let i = 0; i < TICK_RATE * 6; i++) tick();
ok(tilesTo(keepHero, F.slotOf(hero, 0)) <= F.FOLLOW_STOP_TILES + 0.05, "C: the Keep hero takes its place behind you");

// ---- F: formation, stop ----
freshWorld();
const party = [soldier(TCX - 6, TCY - 4), soldier(TCX - 5, TCY - 4, "archer"), soldier(TCX - 4, TCY - 4), soldier(TCX - 3, TCY - 4, "spearman")];
F.handleFollow(hero, party.map((c) => c.id), true);
for (let i = 0; i < TICK_RATE * 8; i++) tick();
const slotIx = (c: Colonist) => F.followersOf(hero).indexOf(c);
const slots = party.map((c) => F.slotOf(hero, slotIx(c)));
ok(party.every((c, i) => tilesTo(c, slots[i]) <= F.FOLLOW_STOP_TILES + 0.05), `F: all reach their slots behind the hero (${party.map((c, i) => tilesTo(c, slots[i]).toFixed(2)).join(", ")} tiles)`);
ok(party.every((c) => c.state === "idle" && c.path.length === 0), "F: and stop there (idle, no path)");
const still = party.map((c) => ({ x: c.x, y: c.y }));
for (let i = 0; i < TICK_RATE * 2; i++) tick();
ok(party.every((c, i) => Math.hypot(c.x - still[i].x, c.y - still[i].y) < 0.5), "F: while the hero stands still, they stand still");
ok(new Set(party.map((c) => `${Math.round(c.x / 8)},${Math.round(c.y / 8)}`)).size === party.length, "F: each in its own slot (loose formation, no stacking)");

// ---- S: pace ----
const HERO_V = 150; // the hero's walking speed (px / s)
let maxNear = 0, ahead = 0;
for (let i = 0; i < TICK_RATE * 10; i++) {
  const before = party.map((c) => ({ x: c.x, y: c.y }));
  tick(HERO_V, 0);
  party.forEach((c, k) => {
    const v = Math.hypot(c.x - before[k].x, c.y - before[k].y) * TICK_RATE;
    if (tilesTo(c, F.slotOf(hero, slotIx(c))) <= 0.6 && i > TICK_RATE) maxNear = Math.max(maxNear, v);
    if (i > TICK_RATE && c.x > hero.x + 8) ahead++;
  });
}
const knightSpeed = unitStats(party[0]).speed;
ok(maxNear <= HERO_V * 1.15 && maxNear >= HERO_V * 0.9, `S: at its slot a follower moves at the hero's pace (within 15%) (max ${maxNear.toFixed(0)} px/s vs hero ${HERO_V}; a knight marches at ${knightSpeed} on its own)`);
ok(ahead === 0, "S: nobody walks ahead of the hero (after the first second of the turn)");
ok(party.every((c, k) => tilesTo(c, F.slotOf(hero, slotIx(c))) <= 1.5), `S: after 10 s of walking they keep up (${party.map((c, k) => tilesTo(c, F.slotOf(hero, slotIx(c))).toFixed(1)).join(", ")} tiles off their slots)`);
for (let i = 0; i < TICK_RATE * 3; i++) tick();
ok(party.every((c, k) => tilesTo(c, F.slotOf(hero, slotIx(c))) <= F.FOLLOW_STOP_TILES + 0.05), "S: the hero stops: they settle into their slots");
// catch up: one left 10 tiles behind runs at its own full speed
const lag = party[0];
lag.x -= 10 * TILE_SIZE; lag.path = [];
const lx = lag.x;
tick(); tick();
const v = (lag.x - lx) * TICK_RATE / 2;
ok(v >= knightSpeed * 0.9 && v > F.FOLLOW_SETTLE_SPEED, `S: left behind (hero standing), it catches up at its own speed (${v.toFixed(0)} px/s, own ${knightSpeed})`);
for (let i = 0; i < TICK_RATE * 6; i++) tick();
ok(tilesTo(lag, F.slotOf(hero, slotIx(lag))) <= F.FOLLOW_STOP_TILES + 0.05, "S: and is back in place");
// the hero rides off: far beyond FOLLOW_TELEPORT_TILES
hero.x = 5.5 * TILE_SIZE; hero.y = 5.5 * TILE_SIZE;
tick();
ok(party.every((c) => tilesTo(c, hero) <= 2), "S: the hero is suddenly far away (rode off): they are placed beside it");

// ---- D: defend the hero ----
freshWorld();
const guards = [soldier(TCX - 1, TCY + 8), soldier(TCX + 1, TCY + 8, "archer")];
F.handleFollow(hero, guards.map((c) => c.id), true);
for (let i = 0; i < TICK_RATE * 4; i++) tick();
const wolf = createRaidMob("wolf", { x: TCX + 4, y: TCY + 6 }, "g", false);
wolf.groupId = null; wolf.passive = false;
tick();
ok(guards.every((c) => c.targetMobId === wolf.id), "D: a hostile within 6 tiles of the hero: they go for it (guard AI)");
const far = createRaidMob("wolf", { x: TCX + 10, y: TCY + 6 }, "g", false);
far.groupId = null; far.passive = false; far.targetType = "player"; far.targetId = hero.id;
mobs.delete(wolf.id);
for (const c of guards) c.targetMobId = null;
tick();
ok(guards.every((c) => c.targetMobId === far.id), "D: a hostile attacking the hero from further off: they go for it too");
const rally = { x: guards[0].rallyX, y: guards[0].rallyY };
ok(Math.hypot(rally.x - hero.x, rally.y - hero.y) <= 3 * TILE_SIZE, "D: their rally (the guard leash) stays beside the hero");
mobs.clear();
for (const c of guards) c.targetMobId = null;

// ---- O: owner offline; save ----
players.delete(hero.id);
const gx = guards[0].x;
for (let i = 0; i < 5; i++) tick();
ok(!F.followStep(guards[0], 1 / TICK_RATE) && guards[0].follow === hero.profileKey, "O: the hero offline: normal AI, still marked to follow");
players.set(hero.id, hero);
void gx;
const saved = JSON.parse(JSON.stringify(guards[0]));
ok(saved.follow === hero.profileKey, "O: `follow` is saved with the colonist");
const plain = JSON.parse(JSON.stringify(soldier(TCX, TCY + 12)));
ok(plain.follow === undefined && !F.followStep(plain, 1 / TICK_RATE), "O: a save without it: not following");

console.log(`\n${passed} checks passed`);
process.exit(0);
