// In-process regression for companions that follow the hero (COMPANIONS-2026-11-29.md; server/src/followers.ts).
// No server, no sockets: a hand-built map, a stub hero moved by hand, followers stepped through the real
// updateColonist.
//   C  who may follow and the cap (20, Q4.2), the toggle off, a move order / a regiment order ends following
//   F  formation behind the hero, stopping when it stops
//   S  pace: never faster than the hero near it, full speed to catch up, placed beside the hero when far
//   D  defending the hero (the guard AI takes over: a mob attacking it, a hostile near it)
//   O  the owner offline: normal AI; the snapshot's follow field; save / load of `follow`
// Section 2:
//   I  into buildings with the hero: a peaceful one (beside the hero, the room's view lists them, upstairs with it,
//      out with it), a hostile one (they fight its monsters and are struck), a layered mine (down a layer with it)
//   K  knocked out, never killed (world and interior): no Church (awaiting), a Church built (carried there), revive
//      (gold, beside the hero, back in the party), reduced stats for 3 days then normal; a non-follower still dies
//   L  save / load of followers inside, knocked out and recovering; older saves
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, gravestones, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { clanById, withClan } from "./src/clans.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { handleCommandMove, startGroupOrder } from "./src/orders.js";
import { createRaidMob } from "./src/raids.js";
import { unitStats } from "./src/units.js";
import { lifeOf } from "./src/herolife.js";
import { buildingLevel } from "./src/state.js";
import { damageColonist } from "./src/combat.js";
import { companionRoomGrid, enterInterior, exitInterior, changeStorey, changeMineLayer, updateInteriors } from "./src/interiors.js";
import { updateMines, mineRecAt, mineDebug } from "./src/mines.js";
import { FOLLOW_RECOVER_DAYS, FOLLOW_REVIVE_DAMAGE_MULT, FOLLOW_REVIVE_GOLD, FOLLOW_REVIVE_HP_MULT } from "@colony/shared/party";
import * as F from "./src/followers.js";
import { roomPath } from "./src/companions.js";
import { handleQuickOrder, troopsWith } from "./src/quickOrder.js";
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
  buildingLevel.clear();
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
  state.spellTick++; // Native combat windups advance on the spell clock.
  hero.x += vx / TICK_RATE; hero.y += vy / TICK_RATE;
  for (const c of Array.from(colonists.values())) updateColonist(c, 1 / TICK_RATE);
  F.stepFollowersInside();
}
const withClan0 = <R,>(fn: () => R): R => withClan(clanById(0)!, fn);
const toasts = () => sent.filter((m) => m.type === "event").map((m) => m.text as string);
const tilesTo = (c: Colonist, p: { x: number; y: number }) => Math.hypot(c.x - p.x, c.y - p.y) / TILE_SIZE;

// ---- C: who, the cap, off ----
freshWorld();
const eight = Array.from({ length: 22 }, (_, i) => soldier(TCX - 11 + i, TCY + 3, i % 2 ? "archer" : "knight"));
const peasant = soldier(TCX, TCY + 2, "villager");
F.handleFollow(hero, [...eight.map((c) => c.id), peasant.id], true);
const following = eight.filter((c) => c.follow === hero.profileKey);
ok(following.length === F.FOLLOW_MAX && !peasant.follow, `C: 22 soldiers asked: ${following.length} follow (cap ${F.FOLLOW_MAX}); a villager cannot`);
ok(toasts().at(-1)!.includes("20 now follow you (20 / 20)") && toasts().at(-1)!.includes("2 left behind"), `C: toast "${toasts().at(-1)}"`);
const left = eight.find((c) => !c.follow)!;
F.handleFollow(hero, [left.id], true);
ok(!left.follow && /party is full/.test(toasts().at(-1)!), "C: a 21st is refused: the party is full");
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
// (Up to 9.5 tiles: past 10 they break off and come along, 2026-12-17.)
const far = createRaidMob("wolf", { x: TCX + 8, y: TCY + 6 }, "g", false);
far.groupId = null; far.passive = false; far.targetType = "player"; far.targetId = hero.id;
mobs.delete(wolf.id);
for (const c of guards) c.targetMobId = null;
tick();
ok(guards.every((c) => c.targetMobId === far.id), "D: a hostile attacking the hero from further off: they go for it too");
const rally = { x: guards[0].rallyX, y: guards[0].rallyY };
ok(Math.hypot(rally.x - hero.x, rally.y - hero.y) <= 3 * TILE_SIZE, "D: their rally (the guard leash) stays beside the hero");
mobs.clear();
for (const c of guards) c.targetMobId = null;

// F2 (2026-12-28): nobody is ordered about in adventure mode. Ten followers with the stance they came with, a band of
// bandits set on the hero: they take it on and beat it without an order.
freshWorld();
const ten = Array.from({ length: 10 }, (_, i) => soldier(TCX - 5 + i, TCY + 9, i % 3 === 2 ? "archer" : "knight"));
F.handleFollow(hero, ten.map((c) => c.id), true);
for (let i = 0; i < TICK_RATE * 5; i++) tick();
const band = Array.from({ length: 4 }, (_, i) => {
  const b = createRaidMob(i ? "banditClubman" : "banditElite", { x: TCX + 3, y: TCY + 5 + i }, "g", false);
  Object.assign(b, { groupId: null, passive: false, targetType: "player", targetId: hero.id });
  return b;
});
tick();
ok(ten.filter((c) => band.some((b) => b.id === c.targetMobId)).length >= 8, `F2: ten followers take on the bandits attacking the hero, unordered (${ten.filter((c) => c.targetMobId).length} have a target)`);
for (let i = 0; i < TICK_RATE * 40 && band.some((b) => mobs.has(b.id) && b.hp > 0); i++) tick();
ok(band.every((b) => !mobs.has(b.id) || b.hp <= 0), "F2: and beat them");
mobs.clear();
// F3: one key, one order for all of them.
const inStance = (s: string) => ten.filter((c) => c.hp > 0).every((c) => c.stance === s);
handleQuickOrder(hero, "hold");
ok(inStance("defensive") && troopsWith(hero).troops?.order === "hold", "F3: Hold: every follower on the Defensive stance");
const stood = ten.filter((c) => c.hp > 0).map((c) => ({ c, x: c.x, y: c.y }));
for (let i = 0; i < TICK_RATE * 3; i++) tick(0, 80);
ok(stood.every((s) => Math.hypot(s.c.x - s.x, s.c.y - s.y) < 1.5 * TILE_SIZE), "F3: and they stay when the hero walks off");
handleQuickOrder(hero, "follow");
ok(inStance("normal") && troopsWith(hero).troops?.order === "follow", "F3: Follow: every follower on the Normal stance");
for (let i = 0; i < TICK_RATE * 8; i++) tick();
ok(stood.every((s) => tilesTo(s.c, hero) < 7), "F3: and they come along again");
const lone = createRaidMob("banditClubman", { x: Math.floor(hero.x / TILE_SIZE) + 8, y: Math.floor(hero.y / TILE_SIZE) }, "g", false);
Object.assign(lone, { groupId: null, passive: false, targetType: null, targetId: null });
tick();
ok(ten.every((c) => c.targetMobId !== lone.id), "F3: an enemy 8 tiles off that leaves the hero be is left alone while they follow");
handleQuickOrder(hero, "charge");
tick();
ok(inStance("aggressive") && troopsWith(hero).troops?.order === "charge" && ten.some((c) => c.targetMobId === lone.id), "F3: Charge: every follower on the Aggressive stance, and they go for it");
for (let i = 0; i < TICK_RATE * 20 && mobs.has(lone.id) && lone.hp > 0; i++) tick();
ok(!mobs.has(lone.id) || lone.hp <= 0, "F3: and strike it down");
mobs.clear();

// ---- O: owner offline; save ----
freshWorld();
guards.splice(0, 2, soldier(TCX - 1, TCY + 8), soldier(TCX + 1, TCY + 8, "archer"));
F.handleFollow(hero, guards.map((c) => c.id), true);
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

// ==== Section 2 ====
// A tick with the interior systems too (sim.ts order: colonists, followers inside, interiors, mines).
function tickAll(n = 1) {
  for (let i = 0; i < n; i++) {
    tick();
    updateInteriors();
    updateMines();
  }
}
const views = () => sent.filter((m) => m.type === "interior" && m.view).map((m) => m.view);
const allyIds = (v: any) => (v?.npcs ?? []).filter((n: any) => String(n.id).startsWith("ally:")).map((n: any) => n.id.slice(5));
const inAt = (c: Colonist) => F.followerInside(c.id);
// A building at (x, y) with the hero standing just below its door.
function place(tile: T, x: number, y: number) {
  setTile(y * W + x, tile);
  hero.x = (x + 0.5) * TILE_SIZE; hero.y = (y + 2.5) * TILE_SIZE;
}
function partyOf(n: number, x: number, y: number) {
  const list = Array.from({ length: n }, (_, i) => soldier(x - 1 + i, y, i === 1 ? "archer" : "knight"));
  F.handleFollow(hero, list.map((c) => c.id), true);
  for (let i = 0; i < TICK_RATE * 3; i++) tick();
  return list;
}

// ---- I: a peaceful building (Tavern: it has an upper storey) ----
freshWorld();
place(T.Tavern, 50, 30);
const guests = partyOf(3, 50, 34);
ok(enterInterior(hero, 50, 30) === "" && hero.interior?.templateId === "tavern", "I: the hero goes into the Tavern");
tickAll();
ok(guests.every((c) => !colonists.has(c.id) && inAt(c)), "I: its followers go in with it (off the world map, inside)");
ok(guests.every((c) => { const a = inAt(c)!; return Math.hypot(a.x - (hero.interior!.x / TILE_SIZE - 0.5), a.y - (hero.interior!.y / TILE_SIZE - 0.5)) <= 1.6; }), "I: they appear beside the hero");
ok(guests.every((c) => allyIds(views().at(-1)).includes(c.id)), "I: the room's view lists them at once (NPCs \"ally:<id>\")");
// the hero walks across the room: they path after it
const I0 = { x: hero.interior!.x, y: hero.interior!.y };
// a free floor cell 3+ tiles from where the hero stands
const grid = companionRoomGrid(hero)!;
const from = { x: Math.round(I0.x / TILE_SIZE - 0.5), y: Math.round(I0.y / TILE_SIZE - 0.5) };
let dest = from;
for (let y = 1; y < grid.map.h - 1 && dest === from; y++) for (let x = 1; x < grid.map.w - 1; x++) {
  if (!grid.solid[y * grid.map.w + x] && Math.hypot(x - from.x, y - from.y) >= 3 && roomPath(grid, from, { x, y }).length) { dest = { x, y }; break; }
}
hero.interior!.x = (dest.x + 0.5) * TILE_SIZE; hero.interior!.y = (dest.y + 0.5) * TILE_SIZE;
tickAll(TICK_RATE * 6);
const goal = () => ({ x: hero.interior!.x / TILE_SIZE - 0.5, y: hero.interior!.y / TILE_SIZE - 0.5 });
// Q4.3: in a corner they stand on the nearest free tiles (up to the second ring), no longer on top of the hero.
ok(guests.every((c) => { const a = inAt(c)!; return Math.hypot(a.x - goal().x, a.y - goal().y) <= 2.9; }), `I: the hero walks ${Math.hypot(dest.x - from.x, dest.y - from.y).toFixed(1)} tiles across the room: they walk after it (${guests.map((c) => Math.hypot(inAt(c)!.x - goal().x, inAt(c)!.y - goal().y).toFixed(1)).join(", ")} tiles)`);
ok(guests.every((c) => c.hp === c.maxHp), "I: peaceful: nobody fights, nobody is hurt");
void I0;
changeStorey(hero, 1);
tickAll();
ok(guests.every((c) => inAt(c)!.storey === 1) && allyIds(views().at(-1)).length === 3, "I: up the stairs: they go up with the hero (and are in the upstairs view)");
changeStorey(hero, 0);
tickAll();
ok(guests.every((c) => inAt(c)!.storey === 0), "I: and back down with it");
exitInterior(hero);
tickAll();
ok(guests.every((c) => colonists.has(c.id) && !inAt(c) && c.follow === hero.profileKey), "I: the hero leaves: they come out with it, still following");
ok(guests.every((c) => tilesTo(c, hero) <= 2.5), `I: placed beside the hero outside (${guests.map((c) => tilesTo(c, hero).toFixed(1)).join(", ")} tiles)`);
const stray = soldier(10, 10);
F.handleFollow(hero, [stray.id], true);
enterInterior(hero, 50, 30);
tickAll();
ok(!inAt(stray) && colonists.has(stray.id), "I: a follower further than 10 tiles from the door stays outside");
exitInterior(hero);
tickAll();

// ---- I: a hostile one (a bandit camp): they fight its monsters ----
freshWorld();
hero.creativeGod = true; // the hero takes no blows: only the followers fight and are struck
place(T.CampEntrance, 80, 30);
const raiders = partyOf(3, 80, 34);
ok(enterInterior(hero, 80, 30) === "" && !!mineRecAt(80, 30), "I: the hero goes into a bandit camp (a hostile interior)");
const camp = mineRecAt(80, 30)!;
const foes = () => camp.layers[0].mobs.filter((m: any) => m.hp > 0);
const foeHp0 = foes().reduce((t: number, m: any) => t + m.hp, 0);
ok(foes().length > 0, `I: the camp has ${foes().length} bandits`);
tickAll();
ok(raiders.every((c) => inAt(c)), "I: the followers go in with it");
// walk the hero (and its party) to the nearest bandit, then let them fight
const near = foes().sort((a: any, b: any) => Math.hypot(a.x - goal().x, a.y - goal().y) - Math.hypot(b.x - goal().x, b.y - goal().y))[0];
// Put the followers closer than the invulnerable hero, so enemies actually select them.
hero.interior!.x = (near.x + 2.5) * TILE_SIZE; hero.interior!.y = (near.y + 0.5) * TILE_SIZE;
for (const c of raiders) Object.assign(inAt(c)!, { x: near.x + 1, y: near.y + (raiders.indexOf(c) - 1) * 0.5 });
const hp0 = raiders.map((c) => c.hp);
let struck = false;
for (let i = 0; i < TICK_RATE * 20 && foes().length; i++) {
  tickAll();
  if (raiders.some((c, k) => c.hp < hp0[k] || c.knockedOut)) struck = true;
}
const foeHp1 = foes().reduce((t: number, m: any) => t + m.hp, 0);
ok(foeHp1 < foeHp0, `I: they strike the bandits (bandit HP ${foeHp0} -> ${foeHp1}, ${foes().length} left)`);
ok(struck, "I: and the bandits strike them (monsters target followers)");
ok(camp.layers[0].mobs.every((m: any) => !String(m.id).startsWith("ally:")) && !(camp.layers[0] as any).loot?.some?.((l: any) => String(l.id ?? "").startsWith("ally:")), "I: followers are not interior monsters / loot");
exitInterior(hero);
tickAll();
ok(raiders.every((c) => !inAt(c)), "I: out of the camp with the hero (the knocked-out stay in their Church list)");

// ---- I: a layered mine: down a layer with the hero ----
freshWorld();
hero.creativeGod = true;
place(T.IronMinePost, 90, 30);
buildingLevel.set("90,30", 3);
mineDebug({ sync: true });
const miners = partyOf(2, 90, 34);
enterInterior(hero, 90, 30);
tickAll();
ok(hero.interior?.level === 3 && miners.every((c) => inAt(c)?.variant === 0), "I: into a 3-level Mine: followers on layer 1 with the hero");
changeMineLayer(hero, 1);
tickAll();
ok(miners.every((c) => inAt(c)?.variant === 1) && allyIds(views().at(-1)).length === 2, "I: the hero climbs down to layer 2: they follow (in the new layer's view)");
changeMineLayer(hero, 0);
tickAll();
ok(miners.every((c) => inAt(c)?.variant === 0), "I: and back up");
exitInterior(hero);
tickAll();

// ---- K: knocked out in the world, no Church yet ----
freshWorld();
withClan0(() => (state.stock.gold = 100));
const bob = partyOf(1, TCX, TCY + 8)[0];
const bobBase = bob.maxHp;
const graves = gravestones.length;
damageColonist(bob, bob.hp + 5);
ok(!colonists.has(bob.id) && bob.knockedOut?.owner === hero.profileKey && bob.knockedOut.church === null, "K: at 0 HP a follower is knocked out (off the map), not killed: no Church: awaiting one");
ok(respawnQueue.length === 0 && gravestones.length === graves, "K: no grave, no vacancy / respawn");
ok(!bob.follow && F.followersOf(hero).length === 0, "K: it leaves the party");
ok(/knocked out, awaiting a Church/.test(toasts().at(-1)!), `K: toast "${toasts().at(-1)}"`);
ok(F.partySnapshot(hero).party?.down[0]?.church === null, "K: the hero's party snapshot lists it, with no Church");
F.handleReviveFollower(hero, bob.id);
ok(/No Church/.test(toasts().at(-1)!) && bob.knockedOut, "K: revive refused: no Church");
// a Church is built: it is carried there
setTile(30 * W + 70, T.ChurchPost);
tickAll(TICK_RATE);
ok(bob.knockedOut?.church?.x === 70 && bob.knockedOut.church.y === 30, "K: a Church is built: it is carried there");
ok(toasts().some((t) => /carried to the Church at \(70, 30\)/.test(t)), "K: toast: carried to the Church");
ok(F.churchReviveInfo(hero)[0]?.enabled === false, "K: the Church panel lists it (not yet: the hero is away)");
F.handleReviveFollower(hero, bob.id);
ok(/Go to a Church/.test(toasts().at(-1)!) && bob.knockedOut, "K: revive refused away from a Church");
hero.x = (70 + 0.5) * TILE_SIZE; hero.y = (30 + 3.5) * TILE_SIZE;
ok(F.partySnapshot(hero).party?.atChurch === true && F.churchReviveInfo(hero)[0]?.enabled === true, "K: beside the Church: Revive is offered");
const gold0 = withClan0(() => state.stock.gold);
F.handleReviveFollower(hero, bob.id);
ok(!bob.knockedOut && colonists.has(bob.id) && bob.follow === hero.profileKey, `K: revived: back on the map and in the party ("${toasts().at(-1)}")`);
ok(withClan0(() => state.stock.gold) === gold0 - FOLLOW_REVIVE_GOLD, `K: it cost ${FOLLOW_REVIVE_GOLD} gold`);
ok(tilesTo(bob, hero) <= 1.6, "K: it stands up beside the hero");
ok(bob.maxHp === Math.round(bobBase * FOLLOW_REVIVE_HP_MULT) && bob.hp === bob.maxHp, `K: recovering: max HP ${bob.maxHp} (${FOLLOW_REVIVE_HP_MULT * 100}% of ${bobBase})`);
const fullDmg = (() => { const r = bob.recover; delete bob.recover; const d = unitStats(bob).damage; bob.recover = r; return d; })();
ok(Math.abs(unitStats(bob).damage - fullDmg * FOLLOW_REVIVE_DAMAGE_MULT) < 1e-9, `K: recovering: damage ${unitStats(bob).damage} (${FOLLOW_REVIVE_DAMAGE_MULT * 100}% of ${fullDmg})`);
ok(F.recoverDaysLeft(bob) === FOLLOW_RECOVER_DAYS, `K: ${F.recoverDaysLeft(bob)} game days to go`);
// a building upgrade rewrites its max HP meanwhile: that is the new base
bob.maxHp = bobBase + 20;
tickAll(TICK_RATE);
ok(bob.maxHp === Math.round((bobBase + 20) * FOLLOW_REVIVE_HP_MULT), "K: a max HP rewritten while recovering (an upgrade) is the new base, still reduced");
state.cycleTick += FOLLOW_RECOVER_DAYS * GAME_DAY_TICKS;
tickAll(TICK_RATE);
ok(!bob.recover && bob.maxHp === bobBase + 20 && unitStats(bob).damage === fullDmg, "K: after 3 game days: full max HP and damage again");
ok(toasts().some((t) => /has recovered/.test(t)), "K: toast: recovered");
// knocked out again while the party is full: revived, but stays put (not in the party)
const full = Array.from({ length: F.FOLLOW_MAX }, (_, i) => soldier(68 + (i % 10), 35 + Math.floor(i / 10)));
damageColonist(bob, bob.hp + 1);
F.handleFollow(hero, full.map((c) => c.id), true);
F.handleReviveFollower(hero, bob.id);
ok(!bob.knockedOut && !bob.follow && colonists.has(bob.id), "K: revived with the party full: it stays here, not following");
// non-followers die as before
const loner = soldier(TCX + 5, TCY + 5);
damageColonist(loner, loner.hp + 5);
ok(!loner.knockedOut && respawnQueue.length === 1 && !F.knockedOutFollowers().includes(loner), "K: a soldier that is not following still dies (vacancy queued)");
// a Keep hero follower: knocked out, not fallen (no fee)
const aldric = soldier(70, 36, "hero");
aldric.heroClass = "champion"; aldric.heroName = "Aldric";
F.handleFollow(hero, full.map((c) => c.id), false);
F.handleFollow(hero, [aldric.id], true);
damageColonist(aldric, aldric.hp + 5);
ok(aldric.knockedOut && respawnQueue.length === 1, "K: a following Keep hero is knocked out (no dawn / dusk fee)");

// revived from inside the Church: it stands up at the door and comes in to the hero
freshWorld();
withClan0(() => (state.stock.gold = 100));
place(T.ChurchPost, 40, 30);
const pilgrim = partyOf(1, 40, 34)[0];
damageColonist(pilgrim, pilgrim.hp + 1);
enterInterior(hero, 40, 30);
tickAll();
ok(F.partySnapshot(hero).party?.atChurch === true, "K: inside the Church: Revive is offered");
F.handleReviveFollower(hero, pilgrim.id);
tickAll();
ok(!pilgrim.knockedOut && inAt(pilgrim) && allyIds(views().at(-1)).includes(pilgrim.id), "K: revived inside the Church: it joins the hero in the room");
exitInterior(hero);
tickAll();
ok(colonists.has(pilgrim.id) && pilgrim.follow === hero.profileKey, "K: and walks out with it");

// ---- K: knocked out inside (a hostile interior), the Church lost ----
freshWorld();
withClan0(() => (state.stock.gold = 100));
hero.creativeGod = true;
setTile(20 * W + 30, T.ChurchPost);
place(T.CampEntrance, 80, 30);
const brave = partyOf(1, 80, 34)[0];
enterInterior(hero, 80, 30);
tickAll();
const camp2 = mineRecAt(80, 30)!;
const foe2 = camp2.layers[0].mobs.find((m: any) => m.hp > 0)!;
hero.interior!.x = (foe2.x + 2.5) * TILE_SIZE; hero.interior!.y = (foe2.y + 0.5) * TILE_SIZE;
Object.assign(inAt(brave)!, { x: foe2.x + 1, y: foe2.y });
// healthy (above the 25% retreat line), and the bandits hit hard enough to knock it out in one blow
for (const m of camp2.layers[0].mobs as any[]) m.damage = brave.maxHp * 10;
let koTicks = 0;
for (; koTicks < TICK_RATE * 20 && !brave.knockedOut; koTicks++) tickAll();
ok(brave.knockedOut && !inAt(brave) && !colonists.has(brave.id), `K: struck down inside the camp: knocked out (after ${koTicks} ticks), out of the room and the map`);
ok(brave.knockedOut?.church?.x === 30, "K: carried to the clan's Church");
tickAll();
ok(!allyIds(views().at(-1)).includes(brave.id), "K: the room's view drops it (the next tick)");
setTile(20 * W + 30, T.Empty);
tickAll(TICK_RATE);
ok(brave.knockedOut?.church === null && toasts().some((t) => /Church is gone/.test(t)), "K: its Church is destroyed: back to awaiting a Church");
exitInterior(hero);
tickAll();

// ---- L: save / load ----
freshWorld();
place(T.Tavern, 50, 30);
const [inner, downed1, recovering] = partyOf(3, 50, 34);
setTile(30 * W + 40, T.ChurchPost);
damageColonist(downed1, downed1.hp + 1);
F.startRecovery(recovering);
const recUntil = recovering.recover!.until;
enterInterior(hero, 50, 30);
tickAll();
ok(!!inAt(inner) && !!inAt(recovering), "L: two inside the Tavern, one knocked out");
// saves.ts: the colonists on the map plus followersInsideForSave(); load: refill, then restoreFollowers()
const savedCols = JSON.parse(JSON.stringify([...colonists.values(), ...F.followersInsideForSave()])) as Colonist[];
ok(savedCols.some((c) => c.id === inner.id) && savedCols.some((c) => c.id === downed1.id && c.knockedOut?.church?.x === 40), "L: saved: those inside (at the door) and the knocked out (with their Church)");
exitInterior(hero);
colonists.clear();
F.resetFollowers();
for (const c of savedCols) colonists.set(c.id, c);
F.restoreFollowers();
const d2 = F.knockedOutFollowers().find((c) => c.id === downed1.id);
ok(d2 && !colonists.has(downed1.id) && d2.knockedOut?.church?.x === 40 && d2.hp === 0, "L: loaded: the knocked out are back in their list, off the map");
const r2 = colonists.get(recovering.id)!;
ok(r2 && r2.recover?.until === recUntil && r2.maxHp === recovering.maxHp && r2.follow === hero.profileKey, "L: loaded: the recovering keep their reduced stats and end time");
ok(colonists.has(inner.id) && Math.hypot(colonists.get(inner.id)!.x - (50.5 * TILE_SIZE), colonists.get(inner.id)!.y - 32.5 * TILE_SIZE) <= 2 * TILE_SIZE, "L: loaded: those that were inside stand at the door");
const old = JSON.parse(JSON.stringify(soldier(TCX, TCY + 9)));
delete old.follow; delete old.knockedOut; delete old.recover;
colonists.set(old.id, old);
F.restoreFollowers();
ok(colonists.has(old.id) && !old.knockedOut && !old.recover && F.knockedOutFollowers().length === 0, "L: an older save (no new fields): loads as before, nobody knocked out");

console.log(`\n${passed} checks passed`);
process.exit(0);
