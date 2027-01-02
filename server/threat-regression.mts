// In-process regression for difficulty scaling (DIFFICULTY-2026-11-29.md; shared/src/threat.ts, server/src/threat.ts,
// server/src/prowlers.ts). No server, no sockets: a hand-built map, a stub hero, units placed by hand.
//   P  power components: hero level / gear / HP, extra heroes, army (+ followers; Q3.10: shown, not in the total),
//      defences, wealth (lightest, capped)
//   L  smoothing: threat lags a power rise, falls fast after losses, never acts above power + 5
//   R  raids: size and composition (unlock shift, captains, toughness) at low vs high power; early raid size unchanged
//   E  early game: prowler packs from day 0 (count, size, wolves / bandits), tougher tier-1 mobs, waking near the hero,
//      road ambushes, despawn of calm ambushers
//   D  menu difficulty multiplies on top
//   S  save / load of threat and packs; an older save starts its threat at its current power
//   B  balance sims (pure, printed): weak start vs strong hero vs big army over 20 days
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import * as TH from "@colony/shared/threat";
import { GAME_DAY_TICKS, MOB_KIND_CONFIG } from "./src/constants.js";
import { buildingHp, colonists, hearths, heroProfiles, mobs, parkedMobs, players, raidGroups, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { createRaidMob, raidForecastNow, raidSizeForDay, spawnRaid } from "./src/raids.js";
import { heroProfileOf, recomputeHeroProfile } from "./src/heroes.js";
import { buildingLevel } from "./src/state.js";
import * as TS from "./src/threat.js";
import * as PR from "./src/prowlers.js";
import { resetFollowers } from "./src/followers.js";
import type { Colonist, Mob, Player } from "./src/types.js";

const W = 160, H = 120, TCX = 80, TCY = 60;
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
  colonists.clear(); mobs.clear(); parkedMobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  raidGroups.clear(); heroProfiles.clear(); buildingLevel.clear();
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 0;
  state.difficulty = "normal";
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  resetFollowers();
  TS.restoreThreat(undefined);
  PR.restoreProwlers(undefined);
  sent.length = 0;
  hero = {
    id: "hero1", profileKey: "threat-test-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 3.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
}
function unit(kind: Colonist["kind"], x = TCX + 2, y = TCY + 2): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  return c;
}
// A Keep hero of `level` (fame: what raises the threat now that the army does not, Q3.10).
function fameHero(level: number, x = TCX + 4, y = TCY + 4): Colonist {
  const c = unit("hero", x, y);
  heroProfiles.set("hero:" + c.id, { key: "hero:" + c.id, level, equipment: {}, stats: { maxHp: 100 } } as any);
  return c;
}
// Power ~107 without an army (as 40 knights gave before Q3.10): Dread at threat 150.
function strongFame() {
  for (let i = 0; i < 5; i++) fameHero(6, TCX - 20 + i, TCY + 6);
  fameHero(2, TCX - 14, TCY + 6);
}
// Steps the threat `days` game days (once a second, like the sim).
function runDays(days: number) {
  state.cycleTick -= state.cycleTick % TS.THREAT_UPDATE_TICKS;
  const end = state.cycleTick + Math.round(days * GAME_DAY_TICKS);
  while (state.cycleTick < end) {
    state.cycleTick += TS.THREAT_UPDATE_TICKS;
    TS.updateThreat();
  }
}
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;

// ---- P: power components ----
freshWorld();
const p0 = TS.gatherThreatInputs();
const b0 = TH.powerBreakdown(p0);
ok(p0.heroes.length === 1 && p0.heroes[0].level === 1 && p0.heroes[0].gearTiers.join() === "1", "P: a fresh hero: level 1 with the tier-1 starter sword");
ok(near(b0.hero, TH.POWER_HERO_BASE + TH.POWER_HERO_PER_GEAR_TIER) && b0.army === 0 && b0.defences === 0, `P: fresh start power ${b0.total.toFixed(1)} (hero ${b0.hero}), under the base ${TH.THREAT_BASE_POWER}: excess 0`);
const prof = heroProfileOf(hero);
prof.xp = 400; // level 6
prof.equipment.chest = { id: "c", slot: "chest", name: "Plate", tier: 3, stats: { maxHp: 60 } } as any;
prof.equipment.weapon = { ...prof.equipment.weapon!, tier: 3 };
recomputeHeroProfile(prof);
const bHero = TH.powerBreakdown(TS.gatherThreatInputs());
const expectHero = TH.POWER_HERO_BASE + TH.POWER_HERO_PER_LEVEL * 5 + TH.POWER_HERO_PER_GEAR_TIER * 6 + (prof.stats.maxHp - 100) / TH.POWER_HERO_HP_PER_POINT;
ok(near(bHero.hero, expectHero), `P: level 6, T3 sword + T3 chest (max HP ${prof.stats.maxHp}): hero ${bHero.hero.toFixed(1)} = 4 + 3x5 + 1.5x6 + HP`);
const keepHero = unit("hero");
keepHero.heroClass = "champion"; keepHero.heroName = "Aldric";
TS.gatherThreatInputs(); // creates nothing: a Keep hero's power comes from its profile
heroProfiles.set("hero:" + keepHero.id, { key: "hero:" + keepHero.id, level: 3, equipment: {}, stats: { maxHp: 100 } } as any);
const knight = unit("knight");
knight.follow = hero.profileKey;
const bHeroes = TH.powerBreakdown(TS.gatherThreatInputs());
ok(near(bHeroes.heroes, TH.POWER_HERO_BASE + TH.POWER_HERO_PER_LEVEL * 2), `P: a level-3 Keep hero: heroes ${bHeroes.heroes} (its follower counts as army)`);
for (let i = 0; i < 9; i++) unit("militia");
unit("cavalry");
const bArmy = TH.powerBreakdown(TS.gatherThreatInputs());
ok(near(bArmy.army, 2.5 + 9 * 1 + 3 + TH.POWER_PER_FOLLOWER), `P: 1 knight (a follower) + 9 militia + 1 cavalry: army ${bArmy.army}`);
ok(near(bArmy.total, bHeroes.total), `P: Q3.10: the army is not in the total (${bArmy.total.toFixed(1)}): big armies scare bandits off instead`);
for (let i = 0; i < 3; i++) setTile((TCY - 5) * W + TCX + i, T.ArcherTower);
for (let i = 0; i < 40; i++) setTile((TCY - 8) * W + TCX - 20 + i, T.StoneWall);
const bDef = TH.powerBreakdown(TS.gatherThreatInputs());
ok(near(bDef.defences, 3 * TH.POWER_PER_TOWER_TILE + 40 * TH.POWER_PER_WALL_TILE), `P: 3 tower tiles + 40 wall tiles: defences ${bDef.defences}`);
state.stock.wood = 1000; state.stock.rock = 500; state.stock.gold = 300;
const bWealth = TH.powerBreakdown(TS.gatherThreatInputs());
ok(bWealth.wealth > 8 && bWealth.wealth < 10, `P: 1500 stock + 300 gold: wealth ${bWealth.wealth.toFixed(2)} (lightest weight)`);
state.stock.gold = 1e6;
ok(TH.powerBreakdown(TS.gatherThreatInputs()).wealth === TH.POWER_WEALTH_CAP, `P: wealth is capped at ${TH.POWER_WEALTH_CAP}`);
ok(bWealth.wealth < bHero.hero && bWealth.wealth < bArmy.army, "P: wealth weighs less than the hero and the army");
const ko = unit("knight");
ko.knockedOut = { owner: hero.profileKey, church: null };
ok(TH.powerBreakdown(TS.gatherThreatInputs()).army === bArmy.army, "P: a knocked-out follower adds nothing");

// ---- L: smoothing ----
ok(near(TH.stepThreat(10, 60, 1.5), 10 + 50 * (1 - Math.exp(-1))), "L: rising: 63% of the gap closes in 1.5 days");
ok(TH.stepThreat(60, 10, 1) < 10 + 50 * 0.06, "L: falling: 94%+ of the gap closes in a day");
ok(TH.effectiveThreat(80, 30) === 35, "L: the threat acted on never exceeds power + 5");
freshWorld();
TS.updateThreat();
const start = TS.threatInfo();
ok(near(start.threat, start.power, 1e-9) && start.excess === 0 && start.level === 0, `L: a new world starts at its power (${start.power.toFixed(1)}), level 0`);
for (let i = 0; i < 20; i++) unit("knight", TCX - 10 + i, TCY + 5);
TS.updateThreat();
ok(near(TS.threatInfo().power, start.power, 1e-9), "L: Q3.10: 20 knights leave the power as it was");
const army: Colonist[] = [];
for (let i = 0; i < 3; i++) army.push(fameHero(6, TCX - 10 + i, TCY + 7));
TS.updateThreat();
const powerUp = TS.threatInfo().power;
runDays(0.5);
const half = TS.threatInfo().threat;
runDays(1);
const oneHalf = TS.threatInfo().threat;
runDays(6);
const settled = TS.threatInfo().threat;
ok(half < start.power + (powerUp - start.power) * 0.35, `L: 3 level-6 Keep heroes (power ${powerUp.toFixed(1)}): half a day later threat ${half.toFixed(1)} still lags well behind`);
ok(oneHalf > half && oneHalf < powerUp, `L: 1.5 days later ${oneHalf.toFixed(1)}, still under power`);
ok(settled > powerUp - 0.5 && settled <= powerUp + 1e-9, `L: a week later it has caught up (${settled.toFixed(1)}) and never overtakes`);
for (const c of army.slice(0, 2)) colonists.delete(c.id);
TS.updateThreat();
const after = TS.threatInfo();
ok(after.threat <= after.power + TH.THREAT_OVERSHOOT_MAX + 1e-9, `L: 2 heroes lost: the acted-on threat drops at once to power + 5 (${after.threat.toFixed(1)} vs power ${after.power.toFixed(1)})`);
runDays(1);
ok(TS.threatInfo().threat < after.power + (settled - after.power) * 0.07, `L: a day later it has fallen 94%+ of the way to the new power (${TS.threatInfo().threat.toFixed(1)}): no death spiral`);

// ---- R: raids at low vs high power ----
function raidAt(day: number, strong: boolean) {
  freshWorld();
  if (strong) strongFame();
  for (let i = 0; i < 20; i++) unit("villager", TCX - 10 + i, TCY - 3);
  TS.updateThreat();
  if (strong) TS.setThreatForTest(0, 150);
  const before = new Set(mobs.keys());
  state.cycleTick = day * GAME_DAY_TICKS + 100;
  spawnRaid(day);
  const raiders = Array.from(mobs.values()).filter((m) => !before.has(m.id));
  return { raiders, info: TS.threatInfo(), forecast: raidForecastNow() };
}
const low = raidAt(4, false);
const high = raidAt(4, true);
ok(low.info.level === 0 && high.info.level === 4, `R: low power level ${low.info.level}, high power level ${high.info.level} (excess ${high.info.excess.toFixed(0)})`);
ok(high.raiders.length >= low.raiders.length * 1.7, `R: day 4 raid: ${low.raiders.length} raiders at low power, ${high.raiders.length} at high power`);
const captainsHi = high.raiders.filter((m) => m.captain).length;
ok(low.raiders.every((m) => !m.captain) && captainsHi >= 1, `R: captains only at high power (${captainsHi})`);
const lateKinds = new Set(["armoredOrc", "giantSpider", "darkShaman", "troll", "ogre", "goblinRider"]);
let lateHi = 0;
for (let i = 0; i < 10; i++) lateHi += raidAt(1, true).raiders.filter((m) => lateKinds.has(m.kind)).length;
let lateLo = 0;
for (let i = 0; i < 10; i++) lateLo += raidAt(1, false).raiders.filter((m) => lateKinds.has(m.kind)).length;
ok(lateLo === 0 && lateHi > 0, `R: day-1 raids: kinds of day 6+ never at low power, ${lateHi} of them over 10 raids at high power (unlock +8 days)`);
// HP over what size alone gives (unmarked, non-captain; day 4 is one of the first raids: no early toughness, x0.8 health): ~0.8 at low power, ~1.12 at excess 100.
const hpRatio = (ms: Mob[]) => ms.filter((m) => !m.captain && !m.mark && MOB_KIND_CONFIG[m.kind])
  .map((m) => m.maxHp / (Math.max(1, Math.round(MOB_KIND_CONFIG[m.kind].maxHp * (m.scale ?? 1)))));
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const loR = avg(hpRatio(low.raiders)), hiR = avg(hpRatio(high.raiders));
ok(Math.abs(loR - 0.8) < 0.05 && hiR > 1.06 && hiR < 1.18, `R: high-power raiders are tougher: HP x${hiR.toFixed(2)} vs x${loR.toFixed(2)} at low power`);
ok(high.forecast?.threat === TH.THREAT_LEVELS[4].line && low.forecast?.threat === undefined, `R: the forecast says "${high.forecast?.threat}" at high power, nothing at level 0`);
freshWorld();
TS.updateThreat();
const sizes = [0, 1, 2, 3].map((d) => raidSizeForDay(d));
ok(sizes.join() === [0, 1, 2, 3].map((d) => Math.max(1, Math.round((3 + d / 2) * 0.4 * (0.5 + 0.05 * d)))).join(), `R: a fresh start's first raids are half size and grow (${sizes.join(", ")})`);

// ---- E: early game ----
freshWorld();
const wolf = createRaidMob("wolf", { x: 5, y: 5 }, "", false);
TS.applyThreatToMob(wolf, 0);
ok(wolf.maxHp === Math.round(MOB_KIND_CONFIG.wolf.maxHp * TH.EARLY_TOUGH_HP_MULT) && near(wolf.damage, Math.round(MOB_KIND_CONFIG.wolf.damage * TH.EARLY_TOUGH_DAMAGE_MULT * 10) / 10), `E: tier-1 kinds are tougher from day 0: wolf ${wolf.maxHp} HP / ${wolf.damage} dmg (was ${MOB_KIND_CONFIG.wolf.maxHp} / ${MOB_KIND_CONFIG.wolf.damage})`);
const orc = createRaidMob("orc", { x: 5, y: 5 }, "", false);
TS.applyThreatToMob(orc, 0);
ok(orc.maxHp === MOB_KIND_CONFIG.orc.maxHp, "E: higher kinds keep their HP at threat 0");
const capt = createRaidMob("orc", { x: 5, y: 5 }, "", false);
TS.applyThreatToMob(capt, 100, true);
ok(capt.captain && capt.maxHp === Math.round(MOB_KIND_CONFIG.orc.maxHp * 1.4 * TH.CAPTAIN_HP_MULT) && (capt.scale ?? 1) > 1, `E: a captain at excess 100: ${capt.maxHp} HP, scale ${capt.scale}`);
mobs.clear();
state.testProwlersEnabled = true;
TS.updateThreat();
for (let i = 1; i <= 4; i++) {
  state.cycleTick = i * PR.PROWL_SPAWN_CHECK_TICKS;
  PR.updateProwlers(0.05);
}
const packs = PR.prowlPacks();
ok(packs.length === TH.prowlPackTarget(0), `E: day 0: ${packs.length} prowler packs roam round the Town Center`);
const members = Array.from(mobs.values()).filter((m) => m.prowl);
ok(members.length >= packs.length * 2 && members.every((m) => !m.guardianActive && m.siteKind === "ruin"), `E: ${members.length} prowlers, calm (dormant) and leashed`);
const dists = members.map((m) => Math.hypot(m.x / TILE_SIZE - TCX, m.y / TILE_SIZE - TCY));
ok(dists.every((d) => d >= PR.PROWL_RING_MIN_TILES - 2 && d <= PR.PROWL_RING_MAX_TILES + 3), `E: in the ring ${PR.PROWL_RING_MIN_TILES}-${PR.PROWL_RING_MAX_TILES} tiles out (${Math.min(...dists).toFixed(0)}-${Math.max(...dists).toFixed(0)})`);
const before = members.map((m) => ({ x: m.x, y: m.y }));
for (let i = 0; i < 200; i++) { state.cycleTick++; PR.updateProwlers(0.05); }
ok(members.some((m, i) => Math.hypot(m.x - before[i].x, m.y - before[i].y) > TILE_SIZE), "E: calm packs wander");
for (let i = 0; i < 3000; i++) { state.cycleTick++; PR.updateProwlers(0.05); }
const goals = PR.prowlPacks().map((p) => Math.hypot(p.gx - TCX, p.gy - TCY));
const memberRing = Array.from(mobs.values()).filter((m) => m.prowl).map((m) => Math.hypot(m.x / TILE_SIZE - TCX, m.y / TILE_SIZE - TCY));
ok(goals.every((d) => d >= PR.PROWL_RING_MIN_TILES && d <= PR.PROWL_RING_MAX_TILES) && Math.min(...memberRing) > PR.PROWL_RING_MIN_TILES - 6,
  `E: they wander round the settlement, not through it (goals ${goals.map((d) => d.toFixed(0)).join(", ")} tiles out; nearest prowler ${Math.min(...memberRing).toFixed(0)})`);
const target = members[0];
hero.x = target.x + 3 * TILE_SIZE; hero.y = target.y;
state.cycleTick += 20 - (state.cycleTick % 20);
PR.updateProwlers(0.05);
ok(mobs.get(target.id)?.guardianActive, "E: a hero 3 tiles off wakes the pack");
ok(sent.some((m) => m.type === "event" && /wolf pack|prowl/i.test(m.text)), "E: with a toast");
// Packs respawn once gone.
for (const m of Array.from(mobs.values())) if (m.siteId === packs[0].id) mobs.delete(m.id);
hero.x = (TCX + 0.5) * TILE_SIZE; hero.y = (TCY + 3.5) * TILE_SIZE;
state.cycleTick = 100 * PR.PROWL_SPAWN_CHECK_TICKS;
PR.updateProwlers(0.05);
ok(!PR.prowlPacks().some((p) => p.id === packs[0].id) && PR.prowlPacks().length === TH.prowlPackTarget(0) - 1, "E: a killed pack is not replaced at once (Q2.7 cooldown)");
state.cycleTick += PR.PROWL_RESPAWN_COOLDOWN_TICKS - PR.PROWL_SPAWN_CHECK_TICKS;
PR.updateProwlers(0.05);
ok(PR.prowlPacks().length === TH.prowlPackTarget(0) - 1, "E: still not just before the cooldown ends");
state.cycleTick += PR.PROWL_SPAWN_CHECK_TICKS;
PR.updateProwlers(0.05);
ok(PR.prowlPacks().length === TH.prowlPackTarget(0), `E: a killed pack is replaced after ${PR.PROWL_RESPAWN_COOLDOWN_TICKS / 20} s`);
const savedCool = JSON.parse(JSON.stringify(PR.prowlersForSave()));
ok(Array.isArray(savedCool.respawnReady) && savedCool.respawnReady.length === 1, "E: the respawn cooldown is saved");
// Higher threat: more and bigger packs.
freshWorld();
state.testProwlersEnabled = true;
strongFame();
TS.updateThreat();
TS.setThreatForTest(0, 150);
for (let i = 1; i <= 10; i++) { state.cycleTick = i * PR.PROWL_SPAWN_CHECK_TICKS; PR.updateProwlers(0.05); }
const hiMembers = Array.from(mobs.values()).filter((m) => m.prowl);
ok(PR.prowlPacks().length === TH.prowlPackTarget(4) && hiMembers.length >= PR.prowlPacks().length * 5, `E: at Dread: ${PR.prowlPacks().length} packs, ${hiMembers.length} prowlers`);
// Road ambush.
freshWorld();
state.testProwlersEnabled = true;
TS.updateThreat();
for (let x = 100; x < 140; x++) setTile(60 * W + x, T.Road);
hero.x = (130 + 0.5) * TILE_SIZE; hero.y = (60 + 0.5) * TILE_SIZE;
const realRandom = Math.random;
Math.random = () => 0.01;
state.cycleTick = PR.AMBUSH_CHECK_TICKS * 7;
PR.updateProwlers(0.05);
Math.random = realRandom;
const ambush = PR.prowlPacks().find((p) => p.kind === "ambush");
const ambushers = Array.from(mobs.values()).filter((m) => m.prowl === "ambush");
ok(ambush && ambushers.length >= 2 && ambushers.every((m) => m.guardianActive && /bandit/.test(m.kind)), `E: a hero on a road 50 tiles out is ambushed by ${ambushers.length} awake bandits`);
ok(ambushers.every((m) => { const d = Math.hypot(m.x - hero.x, m.y - hero.y) / TILE_SIZE; return d >= PR.AMBUSH_DIST_MIN - 2 && d <= PR.AMBUSH_DIST_MAX + 2; }), "E: they appear 7-10 tiles away");
ok(sent.some((m) => m.type === "event" && /Ambush/.test(m.text)), "E: \"Ambush!\" toast");
Math.random = () => 0.01;
state.cycleTick = PR.AMBUSH_CHECK_TICKS * 8;
PR.updateProwlers(0.05);
Math.random = realRandom;
ok(PR.prowlPacks().filter((p) => p.kind === "ambush").length === 1, "E: the hero's ambush cooldown holds");
hero.x = (TCX + 0.5) * TILE_SIZE; hero.y = (TCY + 0.5) * TILE_SIZE;
for (const m of ambushers) m.guardianActive = false;
state.cycleTick = PR.AMBUSH_CHECK_TICKS * 9;
PR.updateProwlers(0.05);
ok(!PR.prowlPacks().some((p) => p.kind === "ambush") && !Array.from(mobs.values()).some((m) => m.prowl === "ambush"), "E: calm ambushers with no hero near leave");
// Near home: no ambush.
freshWorld();
state.testProwlersEnabled = true;
TS.updateThreat();
for (let x = TCX; x < TCX + 10; x++) setTile((TCY + 1) * W + x, T.Road);
hero.x = (TCX + 5.5) * TILE_SIZE; hero.y = (TCY + 1.5) * TILE_SIZE;
Math.random = () => 0.01;
state.cycleTick = PR.AMBUSH_CHECK_TICKS * 3;
PR.updateProwlers(0.05);
Math.random = realRandom;
ok(!PR.prowlPacks().some((p) => p.kind === "ambush"), "E: no ambush on a road near home");
// Tests and creative: no spawning without the flag.
freshWorld();
state.testProwlersEnabled = false;
for (let i = 1; i <= 3; i++) { state.cycleTick = i * PR.PROWL_SPAWN_CHECK_TICKS; PR.updateProwlers(0.05); }
ok(PR.prowlPacks().length === 0, "E: off in scripted tests unless setProwlers");

// ---- D: menu difficulty ----
freshWorld();
for (let i = 0; i < 20; i++) unit("villager", TCX - 10 + i, TCY - 3);
for (let i = 0; i < 4; i++) fameHero(6, TCX - 15 + i, TCY + 6);
TS.updateThreat();
TS.setThreatForTest(0, 60);
const normal = raidSizeForDay(10);
state.difficulty = "hard";
const hard = raidSizeForDay(10);
state.difficulty = "easy";
const easy = raidSizeForDay(10);
ok(near(hard / normal, 1.35, 0.06) && near(easy / normal, 0.75, 0.06), `D: the same threat: easy ${easy} / normal ${normal} / hard ${hard} raiders`);
const hardWolf = (() => { state.difficulty = "hard"; const m = createRaidMob("wolf", { x: 5, y: 5 }, "", false); TS.applyThreatToMob(m, 50); return m; })();
ok(hardWolf.maxHp === Math.round(Math.round(MOB_KIND_CONFIG.wolf.maxHp * 1.3) * TH.mobThreatHpMult(50) * TH.EARLY_TOUGH_HP_MULT), `D: hard x threat x early toughness multiply: wolf ${hardWolf.maxHp} HP`);
state.difficulty = "normal";

// ---- S: save / load ----
freshWorld();
fameHero(3, TCX - 5, TCY + 6);
TS.updateThreat();
TS.setThreatForTest(0, 17.25);
state.testProwlersEnabled = true;
state.cycleTick = PR.PROWL_SPAWN_CHECK_TICKS;
PR.updateProwlers(0.05);
const savedThreat = JSON.parse(JSON.stringify(TS.threatForSave()));
const savedProwl = JSON.parse(JSON.stringify(PR.prowlersForSave()));
TS.restoreThreat(undefined);
PR.restoreProwlers(undefined);
ok(PR.prowlPacks().length === 0 && !Array.from(mobs.values()).some((m) => m.prowl), "S: a new world clears packs and their members");
const keep = Array.from(mobs.values());
TS.restoreThreat(savedThreat);
ok(near(TS.threatInfo().threat, 17.25, 0.001), "S: the saved threat comes back");
state.testProwlersEnabled = false;
freshWorld();
fameHero(3, TCX - 5, TCY + 6);
const prowlMob = createRaidMob("wolf", { x: 100, y: 60 }, "", false);
Object.assign(prowlMob, { siteId: savedProwl.packs[0]?.id ?? "prowl:x", siteKind: "ruin", prowl: "wolves", groupId: null });
PR.restoreProwlers(savedProwl);
ok(PR.prowlPacks().length === savedProwl.packs.length && mobs.has(prowlMob.id), "S: packs come back with their (saved) members");
TS.restoreThreat(undefined);
const old = TS.threatInfo();
ok(near(old.threat, old.power, 1e-9), `S: an older save (no threat) starts at its current power (${old.power.toFixed(1)})`);
void keep;

// ---- B: balance sims (pure functions, printed for the doc) ----
// Three players over 20 days. Power per day is a scripted trajectory; threat follows with the real smoothing; the raid
// is the real formula's size (population factor 1 for a 20-person village, tier cap ignored) times the threat size.
interface Plan { name: string; power: (d: number) => number; near?: (d: number) => number }
const plans: Plan[] = [
  { name: "weak start (no growth)", power: () => 8 },
  { name: "strong hero (lvl +1/2 days, gear T3 by day 12)", power: (d) => 8 + Math.min(27, 1.5 * d) + Math.min(13.5, 1.2 * d) },
  // Q3.10: the army is not in the power; the knights at home scare raids and packs off.
  { name: "big army (+3 knights/day from day 3, at home)", power: () => 8, near: (d) => Math.max(0, d - 2) * 7.5 },
];
const rows: string[] = [];
for (const plan of plans) {
  let threat = plan.power(0);
  const line: string[] = [];
  for (let d = 0; d <= 20; d++) {
    for (let s = 0; s < 24; s++) threat = TH.stepThreat(threat, plan.power(d), 1 / 24);
    const eff = TH.effectiveThreat(threat, plan.power(d));
    const ex = TH.threatExcess(eff);
    const lvl = TH.threatLevelOf(ex);
    const nearArmy = plan.near?.(d) ?? 0;
    const raid = Math.round((3 + d) * 1 * TH.raidThreatSizeMult(ex) * TH.raidArmyScareMult(nearArmy));
    if (d % 4 === 0) line.push(`d${d}: P${plan.power(d).toFixed(0)} T${eff.toFixed(0)} L${lvl} raid ${raid} (x${TH.raidThreatSizeMult(ex).toFixed(2)}, hp x${TH.mobThreatHpMult(ex).toFixed(2)}, capt ${TH.captainCount(Math.ceil(raid * 0.6), lvl)}, packs ${TH.prowlPackTarget(lvl, nearArmy)})`);
  }
  rows.push(`${plan.name}: ${line.join(" | ")}`);
}
for (const r of rows) console.log(`SIM ${r}`);
// The lag: the strong hero is always ahead of the world.
let t = 8, ahead = true;
for (let d = 0; d <= 20; d++) { t = TH.stepThreat(t, plans[1].power(d), 1); if (t > plans[1].power(d) + 1e-9) ahead = false; }
ok(ahead, "B: a steadily growing hero always stays ahead of the threat (lag)");
ok(TH.raidThreatSizeMult(TH.threatExcess(8)) === 1, "B: the weak start's raids never grow from threat");

console.log(`PASS ${passed} difficulty-scaling checks`);
process.exit(0);
