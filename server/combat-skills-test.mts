// Q3.16 (QUEUE-2026-12-19.md): combat skills grow by use, in-process and seeded (no server), on a hand-built map as in
// combat-fixes-test.mts. A soldier who blocks often (a veteran) gains Defence faster than one who does not; landed
// blows raise Attack and blows taken Toughness; each point takes more practice than the last; the hero grows too; and
// each skill really changes the fight (damage dealt, block chance / shield, damage taken).
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE } from "@colony/shared/protocol";
import { NPC_STATS, flatStats, growSecondsFor, sanitizeStats } from "@colony/shared/npcStats";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, raidGroups, regiments, respawnQueue, sites, state, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import { createRaidMob, updateRaidGroups } from "./src/raids.js";
import { updateMob } from "./src/mobs.js";
import { separateBodies } from "./src/pathfinding.js";
import { damageMob, pruneSlotClaims, withHostileMover } from "./src/combat.js";
import { setSoldierLevel } from "./src/soldierLevels.js";
import { combatPractice, defenceBlockChance, healthTakenMult, heroGuardMult, heroStatsOf, statsConfig, strengthDamageMult } from "./src/personStats.js";
import { heroProfileOf, recomputeHeroProfile } from "./src/heroes.js";
import * as F from "./src/followers.js";
import type { Colonist, Mob, Player } from "./src/types.js";

statsConfig.flat = false; // the run-tests default keeps everyone at 5 with no growth; this suite is about growth
const W = 60, H = 40, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function fresh(seed: number) {
  Math.random = rng(seed * 7919 + 13);
  Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
  for (const m of [colonists, mobs, players, hearths, buildingHp, raidGroups, regiments, sites, orderGroups, battleRegiments, commandedTargets, attackerSlots, slotClaims, orderGroupOfUnit] as Map<any, any>[]) m.clear();
  respawnQueue.length = 0; markTileRegistryStale();
  state.townCenters = [];
  state.buildingTargetsDirty = true; state.cycleTick = 10 * GAME_DAY_TICKS + 100; F.resetFollowers();
}
const dt = 1 / TICK_RATE;
function tick(keep: () => void) {
  state.cycleTick++; state.spellTick++;
  for (const c of [...colonists.values()]) updateColonist(c, dt);
  withHostileMover(() => { updateRaidGroups(dt); for (const m of [...mobs.values()]) updateMob(m, dt); });
  separateBodies();
  if (state.cycleTick % TICK_RATE === 0) pruneSlotClaims();
  keep();
}
const pts = (c: Colonist, k: number) => c.person!.stats!.c?.[k] ?? 0;
// Practice in "points", a fraction for the way to the next: 1.5 = one point and half of the second.
const progress = (c: Colonist, k: number) => { const st = c.person!.stats!; const g = st.c?.[k] ?? 0; return g + (st.cx?.[k] ?? 0) / growSecondsFor(g); };

// One soldier holding its post against two goblins for `s` seconds; both sides are kept alive so the fight runs on.
function fight(seed: number, level: number, s = 240) {
  fresh(seed);
  const c = spawnSoldierAt("militia", px(30), px(20), 0, { gear: 2 })!;
  if (level > 1) setSoldierLevel(c, level);
  c.person ??= { name: "Tester" } as any;
  c.person!.stats = flatStats();
  const foes: Mob[] = [0, 1].map((i) => { const m = createRaidMob("goblin" as any, { x: 30 + i, y: 22 }, "", false); m.groupId = null; m.passive = false; return m; });
  let struck = 0;
  const hp0 = c.maxHp;
  for (let i = 0; i < s * TICK_RATE; i++) tick(() => {
    if (c.hp < hp0) { struck++; c.hp = hp0; }
    for (const m of foes) { m.hp = m.maxHp; if (!mobs.has(m.id)) mobs.set(m.id, m); }
  });
  return { c, struck };
}

// 1: a veteran (level 10, 21% block) gains Defence faster than a fresh soldier (no block chance, no Defence practice).
const vet = fight(1, 10), raw = fight(1, 1);
console.log(`blows taken: veteran ${vet.struck}, fresh ${raw.struck}`);
console.log(`veteran: defence ${progress(vet.c, 1).toFixed(2)}, attack ${progress(vet.c, 0).toFixed(2)}, toughness ${progress(vet.c, 2).toFixed(2)}; fresh: defence ${progress(raw.c, 1).toFixed(2)}, attack ${progress(raw.c, 0).toFixed(2)}, toughness ${progress(raw.c, 2).toFixed(2)}`);
ok(progress(vet.c, 1) > 0.5 && progress(raw.c, 1) === 0, "a soldier who blocks often gains Defence faster than one who does not");
ok(progress(raw.c, 0) > 0.5 && progress(raw.c, 2) > 0.5, "landed blows raise Attack, blows taken raise Toughness (in a real fight)");
ok(progress(raw.c, 0) < 2 && progress(raw.c, 2) < 2, "playable rate: four minutes of fighting is about one point, not the cap");
ok(progress(vet.c, 2) < progress(raw.c, 2), "the veteran takes fewer blows (it blocks some), so less Toughness practice");

// 2: each point takes more practice than the last (Attack, Defence, Toughness alike), capped at GROW_MAX.
for (const k of [0, 1, 2] as const) {
  const c = { clan: 0, person: { name: "Drill", stats: flatStats() } } as unknown as Colonist;
  const counts: number[] = [];
  let n = 0;
  for (let gained = 1; gained <= NPC_STATS.GROW_MAX; gained++) {
    const from = n;
    while (pts(c, k) < gained) { combatPractice(c, k); n++; assert.ok(n < 1e5, "growth never stops"); }
    counts.push(n - from);
  }
  console.log(`skill ${k}: events for +1, +2, +3: ${counts.join(", ")}`);
  ok(counts[0] < counts[1] && counts[1] < counts[2], `skill ${k}: each point takes longer than the last`);
  for (let i = 0; i < 1000; i++) combatPractice(c, k);
  ok(pts(c, k) === NPC_STATS.GROW_MAX, `skill ${k}: capped at +${NPC_STATS.GROW_MAX}`);
}

// 3: the effects are real: +3 Attack hits harder, +3 Defence blocks more, +3 Toughness takes less.
{
  const c = { clan: 0, person: { name: "Vet", stats: { ...flatStats(), c: [3, 3, 3] } } } as unknown as Colonist;
  ok(Math.abs(strengthDamageMult(c) - 1.18) < 1e-9, "Attack +3: damage x1.18");
  ok(Math.abs(defenceBlockChance(c) - 0.12) < 1e-9, "Defence +3: +12% block chance");
  ok(Math.abs(healthTakenMult(c) - 1 / 1.18) < 1e-9, "Toughness +3: damage taken / 1.18");
}

// 4: the hero: landed blows (damageMob by "p:") are Attack practice, enemy blows Toughness, and the points feed its
// HeroStats (damage, damage taken) and shield (share a block lets through).
{
  fresh(7);
  const hero = { id: "hero1", profileKey: "q316", clan: 0, dead: false, hp: 100000, x: px(30), y: px(20), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send() {} } } as unknown as Player;
  players.set(hero.id, hero);
  const prof = heroProfileOf(hero);
  recomputeHeroProfile(prof);
  const dmg0 = prof.stats.damageMult, taken0 = prof.stats.damageTakenMult;
  const m = createRaidMob("goblin" as any, { x: 31, y: 20 }, "", false); m.groupId = null; m.passive = false;
  const need = Math.ceil(growSecondsFor(0) / NPC_STATS.COMBAT_PRACTICE[0]);
  for (let i = 0; i < need; i++) { m.hp = m.maxHp; damageMob(m, 1, "p:" + hero.id); }
  ok(heroStatsOf(prof).c?.[0] === 1, `hero: ${need} landed blows give Attack +1 (${heroStatsOf(prof).c})`);
  ok(prof.stats.damageMult > dmg0, "hero: Attack raises its damage");
  for (let i = 0; i < 60 * TICK_RATE; i++) tick(() => { hero.hp = 100000; m.hp = m.maxHp; if (!mobs.has(m.id)) mobs.set(m.id, m); });
  const t = heroStatsOf(prof).c?.[2] ?? 0, tx = heroStatsOf(prof).cx?.[2] ?? 0;
  ok(t > 0 || tx > 0, `hero: enemy blows are Toughness practice (+${t}, ${tx} s)`);
  heroStatsOf(prof).c = [1, 2, 3];
  recomputeHeroProfile(prof);
  ok(prof.stats.damageTakenMult < taken0, "hero: Toughness lowers damage taken");
  ok(Math.abs(heroGuardMult(hero) - 0.8) < 1e-9, "hero: Defence +2 lets 20% less through its shield");
}

// 5: saves: the new fields survive a round trip, and bad values are clamped.
{
  const st = sanitizeStats({ b: [5, 5, 5], c: [1, 9, 0], cx: [10, 0, 1e9] })!;
  ok(st.c?.[0] === 1 && st.c?.[1] === NPC_STATS.GROW_MAX && st.cx![2] <= growSecondsFor(0), "saved combat skills are kept and clamped");
  ok(sanitizeStats({ b: [5, 5, 5] })!.c === undefined, "old saves load with no combat skills");
}
console.log(`PASS combat-skills (${passed} checks)`);
process.exit(0);
