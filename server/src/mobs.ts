import { regimentKey, tacticsEvent } from "./regimentState.js";
import { isDamageableBuilding, isWallTile } from "./buildingTiles.js";
import { isRearMob } from "./mobRoles.js";
import { gatePassable } from "./gateRules.js";
import { isDormantGuardian, mobBodyRadius, isGuardOrMilitiaKind, isSiegeKind } from "./unitKinds.js";
import { soldierBlockChance } from "./soldierLevels.js";
import { combatPractice, combatPracticeHero, defenceBlockChance } from "./personStats.js";
import {conversationHeld} from './conversationHold.js';
import { stepDuel, duelLive, clearDuel } from "./duelCombat.js";
import { playerFacing, playerTurtling, shovePlayerGuard } from "./playerCombat.js";
import { stepPush } from "./shove.js";
import { ENEMY_ROLE, ROLE_RULES, ENEMY_DUEL_DAMAGE_MULT } from "@colony/shared/enemyCombat";
import { worldCombatSight } from "./worldPlayerStrike.js";
import {isWideBridge} from "@colony/shared/fortifications";
import { WHITE_WATER_TILES, waterFastAt } from "@colony/shared/water";
import { worldWater } from "./worldWater.js";
// mobs.ts: Mob kinds, sizes, hunger marks, difficulty, targeting, building routing and the mob tick.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { blowMultOnColonist, bracedAgainst, regimentFoeFor, colonistsNear, fatigueDamageMultOnMob, pairedTargetOf } from "./battle.js";
import {
  mobSizeScale, HungerMark, HUNGER_MARK_NAMES, type MobKind, type Difficulty, MOB_SIZE_RANGE, TILE_SIZE, TileType,
  TICK_RATE, isGateTile, isSolidTile, isWaterTile, type AttackEffect,
  isSeaBeast,
} from "@colony/shared/protocol";
import type { Colonist, Mob, MobTargetType, PickedTarget, Player, TileCoord } from "./types.js";
import {
  ARCHER_FRONT_RANK_SCAN_TILES, BREACH_DETOUR_FACTOR, BREACH_MIN_ROUTE_TILES, BREACH_WALL_COST, MOAT_BREACH_STEP_COST,
  BUILDING_TARGET_CANDIDATES, COLONIST_BODY_RADIUS, DARK_SHAMAN_HEAL_AMOUNT, DARK_SHAMAN_HEAL_COOLDOWN_TICKS,
  DARK_SHAMAN_HEAL_RANGE, MOB_ANTI_CAVALRY_MULT, GOBLIN_RIDER_WITHDRAW_TICKS, GOLD_PER_KILL_BASE_DIVISOR, GOLD_PER_KILL_MIN,
  GORRATH_SCAN_RANGE_TILES, GUNNE_SCAN_RANGE_TILES, HUNGER_MARK_CHANCE_MAX, HUNGER_MARK_CHANCE_MAX_DAY,
  HUNGER_MARK_CHANCE_START, HUNGER_MARK_DAMAGE_MULT, HUNGER_MARK_GOLD_MULT, HUNGER_MARK_HP_MULT, HUNGER_MARK_MIN_DAY,
  MARK_RETARGET_TICKS, MOB_AGGRO_DROP_FACTOR, MOB_AGGRO_RANGE_GUARD_TILES, WAGON_AGGRO_BONUS_TILES, MOB_AGGRO_RANGE_PLAYER_TILES,
  MOB_ATTACK_COOLDOWN_TICKS, MOB_BUILDING_AGGRO_TILES, MOB_KIND_CONFIG,
  MOB_HERO_GRUDGE_PX, MOB_HERO_GRUDGE_TICKS, MOB_REPATH_TICKS, MOB_ROOM_DETOUR_PX, MOB_SIZE_DAMAGE_PER_SCALE, MOB_SIZE_HP_PER_SCALE, MOB_SIZE_SPEED_PER_SCALE,
  PLAYER_BODY_RADIUS, POISON_DAMAGE_PER_TICK, POISON_DURATION_TICKS, QUEUE_STANDOFF_PX, RANGED_KITE_TILES,
  ROUTE_NODE_BUDGET, RUX_FEINT_TICKS, SIEGE_GOLD_MULT, SITE_CALM_SCAN_TILES, SITE_CHASE_EXTRA_TILES,
  SITE_HEAL_CALM_TICKS, SITE_HEAL_PER_SEC, SITE_HEAL_RADIUS_TILES, SITE_RESET_CALM_TICKS, SITE_RETURN_IGNORE_TICKS,
  SITE_RETURN_SPEED_MULT, SLOT_CLOSE_IN_PX, TROLL_REGEN_DELAY_TICKS,
  TROLL_REGEN_PER_TICK, VHORRUN_WITHDRAW_TARGET_HP, VHORRUN_WITHDRAW_TICKS, clampWorldSize,
} from "./constants.js";
import {
  attackerSlots, colonists, gates, mobs, mobsAttackingThisTick, mobsWithoutRoute, players, state, tileOwner,
} from "./state.js";
import { tileIndicesOfAny, tileRegistryEpoch, tileTypesWhere } from "./chunks.js";
import { inBounds, isHostileOwner, ownerAt, resourceKey, tileIndex, tileOfPixel, tileToPixelCenter, dayTicksFor, siteNumber } from "./tiles.js";
import {advanceGroundApproach,groundApproachFailed} from "./groundNavigation.js";
import { advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { activeWardSources, isWarded } from "./colonists.js";
import { isRearColonist, nearestMeleeSoldier, noteStruck } from "./units.js";
import { heroStrikes,
  approachGoal, breachStepCost, buildingSlotTile, damageBuilding, damageColonist, damagePlayer, damageTownCenter,
  isBreachObstacle, meleeAttackerCap, mobSlotKey,
  mobTargetNeedsRepick, releaseSlot, targetHasRoom, unitSlotPoint,
} from "./combat.js";
import { siegeEvent, takeChargeBonus, trackCharge, updateSiegeMob } from "./siege.js";
import { clearMobTarget, mobTactic, } from "./tactics.js";
import { siteLeash, type SiteLeash } from "./sites.js";
import { bloodArsonMultiplier,createRaidMob, earlyRaidBuildingMult, isRaider, raidTargetExists, startRaiderLeave, stepRaidMobToward } from "./raids.js";
import { playerMaxHp, wearMobWeapon } from "./heroes.js";
import { resetWorld } from "./saves.js";
import { recordMobStrike } from "./net.js";
import { raidTheft } from "./structures.js";
import { paddockFenceTarget } from "./paddocks.js";

export function goldForKill(mob: Mob): number {
  const raw = Math.max(GOLD_PER_KILL_MIN, Math.round((mob.maxHp + mob.damage * 2) / GOLD_PER_KILL_BASE_DIVISOR));
  const base = isSiegeKind(mob.kind) ? raw * SIEGE_GOLD_MULT : raw;
  return mob.mark !== HungerMark.None ? base * HUNGER_MARK_GOLD_MULT : base;
}

export function hungerMarkChance(dayIndex: number): number {
  if (state.testForceMarkChance !== null) return state.testForceMarkChance;
  if (dayIndex < HUNGER_MARK_MIN_DAY) return 0;
  const t = Math.min(1, (dayIndex - HUNGER_MARK_MIN_DAY) / (HUNGER_MARK_CHANCE_MAX_DAY - HUNGER_MARK_MIN_DAY));
  return HUNGER_MARK_CHANCE_START + (HUNGER_MARK_CHANCE_MAX - HUNGER_MARK_CHANCE_START) * t;
}

export function applyHungerMark(mob: Mob, mark: HungerMark) {
  mob.mark = mark;
  mob.maxHp = Math.max(1, Math.round(mob.maxHp * HUNGER_MARK_HP_MULT));
  mob.hp = mob.maxHp;
  mob.damage = Math.max(1, Math.round(mob.damage * HUNGER_MARK_DAMAGE_MULT));
}

export function hungerMarkLabel(mark: HungerMark): string {
  const name = HUNGER_MARK_NAMES[mark] ?? "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// "armoredOrc" -> "armored orc", for event text.
export function mobKindLabel(kind: MobKind): string {
  if (kind === "goblinRider") return "goblin wolf rider";
  return kind.replace(/([A-Z])/g, " $1").toLowerCase();
}
export function isDifficulty(value: unknown): value is Difficulty {
  return value === "easy" || value === "normal" || value === "hard";
}
export function handleSetDifficulty(value: unknown, worldSize?: unknown) {
  if (!isDifficulty(value)) return;
  const soloFirstDay = players.size <= 1 && state.cycleTick < dayTicksFor(0);
  if (state.difficultyClaimed && !soloFirstDay) return;
  // New Game with a different map size: regenerate the (still unclaimed / first-day solo) world at it.
  if (typeof worldSize === "number" && Number.isFinite(worldSize) && clampWorldSize(worldSize) !== state.WORLD_TILES_X) {
    void resetWorld(value, worldSize, state.creative);
    return;
  }
  state.difficulty = value;
  state.difficultyClaimed = true;
}
export function hashString01(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}
export function rollMobSize(kind: MobKind, id: string): number {
  const range = MOB_SIZE_RANGE[kind];
  if (!range) return 1;
  const u = hashString01(id + ":size");
  const s = u < 0.5 ? range[0] + (1 - range[0]) * (u * 2) : 1 + (range[1] - 1) * ((u - 0.5) * 2);
  return Math.round(s * 100) / 100;
}
// Applies the size roll and the kind scale (MOB_KIND_SCALE: trolls / ogres reach further) to a freshly
// built mob (createRaidMob / spawnGuardian). Bosses (rollSize false: makeBoss runs next) take no roll,
// their size is their tier's BOSS_RENDER_SCALE.
export function applyMobSize(mob: Mob, rollSize = true) {
  const s = rollSize ? rollMobSize(mob.kind, mob.id) : 1;
  if (s !== 1) {
    mob.scale = s;
    mob.maxHp = Math.max(1, Math.round(mob.maxHp * (1 + (s - 1) * MOB_SIZE_HP_PER_SCALE)));
    mob.hp = mob.maxHp;
    mob.damage = Math.max(1, Math.round(mob.damage * (1 + (s - 1) * MOB_SIZE_DAMAGE_PER_SCALE) * 10) / 10);
    mob.speed = mob.speed * (1 + (s - 1) * MOB_SIZE_SPEED_PER_SCALE);
  }
  if (mob.melee) mob.range = MOB_KIND_CONFIG[mob.kind].range * mobSizeScale({ kind: mob.kind, scale: mob.scale });
}

// Wakes every guardian sharing siteId, permanently (no re-dormancy). A human settlement's workers
// (forts phase C) never fight: they stay "dormant" and run to shelter instead (updateSiteWorker).
export function activateGuardianSite(siteId: string) {
  for (const m of mobs.values()) {
    if (m.siteId === siteId && !m.siteWorker) m.guardianActive = true;
  }
}

// Candidates under an active ward are skipped. If that leaves nothing, returns null and updateMob
// leaves the mob standing where it is until something targetable turns up (same as before when
// there was simply nothing to attack).
// The nearest unwarded Town Center as a mob target, or null.
export function nearestUnwardedTownCenterTarget(mob: Mob, wards: TileCoord[]): { type: MobTargetType; id: string } | null {
  const byDistance = state.townCenters
    .map((tc) => ({ tc, pos: tileToPixelCenter(tc) }))
    .sort((a, b) => Math.hypot(a.pos.x - mob.x, a.pos.y - mob.y) - Math.hypot(b.pos.x - mob.x, b.pos.y - mob.y));
  for (const { tc } of byDistance) {
    const id = resourceKey(tc.x, tc.y);
    const pos = resolveTargetPosition("townCenter", id);
    if (pos && !isWarded(pos.x, pos.y, wards)) return { type: "townCenter", id };
  }
  return null;
}

// Gunne: the most wounded (lowest hp fraction, below full) guard / militia / player in range.
// Gorrath: the healthiest (highest current hp) one in range. null falls back to ordinary targeting.
export function pickMarkedUnitTarget(mob: Mob, wards: TileCoord[]): { type: MobTargetType; id: string } | null {
  const gunne = mob.mark === HungerMark.Gunne;
  const rangePx = (gunne ? GUNNE_SCAN_RANGE_TILES : GORRATH_SCAN_RANGE_TILES) * TILE_SIZE;
  let best: { type: MobTargetType; id: string } | null = null;
  let bestScore = -Infinity;
  const consider = (type: MobTargetType, id: string, x: number, y: number, hp: number, maxHp: number) => {
    if (Math.hypot(x - mob.x, y - mob.y) > rangePx || isWarded(x, y, wards)) return;
    const ratio = hp / Math.max(1, maxHp);
    if (gunne && ratio >= 1) return;
    const score = gunne ? -ratio : hp;
    if (score > bestScore) {
      bestScore = score;
      best = { type, id };
    }
  };
  for (const c of colonists.values()) {
    if (isGuardOrMilitiaKind(c.kind)) consider("colonist", c.id, c.x, c.y, c.hp, c.maxHp);
  }
  for (const p of players.values()) {
    // Stardew phase 5c: a hero inside a building interior cannot be targeted (mobs never enter).
    if (!p.dead && !p.interior) consider("player", p.id, p.x, p.y, p.hp, playerMaxHp(p));
  }
  return best;
}

// The hero who struck this mob in the last MOB_HERO_GRUDGE_TICKS, when it may be gone for.
function heroGrudge(mob: Mob, wards: ReturnType<typeof activeWardSources>): Player | null {
  const by = heroStrikes.get(mob);
  if (!by || state.testPlayersIgnored || state.cycleTick < by.tick || state.cycleTick - by.tick > MOB_HERO_GRUDGE_TICKS) return null;
  const p = players.get(by.player);
  if (!p || p.dead || p.interior || isWarded(p.x, p.y, wards)) return null;
  // Out of reach of a guardian's leash: it keeps to the soldier it can have.
  const leash = siteLeash(mob);
  return leash && Math.hypot(p.x - leash.cx, p.y - leash.cy) > leash.leashPx ? null : p;
}

function heroAsNear(mob: Mob, distance: number, wards: ReturnType<typeof activeWardSources>): Player | null {
  const p = heroGrudge(mob, wards);
  return p && Math.hypot(p.x - mob.x, p.y - mob.y) <= distance + MOB_HERO_GRUDGE_PX ? p : null;
}

// Q4b.3: in a battle begun on the world map the foe goes for the host over the whole field, not only what comes near.
const FIELD_BATTLE_TILES = 32;
const aggroTiles = (mob: Mob, base: number) => (mob.fieldBattle ? FIELD_BATTLE_TILES : base);

export function pickMobTarget(mob: Mob): PickedTarget | null {
  const wards = activeWardSources();
  const guardReach = aggroTiles(mob, MOB_AGGRO_RANGE_GUARD_TILES) * TILE_SIZE, heroReach = aggroTiles(mob, MOB_AGGRO_RANGE_PLAYER_TILES) * TILE_SIZE;
  if (mob.mark === HungerMark.Nemri) {
    const tc = nearestUnwardedTownCenterTarget(mob, wards);
    if (tc) return tc;
  } else if (mob.mark === HungerMark.Gunne || mob.mark === HungerMark.Gorrath) {
    const picked = pickMarkedUnitTarget(mob, wards);
    if (picked) return picked;
  }
  // Guards / players only draw a mob within its aggro range; beyond that it goes for buildings.
  // Battle discipline: a melee mob prefers the nearest soldier that still has room for another attacker
  // (meleeAttackerCap) when it is at most MOB_ROOM_DETOUR_PX further than the nearest one, so a raid
  // spreads along the defenders' line instead of piling onto the first man; otherwise it queues on the
  // nearest (see updateMob).
  let bestGuard: Colonist | null = null;
  let bestGuardDist = guardReach;
  let roomGuard: Colonist | null = null;
  let roomGuardDist = guardReach;
  const guardCap = meleeAttackerCap(COLONIST_BODY_RADIUS);
  // Forts phase E: a trader wagon counts as a soldier drawing aggro from WAGON_AGGRO_BONUS_TILES further;
  // bandits go for one in range before anything else (loot).
  const wagonBonus = WAGON_AGGRO_BONUS_TILES * TILE_SIZE;
  const bandit = mob.kind === "banditClubman" || mob.kind === "banditArcher";
  // Battle engine phase 3: the soldier the regiment's brain paired this front-rank mob with (contact line).
  // Phase 4: a ranged mob's volley target (the regiment's foe, spread), while in range.
  const pairedId = pairedTargetOf(mob.id);
  const paired = pairedId ? colonists.get(pairedId) : undefined;
  if (paired && !heroAsNear(mob, Math.hypot(paired.x - mob.x, paired.y - mob.y), wards) && !isWarded(paired.x, paired.y, wards) && Math.hypot(paired.x - mob.x, paired.y - mob.y) < bestGuardDist && (mob.melee ? targetHasRoom(mob.id, `c:${paired.id}`, guardCap) : Math.hypot(paired.x - mob.x, paired.y - mob.y) <= mob.range)) {
    return { type: "colonist", id: paired.id };
  }
  for (const c of colonistsNear(mob.x, mob.y, guardReach + wagonBonus)) {
    const wagon = c.kind === "wagon";
    if (!wagon && !isGuardOrMilitiaKind(c.kind)) continue;
    if (isWarded(c.x, c.y, wards)) continue;
    const d = Math.hypot(c.x - mob.x, c.y - mob.y) - (wagon ? wagonBonus : 0);
    if (wagon && bandit && d < guardReach) return { type: "colonist", id: c.id };
    if (d < bestGuardDist) {
      bestGuardDist = d;
      bestGuard = c;
    }
    if (mob.melee && d < roomGuardDist && targetHasRoom(mob.id, `c:${c.id}`, guardCap)) {
      roomGuardDist = d;
      roomGuard = c;
    }
  }
  // A hero who is hitting it and stands about as near as the nearest soldier.
  const foeHero = heroAsNear(mob, bestGuardDist, wards);
  if (foeHero) return { type: "player", id: foeHero.id };
  if (roomGuard && roomGuardDist <= bestGuardDist + MOB_ROOM_DETOUR_PX) return { type: "colonist", id: roomGuard.id };
  if (bestGuard) return { type: "colonist", id: bestGuard.id };

  let bestPlayer: Player | null = null;
  let bestPlayerDist = heroReach;
  for (const p of players.values()) {
    if (p.dead || p.interior || state.testPlayersIgnored || isWarded(p.x, p.y, wards)) continue;
    const d = Math.hypot(p.x - mob.x, p.y - mob.y);
    if (d < bestPlayerDist) {
      bestPlayerDist = d;
      bestPlayer = p;
    }
  }
  if (bestPlayer) return { type: "player", id: bestPlayer.id };

  // Battle engine phase 7: an engaged regiment's mob closes on the regiment it fights instead.
  const foe = regimentFoeFor(mob);
  if (foe && !isWarded(foe.x, foe.y, wards)) return { type: "colonist", id: foe.id };
  // Animal paddocks (paddocks.ts): an occupied paddock's fence / gate in reach (not dormant guardians / site workers).
  if (!mob.siteWorker && !(mob.siteId && !mob.guardianActive)) {
    const fence = paddockFenceTarget(mob.x, mob.y);
    if (fence && !isWarded(fence.x * TILE_SIZE + TILE_SIZE / 2, fence.y * TILE_SIZE + TILE_SIZE / 2, wards)) {
      return { type: "building", id: resourceKey(fence.x, fence.y), approach: fence.approach };
    }
  }
  // No guard / player to fight: the nearest unwarded building (Town Centers included).
  // Battle engine phase 3: re-picked from the same tile within BUILDING_PICK_CACHE_TICKS, the last answer is
  // reused while its target still resolves (each pick is up to 2 x BUILDING_TARGET_CANDIDATES Dijkstra searches;
  // regiment mobs re-picking every tick made a 1000-mob battle 50-100 ms of routeToBuilding per tick).
  const tile = tileIndex(Math.floor(mob.x / TILE_SIZE), Math.floor(mob.y / TILE_SIZE));
  const cached = buildingPickCache.get(mob.id);
  if (cached && cached.tile === tile && state.cycleTick - cached.tick < pickHoldTicks(cached.misses) && cached.tick <= state.cycleTick
    && (cached.pick === null || resolveTargetPosition(cached.pick.type, cached.pick.id) !== null)) return cached.pick;
  if (buildingPickCache.size > 4096) buildingPickCache.clear();
  // Perf: mobs of one regiment standing in the same area want the same building; share one pick per
  // (regiment, 4x4 tile cell) for SHARED_PICK_CACHE_TICKS instead of one Dijkstra pair per mob.
  const regKey = mob.regimentId ?? mob.siteId ?? null;
  const cellKey = regKey ? `${regKey}|${Math.floor(mob.x / (TILE_SIZE * 4))},${Math.floor(mob.y / (TILE_SIZE * 4))}` : null;
  if (cellKey) {
    const shared = sharedPickCache.get(cellKey);
    if (shared && state.cycleTick - shared.tick < SHARED_PICK_CACHE_TICKS && shared.tick <= state.cycleTick
      && (shared.pick === null || resolveTargetPosition(shared.pick.type, shared.pick.id) !== null)) {
      buildingPickCache.set(mob.id, { tick: shared.tick, tile, pick: shared.pick, misses: cached && cached.tile === tile ? cached.misses : 0 });
      return shared.pick;
    }
  }
  // Perf: at most MOB_BUILDING_PICKS_PER_TICK fresh searches per tick (a regiment switching targets made 200 ms to
  // 2 s ticks). Over budget a mob keeps its stale pick while it still resolves, otherwise it re-picks next tick.
  if (pickBudgetTick !== state.cycleTick) {
    pickBudgetTick = state.cycleTick;
    pickBudgetLeft = MOB_BUILDING_PICKS_PER_TICK;
  }
  if (pickBudgetLeft <= 0) {
    if (cached && (cached.pick === null || resolveTargetPosition(cached.pick.type, cached.pick.id) !== null)) return cached.pick;
    return null;
  }
  pickBudgetLeft--;
  const pick = pickBuildingTarget(mob, wards);
  buildingPickCache.set(mob.id, { tick: state.cycleTick, tile, pick, misses: pick ? 0 : (cached && cached.tile === tile ? cached.misses : 0) + 1 });
  if (cellKey) {
    if (sharedPickCache.size > 1024) sharedPickCache.clear();
    sharedPickCache.set(cellKey, { tick: state.cycleTick, pick });
  }
  return pick;
}
const BUILDING_PICK_CACHE_TICKS = TICK_RATE;
const SHARED_PICK_CACHE_TICKS = TICK_RATE * 2;
const MOB_BUILDING_PICKS_PER_TICK = 6;
let pickBudgetTick = -1;
let pickBudgetLeft = 0;
const buildingPickCache = new Map<string, { tick: number; tile: number; pick: PickedTarget | null; misses: number }>();
// A mob that can reach nothing from where it stands has just searched the whole map for it: after the second time it waits
// twice as long each time, up to 20 s.
const pickHoldTicks = (misses: number) => BUILDING_PICK_CACHE_TICKS * Math.min(20, 2 ** Math.max(0, misses - 1));
const sharedPickCache = new Map<string, { tick: number; pick: PickedTarget | null }>();

// True while a guard / militia / player is targetable (unwarded) within the mob's aggro range: a mob on
// a building drops it then.
export function unitInAggroRange(mob: Mob, wards: TileCoord[]): boolean {
  const guardPx = aggroTiles(mob, MOB_AGGRO_RANGE_GUARD_TILES) * TILE_SIZE;
  const playerPx = aggroTiles(mob, MOB_AGGRO_RANGE_PLAYER_TILES) * TILE_SIZE;
  for (const c of colonistsNear(mob.x, mob.y, guardPx + WAGON_AGGRO_BONUS_TILES * TILE_SIZE)) {
    const reach = c.kind === "wagon" ? guardPx + WAGON_AGGRO_BONUS_TILES * TILE_SIZE : guardPx;
    if ((c.kind === "wagon" || isGuardOrMilitiaKind(c.kind)) && Math.hypot(c.x - mob.x, c.y - mob.y) <= reach && !isWarded(c.x, c.y, wards)) return true;
  }
  for (const p of players.values()) {
    if (!p.dead && !p.interior && !state.testPlayersIgnored && Math.hypot(p.x - mob.x, p.y - mob.y) <= playerPx && !isWarded(p.x, p.y, wards)) return true;
  }
  return false;
}

// True when an unwarded non-wall building lies within MOB_BUILDING_AGGRO_TILES of (x, y) and nearer than
// `than` px (a mob heading for a Town Center turns on houses it passes). Scans the cached candidates.
export function buildingNearby(x: number, y: number, than: number, wards: TileCoord[]): boolean {
  const limit = Math.min(than, MOB_BUILDING_AGGRO_TILES * TILE_SIZE);
  for (const b of buildingTargetCandidates()) {
    const cx = b.x * TILE_SIZE + TILE_SIZE / 2;
    const cy = b.y * TILE_SIZE + TILE_SIZE / 2;
    if (Math.abs(cx - x) > limit || Math.abs(cy - y) > limit) continue;
    if (Math.hypot(cx - x, cy - y) < limit && !isWarded(cx, cy, wards)) return true;
  }
  return false;
}

// The nearest unwarded non-wall building within `limitPx` of (x, y) (not in `skip`, keys "x,y"), or null.
// Raid groups use it with RAID_SIDE_ENGAGE_TILES (a short reach), unlike buildingNearby's 6 tiles.
export function nearestBuildingWithin(x: number, y: number, limitPx: number, wards: TileCoord[], skip?: ReadonlySet<string>): TileCoord | null {
  let best: TileCoord | null = null;
  let bestD = limitPx;
  for (const b of buildingTargetCandidates()) {
    const cx = b.x * TILE_SIZE + TILE_SIZE / 2;
    const cy = b.y * TILE_SIZE + TILE_SIZE / 2;
    if (Math.abs(cx - x) > limitPx || Math.abs(cy - y) > limitPx) continue;
    const d = Math.hypot(cx - x, cy - y);
    if (d >= bestD || skip?.has(`${b.x},${b.y}`) || isWarded(cx, cy, wards)) continue;
    best = b;
    bestD = d;
  }
  return best;
}

// `mob` (optional) lets a building / Town Center target resolve to the approach tile its pick chose.
export function resolveTargetPosition(
  targetType: MobTargetType,
  targetId: string | null,
  mob?: Mob
): { x: number; y: number } | null {
  if (targetType === "colonist") {
    if (!targetId) return null;
    const c = colonists.get(targetId);
    return c ? { x: c.x, y: c.y } : null;
  }
  if (targetType === "player") {
    if (!targetId) return null;
    const p = players.get(targetId);
    return p && !p.dead ? { x: p.x, y: p.y } : null;
  }
  if (targetType === "building") {
    const tile = targetId ? keyToTile(targetId) : null;
    if (!tile || !isDamageableBuilding(state.tiles[tileIndex(tile.x, tile.y)] as TileType)) return null;
    return tileToPixelCenter(mobApproach(mob, targetId) ?? findAdjacentWalkable(tile.x, tile.y) ?? tile);
  }
  // Town Center targets are keyed by the Town Center's tile ("x,y").
  const tc = targetId ? state.townCenters.find((t) => resourceKey(t.x, t.y) === targetId) : undefined;
  if (!tc) return null;
  const approach = mobApproach(mob, targetId) ?? findAdjacentWalkable(tc.x, tc.y);
  return tileToPixelCenter(approach ?? tc);
}

export function keyToTile(key: string): TileCoord | null {
  const [x, y] = key.split(",").map(Number);
  return Number.isInteger(x) && Number.isInteger(y) && inBounds(x, y) ? { x, y } : null;
}

// The approach tile `mob`'s pick chose for `targetId`, while it is still walkable.
export function mobApproach(mob: Mob | undefined, targetId: string | null): TileCoord | null {
  if (!mob || targetId === null || mob.approachFor !== targetId) return null;
  const x = mob.approachX ?? -1;
  const y = mob.approachY ?? -1;
  return isWalkableTile(x, y) ? { x, y } : null;
}
let BUILDING_TARGET_TYPES: TileType[] | null = null;
export function buildingTargetCandidates(): TileCoord[] {
  // Also rebuilt every few seconds, in case some code path changed a tile without a tileUpdate.
  if (state.buildingTargetsDirty || state.cycleTick - state.buildingTargetsBuiltTick > TICK_RATE * 5 || state.cycleTick < state.buildingTargetsBuiltTick) {
    state.buildingTargetTiles = [];
    BUILDING_TARGET_TYPES ??= tileTypesWhere((t) => isDamageableBuilding(t) && !isWallTile(t) && !isGateTile(t) && t !== TileType.Moat && t !== TileType.PropFence);
    for (const i of tileIndicesOfAny(BUILDING_TARGET_TYPES)) {
      const t = state.tiles[i] as TileType;
      // Forts phase A: mobs never go for an NPC site's buildings (no NPC-vs-NPC fighting in v1).
      if (isDamageableBuilding(t) && !isWallTile(t) && !isGateTile(t) && t !== TileType.Moat && t !== TileType.PropFence && ownerAt(i) === 0) state.buildingTargetTiles.push({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) });
    }
    state.buildingTargetsDirty = false;
    state.buildingTargetsBuiltTick = state.cycleTick;
  }
  return state.buildingTargetTiles;
}
// colony = true (forts phase A): the colony's side: gates by gatePassable(_, false), and only a hostile
// site's walls / gates are breachable; false: the mobs' side, only the colony's (owner 0) are.
let routeCostArr: Float64Array | null = null;
const routeTouched: number[] = [];
// Guardians look for a new target once a second, each in its own tick of it.
const lookTurns = new WeakMap<Mob, number>();
function lookTurnOf(mob: Mob): number {
  let turn = lookTurns.get(mob);
  if (turn === undefined) lookTurns.set(mob, (turn = Math.floor(hashString01(mob.id) * TICK_RATE)));
  return turn;
}
export function routeToBuilding(start: TileCoord, gx: number, gy: number, wallCost: number, colony = false): TileCoord[] | null {
  if (!colony && wallCost === 0 && sealedOffFromMobs(start, gx, gy, true)) return null;
  const n = state.tiles.length;
  const s = tileIndex(start.x, start.y);
  const isGoal = (i: number) => Math.abs((i % state.WORLD_TILES_X) - gx) + Math.abs(Math.floor(i / state.WORLD_TILES_X) - gy) === 1;
  if (isGoal(s)) return [];
  // Steps still needed at the very least: keeps the search heading for the goal instead of flooding round the start.
  const left = (i: number) => { const x = i % state.WORLD_TILES_X; return Math.max(0, Math.abs(x - gx) + Math.abs((i - x) / state.WORLD_TILES_X - gy) - 1); };
  // Only the cells the last search touched are reset (was a fill of the whole map per call: 65k cells at 256,
  // per mob re-pick); a new routeCost array (world gen / load) is filled once.
  if (routeCostArr !== state.routeCost) {
    state.routeCost.fill(Infinity);
    routeCostArr = state.routeCost;
  } else {
    for (const i of routeTouched) state.routeCost[i] = Infinity;
  }
  routeTouched.length = 0;
  state.routeCost[s] = 0;
  routeTouched.push(s);
  const heap: number[] = [left(s) * n + s];
  const push = (v: number) => {
    let i = heap.push(v) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p] <= heap[i]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l] < heap[m]) m = l;
        if (r < heap.length && heap[r] < heap[m]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  // Phase H anti-cheese: with no colony drawbridge at all, the mobs' breach search may fill moat tiles.
  let moatFill = !colony && wallCost > 0;
  if (moatFill) for (const gi of gates.keys()) if ((state.tiles[gi] === TileType.Drawbridge || isWideBridge(state.tiles[gi])) && ownerAt(gi) === 0) moatFill = false;
  // Settled-node budget (see PATH_NODE_BUDGET); a 160 map has only 25.6k tiles, so it never bites there.
  let settled = 0;
  while (heap.length > 0) {
    if (++settled > ROUTE_NODE_BUDGET) return null;
    if (settled === SEALED_ASK_AT && !colony && wallCost === 0 && sealedOffFromMobs(start, gx, gy, false)) return null;
    const v = pop();
    const idx = v % n;
    const cost = state.routeCost[idx];
    if ((v - idx) / n > cost + left(idx)) continue;
    if (idx !== s && isGoal(idx)) {
      const path: TileCoord[] = [];
      for (let i = idx; i !== s; i = state.routeParent[i]) path.unshift({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) });
      return path;
    }
    const x = idx % state.WORLD_TILES_X;
    const y = Math.floor(idx / state.WORLD_TILES_X);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inBounds(nx, ny)) continue;
      const ni = tileIndex(nx, ny);
      const t = state.tiles[ni] as TileType;
      // Gates: an open (or overrun) gate is ground; a closed one is solid, or a breach obstacle like a wall.
      const own = tileOwner.size === 0 ? 0 : ownerAt(ni);
      const breachable = wallCost > 0 && (colony ? isHostileOwner(own) : own === 0);
      // Phase H: ... or fills the colony's moat tiles (MOAT_BREACH_STEP_COST each) while it has no drawbridge.
      const step =
        isGateTile(t)
          ? gatePassable(ni, !colony) ? 1 : breachable ? breachStepCost(nx, ny) : 0
          : t === TileType.ConstructionSite ? (isWalkableTile(nx, ny) ? 1 : 0) : !isSolidTile(t) ? 1 : isWaterTile(t) ? (isWalkableTile(nx, ny) ? worldWater?.fast?.length && waterFastAt(worldWater, nx + .5, ny + .5) ? 2 + WHITE_WATER_TILES : 2 : 0) : breachable && isWallTile(t) ? breachStepCost(nx, ny) : breachable && moatFill && t === TileType.Moat ? MOAT_BREACH_STEP_COST : 0;
      if (step === 0) continue;
      const next = cost + step;
      if (next >= state.routeCost[ni]) continue;
      state.routeCost[ni] = next;
      routeTouched.push(ni);
      state.routeParent[ni] = idx;
      push((next + left(ni)) * n + ni);
    }
  }
  return null;
}

// A building inside closed walls: found out from its own side (the few tiles round it run out at the walls), and
// remembered for half a second for everyone who asks. Each enemy of a horde used to flood the whole map for the way in
// that is not there: 200 of them at a sealed town froze the game for up to a quarter of a second.
// A big walled town counts too. Looked at once a search has gone on for SEALED_ASK_AT tiles; an answer "open" is kept
// longer, as it only costs the longer search.
const SEALED_YARD_MAX_TILES = 20000;
const SEALED_ASK_AT = 1500;
const yards = new Map<number, { tick: number; epoch: number; yard: Set<number> | null }>();
export const yardStats = { looked: 0 };
function sealedOffFromMobs(start: TileCoord, gx: number, gy: number, onlyKnown: boolean): boolean {
  const W = state.WORLD_TILES_X, goal = tileIndex(gx, gy), epoch = tileRegistryEpoch();
  const fresh = (k: { tick: number; epoch: number; yard: Set<number> | null }) =>
    k.epoch === epoch && state.cycleTick >= k.tick && state.cycleTick - k.tick < (k.yard ? TICK_RATE / 2 : TICK_RATE * 5);
  let known = yards.get(goal);
  if (!known || !fresh(known)) {
    known = undefined;
    // In a yard already looked at: every open tile beside it is part of that one.
    // (A gate beside it that mobs can pass may lead out: then it is looked at on its own.)
    const around = [goal + 1, goal - 1, goal + W, goal - W].filter((i) => i >= 0 && i < state.tiles.length);
    const beside = around.some((i) => isGateTile(state.tiles[i] as TileType) && gatePassable(i, true)) ? [] : around.filter((i) => !isGateTile(state.tiles[i] as TileType) && (!isSolidTile(state.tiles[i] as TileType) || isWaterTile(state.tiles[i]) && isWalkableTile(i % W, Math.floor(i / W))));
    if (beside.length) for (const k of yards.values()) if (k.yard && fresh(k) && beside.every((i) => k.yard!.has(i))) { known = k; break; }
  }
  if (!known) {
    if (onlyKnown) return false;
    yardStats.looked++;
    const seen = new Set([goal]), queue = [goal];
    for (let head = 0; head < queue.length && queue.length <= SEALED_YARD_MAX_TILES; head++) {
      const x = queue[head] % W, y = Math.floor(queue[head] / W);
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (!inBounds(nx, ny)) continue;
        const ni = tileIndex(nx, ny), t = state.tiles[ni] as TileType;
        if (seen.has(ni) || (isGateTile(t) ? !gatePassable(ni, true) : t === TileType.ConstructionSite ? !isWalkableTile(nx, ny) : isSolidTile(t) && !(isWaterTile(t) && isWalkableTile(nx, ny)))) continue;
        seen.add(ni);
        queue.push(ni);
      }
    }
    known = { tick: state.cycleTick, epoch, yard: queue.length > SEALED_YARD_MAX_TILES ? null : seen };
    if (yards.size > 40) yards.clear();
    yards.set(goal, known);
  }
  const yard = known.yard;
  // The start counts by its neighbours too: a mob may stand where it could not step (a gate that has shut on it).
  return !!yard && ![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inBounds(start.x + dx, start.y + dy) && yard.has(tileIndex(start.x + dx, start.y + dy)));
}

// The nearest unwarded building or Town Center the mob can reach. A target that is walled off (no
// route, or a detour past BREACH_DETOUR_FACTOR) makes the target the first wall on the cheapest route
// through the walls instead, attacked from the tile before it.
export function pickBuildingTarget(mob: Mob, wards: TileCoord[]): PickedTarget | null {
  const candidates: { x: number; y: number; type: MobTargetType; d: number }[] = [];
  const consider = (x: number, y: number, type: MobTargetType) => {
    const c = tileToPixelCenter({ x, y });
    if (!isWarded(c.x, c.y, wards)) candidates.push({ x, y, type, d: Math.hypot(c.x - mob.x, c.y - mob.y) });
  };
  for (const tc of state.townCenters) consider(tc.x, tc.y, "townCenter");
  for (const b of buildingTargetCandidates()) consider(b.x, b.y, "building");
  candidates.sort((p, q) => p.d - q.d);
  const start = tileOfPixel(mob.x, mob.y);
  for (const cand of candidates.slice(0, BUILDING_TARGET_CANDIDATES)) {
    const id = resourceKey(cand.x, cand.y);
    const straight = Math.hypot(cand.x - start.x, cand.y - start.y);
    const route = routeToBuilding(start, cand.x, cand.y, 0);
    const approachOf = (r: TileCoord[]) => (r.length > 0 ? r[r.length - 1] : start);
    if (route && (route.length <= BREACH_MIN_ROUTE_TILES || route.length <= BREACH_DETOUR_FACTOR * straight)) {
      return { type: cand.type, id, approach: approachOf(route) };
    }
    const breach = routeToBuilding(start, cand.x, cand.y, BREACH_WALL_COST);
    const wallAt = breach ? breach.findIndex((t) => isBreachObstacle(t.x, t.y)) : -1;
    if (breach && wallAt >= 0) {
      const wall = breach[wallAt];
      return { type: "building", id: resourceKey(wall.x, wall.y), approach: wallAt > 0 ? breach[wallAt - 1] : start };
    }
    if (route) return { type: cand.type, id, approach: approachOf(route) };
  }
  return null;
}

// Caller role (shared/src/enemyCombat.ts ROLE_RULES.caller): enemies within the buff range of a living shaman hit harder, and a
// shaman fighting a hero keeps up to summonMax goblins in the field. Killing the shaman ends the buff and dispels its goblins.
export function callerBuffMult(mob: Mob): number {
  if (mob.kind === "darkShaman") return 1;
  const r = ROLE_RULES.caller;
  for (const o of mobs.values()) if (o.kind === "darkShaman" && o.hp > 0 && Math.hypot(o.x - mob.x, o.y - mob.y) <= r.buffRangePx) return r.buffMult;
  return 1;
}
function stepCaller(mob: Mob) {
  if (mob.targetType !== "player" || !mob.targetId) return;
  const p = players.get(mob.targetId);
  if (!p || p.dead || p.interior || Math.hypot(p.x - mob.x, p.y - mob.y) > ROLE_RULES.caller.summonRangePx) return;
  const r = ROLE_RULES.caller;
  if (mob.summonCooldownTicks === undefined) mob.summonCooldownTicks = r.summonFirstTicks;
  if (mob.summonCooldownTicks > 0) { mob.summonCooldownTicks--; return; }
  let alive = 0;
  for (const o of mobs.values()) if (o.summonedBy === mob.id && o.hp > 0) alive++;
  mob.summonCooldownTicks = r.summonEveryTicks;
  if (alive >= r.summonMax) return;
  const a = Math.atan2(p.y - mob.y, p.x - mob.x) + (alive ? 0.9 : -0.9);
  const m = createRaidMob(r.summonKind, tileOfPixel(mob.x, mob.y), "", false);
  Object.assign(m, { x: mob.x + Math.cos(a) * TILE_SIZE, y: mob.y + Math.sin(a) * TILE_SIZE, groupId: null, passive: false, summonedBy: mob.id, targetType: "player", targetId: p.id });
  mobs.set(m.id, m);
}

// One straight step directly away from (fx, fy); stays put if that would enter a solid tile.
export function stepMobAwayFrom(mob: Mob, fx: number, fy: number, dt: number) {
  mob.path = [];
  const dx = mob.x - fx;
  const dy = mob.y - fy;
  const d = Math.hypot(dx, dy) || 1;
  stepRaidMobToward(mob, mob.x + (dx / d) * TILE_SIZE, mob.y + (dy / d) * TILE_SIZE, mob.speed, dt);
}

// Distance to `target` of the nearest front-rank (non-rear role) mob of the same regiment within
// ARCHER_FRONT_RANK_SCAN_TILES of `mob`; Infinity when it has no front rank left near it.
export function regimentFrontDistance(mob: Mob, regiment: string, target: { x: number; y: number }): number {
  const scanPx = ARCHER_FRONT_RANK_SCAN_TILES * TILE_SIZE;
  let best = Infinity;
  for (const o of mobs.values()) {
    if (o === mob || (o.regimentId ?? o.siteId) !== regiment || o.groupId !== null || isRearMob(o)) continue;
    if (Math.abs(o.x - mob.x) > scanPx || Math.abs(o.y - mob.y) > scanPx) continue;
    best = Math.min(best, Math.hypot(target.x - o.x, target.y - o.y));
  }
  return best;
}

export function startVhorrunWithdraw(mob: Mob, from: { x: number; y: number }) {
  mob.withdrawUntilTick = state.cycleTick + VHORRUN_WITHDRAW_TICKS;
  mob.withdrawFromX = from.x;
  mob.withdrawFromY = from.y;
  mob.targetType = null;
  mob.targetId = null;
  mob.path = [];
}

export function updateMob(mob: Mob, dt: number) {
  const previousHostile = state.hostileMover, previousOwner = state.moverOwner;
  state.hostileMover = true;
  state.moverOwner = siteNumber(mob.siteId);
  try {
    return updateMobInner(mob, dt);
  } finally {
    state.hostileMover = previousHostile;
    state.moverOwner = previousOwner;
  }
}
function updateMobInner(mob: Mob, dt: number) {
  if (isSeaBeast(mob.kind)) return;
  if (mob.isDeserter && !mob.deserterActive) return;
  if (isDormantGuardian(mob)) return;
  // Creative mode: a neutral unit stands until woken (hit, or "allow attacking neutrals" with fight back on).
  if (mob.creativeNeutral && !mob.creativeNeutral.awake) return;
  // Shoved by a hero: the mob slides for a few ticks (SHOVE-GUARDBREAK-2026-11-28.md), its own AI waits.
  if (stepPush(mob)) return;
  if (conversationHeld(mob)) return;
  // Goblin wolf rider: its straight run (also while marching in its raid group) arms the charge.
  if (mob.kind === "goblinRider") trackCharge(mob);

  if (
    mob.kind === "troll" &&
    mob.hp < mob.maxHp &&
    state.cycleTick - mob.lastDamagedTick >= TROLL_REGEN_DELAY_TICKS
  ) {
    mob.hp = Math.min(mob.maxHp, mob.hp + TROLL_REGEN_PER_TICK);
  }

  // Caller role: a summoned mob is dispelled with the shaman that called it.
  if (mob.summonedBy && !mobs.get(mob.summonedBy)) { mobs.delete(mob.id); clearDuel(mob); return; }
  if (mob.kind === "darkShaman") stepCaller(mob);
  // Runs ahead of target resolution (not after it) so the `if (!targetPos) return` below can't
  // skip it; it's independent of the shaman's own attack either way.
  if (mob.kind === "darkShaman") {
    if (mob.healCooldownTicks > 0) {
      mob.healCooldownTicks--;
    } else {
      let healTarget: Mob | null = null;
      let lowestRatio = Infinity;
      for (const other of mobs.values()) {
        if (other.id === mob.id) continue;
        if (other.isDeserter && !other.deserterActive) continue;
        if (isDormantGuardian(other)) continue;
        if (other.hp >= other.maxHp) continue;
        if (Math.hypot(other.x - mob.x, other.y - mob.y) > DARK_SHAMAN_HEAL_RANGE) continue;
        const ratio = other.hp / other.maxHp;
        if (ratio < lowestRatio) {
          lowestRatio = ratio;
          healTarget = other;
        }
      }
      if (healTarget) healTarget.hp = Math.min(healTarget.maxHp, healTarget.hp + DARK_SHAMAN_HEAL_AMOUNT);
      mob.healCooldownTicks = DARK_SHAMAN_HEAL_COOLDOWN_TICKS;
    }
  }

  // Raid-group members are moved by updateRaidGroups until their group breaks up.
  if (mob.groupId !== null) return;

  // Monster tactics: flanking / routing / leaving mobs are moved by mobTactic; a sheltering one holds
  // its post behind the walls and only fights what is in reach ("hold").
  const tactic = mobTactic(mob, dt);
  if (tactic === "handled") return;
  const hold = tactic === "hold";

  // Cavalry & siege: rams and catapults pick and hit their own targets (see updateSiegeMob).
  if (isSiegeKind(mob.kind)) {
    // Siege engines only ever attack buildings: with none left anywhere a raid's engine leaves the map.
    if (isRaider(mob) && !raidTargetExists()) {
      startRaiderLeave(mob);
      return;
    }
    updateSiegeMob(mob, dt, hold);
    return;
  }

  // Forts phase B: a site guardian keeps to a short leash round its home (walk back, heal, fall asleep).
  const leash = siteLeash(mob);
  if (leash && leashStep(mob, leash, dt)) return;

  // Vhorrun withdrawing after winning an exchange: back away from where the fight was, then return.
  // A goblin wolf rider after its charge landed: rides off (hit and run), then comes back at its target.
  if ((mob.mark === HungerMark.Vhorrun || mob.kind === "goblinRider") && state.cycleTick < mob.withdrawUntilTick) {
    stepMobAwayFrom(mob, mob.withdrawFromX, mob.withdrawFromY, dt);
    return;
  }

  let targetPos = mob.targetType ? resolveTargetPosition(mob.targetType, mob.targetId, mob) : null;
  // A target that has since moved under (or been covered by) an active ward is dropped and re-picked.
  if (targetPos && isWarded(targetPos.x, targetPos.y, activeWardSources())) targetPos = null;
  // Once a second (Nemri keeps to its Town Center): a mob on a building / Town Center turns on any
  // guard or player that comes within aggro range; one heading for a Town Center turns on a nearer
  // building it passes; one chasing a unit gives up once it is well past aggro range.
  // A leashed guardian does this in its own look turn, so a dropped target is replaced in the same tick.
  const lookNow = (state.cycleTick + (leash ? lookTurnOf(mob) : 0)) % TICK_RATE === 0;
  if (targetPos && mob.mark !== HungerMark.Nemri && lookNow) {
    const wards = activeWardSources();
    if (mob.targetType === "building" || mob.targetType === "townCenter") {
      if (unitInAggroRange(mob, wards)) targetPos = null;
      // Walls & gates: a gate it was storming opened / was overrun, or its route closed: re-pick.
      else if (mobTargetNeedsRepick(mob)) targetPos = null;
      else if (mob.targetType === "townCenter" && buildingNearby(mob.x, mob.y, Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y), wards)) targetPos = null;
    } else if (mob.mark === HungerMark.None) {
      const aggro = aggroTiles(mob, mob.targetType === "player" ? MOB_AGGRO_RANGE_PLAYER_TILES : MOB_AGGRO_RANGE_GUARD_TILES);
      if (Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y) > aggro * TILE_SIZE * MOB_AGGRO_DROP_FACTOR) targetPos = null;
      // A hero hitting it, about as near as the soldier it is on: pickMobTarget turns it on them.
      else if (mob.targetType === "colonist" && heroAsNear(mob, Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y), wards)) targetPos = null;
      // Queued (no engagement slot on its soldier): look again for one with room.
      else if (mob.melee && mob.targetType === "colonist" && !attackerSlots.has(mob.id)) targetPos = null;
    }
  }
  // Gunne / Gorrath keep re-checking for a weaker / stronger victim.
  if ((mob.mark === HungerMark.Gunne || mob.mark === HungerMark.Gorrath) && state.cycleTick % MARK_RETARGET_TICKS === 0) targetPos = null;

  // Leash: a target beyond leash + SITE_CHASE_EXTRA_TILES of home is dropped; new picks (once a second)
  // only within the leash.
  if (leash && targetPos && Math.hypot(targetPos.x - leash.cx, targetPos.y - leash.cy) > leash.leashPx + SITE_CHASE_EXTRA_TILES * TILE_SIZE) targetPos = null;
  if (!targetPos && hold) return;
  if (!targetPos) {
    let picked = leash && !lookNow ? null : pickMobTarget(mob);
    if (picked && leash) {
      const at = resolveTargetPosition(picked.type, picked.id, mob);
      if (!at || Math.hypot(at.x - leash.cx, at.y - leash.cy) > leash.leashPx) picked = null;
    }
    releaseSlot(mob.id);
    if (picked) {
      mob.targetType = picked.type;
      mob.targetId = picked.id;
      mob.approachFor = picked.approach ? picked.id : null;
      mob.approachX = picked.approach?.x ?? -1;
      mob.approachY = picked.approach?.y ?? -1;
      // A fresh building route starts now (the old path led to the previous target; a leashed guardian's
      // path led home).
      if (picked.approach || leash) {
        mob.path = [];
        mob.repathCooldown = 0;
      }
      targetPos = resolveTargetPosition(picked.type, picked.id, mob);
    } else {
      mob.targetType = null;
      mob.targetId = null;
    }
  }

  if(mob.targetType!=="player")clearDuel(mob);
  if (!targetPos) {
    clearDuel(mob);
    if (leash && Math.hypot(leash.px - mob.x, leash.py - mob.y) > TILE_SIZE * 0.5) walkMobTo(mob, leash.px, leash.py, mob.speed * SITE_RETURN_SPEED_MULT, dt);
    // A released raider that found nothing to attack (no unit in reach) in a colony with nothing left to take
    // leaves the map instead of standing here forever (RAIDS-2026-11-26.md).
    else if (!leash && isRaider(mob) && !raidTargetExists()) startRaiderLeave(mob);
    return;
  }

  // Rux mid-feint: falls back from the target it just closed on.
  if (mob.mark === HungerMark.Rux && state.cycleTick < mob.feintUntilTick) {
    stepMobAwayFrom(mob, targetPos.x, targetPos.y, dt);
    return;
  }

  // Regiments: a ranged / caster mob whose regiment (raid group, or POI site) still has a front rank near
  // it stays behind that front: it never closes on a unit target past the front's own distance to it,
  // fires once in range, and kites a step back from a soldier's melee within RANGED_KITE_TILES.
  if (!mob.melee && (mob.targetType === "colonist" || mob.targetType === "player")) {
    const regiment = mob.regimentId ?? mob.siteId;
    const frontDist = regiment ? regimentFrontDistance(mob, regiment, targetPos) : Infinity;
    if (frontDist < Infinity) {
      const threat = nearestMeleeSoldier(mob.x, mob.y, RANGED_KITE_TILES * TILE_SIZE);
      const d = Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y);
      if (threat) {
        stepMobAwayFrom(mob, threat.x, threat.y, dt);
        if (Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y) > mob.range) return;
      } else if (d > mob.range && d <= frontDist + TILE_SIZE * 0.5) {
        mob.path = [];
        return;
      }
    }
  }

  // Melee engagement slot: a unit target gives a ring point to fight from; a building / Town Center
  // gives a free tile of its walkable ring, which becomes the spot to stand on.
  let slot: { x: number; y: number } | null = null;
  const slotKey = mob.melee ? mobSlotKey(mob) : null;
  if (slotKey && mob.targetId !== null) {
    if (mob.targetType === "building" || mob.targetType === "townCenter") {
      const b = keyToTile(mob.targetId);
      const ringTile = b ? buildingSlotTile(mob, slotKey, b.x, b.y, mobApproach(mob, mob.targetId)) : null;
      if (ringTile) targetPos = tileToPixelCenter(ringTile);
    } else {
      const tr = mob.targetType === "colonist" ? COLONIST_BODY_RADIUS : PLAYER_BODY_RADIUS;
      const cap = mob.targetType === "colonist" ? meleeAttackerCap(tr) : Infinity;
      slot = unitSlotPoint(mob.id, mob.x, mob.y, mobBodyRadius(mob), mob.range, slotKey, targetPos.x, targetPos.y, tr, cap);
    }
  }

  const dist = Math.hypot(targetPos.x - mob.x, targetPos.y - mob.y);
  if(mob.targetType==='player'&&mob.targetId){
    const p=players.get(mob.targetId);
    if(p&&!p.dead&&!p.interior){
      const duel=duelLive(mob);
      // Preserve the engagement ring while enemies wait. Only the committed swing/recovery holds still.
      if(slot&&ENEMY_ROLE[mob.kind]!=='flanker'&&(!duel||duel.phase==='guard')&&Math.hypot(slot.x-mob.x,slot.y-mob.y)>2)stepRaidMobToward(mob,slot.x,slot.y,mob.speed,dt);
      if(mob.attackCooldownTicks>0)mob.attackCooldownTicks--;
      if(stepDuel(mob,{id:p.id,target:p,range:["skeleton","townGuard"].includes(mob.kind)?Math.max(mob.range,TILE_SIZE*1.8):mob.range,ranged:!mob.melee,ready:mob.attackCooldownTicks<=0,scale:1,
        clear:worldCombatSight,cooldown:()=>{mob.attackCooldownTicks=MOB_ATTACK_COOLDOWN_TICKS;},
        retreat:()=>stepMobAwayFrom(mob,p.x,p.y,dt),moveTo:(x,y,k)=>{mob.path=[];stepRaidMobToward(mob,x,y,mob.speed*(k??1),dt);},facing:playerFacing(p),turtling:playerTurtling(p),shove:source=>shovePlayerGuard(p,source),hit:source=>{state.pendingEffects.push({fromX:source.x,fromY:source.y,toX:p.x,toY:p.y,melee:mob.melee});let blow=wearMobWeapon(mob)*mob.damage*fatigueDamageMultOnMob(mob)*(source.mult??1)*callerBuffMult(mob)*ENEMY_DUEL_DAMAGE_MULT;
          if(mob.kind==='goblinRider'){const bonus=takeChargeBonus(mob);blow*=bonus;if(bonus>1){mob.withdrawUntilTick=state.cycleTick+GOBLIN_RIDER_WITHDRAW_TICKS;mob.withdrawFromX=p.x;mob.withdrawFromY=p.y;}}
          const before=p.hp;damagePlayer(p,blow,false,{...source,heavy:source.heavy||mob.kind==='ogre'||mob.kind==='troll'});if(p.hp<before)combatPracticeHero(p,2);
          if(mob.kind==='giantSpider'&&p.hp<before){p.poisonTicksRemaining=POISON_DURATION_TICKS;p.poisonDamagePerTick=POISON_DAMAGE_PER_TICK;}
          if(mob.mark===HungerMark.Vhorrun&&!p.dead&&p.hp<playerMaxHp(p)*VHORRUN_WITHDRAW_TARGET_HP)startVhorrunWithdraw(mob,p);
        }}))return;
      // A missed or completed duel never falls through to the old immediate-damage branch.
      if(dist<=mob.range)return;
    }
  }
  if (hold && dist > mob.range) return;
  // Queue: a melee mob with no slot on its unit target stands off behind the fighters instead of
  // shoving into the scrum (it re-picks a target with room once a second, see above).
  if (
    slotKey && !slot && dist > mob.range && dist <= mob.range + QUEUE_STANDOFF_PX &&
    (mob.targetType === "colonist" || mob.targetType === "player")
  ) {
    mob.path = [];
    return;
  }
  if (dist <= mob.range) {
    mob.path = [];
    mobsAttackingThisTick.add(mob.id);
    if (slot && Math.hypot(slot.x - mob.x, slot.y - mob.y) > 2) stepRaidMobToward(mob, slot.x, slot.y, mob.speed * 0.5, dt);
    if (mob.mark === HungerMark.Rux && mob.feintTargetId !== mob.targetId) {
      mob.feintTargetId = mob.targetId;
      mob.feintUntilTick = state.cycleTick + RUX_FEINT_TICKS;
      return;
    }
    if (mob.attackCooldownTicks > 0) {
      mob.attackCooldownTicks--;
    } else {
      mob.attackCooldownTicks = MOB_ATTACK_COOLDOWN_TICKS;
      // Building hits land on the building itself, not the tile the mob attacks it from.
      const struck = (mob.targetType === "building" || mob.targetType === "townCenter") && mob.targetId ? keyToTile(mob.targetId) : null;
      const hit = struck ? tileToPixelCenter(struck) : targetPos;
      const fx: AttackEffect = { fromX: mob.x, fromY: mob.y, toX: hit.x, toY: hit.y, melee: mob.melee };
      state.pendingEffects.push(fx);
      if (mob.targetId) recordMobStrike(mob, hit.x, hit.y);
      // Q3b.1: every blow struck (landed or blocked) wears the weapon; Q3b.4: a worn one hits softer.
      const weaponMult = wearMobWeapon(mob);
      // Goblin wolf rider: a charge (a straight run of CAVALRY_CHARGE_TILES) doubles its first blow on a
      // unit, and it then withdraws for GOBLIN_RIDER_WITHDRAW_TICKS before riding in again.
      // Battle engine phase 5: a winded regiment hits softer.
      let blow = mob.damage * fatigueDamageMultOnMob(mob) * weaponMult;
      if (mob.kind === "goblinRider" && (mob.targetType === "colonist" || mob.targetType === "player")) {
        // Phase 4: a braced spear / pike (a formed regiment, the rider in its front arc) takes no charge bonus.
        const struckC = mob.targetType === "colonist" && mob.targetId ? colonists.get(mob.targetId) : undefined;
        const braced = !!struckC && bracedAgainst(mob.x, mob.y, struckC);
        const mult = braced ? (takeChargeBonus(mob), 1) : takeChargeBonus(mob);
        siegeEvent(mult > 1 ? "riderCharge" : "riderHit", mob.id, blow * mult);
        if (mult > 1) {
          blow *= mult;
          mob.withdrawUntilTick = state.cycleTick + GOBLIN_RIDER_WITHDRAW_TICKS;
          mob.withdrawFromX = targetPos.x;
          mob.withdrawFromY = targetPos.y;
          mob.path = [];
        }
      }
      if (mob.targetType === "colonist" && mob.targetId) {
        const c = colonists.get(mob.targetId);
        if (c) {
          if (mob.flanker && isRearColonist(c)) {
            tacticsEvent(regimentKey(mob) ?? "", "flankStrike", `${mob.kind}->${c.kind}`);
          }
          // Soldier levels: a veteran (level 4+) may block the blow outright (no damage, no poison; a steel spark);
          // Q3.16: Defence adds to it, a block is Defence practice and a blow taken Toughness practice.
          const blockP = (c.soldierXp !== undefined ? soldierBlockChance(c) : 0) + defenceBlockChance(c);
          if (blockP > 0 && Math.random() < blockP) fx.blocked = true;
          else if (mob.kind === "giantSpider") {
            c.poisonTicksRemaining = POISON_DURATION_TICKS;
            c.poisonDamagePerTick = POISON_DAMAGE_PER_TICK;
          }
          // Battle engine phase 3: x1.25 / x1.5 on a formed regiment's flank / rear; Q4.12: x its formation (shield wall,
          // loose), and a flank / rear blow costs the regiment morale.
          noteStruck(c, mob);
          combatPractice(c, fx.blocked ? 1 : 2);
          if (!fx.blocked) damageColonist(c, blow * blowMultOnColonist(mob.x, mob.y, c, !mob.melee) * (c.kind === "cavalry" ? MOB_ANTI_CAVALRY_MULT[mob.kind] ?? 1 : 1));
          if (mob.mark === HungerMark.Vhorrun && c.hp > 0 && c.hp < c.maxHp * VHORRUN_WITHDRAW_TARGET_HP) {
            startVhorrunWithdraw(mob, targetPos);
          }
        }
      } else if (mob.targetType === "player" && mob.targetId) {
        const p = players.get(mob.targetId);
        if (p) {
          if (mob.kind === "giantSpider") {
            p.poisonTicksRemaining = POISON_DURATION_TICKS;
            p.poisonDamagePerTick = POISON_DAMAGE_PER_TICK;
          }
          const before = p.hp;
          damagePlayer(p, blow);
          if (p.hp < before) combatPracticeHero(p, 2); // Q3.16: Toughness practice
          if (mob.mark === HungerMark.Vhorrun && !p.dead && p.hp < playerMaxHp(p) * VHORRUN_WITHDRAW_TARGET_HP) {
            startVhorrunWithdraw(mob, targetPos);
          }
        }
      } else if (mob.targetType === "townCenter" && mob.targetId) {
        const tc = state.townCenters.find((t) => resourceKey(t.x, t.y) === mob.targetId);
        if (tc) damageTownCenter(tc, mob.damage * earlyRaidBuildingMult(mob));
      } else if (mob.targetType === "building" && struck) {
        const before = state.tiles[tileIndex(struck.x, struck.y)];
        damageBuilding(struck.x, struck.y, mob.damage*earlyRaidBuildingMult(mob)*bloodArsonMultiplier(mob,state.tiles[tileIndex(struck.x,struck.y)]));
        // Gap closure G1: bandits who wreck a clan building carry off a share of its stock (storerooms protect some).
        if ((mob.kind === "banditClubman" || mob.kind === "banditArcher") && state.tiles[tileIndex(struck.x, struck.y)] !== before) raidTheft(struck.x, struck.y);
      }
    }
  } else if (slot) {
    approachGoal(mob, dist > mob.range + SLOT_CLOSE_IN_PX ? slot : targetPos, targetPos, mob.speed, dt);
  } else {
    if(advanceGroundApproach(mob,targetPos,mob.speed,dt)){
      if(groundApproachFailed(mob))mobsWithoutRoute.add(mob.id);else mobsWithoutRoute.delete(mob.id);
      return;
    }
    if (mob.path.length === 0 && mob.repathCooldown <= 0) {
      const start = tileOfPixel(mob.x, mob.y);
      const goalTile = tileOfPixel(targetPos.x, targetPos.y);
      const path = findPath(start, goalTile);
      mob.path = path ?? [];
      mob.repathCooldown = MOB_REPATH_TICKS;
      if (path) mobsWithoutRoute.delete(mob.id);
      else mobsWithoutRoute.add(mob.id);
    } else if (mob.repathCooldown > 0) {
      mob.repathCooldown--;
    }
    advanceAlongPath(mob, dt, mob.speed);
  }
}

// ---- Forts phase B stage 2: the site-guardian leash ----

function colonyUnitNear(x: number, y: number, r: number): boolean {
  for (const p of players.values()) if (!p.dead && !p.interior && !state.testPlayersIgnored && Math.abs(p.x - x) <= r && Math.abs(p.y - y) <= r && Math.hypot(p.x - x, p.y - y) <= r) return true;
  for (const c of colonists.values()) if (c.hp > 0 && Math.abs(c.x - x) <= r && Math.abs(c.y - y) <= r && Math.hypot(c.x - x, c.y - y) <= r) return true;
  return false;
}

// Path-follows to (x, y) (straight steps for the last tile).
export function walkMobTo(mob: Mob, x: number, y: number, speed: number, dt: number) {
  if (Math.hypot(x - mob.x, y - mob.y) <= TILE_SIZE * 1.5) {
    mob.path = [];
    stepRaidMobToward(mob, x, y, speed, dt);
    return;
  }
  if(advanceGroundApproach(mob,{x,y},speed,dt))return;
  if (mob.path.length === 0 && mob.repathCooldown <= 0) {
    mob.path = findPath(tileOfPixel(mob.x, mob.y), tileOfPixel(x, y)) ?? [];
    mob.repathCooldown = MOB_REPATH_TICKS;
  } else if (mob.repathCooldown > 0) {
    mob.repathCooldown--;
  }
  advanceAlongPath(mob, dt, speed);
}

// The leash part of updateMob for a site guardian; true = it handled the mob this tick. Once a second:
// heal SITE_HEAL_PER_SEC near home after SITE_HEAL_CALM_TICKS with no hostile within SITE_CALM_SCAN_TILES
// and no damage, and fall dormant again after SITE_RESET_CALM_TICKS of that. Past leash +
// SITE_CHASE_EXTRA_TILES + 1 (unless `free`): drop the target and walk home, ignoring targets for
// SITE_RETURN_IGNORE_TICKS.
function leashStep(mob: Mob, leash: SiteLeash, dt: number): boolean {
  const now = state.cycleTick;
  const atHome = Math.min(Math.hypot(mob.x - leash.px, mob.y - leash.py), Math.hypot(mob.x - leash.cx, mob.y - leash.cy)) <= SITE_HEAL_RADIUS_TILES * TILE_SIZE;
  if (now % TICK_RATE === 0) {
    if (mob.leashCalmSinceTick === undefined || colonyUnitNear(mob.x, mob.y, SITE_CALM_SCAN_TILES * TILE_SIZE)) mob.leashCalmSinceTick = now;
    const calm = now - Math.max(mob.leashCalmSinceTick, mob.lastDamagedTick);
    if (atHome && calm >= SITE_HEAL_CALM_TICKS && mob.hp < mob.maxHp) mob.hp = Math.min(mob.maxHp, mob.hp + mob.maxHp * SITE_HEAL_PER_SEC);
    if (atHome && calm >= SITE_RESET_CALM_TICKS && mob.leashReturnUntilTick === undefined && mob.targetType !== "building" && mob.targetType !== "townCenter") {
      clearMobTarget(mob);
      mob.guardianActive = false;
      mob.leashCalmSinceTick = undefined;
      return true;
    }
  }
  if (mob.leashReturnUntilTick !== undefined) {
    if (now < mob.leashReturnUntilTick && Math.hypot(leash.px - mob.x, leash.py - mob.y) > TILE_SIZE) {
      walkMobTo(mob, leash.px, leash.py, mob.speed * SITE_RETURN_SPEED_MULT, dt);
      return true;
    }
    mob.leashReturnUntilTick = undefined;
  }
  if (!leash.free && Math.hypot(mob.x - leash.cx, mob.y - leash.cy) > leash.leashPx + (SITE_CHASE_EXTRA_TILES + 1) * TILE_SIZE) {
    clearMobTarget(mob);
    mob.repathCooldown = 0;
    mob.leashReturnUntilTick = now + SITE_RETURN_IGNORE_TICKS;
    walkMobTo(mob, leash.px, leash.py, mob.speed * SITE_RETURN_SPEED_MULT, dt);
    return true;
  }
  return false;
}
