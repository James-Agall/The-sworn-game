import { FORT_BUILDABLE, FORT_GATES } from "@colony/shared/fortifications";
// constants.ts: Tuning numbers and constant tables (pure data: no runtime imports of other server modules).
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  HungerMark, TICK_RATE, type Stance, TILE_SIZE, type MobKind, type HeroClass, type SiegeKind, type ColonistKind,
  type EquipSlot, type BossTier, type Difficulty, TileType, WildlifeState, type RegimentClass, type ArmyOrderKind,
  type CombatRole, type ItemSlotKind, type ItemStats, type ArmourCulture, type SpellId, FIGHT_WINDOW_SECONDS, EQUIP_TIERS as SHARED_EQUIP_TIERS,
} from "@colony/shared/protocol";
import {
  BARN_FIELD_SHARES_BY_LEVEL, BARN_FULLTIME_FARMERS, BARN_FIELD_RADIUS_TILES, BLACKSMITH_TOOLS_STOCK_CAP as SHARED_BLACKSMITH_TOOLS_STOCK_CAP, BUILD_COSTS, FIELDS_PER_FARMER,
  FOOD_OUTPUT_MULT, FOOD_TIME_MULT,
} from "@colony/shared/buildings";
export { BARN_FIELD_SHARES_BY_LEVEL, BARN_FULLTIME_FARMERS, FIELDS_PER_FARMER, FOOD_OUTPUT_MULT, FOOD_TIME_MULT };
import { NEW_STRUCTURE_TILES } from "@colony/shared/structures";
import type { BoatKind } from "@colony/shared/boats";
import { MINE_MOB_STATS } from "@colony/shared/mines";
import { HOPS_PER_TILE } from "@colony/shared/agri";
import type { CropId } from "@colony/shared/zones";
import type {
  Cost, CraftRecipe, DifficultyTuning, MobKindConfig, PoiSiteKind, RaidFactionEntry, RaidFactionId,
  RaidFormationShape, ResourceKey, SiteTemplateId, TileCoord, WildlifeMode,
} from "./types.js";

// The scripted server/*.mjs tests assume 80x80: run the server with COLONY_WORLD_SIZE=80 for them.
// The size is chosen per world (main menu / restart / save); COLONY_WORLD_SIZE is only the boot default.
// setWorldSize() (below, once every size-dependent module value is declared) re-allocates them all.
export const MIN_WORLD_SIZE = 64;
// World streaming benchmarks: COLONY_TEST_MAX_WORLD_SIZE (with COLONY_TEST_HOOKS=1) lifts the cap further.
// World streaming phase 4: 1024 (streamed) on the menu. Loading screen (2026-11-10): worldgen 717 s -> 1.4 s at 2048,
// so 2048 ("Huge", behind a warning) is on the menu too.
export const MAX_WORLD_SIZE = process.env.COLONY_TEST_HOOKS === "1" ? Math.max(2048, Number(process.env.COLONY_TEST_MAX_WORLD_SIZE) || 0) : 2048;
export const clampWorldSize = (n: number) => Math.min(MAX_WORLD_SIZE, Math.max(MIN_WORLD_SIZE, Math.round(n)));
// Things that cost CPU every tick (wildlife) or are expensive to populate (POIs and their guardians,
// mini-bosses) scale by area only up to the 160x160 tuning (scale 4); beyond that, as the 4th root, so a
// 512 map gets ~1.8x a 160 map's count instead of ~10x.
export const SUBLINEAR_FULL_SCALE = 4;
// Defaults for the Mob fields every creation site shares (spread into each Mob literal).
export const MOB_MARK_DEFAULTS = {
  mark: HungerMark.None,
  furyUntilTick: 0,
  feintTargetId: null,
  feintUntilTick: 0,
  withdrawUntilTick: 0,
  withdrawFromX: 0,
  withdrawFromY: 0,
  approachFor: null,
  approachX: -1,
  approachY: -1,
};
export const STARTING_WOOD = 80;
export const STARTING_IRON = 60;
export const STARTING_ROCK = 60;
// 2026-12-30: a Quarry digs this much faster than an iron mine (rock ran short while wood piled up).
export const QUARRY_SPEED = 1.5;
// 60 (was 40): fields and animal farms now take ~3 days to deliver their first batch, so the
// opening stock has to carry a ~20-consumer colony through 3 dawns (see FARM_* / FARMHAND_*).
// Village life tuning 2026-11-03: 60 -> 80 (10 people eat 38 a dawn from day 0; 80 covers two dawns).
// 2026-12-17: 80 -> 160 (220 food): 10 people eat 57 a dawn, so 140 was gone after two dawns while crops take about 3 days.
export const STARTING_GRAIN = 160;
// Phase 6 balance (2026-11-10): some gathered fruit and smoked meat too, so a new colony starts with a varied diet
// (happiness ~70 instead of 43).
export const STARTING_FRUIT = 40;
export const STARTING_MEAT = 20;
// Wooden spears and leather for the first Militia Camp (2026-12-17): four bare-handed militia lost to two bandits.
export const STARTING_MILITIA_GEAR = 4;
// ---- Building hit points (mobs damage buildings; builders repair them) ----
// Max HP by building class, times BUILDING_HP_LEVEL_MULT[level - 1]. Town Centers keep their own HP
// (TOWN_CENTER_MAX_HP_BY_LEVEL). Classes: see buildingBaseHp.
// Walls & gates (2026-10-23): wood wall 60 -> 200, stone wall 250 (was BIG) -> 900; the gate sits
// between them so a mob storming a gate beats breaching stone but not wood (see breachStepCost).
export const BUILDING_HP_WALL = 200;
export const BUILDING_HP_STONE_WALL = 900;
export const BUILDING_HP_GATE = 450;
// Modular building phase 1: doors and windows (floors and beds are walkable and never targeted).
export const BUILDING_HP_WOOD_DOOR = 160;
export const BUILDING_HP_STONE_DOOR = 500;
export const BUILDING_HP_WOOD_WINDOW = 120;
export const BUILDING_HP_STONE_WINDOW = 500;
export const BUILDING_HP_SMALL = 120;
export const BUILDING_HP_WORKPLACE = 180;
export const BUILDING_HP_BIG = 250;
// A bandit camp's crate / barrel / cart / watch post / prisoner cage (its tents and palisades use the building HP).
export const CAMP_PROP_HP = 60;
export const BUILDING_HP_LEVEL_MULT = [1, 1.4, 1.8];
// A mob with no guard / player to fight goes for the nearest building; it breaks through a wall only
// when no route exists, or the route is longer than BREACH_DETOUR_FACTOR x the straight distance (and
// longer than BREACH_MIN_ROUTE_TILES, so short walks around a wall end are never breached).
export const BREACH_DETOUR_FACTOR = 3;
export const BREACH_MIN_ROUTE_TILES = 12;
// Passed to routeToBuilding to run the breach search (> 0). Since walls & gates (2026-10-23) the cost of
// crossing each wall / closed gate tile is breachStepCost (HP and tower defence), not this flat value.
export const BREACH_WALL_COST = 8;
// How many of the nearest buildings get a route check per target pick.
export const BUILDING_TARGET_CANDIDATES = 3;
// Repair: a builder heals max HP over REPAIR_SECONDS_FULL (times its builder rate); materials cost
// REPAIR_COST_FRACTION of the building's own placement cost for a full 0 -> max repair, charged
// (rounded up) for the HP missing when the repair starts.
export const REPAIR_SECONDS_FULL = 60;
export const REPAIR_COST_FRACTION = 0.3;
// Builders don't start (and walk away from) a repair with a mob this close to the building.
export const REPAIR_MOB_CLEARANCE_TILES = 8;
// Max HP per Town Center level (1-3).
export const TOWN_CENTER_MAX_HP_BY_LEVEL = [1000, 1500, 2000];
// Each level above 1 of the HIGHEST standing Town Center adds this much colony-wide productivity (via
// productionSpeedMultiplier) and unit damage (via armyDamageMultiplier): +5% at Lv2, +10% at Lv3.
export const TOWN_CENTER_LEVEL_BONUS_PER_STEP = 0.05;
// ...and this much to the population base.
export const TOWN_CENTER_LEVEL_POPULATION_BONUS = 5;
// Biome gameplay effects (see generateBiomes for how biomes are laid out).
export const SWAMP_SPEED_PENALTY = 0.25;
export const HILLS_MINING_BONUS = 0.2;
export const PLAINS_FARMING_BONUS = 0.2;
// Roads (Road / Cobble Road tiles): colonists and players standing on one move this much faster
// (on top of the biome multiplier). Mobs get no bonus. Cobble (and a stone bridge) is the faster road.
export const ROAD_SPEED_BONUS = 0.25;
export const COBBLE_SPEED_BONUS = 0.5;
export const PATH_NODE_BUDGET = 60000;
// advanceAlongPath: how near (px) an intermediate waypoint's tile centre counts as reached.
export const PATH_WAYPOINT_TOLERANCE_PX = 10;
// ---- Long days (2026-10-23): a 5-minute day and a 75 s night (was 60 s + 40 s). ----
// 2026-11-27: another 50% (7.5 min day + 112 s night = a 562 s cycle; 112 not 112.5 so the cycle, 11240 ticks, divides by 4 and 8 like the old 7500 did), proportion 4.02:1.
// The night stays short so raids stay tense; the day is long so there's more to DO between raids.
// LEGACY_* is the old cycle: rates that must not slow down in real time are written as
// legacy-rate x DAY_LENGTH_SCALE / DAYLIGHT_SCALE (see ROADMAP "Long days & dawn/dusk respawns"). Anything
// written in GAME DAYS (GAME_DAY_TICKS: crop / animal / calendar / quest / levy / raid-spawn timers) is
// deliberately per-day and so is 1.5x longer in real time; anything in LEGACY_* ticks, TICK_RATE seconds or
// scaled by DAY_LENGTH_SCALE (FOOD_PER_COLONIST_PER_DAY) is real time and did not change. Saves keep their
// real position in the cycle across a change of length (saves.ts migrateSaveDayLength).
export const DAY_TICKS = TICK_RATE * 450;
export const NIGHT_TICKS = TICK_RATE * 112;
export const LEGACY_DAY_TICKS = TICK_RATE * 60;
export const LEGACY_NIGHT_TICKS = TICK_RATE * 40;
// Real-time length of a whole cycle vs the old one (562 s / 100 s = 5.62) and of the daylight (7.5).
export const DAY_LENGTH_SCALE = (DAY_TICKS + NIGHT_TICKS) / (LEGACY_DAY_TICKS + LEGACY_NIGHT_TICKS);
export const DAYLIGHT_SCALE = DAY_TICKS / LEGACY_DAY_TICKS;
export const GUARD_ALERT_RANGE_TILES = 7;
// Per-stance combat tuning for guard-tier units. Alert range: how close (from the unit) a mob must be
// before it's picked up as a target; "normal" is the original flat GUARD_ALERT_RANGE_TILES, so a unit
// nobody touches behaves as before. Chase leash: how far from its own rally point (rallyX/rallyY) a
// unit will go while closing on an out-of-range target before giving up and walking home.
export const STANCE_ALERT_RANGE_TILES: Record<Stance, number> = {
  defensive: 3,
  normal: GUARD_ALERT_RANGE_TILES,
  aggressive: 12,
};
// Line discipline: how far (tiles) a soldier may leave its rally slot to fight. Only mobs within this
// leash + attack range of the slot are picked up, a chase past it is dropped, and the unit walks back
// to its slot afterwards, so the line re-forms instead of dissolving. (Replaced the old 2/10/20 leash.)
// Battle discipline (2026-10-23) tightened normal 4 -> 3 and aggressive 8 -> 6 so a line holds its shape.
export const LINE_LEASH_TILES: Record<Stance, number> = {
  defensive: 1.5,
  normal: 3,
  aggressive: 6,
};
// Battle discipline: a soldier with no commanded target fights the enemy nearest to ITS OWN slot (not to
// wherever the scrum has pushed it), and re-checks once a second while not trading blows, switching
// only when another enemy is clearly nearer the slot (below this fraction of the current one's distance).
export const SLOT_RETARGET_FACTOR = 0.7;
// Melee attackers per unit target (see meleeAttackerCap): surplus attackers pick another enemy with room
// or wait (a queue) - soldiers on their own formation slot, mobs standing off this far outside strike
// range - instead of everyone piling onto one target. Players are exempt (their ring decides).
export const QUEUE_STANDOFF_PX = TILE_SIZE * 1.2;
// A melee attacker this close (px) to strike range closes straight on its target rather than walking
// round to its ring slot (it slides there while fighting); the far side can be walled off by bodies.
export const SLOT_CLOSE_IN_PX = TILE_SIZE * 0.5;
// How much further (px) a melee mob will go for a soldier with room than for the nearest one (pickMobTarget).
export const MOB_ROOM_DETOUR_PX = TILE_SIZE * 4;
// Archers don't advance past the front rank: the nearest friendly melee soldier (within this many
// tiles of the archer) to the target marks the front.
export const ARCHER_FRONT_RANK_SCAN_TILES = 6;
// Regiments & roles: a ranged unit (archer, or a raid's crossbow / archer / shaman) with a friendly front
// rank near it kites a step back when an enemy melee unit comes within this many tiles.
export const RANGED_KITE_TILES = 2;
// Squad march (updateSquadMarch): a squad on a formation move advances at its slowest member's pace;
// a member more than SQUAD_LEAD_TOLERANCE_TILES ahead of its place in the formation slows to
// SQUAD_AHEAD_SPEED_FACTOR of that pace, one that far behind catches up at its own speed. Within
// SQUAD_SETTLE_TILES of the destination (centroid of the slots) members settle onto their slots alone;
// with a member over SQUAD_BROKEN_TILES out of place the line is broken and nobody waits.
export const SQUAD_LEAD_TOLERANCE_TILES = 1;
export const SQUAD_AHEAD_SPEED_FACTOR = 0.25;
export const SQUAD_SETTLE_TILES = 2.5;
export const SQUAD_BROKEN_TILES = 6;
// Mob aggro: a guard / militia or a player is only a mob target within these ranges (tiles) of the mob;
// otherwise the mob goes for buildings. A mob already on a unit drops it past MOB_AGGRO_DROP_FACTOR x.
export const MOB_AGGRO_RANGE_GUARD_TILES = 9;
export const MOB_AGGRO_RANGE_PLAYER_TILES = 7;
export const MOB_AGGRO_DROP_FACTOR = 1.5;
// A LONE mob heading for the Town Center turns on any non-wall building it passes within this many tiles
// ("if they find houses first they destroy the houses"). Marching raid GROUPS no longer use it
// (2026-11-27, raid-march fix): they use RAID_SIDE_ENGAGE_TILES below, so a raid reaches the Town Center
// instead of dissolving at the first outlying farm.
export const MOB_BUILDING_AGGRO_TILES = 6;
// Raid march (2026-11-27): a marching group only breaks off for a building this close (tiles) to its leader
// (i.e. right on its route, or in the way). Farther buildings are walked past.
export const RAID_SIDE_ENGAGE_TILES = 2;
// At most this many side buildings per raid; after that the group ignores buildings and marches on.
export const RAID_SIDE_TARGET_MAX = 2;
// A group stuck on one side building (it will not fall, e.g. out-ranged or hard to reach) gives that target up
// after this long and resumes marching. 45 s is several building-kill times for a raid, far under a night
// (NIGHT_TICKS) so a stranded group can never sit out the whole night and pin the raid.
export const RAID_SIDE_TARGET_TIMEOUT_TICKS = TICK_RATE * 45;
// Raid warning (2026-11-27): the owning clan's players hear of a raid when it spawns, are re-told its
// distance / ETA every this many ticks while it marches, and are told it is over (cleared) at the end.
export const RAID_WARNING_REFRESH_TICKS = TICK_RATE * 5;
// A warning that was never cleared by contact / defeat expires after this long (a lost raid cannot nag forever).
export const RAID_WARNING_MAX_TICKS = DAY_TICKS + NIGHT_TICKS;
// ---- Bodies (separation) ----
// Body radii in px: colonists, and mobs by kind (about 0.9 x the client's MOB_VISUALS radius). Players
// have no body. separateBodies pushes overlapping bodies apart after everyone has moved.
export const COLONIST_BODY_RADIUS = 7;
export const PLAYER_BODY_RADIUS = 8;
export const MOB_BODY_RADIUS: Record<MobKind, number> = {
  goblin: 7,
  wolf: 7.5,
  goblinCrossbow: 7,
  orc: 9,
  skeleton: 8,
  armoredOrc: 10,
  giantSpider: 8.5,
  darkShaman: 7.5,
  troll: 12,
  ogre: 14,
  banditClubman: 7.5,
  banditArcher: 7.5,
  banditElite: 9,
  halfLatch: 5.5,
  batteringRam: 12,
  catapult: 11,
  goblinRider: 8,
  townGuard: 7,
  townArcher: 7,
  townKnight: 8,
  townFarmer: 7,
  townMiner: 7,
  townPriest: 7,
  townHerald: 7,
  caveSpider: 6.5,
  caveBat: 5,
  shark: 9,
  seaSerpent: 12,
};
// Scale pass: the body grows with the mob's size (mobSizeScale: kind x roll x boss tier), capped so a
// boss still fits the one-cell neighbour scan of separateBodies.
export const MOB_BODY_RADIUS_MAX = TILE_SIZE * 0.7;
export const SEPARATION_ITERATIONS = 2;
// Share of an overlap a stationary / attacking body takes vs a moving one (normalised per pair).
export const SEPARATION_WEIGHT_STILL = 0.3;
export const SEPARATION_WEIGHT_MOVING = 0.7;
// Nothing within this many tiles of an active ward source (a staffed Ward Stone, or Saint Wren's
// Abbey, which is always warded) can be chosen as a mob target. See activeWardSources.
export const WARD_RADIUS_TILES = 12;
export const LEVEL_BONUS_PER_STEP = 0.05;
export const KNIGHT_LEVEL_STATS = [
  { maxHp: 60, damage: 12 },
  { maxHp: 100, damage: 20 },
  { maxHp: 160, damage: 32 },
];
export const KNIGHT_ATTACK_RANGE = TILE_SIZE * 0.8;
export const KNIGHT_ATTACK_COOLDOWN_TICKS = Math.round(TICK_RATE * 0.8);
export const KNIGHT_SPEED = 110;
export const ARCHER_MAX_HP = 35;
export const ARCHER_DAMAGE = 8;
export const ARCHER_ATTACK_RANGE = TILE_SIZE * 4;
export const ARCHER_ATTACK_COOLDOWN_TICKS = Math.round(TICK_RATE * 1.2);
export const ARCHER_SPEED = 100;
export const MILITIA_LEVEL_STATS = [
  { maxHp: 30, damage: 6 },
  { maxHp: 50, damage: 10 },
  { maxHp: 80, damage: 16 },
];
export const MILITIA_SPEED = 120;
export const CIVILIAN_MAX_HP = 20;
// ---- Cavalry & siege (ROADMAP "Cavalry & siege") ----
// Cavalry: knight HP / damage per Stables level, 1.6x the knight's speed, and a charge: the first blow
// after riding CAVALRY_CHARGE_TILES in a straight line deals CAVALRY_CHARGE_MULT x (then
// CAVALRY_CHARGE_COOLDOWN_TICKS before the next charge can land). See trackCharge.
export const CAVALRY_SPEED = Math.round(KNIGHT_SPEED * 1.6);
export const CAVALRY_CHARGE_TILES = 5;
export const CAVALRY_CHARGE_MULT = 2;
export const CAVALRY_CHARGE_COOLDOWN_TICKS = 8 * TICK_RATE;
// A charge run survives this long standing still (the tick between the last stride and the blow).
export const CAVALRY_CHARGE_IDLE_GRACE_TICKS = TICK_RATE;
// Siege engines (the player's and the raids' share these numbers). Ram: slow, very tough, melee, x4
// damage vs buildings / walls / gates, x0.3 vs units. Catapult: a boulder every 4 s at 3..11 tiles,
// splashing everything of the other side within 1.5 tiles (x3 vs buildings).
export const RAM_MAX_HP = KNIGHT_LEVEL_STATS[0].maxHp * 4;
export const RAM_DAMAGE = 12;
export const RAM_SPEED = Math.round(KNIGHT_SPEED * 0.5);
export const RAM_ATTACK_COOLDOWN_TICKS = 2 * TICK_RATE;
export const SIEGE_BUILDING_MULT = 4;
export const RAM_UNIT_MULT = 0.3;
export const CATAPULT_MAX_HP = ARCHER_MAX_HP * 2;
export const CATAPULT_DAMAGE = 18;
export const CATAPULT_SPEED = 50;
export const CATAPULT_RANGE = TILE_SIZE * 11;
export const CATAPULT_MIN_RANGE = TILE_SIZE * 3;
export const CATAPULT_RELOAD_TICKS = 4 * TICK_RATE;
export const CATAPULT_SPLASH_PX = TILE_SIZE * 1.5;
export const CATAPULT_BUILDING_MULT = 3;
// Siege Workshop production: one engine at a time, SIEGE_BUILD_TICKS each, SIEGE_WORKSHOP_CAP alive per
// workshop, SIEGE_POPULATION_COST population each (counted in civilianPopulationUsed).
export const SIEGE_BUILD_TICKS = 30 * TICK_RATE;
export const SIEGE_WORKSHOP_CAP = 2;
export const SIEGE_POPULATION_COST = 2;
// ---- Hero phase 3: heroes (ROADMAP "Hero phase 3: heroes"; the rest lives after the Hero phases 1-2 block) ----
// Class base stats; level (+4% damage, +6% HP per level) and equipment come on top via computeHeroStats.
export const HERO_CLASS_STATS: Record<HeroClass, { maxHp: number; damage: number; range: number; cooldown: number; speed: number; melee: boolean }> = {
  champion: { maxHp: 160, damage: 26, range: KNIGHT_ATTACK_RANGE, cooldown: KNIGHT_ATTACK_COOLDOWN_TICKS, speed: 110, melee: true },
  marksman: { maxHp: 90, damage: 16, range: ARCHER_ATTACK_RANGE + TILE_SIZE, cooldown: ARCHER_ATTACK_COOLDOWN_TICKS, speed: 100, melee: false },
  // A magic bolt (the client draws a Dark Shaman's bolt for it); spells are phase 4.
  mage: { maxHp: 80, damage: 14, range: TILE_SIZE * 7, cooldown: Math.round(TICK_RATE * 1.5), speed: 95, melee: false },
};
export const HERO_POPULATION_COST = 2;
export const SIEGE_UNIT_COST: Record<SiegeKind, Partial<Record<"wood" | "iron" | "rock", number>>> = {
  batteringRam: { wood: 30, iron: 10 },
  catapult: { wood: 25, iron: 15 },
};
export const SIEGE_LABEL: Record<SiegeKind, string> = { batteringRam: "Battering Ram", catapult: "Catapult" };
// Building costs: Stables (per level, like the Hall of the Sworn's iron + rock, plus wood) and the Workshop.
export const STABLES_COSTS = [
  { ...BUILD_COSTS[TileType.Stables] },
  { wood: 30, rock: 20, iron: 20 },
  { wood: 45, rock: 30, iron: 30 },
];
export const SIEGE_WORKSHOP_COST = { ...BUILD_COSTS[TileType.SiegeWorkshop] };
// Siege mobs pay this much more gold.
export const SIEGE_GOLD_MULT = 2;
// ---- Armour & weapons (ROADMAP "Armour & weapons — landed 2026-10-28") ----
// A colony-wide stock of armour and weapons by tier 1..EQUIP_TIERS (index tier - 1). Each EQUIPPED_KINDS unit takes
// the highest tier in stock of each slot (independently) when it spawns; with none it spawns unequipped
// (tier 0). Weapons scale damage dealt, armour damage taken; max HP is unchanged by either.
// Four gear tiers (2026-12-10): 1 wooden spear / leather (Carpenter / Tailor), 2 bronze, 3 iron, 4 steel (Blacksmith
// anvil 1 / 2 / 3). Bronze, iron and steel keep the strength of the old tiers 1-3.
export const EQUIP_TIERS = SHARED_EQUIP_TIERS;
export const EQUIPPED_KINDS: ColonistKind[] = ["knight", "spearman", "pikeman", "cavalry"];
// Indexed by tier 0..4 (0 = unequipped).
export const WEAPON_DAMAGE_MULT = [1, 1.1, 1.2, 1.4, 1.7];
export const ARMOUR_DAMAGE_TAKEN_MULT = [1, 0.9, 0.85, 0.7, 0.55];
// The gear tier a troop level needs (index level - 1): the same metals as before the four tiers, bronze / iron /
// steel. Basic militia (level 1) also take tier 1 (MILITIA_BASIC_GEAR_TIERS, best first).
export const TROOP_LEVEL_GEAR_TIER = [2, 3, 4];
export const MILITIA_BASIC_GEAR_TIERS = [2, 1];
// ---- Soldier levels (2026-12-11, soldierLevels.ts) ----
// Every soldier (militia line, archers, knights, cavalry; not siege engines, bishops or heroes) has its own level
// 1..SOLDIER_MAX_LEVEL from Colonist.soldierXp: SOLDIER_XP_LEVELS[n - 1] = the XP level n starts at. It comes out of
// training at its building's troop level (1-3) and never falls below it (castleLevel). XP: SOLDIER_XP_PER_HIT for
// every blow / arrow that lands on an enemy, SOLDIER_XP_PER_KILL more for a kill; soldiers standing idle at their own
// unit building (within SOLDIER_DRILL_RANGE_TILES) drill SOLDIER_DRILL_XP every SOLDIER_DRILL_INTERVAL_TICKS, but
// drilling stops at SOLDIER_DRILL_MAX_LEVEL: higher levels come only from fighting. A soldier's level also caps the
// armoury gear it may take (TROOP_LEVEL_GEAR_TIER[min(level, 3) - 1], heroes.ts gear pickup). From
// SOLDIER_BONUS_FROM_LEVEL on, every level adds SOLDIER_DAMAGE_PER_LEVEL damage and SOLDIER_BLOCK_PER_LEVEL chance to
// block an enemy's blow outright (level 10: +35% damage, 21% block).
export const SOLDIER_MAX_LEVEL = 10;
export const SOLDIER_XP_LEVELS = [0, 60, 160, 320, 560, 880, 1300, 1820, 2460, 3240];
export const SOLDIER_XP_PER_HIT = 1;
export const SOLDIER_XP_PER_KILL = 10;
export const SOLDIER_DRILL_XP = 1;
export const SOLDIER_DRILL_INTERVAL_TICKS = 15 * TICK_RATE;
export const SOLDIER_DRILL_RANGE_TILES = 6;
export const SOLDIER_DRILL_MAX_LEVEL = 3;
export const SOLDIER_BONUS_FROM_LEVEL = 4;
export const SOLDIER_DAMAGE_PER_LEVEL = 0.05;
export const SOLDIER_BLOCK_PER_LEVEL = 0.03;
// Basic militia trained with no gear (Colonist.unarmed) hit this much softer (fists and clubs).
export const UNARMED_MILITIA_DAMAGE_MULT = 0.6;
// Blacksmith forging: the tier forged = the Blacksmith's level + 1 (BLACKSMITH_GEAR_TIER_OFFSET). Indexed by tier - 1
// (tier 1 is not forged: 0). Tier-2 armour is bronze (shared/src/industry.ts BRONZE_ARMOUR_FORGE_BRONZE); its iron cost
// here applies only under COLONY_UNLOCK_ALL.
export const BLACKSMITH_GEAR_TIER_OFFSET = 1;
export const FORGE_ARMOUR_IRON = [0, 3, 5, 8];
export const FORGE_WEAPON_IRON = [0, 2, 4, 6];
export const FORGE_WEAPON_WOOD = 1;
// Armour above tier 2 also takes (tier - 2) tools, or that much wood when the stock has too few tools.
export const FORGE_TICKS: Record<EquipSlot, number> = { armour: 15 * TICK_RATE, weapon: 10 * TICK_RATE };
// 5 -> 20 on 2026-10-30 (the queue line in the info panel summarises it per slot / tier).
export const FORGE_QUEUE_CAP = 20;
// Forge autocraft (2026-10-30, setForgeAuto): a Blacksmith with autocraft on queues one item of its tier
// whenever its queue is empty and the clan's stock (+ what its forges have queued) of that slot / tier is
// below the target; the slot furthest below target goes first (armour on a tie). It only queues when the
// stock still holds FORGE_AUTO_RESERVE iron and wood AFTER paying, so it never starves the economy (armour
// T2/T3 takes tools while there are any, else wood, as forgeCost always did; the smith's tools
// crafting keeps its BLACKSMITH_TOOLS_STOCK_CAP). Checked every FORGE_AUTO_CHECK_TICKS.
export const FORGE_AUTO_TARGET_DEFAULT = 4;
export const FORGE_AUTO_TARGET_MAX = 20;
export const FORGE_AUTO_RESERVE = 20;
export const FORGE_AUTO_CHECK_TICKS = TICK_RATE;
// Gear pickup (2026-10-30): every GEAR_PICKUP_INTERVAL_TICKS, idle EQUIPPED_KINDS soldiers (state idle, no
// target) upgrade their armour / weapon from the clan's stock: highest-value class first
// (GEAR_PICKUP_PRIORITY), lower current tier first within a class, each taking the best tier in stock that
// beats its own (never a downgrade). The piece it wore goes back to the stock for the next soldier.
export const GEAR_PICKUP_INTERVAL_TICKS = 3 * TICK_RATE;
export const GEAR_PICKUP_PRIORITY: ColonistKind[] = ["knight", "cavalry", "pikeman", "spearman"];
// Armoured enemies (relic drop chance, RELIC_ELITE_MOB_CHANCE).
export const EQUIP_ARMOURED_KINDS: MobKind[] = ["armoredOrc", "banditElite"];
// Q3b.1 corpse looting (replaced the old 35% bronze drop straight into the stock) and Q3b.5 loot tables (mobLoot.ts):
// what each kind wears. `kit` = [weapon tier, armour tier] its stats are made for (0 = none; beasts and siege engines
// wear nothing; a boss / Hunger-marked mob's kit is one tier better, max EQUIP_TIERS). Each worn piece's tier is the
// mob's kit tier plus an offset rolled (rollLootTier) on MOB_LOOT_SHIFT_WEIGHTS by the mob's loot rank, so a captain,
// a stronghold's garrison and above all a boss wear better than their kit on average. `spare` = the chance its body
// also holds a spare piece (a second blade or a bundled hauberk, MOB_LOOT_SPARE_CONDITION_CUT more worn; bosses
// MOB_LOOT_SPARE_BOSS more). Pieces start at MOB_GEAR_START_CONDITION + up to MOB_GEAR_START_SPREAD (raiders' kit is
// used); each blow taken wears the armour MOB_ARMOUR_WEAR_PER_HIT, each blow struck the weapon MOB_WEAPON_WEAR_PER_STRIKE,
// never below MOB_GEAR_MIN_CONDITION (gear never breaks). On death the pieces lie on the body (its gravestone).
export const MOB_LOOT_TABLE: Partial<Record<MobKind, { kit: [number, number]; spare: number }>> = {
  goblin: { kit: [1, 0], spare: 0.04 }, goblinCrossbow: { kit: [1, 0], spare: 0.04 }, goblinRider: { kit: [1, 1], spare: 0.06 },
  orc: { kit: [1, 1], spare: 0.06 }, skeleton: { kit: [1, 0], spare: 0.03 }, armoredOrc: { kit: [2, 2], spare: 0.1 },
  banditClubman: { kit: [1, 1], spare: 0.1 }, banditArcher: { kit: [1, 1], spare: 0.1 }, banditElite: { kit: [2, 2], spare: 0.15 },
  townGuard: { kit: [2, 2], spare: 0.08 }, townArcher: { kit: [2, 1], spare: 0.08 }, townKnight: { kit: [3, 3], spare: 0.12 },
};
// Weights (rollLootTier) of the offset -1 / 0 / +1 / +2 on a worn piece's tier, by loot rank: +1 a captain, +1 a fort or
// Castle Ruin garrison, +1 a mini-boss elite, +2 the Warlord (at most 4).
export const MOB_LOOT_SHIFT_WEIGHTS = [
  [0.15, 0.75, 0.1, 0],
  [0.05, 0.6, 0.3, 0.05],
  [0, 0.35, 0.55, 0.1],
  [0, 0.15, 0.6, 0.25],
  [0, 0, 0.5, 0.5],
];
// Regional flavour: every cell belongs to its nearest town (REGIONS-PLAN.md). Near an aggressive town (Q3.8) the band
// is better armed (this much weight moves from "no offset" to +1 on weapons), near a passive one better armoured.
export const MOB_LOOT_REGION_BIAS = 0.1;
export const MOB_LOOT_SPARE_CONDITION_CUT = 20;
export const MOB_LOOT_SPARE_BOSS = 0.5;
// Q3b.5 rare pieces (RARE_GEAR): the chance a mob carries one, by the best tier it wears (index tier - 1), plus a
// boss's bonus. Rolled once with the rest of its gear; the piece lies on its body with the rest.
export const RARE_DROP_CHANCE_BY_TIER = [0.005, 0.01, 0.02, 0.03];
export const RARE_DROP_BOSS_BONUS: Record<BossTier, number> = { elite: 0.15, warlord: 0.4 };
export const MOB_GEAR_START_CONDITION = 60;
export const MOB_GEAR_START_SPREAD = 35;
export const MOB_ARMOUR_WEAR_PER_HIT = 4;
export const MOB_WEAPON_WEAR_PER_STRIKE = 2;
export const MOB_GEAR_MIN_CONDITION = 5;
// Camp / boss loot: pieces of a random tier 1..4 (index tier - 1), weighted EQUIP_LOOT_TIER_WEIGHTS: bronze / iron /
// steel as before the four tiers, never wood / leather.
export const EQUIP_DROP_TIER = 2;
export const EQUIP_LOOT_TIER_WEIGHTS = [0, 0.5, 0.35, 0.15];
// Extra tiered pieces for the Ogre Warlord / a mini-boss elite (on top of their guaranteed bronze drop).
export const BOSS_EQUIP_LOOT: Record<BossTier, number> = { warlord: 4, elite: 2 };
export const EQUIP_TOAST_THROTTLE_TICKS = 60 * TICK_RATE;
export const EQUIP_SLOT_LABEL: Record<EquipSlot, string> = { armour: "armour", weapon: "weapon" };
// Speed/range/damage fallbacks for deserter mobs, which take their stats from the deserting
// colonist rather than from MOB_KIND_CONFIG.
export const MOB_SPEED = 70;
export const MOB_DAMAGE = 5;
export const MOB_ATTACK_COOLDOWN_TICKS = TICK_RATE;
export const MOB_ATTACK_RANGE = TILE_SIZE * 0.8;
export const MOB_REPATH_TICKS = TICK_RATE;
// A soldier who found nobody to fight looks again this soon.
export const GUARD_RESCAN_TICKS = TICK_RATE / 2;
// Flat per-kill gold regardless of monster tier made an Ogre pay the same as a Goblin. Scale off
// the mob's own current maxHp/damage instead of a lookup table, so this also naturally covers
// deserted-colonist mobs (whose stats already reflect how dangerous they were in service).
export const GOLD_PER_KILL_BASE_DIVISOR = 8;
export const GOLD_PER_KILL_MIN = 3;
// ---- Hunger-marked elites (ROADMAP Phase 6) ----
// At raid spawn each fresh raider may bear one of the six Hungers' marks (uniform pick). The chance
// is 0 before raid day HUNGER_MARK_MIN_DAY (0-based dayIndex, same as unlockDay), then rises
// linearly from HUNGER_MARK_CHANCE_START to HUNGER_MARK_CHANCE_MAX at HUNGER_MARK_CHANCE_MAX_DAY
// (flat after). At most one mark per HUNGER_MARK_RAIDERS_PER_MARK raiders (min 1). Deserters are
// never marked. A marked mob gets x1.5 hp, x1.25 damage and pays x3 gold.
export const HUNGER_MARK_MIN_DAY = 3;
export const HUNGER_MARK_CHANCE_START = 0.03;
export const HUNGER_MARK_CHANCE_MAX = 0.15;
export const HUNGER_MARK_CHANCE_MAX_DAY = 30;
export const HUNGER_MARK_RAIDERS_PER_MARK = 5;
export const HUNGER_MARK_HP_MULT = 1.5;
export const HUNGER_MARK_DAMAGE_MULT = 1.25;
export const HUNGER_MARK_GOLD_MULT = 3;
// Gunne / Gorrath re-evaluate their pick once a second (ordinary mobs keep a target until it's gone).
export const MARK_RETARGET_TICKS = TICK_RATE;
// Gorrath (frenzy): the first blow that would kill it leaves it at GORRATH_FURY_HP_FRACTION of its
// max hp instead and starts a wounded fury for GORRATH_FURY_TICKS, during which it takes only
// GORRATH_FURY_DAMAGE_TAKEN of incoming damage. Once per mob. It targets the healthiest (highest
// current hp) guard / militia / player within GORRATH_SCAN_RANGE_TILES.
export const GORRATH_FURY_HP_FRACTION = 0.2;
export const GORRATH_FURY_TICKS = 4 * TICK_RATE;
export const GORRATH_FURY_DAMAGE_TAKEN = 0.5;
export const GORRATH_SCAN_RANGE_TILES = 8;
// Gunne: targets the guard / militia / player with the lowest hp fraction within
// GUNNE_SCAN_RANGE_TILES, as long as one is wounded at all (else ordinary targeting).
export const GUNNE_SCAN_RANGE_TILES = 10;
// Rux (feint): the first time it closes to attack range on a new target it backs off for
// RUX_FEINT_TICKS instead of striking, then comes back and commits (one feint per target).
export const RUX_FEINT_TICKS = Math.round(1.5 * TICK_RATE);
// Morvain (hard to track): guards only notice it within MORVAIN_DETECTION_FACTOR of their alert
// range, and a guard chasing it loses the lock once it's further away than that reduced range.
export const MORVAIN_DETECTION_FACTOR = 0.5;
// Vhorrun (hit-and-run): after a hit that leaves its (colonist / player) target below
// VHORRUN_WITHDRAW_TARGET_HP of max hp, it drops the target and backs away for VHORRUN_WITHDRAW_TICKS,
// then picks a target afresh.
export const VHORRUN_WITHDRAW_TARGET_HP = 0.4;
export const VHORRUN_WITHDRAW_TICKS = 6 * TICK_RATE;
export const DIFFICULTY_EASY: DifficultyTuning = { mobDamage: 0.75, mobHp: 0.8, spawnCount: 0.75 };
export const DIFFICULTY_NORMAL: DifficultyTuning = { mobDamage: 1, mobHp: 1, spawnCount: 1 };
export const DIFFICULTY_HARD: DifficultyTuning = { mobDamage: 1.35, mobHp: 1.3, spawnCount: 1.35 };
// Health and damage of what lives inside camps, caves and ruins (mines.ts).
export const ENCOUNTER_MOB_MULT: Record<Difficulty, number> = { easy: 0.7, normal: 0.85, hard: 1 };
export const DIFFICULTY_TUNING: Record<Difficulty, DifficultyTuning> = {
  easy: DIFFICULTY_EASY,
  normal: DIFFICULTY_NORMAL,
  hard: DIFFICULTY_HARD,
};
export const MOB_KIND_CONFIG: Record<MobKind, MobKindConfig> = {
  goblin: { maxHp: 18, damage: 4, speed: 95, range: TILE_SIZE * 0.8, melee: true, unlockDay: 0 },
  wolf: { maxHp: 22, damage: 6, speed: 130, range: TILE_SIZE * 0.8, melee: true, unlockDay: 0 },
  goblinCrossbow: { maxHp: 16, damage: 6, speed: 80, range: TILE_SIZE * 4, melee: false, unlockDay: 1 },
  orc: { maxHp: 45, damage: 10, speed: 75, range: TILE_SIZE * 0.8, melee: true, unlockDay: 3 },
  skeleton: { maxHp: 50, damage: 8, speed: 60, range: TILE_SIZE * 0.8, melee: true, unlockDay: 4 },
  armoredOrc: { maxHp: 80, damage: 14, speed: 55, range: TILE_SIZE * 0.8, melee: true, unlockDay: 6 },
  giantSpider: { maxHp: 35, damage: 7, speed: 115, range: TILE_SIZE * 0.8, melee: true, unlockDay: 6 },
  darkShaman: { maxHp: 25, damage: 12, speed: 70, range: TILE_SIZE * 5, melee: false, unlockDay: 7 },
  troll: { maxHp: 120, damage: 16, speed: 65, range: TILE_SIZE * 0.8, melee: true, unlockDay: 10 },
  ogre: { maxHp: 220, damage: 28, speed: 50, range: TILE_SIZE * 0.8, melee: true, unlockDay: 12 },
  // Bandits: encampment guardians (ENCAMPMENT_GUARDIAN_WEIGHTS, unaffected by unlockDay) and,
  // since raid waves, the Bandit band faction (RAID_FACTIONS).
  banditClubman: { maxHp: 30, damage: 7, speed: 85, range: TILE_SIZE * 0.8, melee: true, unlockDay: 0 },
  banditArcher: { maxHp: 25, damage: 8, speed: 75, range: TILE_SIZE * 4, melee: false, unlockDay: 0 },
  banditElite: { maxHp: 70, damage: 14, speed: 70, range: TILE_SIZE * 0.8, melee: true, unlockDay: 3 },
  // Half-Latch: the minor demon that slips through when a Ward Stone's ward lapses (see
  // checkWardStoneLapses). Deliberately a nuisance, not a threat. In no raid faction; unlockDay is
  // unreachable as a backstop.
  halfLatch: {
    maxHp: 12,
    damage: 3,
    speed: 90,
    range: TILE_SIZE * 0.8,
    melee: true,
    unlockDay: Number.POSITIVE_INFINITY,
  },
  // Siege engines (Cavalry & siege): the orc and bandit factions' non-core extras, at most
  // raidSiegeCap(day) of them per raid. See updateSiegeMob.
  batteringRam: { maxHp: RAM_MAX_HP, damage: RAM_DAMAGE, speed: RAM_SPEED, range: TILE_SIZE * 0.8, melee: true, unlockDay: 10 },
  catapult: { maxHp: CATAPULT_MAX_HP, damage: CATAPULT_DAMAGE, speed: CATAPULT_SPEED, range: CATAPULT_RANGE, melee: false, unlockDay: 14 },
  // Goblin wolf rider (scale pass): the greenskins' cavalry, from raid day 8 (see GOBLIN_RIDER_*).
  goblinRider: { maxHp: 30, damage: 7, speed: 125, range: TILE_SIZE * 0.8, melee: true, unlockDay: 8 },
  // Forts phase C: human settlement garrisons and workers (in no raid faction; unlockDay unreachable).
  townGuard: { maxHp: 40, damage: 8, speed: 80, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  townArcher: { maxHp: 30, damage: 8, speed: 75, range: TILE_SIZE * 4, melee: false, unlockDay: Number.POSITIVE_INFINITY },
  townKnight: { maxHp: 85, damage: 14, speed: 75, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  townFarmer: { maxHp: 20, damage: 2, speed: 55, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  townMiner: { maxHp: 24, damage: 3, speed: 55, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  townPriest: { maxHp: 18, damage: 1, speed: 50, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  // Gap closure G7: the settlement's quest giver (reeve / bailiff / herald).
  townHerald: { maxHp: 22, damage: 1, speed: 50, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  // Deep mines (shared/src/mines.ts MINE_MOB_STATS): the cave kinds live in infested mines (never in raids); these are
  // their stats if creative spawns one outside.
  caveSpider: { maxHp: MINE_MOB_STATS.caveSpider!.hp, damage: MINE_MOB_STATS.caveSpider!.damage, speed: MINE_MOB_STATS.caveSpider!.speed * TILE_SIZE, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  // Sea beasts: seaBeasts.ts moves them and deals their bites (damage: the serpent's strike on one of the crew).
  shark: { maxHp: 40, damage: 4, speed: 150, range: TILE_SIZE, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  seaSerpent: { maxHp: 1200, damage: 14, speed: 170, range: TILE_SIZE, melee: true, unlockDay: Number.POSITIVE_INFINITY },
  caveBat: { maxHp: MINE_MOB_STATS.caveBat!.hp, damage: MINE_MOB_STATS.caveBat!.damage, speed: MINE_MOB_STATS.caveBat!.speed * TILE_SIZE, range: TILE_SIZE * 0.8, melee: true, unlockDay: Number.POSITIVE_INFINITY },
};
// ---- Scale pass: size variation ----
// Every mob of a MOB_SIZE_RANGE kind rolls a size s, deterministically from its id (so a save can
// re-derive it; it is stored on the mob as `scale` anyway). The split mapping puts the median at 1
// (half the mobs in [min, 1], half in [1, max]). Bigger = more HP / damage / melee reach / body, a
// little slower; smaller = the reverse. HP x damage at s: about s^1.5, mean ~1.02 over the range, so
// raid strength (and enemy intel power, which sums the scaled hp / damage) stays roughly where it was.
export const MOB_SIZE_HP_PER_SCALE = 1;
export const MOB_SIZE_DAMAGE_PER_SCALE = 0.5;
export const MOB_SIZE_SPEED_PER_SCALE = -0.5;
// ---- Goblin wolf rider ----
// Charges like the colony's cavalry (trackCharge / takeChargeBonus: CAVALRY_CHARGE_MULT on the first blow
// after CAVALRY_CHARGE_TILES in a straight line), then withdraws GOBLIN_RIDER_WITHDRAW_TICKS to hit and
// run. Pikemen / spearmen hit it harder (GOBLIN_RIDER_DAMAGE_TAKEN).
export const GOBLIN_RIDER_WITHDRAW_TICKS = Math.round(TICK_RATE * 1.5);
export const GOBLIN_RIDER_DAMAGE_TAKEN: Partial<Record<ColonistKind, number>> = { pikeman: 1.6, spearman: 1.3 };
// Battle engine phase 7: above this many soldiers + mobs the snapshot is sent compacted (index.ts).
export const BIG_BATTLE_SNAPSHOT_UNITS = 400;
// Q3.0c battle size limit (battleSize.ts): units of both sides on the map at once in one fight; the rest wait and come
// in as reinforcements, a wave being BATTLE_REINFORCE_WAVE of a side's share. Server setting: SWORN_BATTLE_SIZE.
export const BATTLE_SIZE_LIMIT = Math.max(2, Number(process.env.SWORN_BATTLE_SIZE) || 200);
export const BATTLE_REINFORCE_WAVE = 0.1;
// Battle engine phase 4 (anti-cavalry): mob spearmen hit the player's cavalry harder.
export const MOB_ANTI_CAVALRY_MULT: Partial<Record<MobKind, number>> = { townGuard: 1.3 };
// ---- Raid waves: tuning ----
// Halfway through each day the whole of tonight's raid spawns at once at the map edge, in passive
// groups (see spawnRaid / updateRaidGroups). Raid size = RAID_BASE_SIZE + RAID_SIZE_PER_DAY * dayIndex,
// times the population factor, times the difficulty spawnCount (rounded, min 1). No cap.
// Village life phase 4 (2026-11-03, fixed population): was 5 + 2 / day at any size. The population factor is the
// clan's people / RAID_POP_REFERENCE, clamped to [RAID_POP_FACTOR_MIN, RAID_POP_FACTOR_MAX_BY_TIER[highest Town
// Center level - 1]]: a 10-person village faces 2 raiders on night 0 and 4 on night 5 (was 5 / 15); a 40-person
// tier-3 town on day 20 faces 46 (was 45).
export const RAID_BASE_SIZE = 3;
export const RAID_SIZE_PER_DAY = 1;
// Tuning pass 2026-11-03 (first 10 days): reference 15 -> 20, floor 0.5 -> 0.4.
export const RAID_POP_REFERENCE = 20;
// The first nights (2026-12-17): two raiders who never went home tore down an undefended Town Center on night 1. For a
// clan's first EARLY_RAID_NIGHTS nights raiders are ordinary (no EARLY_TOUGH_* bonus), do only a share of their damage
// to buildings (EARLY_RAID_BUILDING_DAMAGE by night, rising), and go home at dawn. From then on raids are as before.
export const EARLY_RAID_BUILDING_DAMAGE = [0.2, 0.3, 0.4, 0.6, 0.8];
export const EARLY_RAID_NIGHTS = EARLY_RAID_BUILDING_DAMAGE.length;
// 2027-01-02 (a first playthrough found them too hard): a clan's first nights also bring only this share of the raiders,
// and in the first EARLY_RAID_NIGHTS each has this share of its health and damage.
export const EARLY_RAID_SIZE = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
export const EARLY_RAIDER_STRENGTH = 0.8;
// A clan founded later in the world meets raids of its own age first, and the world's over this many days after.
export const RAID_CATCH_UP_DAYS = 10;
export const RAID_POP_FACTOR_MIN = 0.4;
export const RAID_POP_FACTOR_MAX_BY_TIER = [1.5, 2, 2.5];
// The horde (one big group) takes this share of the raid, rolled uniformly in [MIN, MAX] and rounded
// up, so it is always at least half. The rest split into random groups of GROUP_SIZE_MIN..MAX.
export const RAID_HORDE_SHARE_MIN = 0.5;
export const RAID_HORDE_SHARE_MAX = 0.7;
export const RAID_GROUP_SIZE_MIN = 2;
export const RAID_GROUP_SIZE_MAX = 6;
export const RAID_FACTIONS: Record<RaidFactionId, RaidFactionEntry[]> = {
  wolfPack: [{ kind: "wolf", weight: 1, core: true }],
  // Scale pass: a wandering pack of goblin wolf riders (from the riders' unlock day), now and then.
  riderPack: [{ kind: "goblinRider", weight: 1, core: true }],
  // On a deserter night the eligible deserters are the raid's core and only this faction fills
  // the rest of the raid (see spawnRaid).
  banditBand: [
    { kind: "banditClubman", weight: 5, core: true },
    { kind: "banditArcher", weight: 3, core: true },
    { kind: "banditElite", weight: 1, core: true },
    { kind: "batteringRam", weight: 1, core: false },
    { kind: "catapult", weight: 1, core: false },
  ],
  greenskinWarband: [
    { kind: "goblin", weight: 10, core: true },
    { kind: "goblinCrossbow", weight: 4, core: true },
    { kind: "orc", weight: 5, core: true },
    { kind: "armoredOrc", weight: 3, core: true },
    { kind: "troll", weight: 1, core: false },
    { kind: "ogre", weight: 1, core: false },
    { kind: "batteringRam", weight: 1, core: false },
    { kind: "catapult", weight: 1, core: false },
    { kind: "goblinRider", weight: 2, core: false },
  ],
  darkHost: [
    { kind: "skeleton", weight: 4, core: true },
    { kind: "giantSpider", weight: 3, core: true },
    { kind: "darkShaman", weight: 2, core: true },
    { kind: "troll", weight: 1, core: false },
    { kind: "ogre", weight: 1, core: false },
    { kind: "goblin", weight: 1, core: false },
    { kind: "orc", weight: 1, core: false },
  ],
};
// Day-phase tick (within the cycle) at which the raid spawns: the midpoint of the day.
export const RAID_SPAWN_CYCLE_TICK = Math.floor(DAY_TICKS / 2);
// Arrival timing (2026-10-24): every edge-spawned group is timed to REACH the colony after nightfall but
// before RAID_ARRIVAL_WINDOW_FRACTION of the way into the night. At spawn its travel time (path length
// x RAID_TRAVEL_SLACK / the slowest member's speed, plus RAID_TRAVEL_MARGIN_TICKS) is subtracted from a
// random arrival tick in that window to get its departure (aggroTick), never earlier than the spawn.
// A group that gets to contact range before nightfall holds in formation (passive, no attacking) until
// night falls, or until it is attacked.
export const RAID_ARRIVAL_WINDOW_FRACTION = 2 / 3;
export const RAID_TRAVEL_SLACK = 1.15;
export const RAID_TRAVEL_MARGIN_TICKS = TICK_RATE * 8;
// Raiders spawn on walkable tiles within this many tiles of the map border.
export const RAID_EDGE_BAND_TILES = 3;
// Passive raiders wander one tile at a time, never more than this far (Chebyshev) from their spawn.
export const RAID_LOITER_RADIUS_TILES = 3;
export const RAID_LOITER_CHANCE_PER_TICK = 1 / (TICK_RATE * 3);
// A marching group breaks up into normal per-mob targeting once its leader is this close to the
// colony (Town Center) or to any targetable guard/player.
export const RAID_ENGAGE_RANGE_TILES = 8;
// Followers may move this much faster than the group pace to catch up with their formation slot.
export const RAID_FOLLOWER_CATCHUP = 1.5; // battle discipline 2026-10-23: was 1.25 (followers took most of a march to form up)
export const RAID_FORMATION_SHAPE: Record<RaidFactionId, RaidFormationShape> = {
  wolfPack: "wedge",
  riderPack: "wedge",
  banditBand: "line",
  greenskinWarband: "column",
  darkHost: "column",
};
export const RAID_FORMATION_SPACING_BODIES = 1.35; // battle discipline 2026-10-23: was 1.6
export const RAID_WEDGE_LOOSENESS = 1.3;
export const RAID_RELEASE_ROW_TICKS = Math.round(TICK_RATE * 0.4);
// Heading smoothing per tick (path corners would otherwise swing the whole formation each tile).
export const RAID_HEADING_SMOOTHING = 0.15;
export const RAID_MARCH_REPATH_TICKS = TICK_RATE * 2;
export const TROLL_REGEN_DELAY_TICKS = TICK_RATE * 4;
export const TROLL_REGEN_PER_TICK = 1;
export const POISON_DURATION_TICKS = TICK_RATE * 3;
export const POISON_DAMAGE_PER_TICK = 1;
export const DARK_SHAMAN_HEAL_RANGE = TILE_SIZE * 5;
export const DARK_SHAMAN_HEAL_AMOUNT = 15;
export const DARK_SHAMAN_HEAL_COOLDOWN_TICKS = TICK_RATE * 3;
// Long days: was 10 (of the old 100 s days); 3 long days (~19 min) keeps it near the old ~17 min.
export const DESERTER_ACTIVATION_DAYS = 3;
export const DESERTER_ACTIVATION_TICKS = DESERTER_ACTIVATION_DAYS * (DAY_TICKS + NIGHT_TICKS);
// Rolled at each midday raid spawn when eligible deserters exist: on success they become the core of
// tonight's raid (see spawnRaid).
export const DESERTER_WAVE_CHANCE = 0.25;
export const HAPPINESS_SCENERY_TREE_BASELINE = 20;
export const HAPPINESS_DESERTION_THRESHOLD = 35;
export const HAPPINESS_MUTINY_THRESHOLD = 15;
export const HAPPINESS_DESERTION_CHANCE = 0.15;
export const TAVERN_HAPPINESS_RADIUS_TILES = 6;
export const PRODUCTION_HAPPINESS_FLOOR = 0.5;
export const COLONIST_SPEED = 100;
export const CHOP_TICKS = TICK_RATE * 2;
export const CRAFT_TICKS = TICK_RATE * 4;
export const IDLE_RETRY_TICKS = TICK_RATE;
export const LUMBERJACK_WOOD_PER_TRIP = 3;
// Q3.6: a felled tree pays the lumberjack this many times its own wood (hero swings are unchanged). One lumberjack cut
// ~124 wood a game day (runner settings) against ~620 for one builder flat out on houses and walls (wood-supply-test.mts). The
// per-trip constant above is only the fallback load when a trip has none, so raising it changes nothing.
export const LUMBERJACK_WOOD_TREE_MULT = 2;
// ---- Slow farming: every farm number lives here. One game day = DAY_TICKS + NIGHT_TICKS (562 s). ----
// Long days: the farm timers below stay in REAL time, i.e. in "legacy days" of the old 100 s cycle
// (LEGACY_GAME_DAY_TICKS; a field grows 5 min, ~0.5 of a long day), so grain / meat / fruit / wool /
// cotton per real second, the opening food bridge (STARTING_GRAIN) and the farm tests are unchanged.
export const GAME_DAY_TICKS = DAY_TICKS + NIGHT_TICKS;
export const LEGACY_GAME_DAY_TICKS = LEGACY_DAY_TICKS + LEGACY_NIGHT_TICKS;
// Grain field (Farm Plot next to a staffed Barn): sown -> growing -> ripe (the short harvest phase)
// -> +FARM_YIELD_PER_HARVEST grain -> sown again. Plots grow day and night. Every
// FARM_HARVESTS_BEFORE_FALLOW harvests the field rests FALLOW for FARM_FALLOW_TICKS, then re-sows itself
// (once its Barn is staffed). Grow and harvest are scaled by the Barn's level, the plot's biome,
// happiness and the Barn's industrial synergy; fallow is a flat rest.
export const FARM_GROW_DAYS = 3;
// Food balance (2026-11-06): x FOOD_TIME_MULT (shared/buildings.ts), 3 -> 6 legacy days.
export const FARM_GROW_TICKS = FARM_GROW_DAYS * LEGACY_GAME_DAY_TICKS * FOOD_TIME_MULT;
// The first third of the grow phase reads as freshly sown soil (snapshot sownFarmPlots).
export const FARM_SOWN_FRACTION = 1 / 3;
export const FARM_HARVEST_TICKS = TICK_RATE * 2;
export const FARM_HARVESTS_BEFORE_FALLOW = 5;
export const FARM_FALLOW_DAYS = 3;
export const FARM_FALLOW_TICKS = FARM_FALLOW_DAYS * LEGACY_GAME_DAY_TICKS;
// Farm timers stay in real time, counted in legacy 100 s days (long days, 2026-10-23). A full field
// rotation is 5 x 3 grow days + 3 fallow days = 18 legacy days. 24 per harvest (was 36, cut a third on
// 2026-10-23 when a Barn's plot cap doubled from 4 to BARN_MAX_FARM_PLOTS 8) gives a long-run
// 5 * 24 / 18 = 6.67 grain per plot per legacy day (was 10), so a full Barn yields ~53 instead of 40.
// Food balance (2026-11-06): x FOOD_OUTPUT_MULT, 24 -> 12.
export const FARM_YIELD_PER_HARVEST = Math.round(24 * FOOD_OUTPUT_MULT);
// Farm labour (2026-11-06, shared BARN_FIELD_RADIUS_TILES / BARN_FIELD_SHARES_BY_LEVEL / FIELDS_PER_FARMER): a field
// (Farm Plot or Hemp Field) can go anywhere; each second economy.ts assignFieldsToBarns gives it to the nearest
// staffed Barn of its clan within the radius that still has farmer capacity (was: placed within 2 tiles of a Barn
// with fewer than 8 plots, which owned it for good). BARN_MAX_FARM_PLOTS is the level-1 capacity, for reference.
export const BARN_FARM_RADIUS_TILES = BARN_FIELD_RADIUS_TILES;
export const BARN_MAX_FARM_PLOTS = BARN_FIELD_SHARES_BY_LEVEL[0] * FIELDS_PER_FARMER;
// Pasture / Orchard / Sheep Pasture / Hemp Field: the farmhand tends all day as before (works only by
// day, shelters at night), but the produce lands once per cycle of FARMHAND_CYCLE_DAYS days of tending.
// The old rate was 1 unit per CHOP_TICKS (2 s) of tending = DAY_TICKS / CHOP_TICKS = 30 a day, so a
// 3-day cycle yields 3 * 30 = 90 (same average rate, delivered in one batch). The cycle length is scaled
// by the building's level, biome, happiness and industrial synergy exactly like the old unit timer.
export const FARMHAND_CYCLE_DAYS = 3;
export const FARMHAND_CYCLE_TICKS = FARMHAND_CYCLE_DAYS * LEGACY_DAY_TICKS;
// Food balance (2026-11-06): the farmhand farms that make food (or the food animals' wool / hide) run
// FOOD_TIME_MULT longer cycles and deliver FOOD_OUTPUT_MULT of the batch; the Hemp Field is unchanged.
export const FOOD_FARM_TILES = new Set<TileType>([TileType.Pasture, TileType.PigPasture, TileType.WoolFarm, TileType.Orchard]);
// 2x2 pastures (2026-10-30, FOOTPRINT_BY_TILE): a complete multi-tile farm yields this many batches' worth
// per cycle per tile of its footprint (same per-tile productivity: a 2x2 Pasture / Sheep Pasture delivers
// 4 x 90 = 360 per cycle, one farmhand). Legacy 1x1 pastures keep x1.
export const FOOTPRINT_YIELD_PER_TILE = 1;
export const FARMHAND_YIELD_PER_CYCLE: Record<"meat" | "fruit" | "wool" | "cotton", number> = {
  meat: 90,
  fruit: 90,
  wool: 90,
  cotton: 90,
};
// Long days: upkeep stays 1 per colonist per 100 s of real time, so a long day costs 5.62 (rounded up
// for the whole colony at dawn; see applyDailyFoodConsumption).
export const FOOD_PER_COLONIST_PER_DAY = 1 * DAY_LENGTH_SCALE;
// Village life tuning 2026-11-03: 10 -> 5 (with no respawn, two hungry dawns wiped out a whole 20 hp village).
export const STARVATION_DAMAGE = 5;
// Long days: replaces the old 5 s RESPAWN_DELAY_TICKS. Dead units wait in respawnQueue and come back
// together only at the two respawn windows, dawn (cycle tick 0) and dusk (the last daylight tick,
// DAY_TICKS - 1, so "day-only respawns" still holds); see respawnWindowAt / processRespawnQueue.
export const RESPAWN_FOOD_COST = 5;
export const ARCHER_WOOD_COST = BUILD_COSTS[TileType.ArcherPost].wood;
export const PASTURE_WOOD_COST = BUILD_COSTS[TileType.Pasture].wood;
export const SHEEP_PASTURE_WOOD_COST = BUILD_COSTS[TileType.WoolFarm].wood;
export const PIG_PASTURE_WOOD_COST = BUILD_COSTS[TileType.PigPasture].wood;
export const ORCHARD_WOOD_COST = BUILD_COSTS[TileType.Orchard].wood;
export const KNIGHT_IRON_COST = BUILD_COSTS[TileType.KnightPost].iron;
export const KNIGHT_ROCK_COST = BUILD_COSTS[TileType.KnightPost].rock;
// Walls & gates (2026-10-23): walls 3x their old 1 wood / 1 rock. Full repair = REPAIR_COST_FRACTION
// (0.3) of this, i.e. 1 wood / 1 rock per wall, 3 wood + 2 rock per gate.
export const WOOD_WALL_COST = BUILD_COSTS[TileType.Wall].wood;
export const STONE_WALL_COST = BUILD_COSTS[TileType.StoneWall].rock;
export const GATE_WOOD_COST = BUILD_COSTS[TileType.Gate].wood;
export const GATE_ROCK_COST = BUILD_COSTS[TileType.Gate].rock;
// Houses got costlier with barracks housing (2026-10-29): 10 wood -> 20 wood + 5 rock to build; the
// upgrades' wood doubled and they take rock too (placementCost).
export const HOUSE_WOOD_COST = BUILD_COSTS[TileType.House].wood;
export const HOUSE_ROCK_COST = BUILD_COSTS[TileType.House].rock;
// Upgrades: [House -> BigHouse (Lv2), BigHouse -> Lv3 house]. Crafting plan step 4: plus the furniture in
// HOUSE_UPGRADE_FURNITURE (shared progression.ts); level 2's wood 25 -> 10.
export const HOUSE_UPGRADE_COSTS: Cost[] = [
  { wood: 10, rock: 10 },
  { wood: 40, rock: 20, clothes: 2 },
];
export const BARN_WOOD_COST = BUILD_COSTS[TileType.BarnPost].wood;
export const CHURCH_WOOD_COST = BUILD_COSTS[TileType.ChurchPost].wood;
export const CRAFT_BUILDING_WOOD_COST = BUILD_COSTS[TileType.TailorShop].wood!;
export const CRAFT_BUILDING_IRON_COST = BUILD_COSTS[TileType.TailorShop].iron!;
export const SHOP_WOOD_COST = BUILD_COSTS[TileType.Market].wood!;
export const TAVERN_WOOD_COST = BUILD_COSTS[TileType.Tavern].wood;
export const TAVERN_ROCK_COST = BUILD_COSTS[TileType.Tavern].rock;
export const MILITIA_WOOD_COST = BUILD_COSTS[TileType.MilitiaPost].wood;
export const MILITIA_IRON_COST = BUILD_COSTS[TileType.MilitiaPost].iron;
export const WARD_STONE_WOOD_COST = BUILD_COSTS[TileType.WardStone].wood;
export const FOOD_HUT_WOOD_COST = BUILD_COSTS[TileType.HunterHut].wood!;
export const WARD_STONE_TOOLS_COST = BUILD_COSTS[TileType.WardStone].tools;
export const PLAYER_ATTACK_DAMAGE = 15;
export const PLAYER_ATTACK_RANGE = TILE_SIZE * 1.3;
export const PLAYER_ATTACK_COOLDOWN_TICKS = Math.round(TICK_RATE * 0.5);
export const BISHOP_MAX_HP = 25;
export const BISHOP_HEAL_AMOUNT = 10;
export const BISHOP_HEAL_RANGE = TILE_SIZE * 2;
export const BISHOP_HEAL_COOLDOWN_TICKS = Math.round(TICK_RATE * 0.8);
export const BISHOP_SPEED = 100;
export const CHURCH_HEAL_BONUS_PER_STEP = 0.1;
export const TREE_RESPAWN_INTERVAL_TICKS = TICK_RATE * 8;
export const LUMBERJACK_TREE_RADIUS = 2;
export const LUMBERJACK_TREE_INTERVAL_TICKS = TICK_RATE * 10;
// Trees a Lumberjack Post keeps growing around itself even when the world is over MAX_TREES (economy.ts).
export const LUMBERJACK_TREES_GUARANTEED = 6;
export const POST_TILE_TYPES = [
  TileType.LumberjackPost,
  TileType.FarmPlot,
  TileType.KnightPost,
  TileType.ArcherPost,
  TileType.Tower,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.TownCenter,
  TileType.House,
  TileType.BigHouse,
  TileType.HouseLevel2,
  TileType.BarnPost,
  TileType.CastleLevel2,
  TileType.CastleLevel3,
  TileType.ChurchPost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Market,
  TileType.GoldShop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.CoalMine,
  TileType.CopperMine,
  TileType.TinMine,
  TileType.SaltWorks,
  TileType.Foundry,
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard,
  TileType.Glassworks,
  TileType.Mint,
  TileType.LimeQuarry,
  TileType.GoldMine,
  TileType.LeadMine,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.ChickenCoop,
  TileType.LivestockBarn,
  TileType.PigSty,
  TileType.SheepPen,
  TileType.Tavern,
  TileType.MilitiaPost,
  TileType.MilitiaCamp2,
  TileType.MilitiaCamp3,
  TileType.WardStone,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
  TileType.Stables,
  TileType.SiegeWorkshop,
];
export const GATHER_RESOURCE_TILE: Partial<Record<ColonistKind, TileType>> = {
  lumberjack: TileType.Tree,
  ironMiner: TileType.IronOre,
  rockMiner: TileType.Rock,
};
// Industrial cluster synergy: +5% productivity for every other industrial building within 5 tiles
// (Chebyshev distance), stacking. Applied as a speed multiplier on the building's work cycle.
export const INDUSTRIAL_SYNERGY_RADIUS = 5;
export const INDUSTRIAL_SYNERGY_PER_BUILDING = 0.05;
export const INDUSTRIAL_TILES: TileType[] = [
  TileType.LumberjackPost,
  TileType.BarnPost,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.CoalMine,
  TileType.CopperMine,
  TileType.TinMine,
  TileType.SaltWorks,
  TileType.Foundry,
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard,
  TileType.Glassworks,
  TileType.Mint,
  TileType.LimeQuarry,
  TileType.GoldMine,
  TileType.LeadMine,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
];
// Army cluster synergy: +5% unit damage per adjacent (incl. diagonal) army building, and +5% per adjacent Blacksmith.
export const ARMY_SYNERGY_PER_NEIGHBOUR = 0.05;
export const FARM_PRODUCE_BY_TILE: Partial<Record<TileType, "meat" | "fruit" | "wool" | "cotton">> = {
  [TileType.Pasture]: "meat",
  [TileType.PigPasture]: "meat",
  [TileType.Orchard]: "fruit",
  [TileType.WoolFarm]: "wool",
};
// Tools are only spent on a few upgrades, so an uncapped Blacksmith turned ~10 wood + 10 iron a game
// minute into a tools pile forever (the "wood slowly depleting" report, 2026-10-29).
export const BLACKSMITH_TOOLS_STOCK_CAP = SHARED_BLACKSMITH_TOOLS_STOCK_CAP;
export const CRAFT_RECIPES: Partial<Record<TileType, CraftRecipe>> = {
  [TileType.TailorShop]: { inputs: { wool: 1, cotton: 1 }, output: "clothes" },
  [TileType.Blacksmith]: { inputs: { iron: 1, wood: 1 }, output: "tools", stockCap: BLACKSMITH_TOOLS_STOCK_CAP },
  [TileType.LuxuryWorkshop]: { inputs: { rock: 1, fruit: 1 }, output: "luxuryItems" },
  // Between tools (each is kept, so there are only a handful to make) the Mason carves spare stone for sale: work
  // that trains them, and a use for a full Quarry. The first 100 rock stay for building.
  [TileType.MasonsYard]: { inputs: { rock: 6 }, output: "gold", keep: { rock: 100 } },
  [TileType.Brewery]: { inputs: { grain: 2 }, output: "alcohol" },
  [TileType.Tavern]: { inputs: { alcohol: 1 }, output: "gold", outputAmount: 10 },
};
// 10 -> 12 on 2026-10-29 with costlier houses, so the opening settlement isn't housing-starved; 12 -> 16 on 2026-12-06 (scaling was too hard).
export const TOWN_CENTER_BASE_POPULATION = 16;
// Every Town Center after the first adds this much to the base.
export const TOWN_CENTER_EXTRA_POPULATION = 5;
// Settlement population ceiling per Town Center tier (index = level - 1). Tune here.
export const SETTLEMENT_POP_CAP_BY_TIER = [30, 50, 80];
// Village life (2026-11-03): soldiers are people again and the Keep houses them: +10 population per Keep level
// (it was 0 from 2026-10-30, when soldiers lived in their unit buildings). Also raises the tier ceiling.
export const KEEP_POPULATION_PER_LEVEL = 15;
export const KEEP_MIN_TOWN_CENTER_LEVEL = 2;
// Synergy bonuses count all eight surrounding tiles (diagonals too), so buildings can be packed
// into solid blocks. Spawn-space checks still use the four orthogonal tiles units actually spawn on.
export const NEIGHBOURS_8: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];
// ---- Unit buildings (Q3.2, 2026-12-22) ----
// A unit building (Militia Camp line, Hall of the Sworn / castles, Archery Range, Stables) trains any number of
// soldiers: no headcount, garrison or party cap. Food and wages limit an army (Q3.4); the battle size limit
// (battleSize.ts) caps how many fight on the map at once.
// Modular building phase 1: windows are wall pieces (solid, breached like walls).
export const WALL_TILES = [TileType.Rampart, TileType.Wall, TileType.StoneWall, TileType.WoodWindow, TileType.StoneWindow];
export const NO_COLONIST_TILES = [
  TileType.CityWatch, TileType.Prison,
  ...FORT_BUILDABLE, ...FORT_GATES,
  TileType.ConstructionSite,
  TileType.Wall,
  TileType.StoneWall,
  TileType.House,
  TileType.BigHouse,
  TileType.HouseLevel2,
  TileType.Market,
  TileType.GoldShop,
  TileType.Road,
  TileType.CobbleRoad,
  TileType.Keep,
  // Agriculture extras: the Cellar has no worker.
  TileType.Cellar, TileType.RiverLock,
  ...NEW_STRUCTURE_TILES,
];
// Event-feed names for tier upgrades, matching the client's build-panel labels.
export const UPGRADE_NAMES: Partial<Record<TileType, string>> = {
  [TileType.House]: "Cottage",
  [TileType.GoldShop]: "Trading Post",
  [TileType.KnightPost]: "Hall of the Sworn",
  [TileType.MilitiaPost]: "Militia Camp",
  [TileType.ArcherPost]: "Archery Range",
  [TileType.Tower]: "Tower",
  [TileType.IronMinePost]: "Mine",
  [TileType.RockMinePost]: "Quarry",
  [TileType.LumberjackPost]: "Lumberjack",
  [TileType.BarnPost]: "Barn",
  [TileType.ChurchPost]: "Church",
  [TileType.Pasture]: "Cow Pasture",
  [TileType.PigPasture]: "Pig Pasture",
  [TileType.Orchard]: "Orchard Lodge",
  [TileType.WoolFarm]: "Sheep Pasture",
  [TileType.CottonFarm]: "Hemp Field",
  [TileType.TailorShop]: "Tailor Shop",
  [TileType.Blacksmith]: "Blacksmith",
  [TileType.LuxuryWorkshop]: "Jeweler's Workshop",
  [TileType.Brewery]: "Brewery",
  [TileType.CharcoalBurner]: "Charcoal Burner",
  [TileType.Bloomery]: "Bloomery",
  [TileType.Mill]: "Mill",
  [TileType.Bakery]: "Bakery",
  [TileType.ClayPit]: "Clay Pit",
  [TileType.Kiln]: "Kiln",
  [TileType.CoalMine]: "Coal Mine",
  [TileType.SaltWorks]: "Salt Works",
  [TileType.Foundry]: "Foundry",
  [TileType.CarpentersShop]: "Carpenter�s Shop", [TileType.MasonsYard]: "Mason�s Yard",
  [TileType.StampMill]: "Stamp Mill", [TileType.Dock]: "Dock", [TileType.Shipyard]: "Shipyard", [TileType.RiverLock]: "Lock",
  [TileType.Glassworks]: "Glassworks",
  [TileType.Mint]: "Mint",
  [TileType.LimeQuarry]: "Lime Quarry",
  [TileType.GoldMine]: "Gold Mine",
  [TileType.LeadMine]: "Lead Mine",
  [TileType.Smokehouse]: "Smokehouse",
  [TileType.Dairy]: "Dairy",
  [TileType.Cellar]: "Cellar",
  [TileType.CopperMine]: "Copper Mine",
  [TileType.TinMine]: "Tin Mine",
  [TileType.ChickenCoop]: "Chicken Coop",
  [TileType.LivestockBarn]: "Cattle Barn",
  [TileType.PigSty]: "Pig Sty",
  [TileType.SheepPen]: "Sheep Pen",
  [TileType.Tavern]: "Tavern",
  [TileType.HunterHut]: "Hunter's Hut",
  [TileType.ForagerHut]: "Forager's Hut",
  [TileType.BuildersGuild]: "Builders' Guild",
  [TileType.TownCenter]: "Town Center",
  [TileType.Stables]: "Stables",
  [TileType.Keep]: "Keep",
};
export const DUSK_RESPAWN_CYCLE_TICK = DAY_TICKS - 1;
// ---- Farm art stages (snapshot farmStages; FarmStage in protocol.ts). Cosmetic only. ----
// A grain plot shows its stubble ("harvested") art this long after each harvest.
export const FARM_HARVESTED_SHOW_TICKS = TICK_RATE * 8;
// Stage boundaries as fractions (0..1) of the current grow phase / farmhand produce cycle.
export const FARM_SPROUTING_FRACTION = 2 / 3; // grain: sown < 1/3 <= sprouting < 2/3 <= growing
export const HEMP_GROWING_FROM = 1 / 3;
export const HEMP_RIPE_FROM = 2 / 3;
// Hemp Fields are barn-tended fields since 2026-11-06 (no farmhand of their own): a crop grows HEMP_GROW_TICKS
// (the old farmhand cycle, day and night) and its harvest gives HEMP_YIELD_PER_HARVEST hemp (the old batch); no
// fallow. Hemp is not food: FOOD_OUTPUT_MULT / FOOD_TIME_MULT do not apply.
export const HEMP_GROW_TICKS = FARMHAND_CYCLE_DAYS * LEGACY_GAME_DAY_TICKS;
export const HEMP_YIELD_PER_HARVEST = FARMHAND_YIELD_PER_CYCLE.cotton;
// ---- Modular building phase 3: zones (shared/src/zones.ts, server/src/zones.ts) ----
// A growing-zone tile is a quarter of a Farm Plot: ZONE_TILES_PER_FARM_PLOT tiles grow what one plot (or Hemp Field)
// does over the same grow time (FARM_GROW_TICKS already carries FOOD_TIME_MULT, FARM_YIELD_PER_HARVEST
// FOOD_OUTPUT_MULT). Zone tiles never lie fallow: the plot's fallow rest is folded into the wheat yield instead
// (ZONE_FALLOW_FACTOR = 5 harvests' grow time / (that + the fallow) = 30 / 33).
export const ZONE_TILES_PER_FARM_PLOT = 4;
export const ZONE_FALLOW_FACTOR =
  (FARM_HARVESTS_BEFORE_FALLOW * FARM_GROW_TICKS) / (FARM_HARVESTS_BEFORE_FALLOW * FARM_GROW_TICKS + FARM_FALLOW_TICKS);
// Agriculture extras: hops grow as long as wheat and yield HOPS_PER_TILE hops (an item, straight into the stores).
export const ZONE_CROP_GROW_TICKS: Record<CropId, number> = {
  wheat: FARM_GROW_TICKS, hemp: HEMP_GROW_TICKS, hops: FARM_GROW_TICKS, goldenBeet: FARM_GROW_TICKS, saffron: FARM_GROW_TICKS, honeyMelon: FARM_GROW_TICKS,
  peas: FARM_GROW_TICKS, turnip: FARM_GROW_TICKS, pumpkin: FARM_GROW_TICKS,
};
// Per tile per harvest (fractions add up in the tile's pile; haulers carry whole units).
export const ZONE_CROP_YIELD: Record<CropId, number> = {
  wheat: (FARM_YIELD_PER_HARVEST * ZONE_FALLOW_FACTOR) / ZONE_TILES_PER_FARM_PLOT,
  hemp: HEMP_YIELD_PER_HARVEST / ZONE_TILES_PER_FARM_PLOT,
  hops: HOPS_PER_TILE,
  // Hero's garden rare crops: produce per plot tile (GARDEN.rareYield; the grade comes from the care, not the count).
  goldenBeet: 2, saffron: 2, honeyMelon: 2,
  peas: 2, turnip: 2, pumpkin: 1,
};
// Work per job, in ticks at work rate 1.
export const ZONE_TILL_TICKS = TICK_RATE * 3;
export const ZONE_SOW_TICKS = TICK_RATE * 2;
export const ZONE_TEND_TICKS = TICK_RATE * 2;
export const ZONE_HARVEST_TICKS = FARM_HARVEST_TICKS;
export const ZONE_HAUL_TICKS = TICK_RATE / 2;
// A crop nobody tended grows at this rate (one tend per crop: full speed).
export const ZONE_UNTENDED_GROWTH = 0.5;
// Phase 4 (job priorities, work.ts): a free villager working zones by its farming / hauling priority works at this
// rate (was a flat 0.5 for every idle villager in phase 3), farm jobs x (1 + TIER_SPEED_BONUS per farmer skill level
// above 1); Barn farmers with no old field to tend work zones at full rate (+ the same skill bonus).
export const ZONE_PRIORITY_WORK_RATE = 1;
// Crafting plan step 1 (2026-12-10), busy farm times: while a clan's growing zones have at least CROP_RUSH_MIN_JOBS
// open till / sow / harvest jobs, free villagers with farming on are called in to them (work.ts) ahead of their other
// priorities, except that HARVEST_KEEP_BUILDERS free villagers stay on (or go to) the building sites when there are any.
export const CROP_RUSH_MIN_JOBS = 4;
export const HARVEST_KEEP_BUILDERS = 2;
export const ZONE_FARMER_WORK_RATE = 1;
// Phase 4: a free villager with no job looks for one this often; a worker put on a post by its priorities (not an
// old / manual assignment) stays at least WORK_MIN_SHIFT_TICKS, then leaves the post for a strictly better-priority
// job when one is waiting (checked every WORK_RECHECK_TICKS).
export const WORK_DECIDE_TICKS = TICK_RATE;
export const WORK_MIN_SHIFT_TICKS = TICK_RATE * 30;
export const WORK_RECHECK_TICKS = TICK_RATE * 5;
// Gap closure G3: a person sent back to the village with Unassign is not put back on that same post by the
// priorities for this long (else the best-priority villager, usually the same one, refills it at once).
export const WORK_UNASSIGN_HOLD_TICKS = GAME_DAY_TICKS;
// Jobs within this many tiles of the worker; the best few are path-checked; an idle worker looks again this often.
export const ZONE_JOB_RANGE_TILES = 40;
export const ZONE_JOB_ROUTE_CANDIDATES = 4;
export const ZONE_JOB_RETRY_TICKS = TICK_RATE * 2;
// Most a hauler carries per trip.
export const ZONE_HAUL_CARRY = 30;
// Home area: idle villagers stroll to a home-area tile within this many tiles of their Town Center.
export const ZONE_HOME_WANDER_TILES = 16;
export const PASTURE_FAT_FROM = 0.7;
export const SHEEP_WOOLLY_FROM = 0.25; // sheared right after the wool batch lands
export const SHEEP_READY_FROM = 0.8;
export const ORCHARD_BLOSSOM_UNTIL = 0.35;
export const ORCHARD_FRUITING_FROM = 0.65;
// A Barn farmer walks its Barn's Farm Plots in turn and works a few seconds at each (presence only:
// grain growth / yield stay in updateFarmPlots). Unreachable plots are skipped; no plots = stays put.
export const FARMER_PLOT_DWELL_TICKS = 6 * TICK_RATE;
// Hunters: find the nearest unreserved living game within HUNTER_WORK_RADIUS_TILES of the hut, close to
// bow range, shoot until it dies, pick up the carcass and carry it home (meat lands on arrival).
export const HUNTER_WORK_RADIUS_TILES = 25;
// Give up a chase once the quarry is this far from the hut (it can flee past the work radius).
export const HUNTER_CHASE_LEASH_TILES = HUNTER_WORK_RADIUS_TILES + 5;
export const HUNTER_BOW_RANGE = TILE_SIZE * 4;
export const HUNTER_ARROW_DAMAGE = 10;
export const HUNTER_SHOT_COOLDOWN_TICKS = Math.round(TICK_RATE * 1.2);
export const HUNTER_REPATH_TICKS = TICK_RATE;
// How many of the nearest candidates (game or forage) get a path check before the worker waits.
export const FOOD_WORKER_ROUTE_CANDIDATES = 6;
export const FOOD_WORKER_IDLE_RETRY_TICKS = TICK_RATE * 2;
// Foragers: nearest RIPE forage within FORAGER_WORK_RADIUS_TILES of the hut, pick for FORAGE_TICKS, carry
// the fruit home. A picked plant regrows to ripe after FORAGE_REGROW_TICKS (day and night).
export const FORAGER_WORK_RADIUS_TILES = 25;
export const FORAGE_TICKS = TICK_RATE * 3;
// Long days: stays 100 s of real time (one legacy day), so forage income per second is unchanged.
export const FORAGE_REGROW_TICKS = LEGACY_DAY_TICKS + LEGACY_NIGHT_TICKS;
// Nothing wild grows this close to the Town Center (keeps the start area buildable).
export const FORAGE_MIN_TOWN_CENTER_DIST_TILES = 5;
export const FORAGE_RIPE_TO_PICKED: Partial<Record<TileType, TileType>> = {
  [TileType.BerryBush]: TileType.BerryBushPicked,
  [TileType.FruitTree]: TileType.FruitTreePicked,
  [TileType.MushroomPatch]: TileType.MushroomPatchPicked,
};
export const FORAGE_PICKED_TO_RIPE: Partial<Record<TileType, TileType>> = {
  [TileType.BerryBushPicked]: TileType.BerryBush,
  [TileType.FruitTreePicked]: TileType.FruitTree,
  [TileType.MushroomPatchPicked]: TileType.MushroomPatch,
};
// Fruit carried home per plant picked.
export const FORAGE_FRUIT_YIELD: Partial<Record<TileType, number>> = {
  [TileType.BerryBush]: 3,
  [TileType.FruitTree]: 5,
  [TileType.MushroomPatch]: 2,
};
export const FORAGE_TILES: TileType[] = [
  TileType.BerryBush,
  TileType.BerryBushPicked,
  TileType.FruitTree,
  TileType.FruitTreePicked,
  TileType.MushroomPatch,
  TileType.MushroomPatchPicked,
];
// Game never spawns this close to the Town Center (nor within WILDLIFE_PLAYER_CLEARANCE_TILES of a
// player, for respawns), so the colony's surroundings aren't a petting zoo.
export const WILDLIFE_MIN_TOWN_CENTER_DIST_TILES = 10;
export const WILDLIFE_PLAYER_CLEARANCE_TILES = 8;
// Wandering: short walks to a random walkable spot within this radius of home, with rests between.
export const WILDLIFE_WANDER_RADIUS_TILES = 5;
export const WILDLIFE_REST_MIN_TICKS = TICK_RATE * 2;
export const WILDLIFE_REST_MAX_TICKS = TICK_RATE * 8;
// Any damage makes an animal bolt directly away from the attacker for this long; it then settles
// wherever it ended up (its new home).
export const WILDLIFE_FLEE_TICKS = TICK_RATE * 4;
// A boar shot by a hunter charges him instead of fleeing, for at most BOAR_CHARGE_TICKS, then flees.
export const BOAR_CHARGE_TICKS = TICK_RATE * 6;
export const BOAR_CHARGE_SPEED = 95;
export const BOAR_DAMAGE = 4;
export const BOAR_ATTACK_RANGE = TILE_SIZE * 0.8;
export const BOAR_ATTACK_COOLDOWN_TICKS = TICK_RATE;
export const WILDLIFE_STATE_CODE: Record<WildlifeMode, WildlifeState> = {
  idle: WildlifeState.Idle,
  walk: WildlifeState.Walk,
  flee: WildlifeState.Flee,
  charge: WildlifeState.Charge,
};
// Dormancy: wildlife with no living player or colonist within this many tiles skips its AI and
// movement (only the cheap cooldown timer runs) and wakes when one comes near.
export const DORMANCY_RADIUS_TILES = 64;
// ---- Builders: they turn construction sites (see startConstruction) into buildings ----
// Civilians: work only by day, shelter at night (the site keeps its progress overnight). States:
// idle -> carrying (hauling materials to a site) -> building (adds to the site's progress every tick)
// -> idle; with nothing to build they walk back to their post ("toPost").
export const BUILDER_MAX_PER_SITE = 2;
export const BUILDER_IDLE_RETRY_TICKS = TICK_RATE;
// A builder works the site from any tile within this distance of its center (i.e. a neighbouring tile).
export const BUILDER_WORK_RANGE_PX = TILE_SIZE * 1.6;
// How many of the nearest open sites get a path check per try (unreachable ones stay queued).
export const BUILDER_ROUTE_CANDIDATES = 6;
// ---- Repair: idle builders (by day, like all builder work) heal damaged buildings ----
// "Not enough materials to repair" is announced at most this often.
export const REPAIR_SHORT_TOAST_TICKS = TICK_RATE * 30;
// Clockwise 8-ring around a tile; consecutive entries are edge-adjacent, so a run of walkable entries
// is one connected strip.
export const RING_8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
];
export const COMMANDABLE_KINDS: ColonistKind[] = [
  "knight", "archer", "bishop", "militia", "spearman", "pikeman", "cavalry", "batteringRam", "catapult", "hero",
];
export const STANCES: Stance[] = ["defensive", "normal", "aggressive"];
export const REGIMENT_CLASS_OF: Partial<Record<ColonistKind, RegimentClass>> = {
  knight: "knights",
  archer: "archers",
  cavalry: "cavalry",
  militia: "infantry",
  spearman: "infantry",
  pikeman: "infantry",
  bishop: "clergy",
  batteringRam: "rams",
  catapult: "catapults",
  hero: "hero",
};
export const REGIMENT_CLASS_LABEL: Record<RegimentClass, string> = {
  infantry: "Infantry", knights: "Knights", archers: "Archers", cavalry: "Cavalry", clergy: "Clergy",
  rams: "Rams", catapults: "Catapults", hero: "Hero", mixed: "Squad",
};
export const REGIMENT_CLASS_ORDER: RegimentClass[] = ["knights", "infantry", "archers", "cavalry", "rams", "catapults", "clergy"];
// Without a membership / name change, armyRegiments rides along every this many ticks (2 Hz).
export const ARMY_REGIMENT_REFRESH_TICKS = 10;
// Answering fire (2026-12-17): archers outrange the slot leash, and men on their slots let themselves be shot dead. A
// soldier with nothing in reach goes for an archer that strikes him or a man within ANSWER_NEAR_TILES, up to
// ANSWER_LEASH_TILES (plus his reach) from his slot, and goes back ANSWER_TICKS after the last blow. Soldiers on their
// own posts (no regiment order) come to the help of anyone struck within ALARM_TILES. Not on Hold, retreat or routed.
export const ANSWER_NEAR_TILES = 3;
export const ALARM_TILES = 14;
export const ANSWER_LEASH_TILES = 7;
export const ALARM_LEASH_TILES = 12;
export const ANSWER_TICKS = 5 * TICK_RATE;
// Archer fire by stance (Q2.1, 2026-12-19): only Aggressive men on posts answer an archer's fire as above. Hold
// (defensive) stands. Neutral (normal) melee men on their posts (followers: followers.ts leftToShoot) step back from the archer
// shooting them (or closing on them to shoot) till their stand is WITHDRAW_MARGIN_TILES out of its bow range (at most WITHDRAW_MAX_TILES from the
// slot), and go back once it is dead, gone, out of range of the slot, or neither aims at them nor has shot them for
// WITHDRAW_MEMORY_TICKS. An archer that comes into the ground they hold (leash + reach of the slot) is fought.
export const WITHDRAW_MARGIN_TILES = 1.5;
export const WITHDRAW_MAX_TILES = 8;
export const WITHDRAW_MEMORY_TICKS = 3 * TICK_RATE;
// An enemy struck by a hero this lately turns on them, unless a soldier stands nearer by more than MOB_HERO_GRUDGE_PX.
export const MOB_HERO_GRUDGE_TICKS = 3 * TICK_RATE;
export const MOB_HERO_GRUDGE_PX = 40;
export const ORDER_UPDATE_TICKS = 5;
export const REGIMENT_ORDER_MAX_PER_S = 20;
export const ORDER_DISPATCH_STEP_MS = 80;
export const ORDER_DISPATCH_MAX_SPREAD_MS = 600;
// Arrival is not checked until every staggered start has landed.
export const ORDER_ARRIVE_GRACE_TICKS = TICK_RATE;
export const ORDER_WIDTH_MAX_TILES = 64;
export const ATTACK_MOVE_RESUME_TICKS = 3 * TICK_RATE;
export const RETREAT_CORNERED_TILES = 1.2;
export const RETREAT_SPEED_FACTOR = 1.1;
export const RETREAT_TC_OFFSET_TILES = 3;
// 0.5 -> 2.5 (2026-12-17, normal stance: 3): the men beside you, no chase. At half a tile twelve spearmen on Hold lost to the
// orcs they beat without an order, the rear ranks standing by.
export const HOLD_LEASH_TILES = 2.5;
export const FOLLOW_REFORM_TILES = 2;
export const FOLLOW_BEHIND_TILES = 2.5;
// Q4.2 the army's march (followers.ts stepArmyMarch): the regiments form ARMY_MARCH_BEHIND_TILES behind the hero (past
// the 20 followers' last row, ~8 tiles back), re-form each ARMY_MARCH_REFORM_TILES it walks, march at its pace (x
// ARMY_MARCH_CATCHUP_MULT while further than ARMY_MARCH_CATCHUP_TILES behind their spot) and are brought up behind it
// when further than ARMY_MARCH_JUMP_TILES (it rode off or vanished through a door), as followers are.
export const ARMY_MARCH_BEHIND_TILES = 10;
export const ARMY_MARCH_REFORM_TILES = 5;
export const ARMY_MARCH_CATCHUP_TILES = 6;
export const ARMY_MARCH_CATCHUP_MULT = 1.25;
export const ARMY_MARCH_JUMP_TILES = 50;
export const ARMY_ORDER_KINDS: ArmyOrderKind[] = ["move", "attackMove", "retreat", "hold", "follow", "attack", "charge", "bombard", "attackHearth", "clear"];
// Phase 4: cycle charge (see the order list above) and skirmish (updateGuardColonist).
export const CHARGE_WITHDRAW_TILES = 11;
// A withdrawn rider turns to charge again only from this far out (so its run still reaches
// CAVALRY_CHARGE_TILES while the enemy closes in), or after CHARGE_WITHDRAW_MAX_TICKS out.
export const CHARGE_RECHARGE_GAP_TILES = 9;
export const CHARGE_WITHDRAW_MAX_TICKS = 12 * TICK_RATE;
export const SKIRMISH_KITE_TILES = 4;
// A skirmisher backs off at most this far from its slot.
export const SKIRMISH_DRIFT_TILES = 8;
export const EXCHANGE_RATES: Record<string, Record<string, { give: number; get: number }>> = {
  wood: { iron: { give: 3, get: 1 }, rock: { give: 3, get: 1 } },
  iron: { wood: { give: 3, get: 1 }, rock: { give: 2, get: 1 } },
  rock: { wood: { give: 3, get: 1 }, iron: { give: 2, get: 1 } },
};
export const GOLD_SHOP_PRICES: Record<string, { cost: number; amount: number }> = {
  tools: { cost: 10, amount: 1 },
  clothes: { cost: 8, amount: 1 },
  luxuryItems: { cost: 20, amount: 1 },
  wood: { cost: 5, amount: 5 },
  iron: { cost: 8, amount: 5 },
  rock: { cost: 8, amount: 5 },
};
export const RALLY_ARRIVE_PX = 2;
export const GARRISON_LOITER_PX = TILE_SIZE * 1.5;
// One Ward Priest per colony tends every Ward Stone in turn. He is a "bishop" colonist spawned at a
// Church, but his postX/postY always names the Ward Stone he is heading to or tending, so he reads
// as a (non-commandable) Ward Stone bishop everywhere the post tile is consulted, client included.
export const WARD_TEND_TICKS = TICK_RATE * 10;
export const WARD_GRACE_TICKS = TICK_RATE * 60;
// Raids spawn on the edge band of a "raid box": the whole map on small worlds, but at most this many
// tiles from the first Town Center on big ones, so a 512 map's raiders reach the colony in reasonable time.
export const RAID_MAX_SPAWN_DIST_TILES = 110;
// Shrinking spawn distances tried in turn until a raid anchor is within the pathfinding budget.
export const RAID_SPAWN_DIST_STEPS = [RAID_MAX_SPAWN_DIST_TILES, 80, 55, 35];
// A raid anchor must be able to reach the colony inside the pathfinding budget (a margin under
// PATH_NODE_BUDGET, since the real path also detours). Breadth-first from the anchor until it is within
// RAID_REACH_RADIUS tiles of a Town Center (walls are breached by mobs, so the last stretch is not tested).
export const RAID_REACH_RADIUS = 20;
export const RAID_REACH_BUDGET = Math.floor(PATH_NODE_BUDGET * 0.8);
// Regiments & roles: the front ranks hold the melee roles in the faction's formation - shock (heavies)
// first, so front / centre, then the frontline rank and file - with the fast roles (wolves, spiders) on
// the wings (the outermost front slots). The ranged / casters form a rear rank RAID_REAR_RANK_TILES behind
// the front row (or one spacing behind the last front row, if deeper), centred, released last on contact.
// The slowest front-rank member leads from the front-centre slot (an all-ranged group: the slowest of
// all); the march goes at the slowest member's pace (marchRaidGroup).
export const RAID_REAR_RANK_TILES = 3.5;
// ---- Walls & gates (ROADMAP §8 items 2-5, 2026-10-23) ----
// A Gate is one placeable tile with HP (BUILDING_HP_GATE) and a state per tile (`gates`):
//  - OPEN / CLOSED. With lock "auto" it opens while a friendly unit (a player or any colonist) is within
//    GATE_OPEN_RANGE_PX of its centre and closes GATE_CLOSE_DELAY_TICKS after the last one left. Lock
//    "open" / "closed" (building info menu, setGateLock) holds it either way; a locked-closed gate blocks
//    the colony's own units too. It never closes on a body standing in it.
//  - Passability (isWalkableTile via gatePassable): open = ground for everyone, friend or foe; closed =
//    solid for mobs and wildlife (hostileMover), passable for the colony's units (they open it on arrival).
//  - OVERRUN (item 5): once a second, if the summed strength (current HP) of awake mobs within
//    GATE_OVERRUN_RANGE_TILES beats the defenders' (guard / militia colonists in that range + towers in it)
//    and no living Tower (livingTowersNear) stands within GATE_TOWER_RANGE_TILES, the gate is overrun: it is
//    passable for mobs as if open until that majority is lost ("Gate overrun" toast on the way in).
// Mob choice gate vs wall (item 4): pickBuildingTarget first tries an ordinary route (open / overrun gates
// are ground, closed gates and walls solid) and takes it within BREACH_DETOUR_FACTOR. Otherwise the breach
// search crosses walls and closed gates at
//   breachStepCost = 1 + round(currentHp / BREACH_HP_PER_TILE) + BREACH_TOWER_PENALTY_TILES x (living
//                    towers within GATE_TOWER_RANGE_TILES of that tile)
// route tiles each (full HP: wood wall 9, gate 19, stone wall 37), and the first wall / closed gate on the
// cheapest route is attacked. So an open gate wins whenever it's within the detour, a closed gate beats a
// stone wall unless the wall route is ~18+ tiles shorter, a wood wall beats a gate unless the gate route
// is ~10+ tiles shorter, damaged sections and undefended stretches are preferred.
export const GATE_OPEN_RANGE_PX = TILE_SIZE * 1.5;
export const GATE_CLOSE_DELAY_TICKS = TICK_RATE * 2;
export const GATE_OVERRUN_RANGE_TILES = 6;
export const GATE_TOWER_RANGE_TILES = 8;
export const BREACH_HP_PER_TILE = 25;
export const BREACH_TOWER_PENALTY_TILES = 12;
export const BUILD_SECONDS_GATE = 8;
export const ROUTE_NODE_BUDGET = 120000;
// ---- Moats & drawbridges (forts plan §9 / phase H, 2026-10-31) ----
// Moat (TileType.Moat): solid to every ground walker, no effect on projectiles. A builder digs a tile in
// BUILD_SECONDS_MOAT; demolishing fills it at once (-> Empty). Not on a tile next to a Town Center.
// Drawbridge (TileType.Drawbridge): built on a Moat tile, a gate in every rule (isGateTile: lowered = open,
// raised = closed, locks, overrun, breach cost, HP BUILDING_HP_GATE); destroyed it leaves the Moat.
// Breach (anti-cheese): while the colony has no drawbridge at all, the mobs' breach search also crosses its
// Moat tiles at MOAT_BREACH_STEP_COST and the mob "fills" the first one (MOAT_FILL_HP of work, then Rubble),
// so a closed moat ring never makes a base immune; with a drawbridge they breach that (cost as a gate).
export const BUILD_SECONDS_MOAT = 5;
export const BUILD_SECONDS_DRAWBRIDGE = 8;
// Q3.0g built bridges: seconds per water tile of the span (one site on the first tile builds the whole line).
export const BUILD_SECONDS_BRIDGE_TILE = 4;
export const MOAT_FILL_HP = 300;
export const MOAT_BREACH_STEP_COST = 30;
// ---- Monster tactics: flanking, wall cover, morale & rout (ROADMAP "Monster tactics") ----
// A regiment is every mob sharing regimentKey: a raid group (groupId, then regimentId once it broke
// up) or a POI site (siteId; future horde / fort sites use the same key). updateRegiments evaluates
// each one once a second: its strength against the player's forces near it, its morale, and whether it
// sends a flank group, takes cover behind its own walls or routs. mobTactic then moves the members.
export const TACTICS_EVAL_TICKS = TICK_RATE;
// Player forces (soldiers, players, standing towers) this far from a regiment's centroid (plus its own
// spread, up to TACTICS_SPREAD_CAP_TILES) count against it; any at all means it is "in contact".
export const TACTICS_SCAN_TILES = 10;
export const TACTICS_SPREAD_CAP_TILES = 8;
// Flanking: the arc passes this far outside the enemy line's end, then cuts in behind it.
export const FLANK_ARC_TILES = 7;
export const FLANK_BEHIND_TILES = 3;
// No fast units: this share of the front line (at least FLANK_MIN_FRONT_FOR_DETACH strong) goes round.
export const FLANK_DETACH_FRACTION = 0.2;
export const FLANK_MIN_FRONT_FOR_DETACH = 5;
export const FLANK_MAX_TICKS = 20 * TICK_RATE;
export const FLANK_WAYPOINT_REACH_PX = TILE_SIZE * 1.5;
// A flanker past its first waypoint engages early once its target is this close.
export const FLANK_ENGAGE_TILES = 3;
// The front line counts as engaged once a front-rank member closes within this much of its reach of a
// soldier target (so the fast wing leaves as the lines meet, not after it has charged in itself).
export const FLANK_CONTACT_TILES = 6;
// Strength ratio (regiment / enemy) below which it is outnumbered (cover / morale drain), and above
// which a sheltering regiment comes back out.
export const TACTICS_OUTNUMBERED_RATIO = 0.6;
export const COVER_REENGAGE_RATIO = 1.0;
// A wall / gate of the shelter below this HP fraction (or an opened gate / a gap) is a breach.
export const COVER_BREACH_HP_FRACTION = 0.5;
// Walled enclosure search: Chebyshev radius from the start tile it must close within.
export const COVER_ENCLOSURE_TILES = 8;
export const MORALE_MAX = 100;
export const MORALE_ROUT = 25;
export const MORALE_RALLY = 50;
export const MORALE_RALLY_QUIET_TICKS = 10 * TICK_RATE;
// One death costs MORALE_CASUALTY x its weight / the regiment's peak size (only applied in contact).
export const MORALE_CASUALTY = 50;
// Siege: the ram weighs as shock (2), the catapult as ranged (0.8); see moraleWeight.
export const MORALE_ROLE_WEIGHT: Record<CombatRole, number> = { frontline: 1, shock: 2, ranged: 0.8, caster: 1, fast: 0.8, siege: 2 };
export const MORALE_LEADER_WEIGHT = 3;
export const MORALE_FRONT_LOST_PER_SEC = 8;
export const MORALE_OUTFLANKED_PER_SEC = 4;
// Drain at ratio 0, falling linearly to 0 at TACTICS_OUTNUMBERED_RATIO.
export const MORALE_OUTNUMBERED_PER_SEC = 20;
export const MORALE_RECOVER_PER_SEC = 3;
export const MORALE_WINNING_RATIO = 1.5;
// Losses are scaled by this while a morale anchor (boss / Hunger-marked) lives.
export const MORALE_ANCHOR_RESIST = 0.5;
// Night raids (reg.raid) commit to the fight: a lower rout line, half the casualty / outnumbered cost,
// gentler front-lost / outflanked drains, a morale grace at first contact, and a stronger anchor. They
// still rout once crushed (at most RAID_CRUSHED_FRACTION of peak left, or the anchor they had is dead).
export const RAID_MORALE_ROUT = 10;
export const RAID_MORALE_CASUALTY = 25;
export const RAID_MORALE_OUTNUMBERED_PER_SEC = 10;
export const RAID_MORALE_FRONT_LOST_PER_SEC = 4;
export const RAID_MORALE_OUTFLANKED_PER_SEC = 2;
export const RAID_MORALE_ANCHOR_RESIST = 0.25;
export const RAID_MORALE_GRACE_TICKS = 10 * TICK_RATE;
export const RAID_CRUSHED_FRACTION = 0.25;
export const ROUT_SPEED_FACTOR = 1.2;
export const RAID_LEAVE_MAX_TICKS = 60 * TICK_RATE;
export const ROUT_TOAST_COOLDOWN_TICKS = 30 * TICK_RATE;
export const ENEMY_OUTFLANKED_SHOW_TICKS = 3 * TICK_RATE;
export const SITE_KIND_WALLED: Partial<Record<PoiSiteKind, boolean>> = {};
export const PLAYER_MORALE_MIN_UNITS = 3;
export const PLAYER_MORALE_WAVER = 40;
export const PLAYER_MORALE_ROUT = 15;
export const PLAYER_MORALE_RALLY = 45;
export const PLAYER_MORALE_SCAN_TILES = 8;
// One death costs this x its role weight / max(3, the regiment's peak size).
export const PLAYER_MORALE_CASUALTY = 35;
export const PLAYER_MORALE_OUTNUMBERED_PER_SEC = 8;
export const PLAYER_MORALE_OUTFLANKED_PER_SEC = 3;
export const PLAYER_MORALE_FRONT_LOST_PER_SEC = 4;
export const PLAYER_MORALE_RECOVER_PER_SEC = 4;
export const PLAYER_MORALE_WINNING_PER_SEC = 2;
// The first seconds of a new engagement cost no morale beyond casualties.
export const PLAYER_MORALE_GRACE_TICKS = 5 * TICK_RATE;
// Contact after this long quiet is a new engagement (grace again).
export const PLAYER_MORALE_NEW_FIGHT_TICKS = 10 * TICK_RATE;
// Drain multipliers (stacking, floored at PLAYER_MORALE_RESIST_FLOOR).
export const PLAYER_MORALE_ANCHOR_TILES = 6;
export const PLAYER_MORALE_ANCHOR_RESIST = 0.6;
export const PLAYER_MORALE_TOWER_TILES = 8;
export const PLAYER_MORALE_TOWER_RESIST = 0.75;
export const PLAYER_MORALE_WALL_TILES = 4;
export const PLAYER_MORALE_WALL_RESIST = 0.85;
export const PLAYER_MORALE_TC_TILES = 12;
export const PLAYER_MORALE_TC_RESIST = 0.6;
export const PLAYER_MORALE_RESIST_FLOOR = 0.3;
// Out of contact within PLAYER_MORALE_TC_TILES of a Town Center: recovery x this.
export const PLAYER_MORALE_TC_RECOVER_MULT = 2;
export const PLAYER_MORALE_WAVERING_DAMAGE = 0.85;
export const PLAYER_ROUT_SPEED_FACTOR = 1.25;
export const PLAYER_ROUT_MIN_TICKS = 6 * TICK_RATE;
export const PLAYER_ROUT_QUIET_TICKS = 4 * TICK_RATE;
export const PLAYER_ROUT_MAX_TICKS = 25 * TICK_RATE;
export const PLAYER_MORALE_TOAST_COOLDOWN_TICKS = 20 * TICK_RATE;
// Q4.12 morale by blow: a blow landing on a formed regiment's flank / rear (battle.ts directionMult) costs its regiment
// this much morale (both sides), scaled by MORALE_HIT_REF_SIZE / max(that, its peak size): ten men feel each blow,
// a company of 150 one fifteenth of it. Frontal blows cost nothing beyond the casualties they cause.
export const MORALE_FLANK_HIT = 1.5;
export const MORALE_REAR_HIT = 3;
export const MORALE_HIT_REF_SIZE = 10;
// Q4.12 the clan's happiness sets the morale its soldiers stand at out of a fight: MORALE_MAX at 100 happiness, down to
// PLAYER_MORALE_BASE_FLOOR x MORALE_MAX at 0 (the army strip's morale is the soldiers' average).
export const PLAYER_MORALE_BASE_FLOOR = 0.6;
// Q4.12 a broken regiment runs away from the enemy: to the nearest Town Center unless that lies past the enemy or
// further than ROUT_TC_MAX_TILES, else ROUT_FLEE_TILES straight away from the enemy's centre.
export const ROUT_TC_MAX_TILES = 40;
export const ROUT_FLEE_TILES = 14;
// Q4.12 formations (a formed regiment's shape, battle.ts formationTakenMult). Shield wall (melee troops only): moves at
// SHIELD_WALL_SPEED_MULT, takes FORMATION_SHIELD_WALL_FRONT_MISSILE of an arrow / bolt from its front arc and
// FORMATION_SHIELD_WALL_FRONT_MELEE of a frontal blow (its flanks and rear are as open as a line's). Loose: wider
// spacing, so arrows find fewer men (FORMATION_LOOSE_MISSILE taken, any side) but blows land on men standing alone
// (FORMATION_LOOSE_MELEE). Line, block and wedge take blows as they come.
export const SHIELD_WALL_SPEED_MULT = 0.6;
export const FORMATION_SHIELD_WALL_FRONT_MISSILE = 0.35;
export const FORMATION_SHIELD_WALL_FRONT_MELEE = 0.85;
export const FORMATION_LOOSE_MISSILE = 0.7;
export const FORMATION_LOOSE_MELEE = 1.2;
// Nothing world-gen places (biome seeds, ponds, POI sites) comes closer than this to the Town Center.
export const SPAWN_CLEAR_RADIUS_TILES = 15;
// Biome blobs (including edge jitter) never reach within this many tiles of the Town Center, so the
// starting area is always Plains. A seed's own min distance from spawn is therefore
// max(SPAWN_CLEAR_RADIUS_TILES, radius + BIOME_EDGE_JITTER_TILES + this).
export const SPAWN_PLAINS_RADIUS_TILES = 6;
// Plains is meant to be the majority biome (the default colony-building terrain), with Hills and
// Swamp as scattered regional pockets. 14-18 made Hills+Swamp cover ~70% of the map instead;
// 10-13 brings Plains back to roughly half, per the executor's own simulation.
export const BIOME_SEED_RADIUS_MIN = 10;
export const BIOME_SEED_RADIUS_MAX = 13;
export const BIOME_SEED_MIN_SPACING = 12;
export const BIOME_EDGE_JITTER_TILES = 3;
export const BIOME_NOISE_CELL_TILES = 4;
export const POND_RADIUS_MIN = 2;
export const POND_RADIUS_MAX = 4;
export const POND_EDGE_JITTER_TILES = 1;
export const POND_NOISE_CELL_TILES = 2;
export const POND_MIN_SPACING = 12;
export const POI_SITE_MIN_SPACING = 10;
// Every tile within this Chebyshev radius of a site's center must be Empty before the site is placed.
export const POI_SITE_FOOTPRINT_RADIUS = 2;
// ...and there must be no Water within this Chebyshev radius.
export const POI_SITE_WATER_CLEARANCE = 3;
// The ruin / encampment pools (RUIN_CENTERPIECES, RUIN_EXTRAS, ENCAMPMENT_EXTRAS, RUIN_GUARDIAN_WEIGHTS,
// ENCAMPMENT_GUARDIAN_WEIGHTS) and their counts are data since Stage B (2026-11-26): server/data/pois/<id>.json,
// loaded by poiTemplates.ts (format and validator in shared/src/poiTemplates.ts).
// Saint Wren's Abbey: exactly one per world, a 9x9 walled complex, north at the top. H is the hall
// (church art) on the north side of the cloister; S the worn stone statue at the centre of the
// garth; X crosses down the east side (the cemetery); L lantern posts flanking the hall doors and the
// processional path from the south gate (the gap in the fence) up to the statue; F boundary fence;
// "." open ground (left Empty). The resident clergy stand on the row below the hall.
export const ABBEY_LAYOUT = [
  "FFFFFFFFF",
  "F.L.H.L.F",
  "F.......F",
  "F......XF",
  "F...S...F",
  "F......XF",
  "F.......F",
  "F..L.L.XF",
  "FFFF.FFFF",
];
export const ABBEY_LAYOUT_TILES: Record<string, TileType> = {
  F: TileType.PropFence,
  H: TileType.AbbeyHall,
  S: TileType.RuinStatue,
  X: TileType.PropCross,
  L: TileType.PropLanternPost,
};
export const ABBEY_FOOTPRINT_RADIUS = Math.floor(ABBEY_LAYOUT.length / 2);
// The footprint plus a one-tile apron that stays clear of resources/trees so the gate is never blocked.
export const ABBEY_GROUNDS_RADIUS = ABBEY_FOOTPRINT_RADIUS + 1;
// Far enough out that the Abbey's permanent ward never reaches the spawn-clear area.
export const ABBEY_MIN_SPAWN_DIST = SPAWN_CLEAR_RADIUS_TILES + WARD_RADIUS_TILES;
// "Never fewer than three" keep the Unbroken Watch; offsets from the Abbey's center (the statue).
export const ABBEY_CLERGY_OFFSETS: TileCoord[] = [
  { x: -1, y: -2 },
  { x: 0, y: -2 },
  { x: 1, y: -2 },
];
export const NEIGHBORS_8: TileCoord[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: 1 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];
// ---- Camp hearths (ROADMAP "Camp hearths, soldier population, settlement spacing", 2026-10-28) ----
// Every non-player settlement / camp whose site kind has `hasHearth` gets a destroyable HEARTH on its
// centre tile (the encampment's PropCampfire today), registered by the site stamper (placePoiSite), so a
// future fort / human-settlement kind only needs the flag. Player soldiers, the player and siege engines
// can attack it; hitting it wakes the site's guardians (they defend it). At 0 HP the camp BREAKS: every
// guardian of the site routs (startRout as a "leave" regiment: they flee to the map edge and despawn there
// or after RAID_LEAVE_MAX_TICKS), the hearth tile burns to rubble and the camp's props burn out, a share of
// the camp's stockpile (HEARTH_LOOT_PER_GUARDIAN x garrison) goes to the colony, and campsDestroyed++.
// Destroyed hearths stay in the save (`destroyed`): never respawned, never re-woken.
export const SITE_KIND_HAS_HEARTH: Partial<Record<PoiSiteKind, { hasHearth: boolean; hp: number }>> = {
  encampment: { hasHearth: true, hp: 150 },
  // Forts phase B: a fort's hearth is its keep (SiteKeep tile); HP by tier from SITE_KEEP_HP_BY_TIER.
  fort: { hasHearth: true, hp: 350 },
};
export const HEARTH_DEFAULT_HP = 150;
// A camp hearth can't be damaged while a living guard of its site stands this close (tiles): defeat the guards first.
export const HEARTH_GUARD_RADIUS_TILES = 10;
// A hero this close (tiles) to an unguarded camp hearth frees its prisoners on the spot.
export const PRISONER_WALKUP_TILES = 2;
export const HEARTH_LOOT_PER_GUARDIAN = { gold: 15, wood: 10, rock: 5, iron: 5 };
// ---- Bandit camp templates (shared/src/camps.ts, server/src/camps.ts, server/data/camps/*.json) ----
// A templated camp's hearth HP by camp tier (tier 1 = the old encampment's 150).
export const CAMP_HEARTH_HP_BY_TIER = [150, 200, 260];
// "g" (any) guard slots: weighted kinds by camp tier (tier 2 = the old ENCAMPMENT_GUARDIAN_WEIGHTS).
export const CAMP_GUARD_WEIGHTS_BY_TIER: { kind: MobKind; weight: number }[][] = [
  [{ kind: "banditClubman", weight: 5 }, { kind: "banditArcher", weight: 3 }],
  [{ kind: "banditClubman", weight: 5 }, { kind: "banditArcher", weight: 3 }, { kind: "banditElite", weight: 1 }],
  [{ kind: "banditClubman", weight: 4 }, { kind: "banditArcher", weight: 3 }, { kind: "banditElite", weight: 2 }],
];
// Each loot chest ("L") adds this to the plunder when the camp's hearth falls.
export const CAMP_CHEST_LOOT = { gold: 25, wood: 10, rock: 0, iron: 5 };
// ---- Q3b.6 raid rewards (raidRewards.ts) ----
// A fallen camp's difficulty, 1..RAID_DIFFICULTY_MAX: a templated camp's tier (an old-style camp 1), a fort 2 + its
// tier, +1 for a garrison of RAID_BIG_GARRISON or more.
export const RAID_DIFFICULTY_MAX = 6;
export const RAID_BIG_GARRISON = 8;
// The leader's chest: RAID_CHEST_GOLD_PER_LEVEL x difficulty gold, x 0.75..1.25 (on top of the camp's stockpile).
export const RAID_CHEST_GOLD_PER_LEVEL = 40;
// Its chance (by difficulty - 1) of a rare piece (RARE_GEAR, tier at most difficulty + 1), and of a lead: a map or
// notes marking a stronger standing camp or a hidden dungeon (cave / ruin / camp entrance) within RAID_LEAD_RANGE_TILES.
export const RAID_CHEST_RARE_CHANCE = [0.03, 0.06, 0.1, 0.15, 0.2, 0.25];
export const RAID_LEAD_CHANCE = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
export const RAID_LEAD_RANGE_TILES = 160;
// Revealed on the map round a lead's place (tiles).
export const RAID_LEAD_REVEAL_TILES = 4;
// Freed captives (people.ts rescuePrisoners) join at once; the clan gets RENOWN_PER_CAPTIVE each and their home town
// RELATION_PER_CAPTIVE each (at most RELATION_CAPTIVES_MAX a group).
export const RELATION_PER_CAPTIVE = 4;
export const RELATION_CAPTIVES_MAX = 20;
// ---- Q3b.6 clan renown (renown.ts): one number per clan, never lost. Gained from freeing captives, clearing camps
// (RENOWN_PER_CAMP_LEVEL x difficulty) and won battles (1 per RENOWN_BATTLE_BODIES bodies gathered, at most
// RENOWN_BATTLE_MAX). Raises the standing towns drift back to (+1 per RENOWN_PER_STANDING, at most RENOWN_STANDING_MAX)
// and the tavern's wanderers (+1 per RENOWN_PER_TAVERN_SEAT, at most RENOWN_TAVERN_SEATS_MAX). Phase 4 clan tiers.
export const RENOWN_PER_CAPTIVE = 3;
export const RENOWN_PER_CAMP_LEVEL = 2;
export const RENOWN_BATTLE_BODIES = 4;
export const RENOWN_BATTLE_MAX = 5;
export const RENOWN_PER_STANDING = 10;
export const RENOWN_STANDING_MAX = 30;
export const RENOWN_PER_TAVERN_SEAT = 30;
export const RENOWN_TAVERN_SEATS_MAX = 3;
// World-gen clamps a template's minStartDist to this fraction of the world's width (small worlds).
export const CAMP_MIN_START_DIST_MAX_FRACTION = 0.35;
// Aggressive-stance soldiers with no enemy in reach go for a standing hearth this close to them.
export const HEARTH_AUTO_TARGET_TILES = 8;
// Forts phase A: what the attackHearth order / commandAttackHearth (generalised "attack structure") can
// hit at a tile: a standing hearth (id = its siteId) or a damageable tile of a hostile NPC site (id =
// STRUCTURE_TARGET_PREFIX + tile index). Colonist.targetHearthId holds either id.
export const STRUCTURE_TARGET_PREFIX = "tile:";
// ---- The Castle Ruin, its Ogre Warlord, and mini-boss packs (ROADMAP Phase 5) ----
// The Castle Ruin: exactly one per world, a 9x9 walled ruin (existing ruin tiles, no new art). Its layout, tiles,
// boss, spawn distances and guardians (CASTLE_RUIN_LAYOUT, CASTLE_RUIN_LAYOUT_TILES, CASTLE_RUIN_FOOTPRINT_RADIUS,
// CASTLE_RUIN_GROUNDS_RADIUS, CASTLE_RUIN_SPAWN_DIST_FRACTIONS, CASTLE_RUIN_GUARDIANS_MIN / MAX,
// CASTLE_RUIN_GUARDIAN_WEIGHTS) are data since Stage B (2026-11-26): server/data/castle-ruins/castle-ruin.json,
// loaded by poiTemplates.ts (format and validator in shared/src/poiTemplates.ts).
// ---- Forts phase B (PLAN-forts-diplomacy-moats.md §2, §8, §10 "B"): stamped NPC forts ----
// The fort / human-site templates (SITE_TEMPLATES) and their legends (SITE_TEMPLATE_TILES, HUMAN_SITE_SYMBOLS) are
// data since Stage B (2026-11-26): server/data/sites/<id>.json, loaded by siteTemplates.ts (format and validator in
// shared/src/siteTemplates.ts).
// Reserved grounds around a fort's template rectangle: cleared at stamping, no player building, no POI.
export const SITE_APRON_TILES = 2;
// World-gen: no forts on maps smaller than this (the 80 / 96-tile test worlds stay as they were); counts are
// round(SITE_FORT_COUNT_AT_512 x (size / 512)^SITE_FORT_COUNT_EXP): 512: 12 + 10, 256: 5 + 4, 160: 2 + 2.
export const SITE_FORT_MIN_WORLD_TILES = 128;
export const SITE_FORT_COUNT_AT_512: Record<SiteTemplateId, number> = { thornwick: 12, grakkar: 10, hearthmoor: 5, ironhold: 3, riverwatch: 2 };
export const SITE_FORT_COUNT_EXP = 1.4;
// Fort centres keep this far apart (Euclidean tiles), this far from every Town Center (the start), and
// their grounds this far off the Abbey / Castle Ruin grounds. Orc stockades try the outer ring first (at
// least SITE_ORC_RING_FRACTION of the map side from the start), then anywhere legal.
export const SITE_FORT_SPACING_TILES = 40;
export const SITE_FORT_START_CLEARANCE_TILES = 50;
export const SITE_FORT_LANDMARK_CLEARANCE_TILES = 4;
export const SITE_ORC_RING_FRACTION = 0.3;
export const SITE_FORT_PLACE_ATTEMPTS = 600;
// Ruins / encampments / mini-boss packs keep this far off any fort's reserved grounds.
export const SITE_POI_CLEARANCE_TILES = 4;
// Keep (= hearth) HP by tier 1-4.
export const SITE_KEEP_HP_BY_TIER = [200, 350, 550, 800];
// Stage 2, sleeping sites: a fort simulates (towers, gates, refills) only while a living player or colonist is
// within this Chebyshev radius of its keep (3 chunks of 32).
export const SITE_AWAKE_RADIUS_TILES = 96;
// Provoke: a player / colonist within this far of the keep, or SITE_AGGRO_EDGE_TILES of its rectangle, wakes
// the whole garrison (as damage does).
export const SITE_AGGRO_TILES = 12;
export const SITE_AGGRO_EDGE_TILES = 3;
// Defender leash (site guardians only, never raid mobs): chase only within this many tiles of home (fort: the
// yard tile below the keep; other sites: the mob's own post), drop a target beyond leash +
// SITE_CHASE_EXTRA_TILES, walk home x SITE_RETURN_SPEED_MULT ignoring targets for SITE_RETURN_IGNORE_TICKS.
// The Castle Ruin (boss track) has no leash.
export const SITE_LEASH_TILES: Partial<Record<PoiSiteKind, number>> = { fort: 16, encampment: 12, ruin: 12, miniBoss: 14 };
export const SITE_CHASE_EXTRA_TILES = 2;
export const SITE_RETURN_SPEED_MULT = 1.2;
export const SITE_RETURN_IGNORE_TICKS = 2 * TICK_RATE;
// Healing at home: within SITE_HEAL_RADIUS_TILES of home with no hostile within SITE_CALM_SCAN_TILES and no
// damage for SITE_HEAL_CALM_TICKS: +SITE_HEAL_PER_SEC of max HP per second. After SITE_RESET_CALM_TICKS calm a
// guardian goes dormant again.
export const SITE_HEAL_RADIUS_TILES = 6;
export const SITE_CALM_SCAN_TILES = 10;
export const SITE_HEAL_CALM_TICKS = 5 * TICK_RATE;
export const SITE_HEAL_PER_SEC = 0.04;
export const SITE_RESET_CALM_TICKS = 20 * TICK_RATE;
// Anti-kite (forts): SITE_KITE_HITS hits on its mobs from attackers beyond the leash ring (decaying 1 per
// SITE_KITE_DECAY_TICKS) start a surge: leash +SITE_SURGE_LEASH_TILES, towers +SITE_SURGE_TOWER_RANGE_TILES
// range, melee defenders stop returning, for SITE_SURGE_TICKS; then SITE_SURGE_COOLDOWN_TICKS.
export const SITE_KITE_HITS = 3;
export const SITE_KITE_DECAY_TICKS = 4 * TICK_RATE;
export const SITE_SURGE_TICKS = 8 * TICK_RATE;
export const SITE_SURGE_COOLDOWN_TICKS = 12 * TICK_RATE;
export const SITE_SURGE_LEASH_TILES = 6;
export const SITE_SURGE_TOWER_RANGE_TILES = 2;
// Garrison refill on waking (not cleared): one guardian per SITE_REFILL_TICKS slept, up to the max.
export const SITE_REFILL_TICKS = 60 * TICK_RATE;
// Clearing (keep razed): this share of the fort's stockpile is plundered on top of the hearth loot.
export const SITE_LOOT_STOCK_SHARE = 0.5;

// ---- Forts phase G: wandering warbands found camps; camps grow and punish neglect (warbands.ts) ----
// At most round(WARBAND_COUNT_AT_512 x (size / 512)^WARBAND_COUNT_EXP) warbands + standing founded camps
// (512: 4, 256: 2, 160: 1; none below SITE_FORT_MIN_WORLD_TILES). At dawn of WARBAND_FIRST_DAY or later, once
// the next spawn day has come, one warband spawns at the map edge (never within WARBAND_CLAN_CLEARANCE_TILES of a
// Town Center); the next one is WARBAND_SPAWN_DAYS (+0..1) days later.
export const WARBAND_COUNT_AT_512 = 4;
export const WARBAND_COUNT_EXP = 1.2;
export const WARBAND_FIRST_DAY = 2;
export const WARBAND_SPAWN_DAYS = 3;
export const WARBAND_CLAN_CLEARANCE_TILES = 60;
// Where it settles: the camp's centre WARBAND_SETTLE_MIN..MAX tiles from the nearest Town Center, at least
// SITE_FORT_SPACING_TILES from every other site's keep, on clearable natural ground (siteFitProblem clearable).
export const WARBAND_SETTLE_MIN_TC_TILES = 70;
export const WARBAND_SETTLE_MAX_TC_TILES = 170;
export const WARBAND_SETTLE_ATTEMPTS = 400;
// Size at spawn: WARBAND_SIZE_BASE + day / WARBAND_SIZE_DAYS_PER_MOB, at most WARBAND_SIZE_MAX.
export const WARBAND_SIZE_BASE = 5;
export const WARBAND_SIZE_DAYS_PER_MOB = 5;
export const WARBAND_SIZE_MAX = 9;
// Walk pace (x the slowest member's speed); the route is findPath segments of WARBAND_SEGMENT_TILES.
export const WARBAND_PACE = 0.6;
export const WARBAND_SEGMENT_TILES = 24;
// Bodies only while a player / colonist is within WARBAND_AWAKE_TILES (Chebyshev); abstract again past
// WARBAND_SLEEP_TILES. "A warband is on the move" once one comes within WARBAND_SIGHT_TILES; it turns to fight
// (dissolves into ordinary hostile mobs) when hit or when a unit comes within WARBAND_ENGAGE_TILES.
export const WARBAND_AWAKE_TILES = 96;
export const WARBAND_SLEEP_TILES = 104;
export const WARBAND_SIGHT_TILES = 20;
export const WARBAND_ENGAGE_TILES = 5;
// Camp growth: a founded camp goes up one tier every CAMP_GROWTH_DAYS (+0..1, dice per site and tier) game
// days, up to its template's maxTier, applied lazily; paused while provoked, stops once cleared / captured.
export const CAMP_GROWTH_DAYS: Record<"bandit" | "orc", number> = { bandit: 4, orc: 5 };
export const CAMP_GARRISON_BY_TIER = [4, 7, 11, 18];
// Raids: a tier CAMP_RAID_MIN_TIER camp raids every 2nd night, tier 4 every night: 3 x tier + day / 4 mobs
// (cap CAMP_RAID_SIZE_CAP) at the nearest Town Center within CAMP_RAID_RANGE_TILES (only that Town Center's clan).
export const CAMP_RAID_MIN_TIER = 3;
export const CAMP_RAID_RANGE_TILES = 140;
export const CAMP_RAID_SIZE_CAP = 24;
// Each tier 3+ camp within CAMP_RAID_BONUS_RANGE_TILES of a clan's Town Center adds CAMP_RAID_BONUS_PER_CAMP
// to that clan's night raid size (cap CAMP_RAID_BONUS_MAX).
export const CAMP_RAID_BONUS_PER_CAMP = 0.1;
export const CAMP_RAID_BONUS_MAX = 0.4;
export const CAMP_RAID_BONUS_RANGE_TILES = 150;
// Settlements within QUEST_CAMP_RANGE_TILES of a tier 3+ camp roll quests x CAMP_QUEST_CHANCE_MULT, camp first.
export const CAMP_QUEST_CHANCE_MULT = 3;
// A razed founded camp's spot may be re-settled after this many game days.
export const CAMP_RESETTLE_COOLDOWN_DAYS = 10;
// ---- Forts phase C: human settlements (PLAN-forts-diplomacy-moats.md §3, §8, §10 "C") ----
// World-gen: round(SETTLEMENT_COUNT_AT_512 x (size / 512)^SITE_FORT_COUNT_EXP) settlements (512: 10, 256: 4,
// 160: 2; none < SITE_FORT_MIN_WORLD_TILES), split floor(n / 4) Riverwatch, round(n x 0.3) Ironhold, the rest
// Hearthmoor. Centres >= SETTLEMENT_SPACING_TILES apart, >= SETTLEMENT_START_CLEARANCE_TILES from every Town
// Center, >= SITE_FORT_SPACING_TILES from any fort; the first half of the attempts stay within
// SETTLEMENT_INNER_RING_FRACTION of the map side of a Town Center.
export const SETTLEMENT_COUNT_AT_512 = 10;
export const SETTLEMENT_SPACING_TILES = 80;
export const SETTLEMENT_START_CLEARANCE_TILES = 50;
export const SETTLEMENT_INNER_RING_FRACTION = 0.35;
export const SETTLEMENT_PLACE_ATTEMPTS = 1500;
// Attacked (any colony damage to its units / buildings): hostile for this long (2 game days), then calm.
export const SETTLEMENT_HOSTILE_TICKS = 2 * (DAY_TICKS + NIGHT_TICKS);
// Relations hook (phase D builds the rest): Clan.relations[site number], -100..100, default neutral.
export const RELATION_NEUTRAL = 0;
export const RELATION_MIN = -100;
export const RELATION_MAX = 100;
// First attack of a hostile spell (per clan), razing the keep, capturing it (every OTHER settlement).
export const RELATION_ATTACK_PENALTY = 15;
export const RELATION_RAZE_PENALTY = 40;
export const RELATION_CONQUEROR_PENALTY = 25;
// ---- Forts phase D: relations and direct trade (PLAN-forts-diplomacy-moats.md §4, §5; diplomacy.ts) ----
// Tiers by relation value (lower bound inclusive): Hostile <= -50 < Wary <= -10 < Neutral < 25 <= Friendly
// < 60 <= Allied; reaching RELATION_MAX flags the clan as the settlement's would-be liege ("Vassal-ready",
// phase F builds the mechanics), kept while >= RELATION_VASSAL_KEEP (hysteresis).
export const RELATION_WARY_MIN = -49;
export const RELATION_NEUTRAL_MIN = -9;
export const RELATION_FRIENDLY_MIN = 25;
export const RELATION_ALLIED_MIN = 60;
export const RELATION_VASSAL_KEEP = 70;
// Gains (per clan per settlement). Trade: +1 per TRADE_GOLD_PER_RELATION gold traded (both ways), capped
// RELATION_TRADE_DAILY_CAP per game day; defence: +1 per hostile mob (raid / bandit / orc) the clan kills
// within RELATION_DEFEND_RANGE_TILES of its walls, cap RELATION_DEFEND_DAILY_CAP. Both diminish as the day's
// cap fills (x max(RELATION_DIMINISH_FLOOR, 1 - gainedToday / cap)) and need relation > Hostile and the
// settlement not currently up in arms against that clan. Clearing a bandit / orc camp or fort: +15 to every
// settlement within RELATION_CAMP_NEAR_TILES, +5 within RELATION_CAMP_FAR_TILES (uncapped, also from Hostile:
// the way back). Drift: no gain for RELATION_IDLE_DAYS -> 1 point a dawn toward neutral.
export const TRADE_GOLD_PER_RELATION = 20;
export const RELATION_TRADE_DAILY_CAP = 6;
export const RELATION_DEFEND_RANGE_TILES = 20;
export const RELATION_DEFEND_DAILY_CAP = 8;
export const RELATION_DIMINISH_FLOOR = 0.2;
export const RELATION_CAMP_NEAR_TILES = 60;
export const RELATION_CAMP_FAR_TILES = 120;
export const RELATION_CAMP_NEAR_BONUS = 15;
export const RELATION_CAMP_FAR_BONUS = 5;
export const RELATION_IDLE_DAYS = 3;
export const RELATION_DRIFT_PER_DAY = 1;
// Direct trade: base price (gold per unit). Colony buys at base x TRADE_BUY_MARKUP x discount x (1 +
// TRADE_DAY_STEP x boughtToday); sells at base x TRADE_SELL_FACTOR x (2 - discount) x (1 - TRADE_DAY_STEP x
// soldToday) (floor TRADE_SELL_FLOOR x base); discount by tier below. Buy > sell at every tier.
// Phase I: iron 3 -> 1.8. Sell price tops out at base x 0.6 x 1.35 (vassal), and the Trading Post sells iron at
// 1.6 a unit (GOLD_SHOP_PRICES), so at 3 iron bought there could be resold at a profit at every tier.
export const TRADE_BASE_PRICE: Record<"wood" | "rock" | "iron" | "grain" | "meat" | "fruit" | "wool" | "clothes" | "tools", number> = {
  wood: 1, rock: 1.5, iron: 1.8, grain: 2, meat: 3, fruit: 3, wool: 2, clothes: 6, tools: 8,
};
export const TRADE_BUY_MARKUP = 1.4;
export const TRADE_SELL_FACTOR = 0.6;
export const TRADE_TIER_DISCOUNT = { neutral: 1, friendly: 0.85, allied: 0.7, vassal: 0.65 } as const;
// Per good per direction per clan per settlement per game day; one order 1..TRADE_MAX_QTY units.
export const TRADE_DAILY_CAP_PER_GOOD = 40;
export const TRADE_MAX_QTY = 50;
// The player (or one of the clan's colonists) must stand within this many tiles of the settlement's walls.
export const TRADE_RANGE_TILES = 6;
// A settlement holds at most this much of a good (what it accepts when you sell); gold is its purse.
export const SETTLEMENT_STOCK_CAP = 200;
export const SETTLEMENT_GOLD_CAP = 600;
// Daily production at dawn (capped); goods a settlement does not produce are used up by
// SETTLEMENT_CONSUME_FRACTION a dawn (so it buys them again).
export const SETTLEMENT_PRODUCTION: Partial<Record<SiteTemplateId, Partial<Record<ResourceKey, number>>>> = {
  // Phase I: gold 10 / 10 / 25 -> 20 / 20 / 35 (the purse pays for sales, wagons and quests; 10 a day starved trade).
  // Q3.11: food x TOWN_FOOD_SCALE (below).
  hearthmoor: { grain: Math.round(20 * DAY_LENGTH_SCALE), fruit: Math.round(8 * DAY_LENGTH_SCALE), meat: Math.round(6 * DAY_LENGTH_SCALE), wool: 4, gold: 20 },
  // Q3.11: a mining town grows a little food, enough for its own 6 guards (6 x FOOD_PER_COLONIST_PER_DAY); more by trade.
  ironhold: { iron: 8, rock: 15, tools: 1, gold: 20, grain: Math.ceil(4 * DAY_LENGTH_SCALE), meat: Math.ceil(2 * DAY_LENGTH_SCALE) },
  riverwatch: { grain: Math.round(10 * DAY_LENGTH_SCALE), wood: 15, iron: 3, fruit: Math.round(4 * DAY_LENGTH_SCALE), meat: Math.round(3 * DAY_LENGTH_SCALE), wool: 3, clothes: 2, gold: 35 },
};
export const SETTLEMENT_CONSUME_FRACTION = 0.1;
// Q3.11 one food scale for everyone: food (grain, fruit, meat) in NPC towns and camps is counted in the colony's
// units, FOOD_PER_COLONIST_PER_DAY (= DAY_LENGTH_SCALE) a person-day, so their soldiers eat the player's ration
// (armyUpkeep.ts). Their food output (above), opening stores (site templates' stock), store caps, daily trade caps
// and caravan loads are x TOWN_FOOD_SCALE the older per-dawn numbers; other goods, gold and prices per unit as before.
export const TOWN_FOOD_SCALE = DAY_LENGTH_SCALE;
export const townGoodScale = (good: string) => (good === "grain" || good === "fruit" || good === "meat" ? TOWN_FOOD_SCALE : 1);
export const settlementStockCap = (good: string) => Math.round(SETTLEMENT_STOCK_CAP * townGoodScale(good));
export const tradeDailyCap = (good: string) => Math.round(TRADE_DAILY_CAP_PER_GOOD * townGoodScale(good));
// A site template's opening stores, food scaled.
export function scaledSiteStock<T extends Partial<Record<string, number>>>(stock: T): T {
  const out: Partial<Record<string, number>> = {};
  for (const [k, v] of Object.entries(stock)) out[k] = typeof v === "number" ? Math.round(v * townGoodScale(k)) : v;
  return out as T;
}
// ---- Forts phase D2: settlement help quests (quests.ts) ----
// Every QUEST_SCAN_TICKS each standing, sighted settlement may post (chance QUEST_POST_CHANCE) one quest to
// each clan that is not Hostile to it and that it is not up in arms against: at most QUEST_MAX_PER_SITE open
// per settlement per clan, and none sooner than QUEST_COOLDOWN_TICKS after its last one to that clan.
export const QUEST_SCAN_TICKS = TICK_RATE * 30;
export const QUEST_POST_CHANCE = 0.2;
export const QUEST_MAX_PER_SITE = 2;
export const QUEST_COOLDOWN_TICKS = DAY_TICKS + NIGHT_TICKS;
// Expiry (defend quests expire at the next dawn instead).
export const QUEST_EXPIRE_TICKS = 3 * (DAY_TICKS + NIGHT_TICKS);
// clearCamp: a standing bandit / orc camp or fort keep within this many tiles of the settlement's keep.
export const QUEST_CAMP_RANGE_TILES = 60;
// defend (only at night): at least QUEST_DEFEND_MIN_MOBS hostile mobs (no site) within QUEST_DEFEND_RANGE_TILES
// of its walls; the clan must kill need = min(those, QUEST_DEFEND_MAX_NEED) of them within that range.
export const QUEST_DEFEND_RANGE_TILES = 30;
export const QUEST_DEFEND_MIN_MOBS = 3;
export const QUEST_DEFEND_MAX_NEED = 6;
// deliver: a good the settlement does not make and has under QUEST_DELIVER_SHORT of; qty by template.
export const QUEST_DELIVER_SHORT = 20;
export const QUEST_DELIVER_QTY: Partial<Record<SiteTemplateId, number>> = { hearthmoor: 20, ironhold: 20, riverwatch: 30 };
// Gold: clearCamp 60 + 6 per garrison guardian, defend 20 per kill needed, deliver 2x the goods' base price;
// times the tier factor. Relation: gain on completion (capped by RELATION_QUEST_DAILY_CAP, diminishing like
// trade), loss on failure / abandon / ignoring it (expired unaccepted).
export const QUEST_DEFEND_REWARD_PER_KILL = 20;
export const QUEST_CLEAR_CAMP_REWARD_BASE = 60;
export const QUEST_CLEAR_CAMP_REWARD_PER_GUARDIAN = 6;
export const QUEST_DELIVER_REWARD_PRICE_MULT = 2;
// What the Gold Shop sells (GOLD_SHOP_PRICES) pays at most this share of its price there, at any tier: else buying it there
// to hand in is free gold (2026-12-30; tools paid 16 and up against 10, cloth 12 against 8, wood 2 against 1).
export const QUEST_DELIVER_SHOP_SHARE = 0.9;
// deliver qty for a template not in QUEST_DELIVER_QTY.
export const QUEST_DELIVER_DEFAULT_QTY = 20;
export const QUEST_TIER_REWARD = { wary: 0.8, neutral: 1, friendly: 1.15, allied: 1.3, vassal: 1.4, hostile: 0 } as const;
export const QUEST_RELATION_GAIN = { defend: 8, clearCamp: 10, deliver: 6 } as const;
export const RELATION_QUEST_DAILY_CAP = 12;
export const QUEST_FAIL_PENALTY = 8;
export const QUEST_ABANDON_PENALTY = 5;
export const QUEST_IGNORE_PENALTY = 3;
// ---- Forts phase E: trader wagons (wagons.ts; PLAN-forts-diplomacy-moats.md §5 "Trader wagons") ----
// Trading Post (TileType.GoldShop) upgrade costs to Lv2 / Lv3.
export const TRADING_POST_UPGRADE_COSTS: Cost[] = [
  { wood: 60, rock: 40, gold: 30 },
  { wood: 100, rock: 80, iron: 20, gold: 60 },
];
// Per Trading Post level: wagon HP, cargo (gold value of goods loaded per trip), its escort roster (soldiers
// housed by the post: no civilian population), speed (x COLONIST_SPEED), profit factor and the replacement cost.
export const WAGON_LEVELS: { hp: number; cargo: number; escort: ColonistKind[]; speed: number; profit: number; rebuild: Cost }[] = [
  { hp: 120, cargo: 80, escort: ["militia", "militia", "spearman"], speed: 0.8, profit: 1, rebuild: { wood: 20 } },
  { hp: 220, cargo: 180, escort: ["spearman", "spearman", "spearman", "spearman"], speed: 0.9, profit: 1.1, rebuild: { wood: 40, iron: 10 } },
  { hp: 400, cargo: 350, escort: ["pikeman", "pikeman", "pikeman", "pikeman", "cavalry"], speed: 0.9, profit: 1.2, rebuild: { wood: 60, iron: 30, gold: 20 } },
];
// At most this many wagons per clan (one per post).
export const WAGON_CLAN_CAP = 3;
// Destinations: human settlements at Friendly+ within WAGON_MAX_TRIP_TILES (straight line), and the clan's
// other Town Centers (internal trade: WAGON_INTERNAL_VALUE of the goods' base value, no relation).
export const WAGON_MAX_TRIP_TILES = 160;
export const WAGON_INTERNAL_VALUE = 0.5;
// Unloading at the destination (ticks); the wagon and its escorts wait there.
export const WAGON_UNLOAD_TICKS = 20 * TICK_RATE;
// Goods kept back at home (never loaded below this many units of a good).
export const WAGON_EXPORT_RESERVE = 20;
// Caravans leave this many days of meals in the stores.
export const WAGON_FOOD_DAYS = 5;
// Relation: a completed delivery adds WAGON_DELIVERY_RELATION + the trade value gain (one gainRelation "trade"
// call, so the daily trade cap applies); goods that never arrive cost WAGON_LOSS_RELATION.
export const WAGON_DELIVERY_RELATION = 2;
export const WAGON_LOSS_RELATION = 3;
// Mobs: a wagon draws aggro from this many tiles further than a soldier (bandits prefer it, see pickMobTarget).
export const WAGON_AGGRO_BONUS_TILES = 4;
// Danger score along a route (sampled every 2nd tile): hazard radius (tiles) and weight per sampled tile in it.
// Bands: score <= WAGON_DANGER_RISKY safe, <= WAGON_DANGER_DEADLY risky, else deadly. A route's cost is
// length + WAGON_DANGER_COST x score (direct path vs one detour around the hazards).
export const WAGON_HAZARD_SITE = { radius: 20, weight: 8 };
export const WAGON_HAZARD_CAMP = { radius: 12, weight: 8 };
export const WAGON_HAZARD_RAID = { radius: 15, weight: 3 };
export const WAGON_HAZARD_BOSS = { radius: 12, weight: 10 };
export const WAGON_RAID_MEMORY_DAYS = 3;
export const WAGON_DANGER_RISKY = 10;
export const WAGON_DANGER_DEADLY = 60;
export const WAGON_DANGER_COST = 4;
// A "under attack" toast at most once per this many ticks per wagon.
export const WAGON_ALERT_TICKS = 20 * TICK_RATE;
// ---- Forts phase F: vassals, call to arms and tribute (vassals.ts; PLAN-forts-diplomacy-moats.md §6) ----
// Power (vassals.ts clanPower / sitePower): every living soldier's hp x damage per hit (clan: its commandable
// fighters, levies and wagon escorts excluded; settlement: its garrison mobs) + POWER_PER_TOWER_LEVEL per tower
// level + POWER_PER_WALL per wall / gate tile (the clan's own tiles; the settlement's inside its rectangle).
export const POWER_PER_TOWER_LEVEL = 300;
export const POWER_PER_WALL = 4;
// Clan power is a map scan: cached this long per clan.
export const POWER_CACHE_TICKS = 2 * TICK_RATE;
// Call to arms: LEVY_SHARE of the living garrison guards (at least LEVY_MIN, if it has them) leave as the
// clan's units for LEVY_DURATION_TICKS (1 game day), never beyond LEVY_MAX_TILES of the keep, then march home
// (back in the garrison within LEVY_RETURN_TIMEOUT_TICKS at the latest); next call LEVY_COOLDOWN_TICKS after
// the call. Each levy killed costs LEVY_DEATH_RELATION, losing them all LEVY_WIPE_RELATION more.
export const LEVY_SHARE = 0.5;
export const LEVY_MIN = 2;
export const LEVY_DURATION_TICKS = DAY_TICKS + NIGHT_TICKS;
export const LEVY_COOLDOWN_TICKS = 3 * (DAY_TICKS + NIGHT_TICKS);
export const LEVY_MAX_TILES = 60;
export const LEVY_RETURN_TIMEOUT_TICKS = Math.round((DAY_TICKS + NIGHT_TICKS) / 4);
export const LEVY_DEATH_RELATION = 1;
export const LEVY_WIPE_RELATION = 5;
export const LEVY_KIND: Partial<Record<MobKind, ColonistKind>> = { townGuard: "spearman", townArcher: "archer", townKnight: "knight" };
// Tribute: allowed while clan power >= TAX_POWER_MIN x the vassal's; every TAX_INTERVAL_DAYS at dawn it takes
// share = min(TAX_SHARE_MAX, TAX_SHARE_BASE x clan / vassal power) of each good in its stock and of its purse
// (gold). Relation cost TAX_RELATION_COST x sqrt(share / TAX_SHARE_MAX) (3 at the base share, 6 at the max:
// heavier tax costs more, with diminishing extra cost). A vassal stronger than its liege (power ratio < 1 at
// a dawn) breaks free, as does relation < RELATION_VASSAL_KEEP.
export const TAX_POWER_MIN = 1.2;
export const TAX_INTERVAL_DAYS = 2;
export const TAX_SHARE_BASE = 0.1;
export const TAX_SHARE_MAX = 0.4;
export const TAX_RELATION_COST = 6;
// The liege hitting its own vassal: no hostile spell, but RELATION_ATTACK_PENALTY at most this often.
export const VASSAL_HIT_COOLDOWN_TICKS = 10 * TICK_RATE;
// Cosmetic workers: pause at each end of the walk (ticks, random up to x2), walk speed factor.
export const SETTLEMENT_WORKER_PAUSE_TICKS = 6 * TICK_RATE;
export const SETTLEMENT_WORKER_SPEED_MULT = 0.7;
export const WARLORD_HP_MULT = 4.5;
export const WARLORD_DAMAGE_MULT = 2;
// On top of the usual goldForKill.
export const WARLORD_REWARD: Partial<Record<ResourceKey, number>> = { gold: 250, wood: 150, rock: 150, iron: 100 };
export const MINI_BOSS_KINDS: MobKind[] = ["wolf", "orc", "skeleton", "giantSpider", "armoredOrc", "troll"];
export const ELITE_HP_MULT = 2.5;
export const ELITE_DAMAGE_MULT = 1.5;
export const ELITE_REWARD: Partial<Record<ResourceKey, number>> = { gold: 60, wood: 40, iron: 30 };
export const GOAL_WORKER_KINDS = new Set<ColonistKind>([
  "lumberjack", "farmer", "ironMiner", "rockMiner", "farmhand", "artisan", "hunter", "forager",
]);
export const EXPLORED_FLUSH_TICKS = 5; // 4 Hz at TICK_RATE 20
// Player-built structures that see (walls don't), plus the Town Center. Natural terrain, POI
// props and the Abbey never do.
export const VISION_BUILDING_TILES = new Set<TileType>([
  TileType.TownCenter,
  TileType.House, TileType.BigHouse, TileType.HouseLevel2, TileType.BarnPost, TileType.LumberjackPost,
  TileType.FarmPlot, TileType.KnightPost, TileType.CastleLevel2, TileType.CastleLevel3, TileType.ArcherPost,
  TileType.Tower, TileType.IronMinePost, TileType.RockMinePost, TileType.ChurchPost, TileType.Pasture, TileType.PigPasture,
  TileType.Orchard, TileType.WoolFarm, TileType.CottonFarm, TileType.TailorShop, TileType.Blacksmith,
  TileType.LuxuryWorkshop, TileType.Market, TileType.GoldShop, TileType.Brewery, TileType.Tavern, TileType.CharcoalBurner, TileType.Bloomery, TileType.Mill, TileType.Bakery, TileType.ClayPit, TileType.Kiln, TileType.CoalMine, TileType.CopperMine, TileType.TinMine, TileType.SaltWorks, TileType.Smokehouse, TileType.Dairy, TileType.Cellar, TileType.Foundry, TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.LimeQuarry, TileType.GoldMine, TileType.LeadMine, TileType.Glassworks, TileType.Mint,
  TileType.ChickenCoop, TileType.LivestockBarn, TileType.PigSty, TileType.SheepPen,
  TileType.MilitiaPost, TileType.MilitiaCamp2, TileType.MilitiaCamp3, TileType.WardStone,
  TileType.HunterHut, TileType.ForagerHut, TileType.BuildersGuild, TileType.Stables, TileType.SiegeWorkshop, TileType.Keep,
  TileType.CityWatch, TileType.Prison, TileType.Dock, TileType.Shipyard,
]);
export const PLAYER_COLORS = [0xe74c3c, 0x3498db, 0x2ecc71, 0xf1c40f, 0x9b59b6];

// COLONY_TEST_HOOKS=1 enables the "testHook" client message for scripted tests (server/*.mjs):
// time travel, raid-state dumps, direct mob damage and tick timing. Off by default: never needed
// by (or reachable from) the real client.
export const TEST_HOOKS = process.env.COLONY_TEST_HOOKS === "1";
export const TICK_DURATION_SAMPLES = 400;
// PORT lets a scripted test run a private server without touching the shared :8080 world.
export const PORT = Number.parseInt(process.env.PORT ?? "", 10) || 8080;
// ---- Save files ----
// One JSON file per slot under server/saves/ (or COLONY_SAVE_DIR). snapshotWorld captures every piece
// of module state that defines the world; applyWorld writes it back IN PLACE (the const Maps/Sets/
// arrays/typed arrays are cleared and refilled, so nothing that holds a reference to them goes stale).
// Not saved: player sessions (connected players respawn at a Town Center, as after a restart),
// pendingEffects / pendingExplored / visionTile (per-tick transients) and client-only blood.
export const SAVE_VERSION = 10; // 2: Q1.1 family names (saveMigrations.ts step 1); 3: Q3.0b owners (step 2); 4: Q3.14 roles (step 3); 5: Q3.4 logistics (step 4); 6: Q3b.2 spoils (step 5); 7: Q3b.3 band loot (step 6); 8: Q3b.4 repair kits (step 7); 9: Q3b.5 loot tables and rare pieces (step 8); 10: Q3b.6 captives and renown (step 9)
// Slot labels: saveSlotLabel (shared/src/protocol.ts); numbered autosaves: server/src/autosaves.ts.
export const SAVE_DIR = process.env.COLONY_SAVE_DIR
  ? path.resolve(process.env.COLONY_SAVE_DIR)
  : fileURLToPath(new URL("../saves/", import.meta.url));
// A scripted test server (test hooks on) must never clobber the real world's autosave, so with test
// hooks it only autosaves into a COLONY_SAVE_DIR of its own.
export const AUTOSAVE_ENABLED = !TEST_HOOKS || !!process.env.COLONY_SAVE_DIR;
// Autosave also runs on a real-time timer (a save at every dawn alone would stretch from 375 s to 562 s apart
// when the day got longer on 2026-11-27, widening the window a crash can lose).
export const AUTOSAVE_INTERVAL_TICKS = TICK_RATE * 375;
export const REACH = TILE_SIZE * 2.5;
// Layered mines (2026-11-19): the old Coal / Copper / Tin / Lime / Gold / Lead mines are no longer placeable (inert
// legacy tiles; the Mine digs every ore by level).
export const PLACEABLE_TILES = [
  TileType.CityWatch, TileType.Prison,
  ...FORT_BUILDABLE, ...FORT_GATES,
  TileType.Wall,
  TileType.StoneWall,
  TileType.House,
  TileType.BarnPost,
  TileType.LumberjackPost,
  TileType.FarmPlot,
  TileType.KnightPost,
  TileType.ArcherPost,
  TileType.Tower,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.ChurchPost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Market,
  TileType.GoldShop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.SaltWorks,
  // The Foundry is retired (2026-11-19: the Bloomery smelts every metal): no longer placeable; old ones stand inert.
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard, TileType.RiverLock,
  TileType.Glassworks,
  TileType.Mint,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.Cellar,
  TileType.ChickenCoop,
  TileType.LivestockBarn,
  TileType.PigSty,
  TileType.SheepPen,
  TileType.Tavern,
  TileType.MilitiaPost,
  TileType.WardStone,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
  TileType.TownCenter,
  TileType.Road,
  TileType.CobbleRoad,
  TileType.Gate,
  TileType.Stables,
  TileType.SiegeWorkshop,
  TileType.Keep,
  TileType.Moat,
  TileType.Drawbridge,
  // Q3.0g: wooden and stone bridges, bank to bank (construction.ts, shared bridgePieces.ts bridgeSpanFrom).
  TileType.RiverBridge,
  TileType.StoneBridge,
  // Gap closure G8: yard fences (animal-house blueprints). Animal paddocks: fences and fence gates are build tools.
  TileType.PropFence,
  TileType.FenceGate,
  // Modular building phase 1: doors, windows, floors, beds (walls are above).
  ...NEW_STRUCTURE_TILES,
];
export const BREAKABLE_TILES = [
  TileType.CityWatch, TileType.Prison,
  ...FORT_BUILDABLE, ...FORT_GATES,
  // Forts phase A: a fallen NPC wall's rubble can be cleared.
  TileType.Rubble,
  // Forts phase B: a fort's tents (soldiers can burn them down).
  TileType.Tent,
  TileType.Wall,
  TileType.StoneWall,
  TileType.House,
  TileType.BigHouse,
  TileType.HouseLevel2,
  TileType.BarnPost,
  TileType.LumberjackPost,
  TileType.FarmPlot,
  TileType.KnightPost,
  TileType.CastleLevel2,
  TileType.CastleLevel3,
  TileType.ArcherPost,
  TileType.Tower,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.ChurchPost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Market,
  TileType.GoldShop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.CoalMine,
  TileType.CopperMine,
  TileType.TinMine,
  TileType.SaltWorks,
  TileType.Foundry,
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard, TileType.RiverLock,
  TileType.Glassworks,
  TileType.Mint,
  TileType.LimeQuarry,
  TileType.GoldMine,
  TileType.LeadMine,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.Cellar,
  TileType.ChickenCoop,
  TileType.LivestockBarn,
  TileType.PigSty,
  TileType.SheepPen,
  TileType.Tavern,
  TileType.MilitiaPost,
  TileType.MilitiaCamp2,
  TileType.MilitiaCamp3,
  TileType.WardStone,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
  TileType.Stables,
  TileType.SiegeWorkshop,
  TileType.Keep,
  // Demolishing a site frees its builders; the materials are lost (no refund).
  TileType.ConstructionSite,
  // Demolished roads revert to bare ground.
  TileType.Road,
  TileType.CobbleRoad,
  // Wild forage can be cleared like any other obstacle (it simply stops being food).
  ...FORAGE_TILES,
  TileType.Gate,
  // Phase H: filling a moat (-> Empty); a drawbridge comes down to its Moat.
  TileType.Moat,
  TileType.Drawbridge,
  // Animal paddocks: fences / fence gates are demolished by hand and broken by mobs (PADDOCK_FENCE_HP / _GATE_HP).
  TileType.PropFence,
  TileType.FenceGate,
  ...NEW_STRUCTURE_TILES,
];
export const POPULATION_GATED_TILES = [
  TileType.LumberjackPost,
  TileType.BarnPost,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.ChurchPost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.CoalMine,
  TileType.CopperMine,
  TileType.TinMine,
  TileType.SaltWorks,
  TileType.Foundry,
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard,
  TileType.Glassworks,
  TileType.Mint,
  TileType.LimeQuarry,
  TileType.GoldMine,
  TileType.LeadMine,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.Tavern,
  TileType.WardStone,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
];
export const CRAFT_BUILDING_TILES = [TileType.TailorShop, TileType.Blacksmith, TileType.LuxuryWorkshop, TileType.Brewery];
export const IN_PLACE_UPGRADE_TILES: TileType[] = [
  TileType.LumberjackPost,
  TileType.BarnPost,
  TileType.ChurchPost,
  TileType.Pasture,
  TileType.PigPasture,
  TileType.Orchard,
  TileType.WoolFarm,
  TileType.CottonFarm,
  TileType.TailorShop,
  TileType.Blacksmith,
  TileType.LuxuryWorkshop,
  TileType.Brewery,
  TileType.CharcoalBurner,
  TileType.Bloomery,
  TileType.Mill,
  TileType.Bakery,
  TileType.ClayPit,
  TileType.Kiln,
  TileType.CoalMine,
  TileType.CopperMine,
  TileType.TinMine,
  TileType.SaltWorks,
  TileType.Foundry,
  TileType.CarpentersShop, TileType.MasonsYard, TileType.StampMill, TileType.Dock, TileType.Shipyard,
  TileType.Glassworks,
  TileType.Mint,
  TileType.LimeQuarry,
  TileType.GoldMine,
  TileType.LeadMine,
  TileType.Smokehouse,
  TileType.Dairy,
  TileType.Cellar,
  TileType.ChickenCoop,
  TileType.LivestockBarn,
  TileType.PigSty,
  TileType.SheepPen,
  TileType.Tavern,
  TileType.IronMinePost,
  TileType.RockMinePost,
  TileType.HunterHut,
  TileType.ForagerHut,
  TileType.BuildersGuild,
  TileType.Tower,
  TileType.Keep,
  // Forts phase E: Trading Post levels 2-3 (bigger wagon, stronger escort).
  TileType.GoldShop,
];
export const BUILDERS_GUILD_WOOD_COST = BUILD_COSTS[TileType.BuildersGuild].wood;
export const TOWN_CENTER_COST: Cost = { ...BUILD_COSTS[TileType.TownCenter] };
// Upgrading a Town Center to level 2 / level 3.
export const TOWN_CENTER_UPGRADE_COSTS: Cost[] = [
  { wood: 80, rock: 60, iron: 40 },
  { wood: 120, rock: 100, iron: 80, tools: 10 },
];
// The Keep: build (level 1), then upgrade to level 2 / level 3.
export const KEEP_COSTS: Cost[] = [
  { ...BUILD_COSTS[TileType.Keep] },
  { wood: 45, rock: 130, iron: 40 },
  { wood: 60, rock: 180, iron: 70, tools: 10 },
];
// A new Town Center must stand at least this far (tiles) from every other one (built or queued).
// Doubled 12 -> 24 on 2026-10-28 so settlements spread out (a 160 map still fits several).
export const TOWN_CENTER_MIN_SPACING_TILES = 24;
export const TOWN_CENTER_POI_CLEARANCE_TILES = 6;
export const POI_TILES = new Set<TileType>([
  TileType.RuinWall1, TileType.RuinWall2, TileType.RuinArch, TileType.RuinStatue, TileType.RuinRubble,
  TileType.PropCampfire, TileType.PropCart, TileType.PropBarrel, TileType.PropCrate, TileType.PropFence,
  TileType.AbbeyHall, TileType.PropCross, TileType.PropLanternPost,
  TileType.Tent, TileType.SiteKeep, TileType.RuinedKeep,
]);
// Base build time (seconds) per level; an upgrade to level n takes n times as long. Split between up
// to BUILDER_MAX_PER_SITE builders and scaled by builderRate (happiness, Town Center, Guild).
export const BUILD_SECONDS_WALL = 4;
// Modular building phase 1: floors are quick, doors / windows / beds take a little longer than a wall.
export const BUILD_SECONDS_FLOOR = 2;
export const BUILD_SECONDS_DOOR = 6;
export const BUILD_SECONDS_WINDOW = 5;
export const BUILD_SECONDS_BED = 5;
// Modular building phase 2: furniture.
export const BUILD_SECONDS_FURNITURE = 4;
// Roads: cheap ground tiles, built by builders like everything else (one tile per placement).
export const ROAD_ROCK_COST = BUILD_COSTS[TileType.Road].rock;
export const COBBLE_ROAD_ROCK_COST = BUILD_COSTS[TileType.CobbleRoad].rock;
export const BUILD_SECONDS_ROAD = 4;
export const BUILD_SECONDS_COBBLE_ROAD = 6;
export const BUILD_SECONDS_HOUSE = 10;
export const BUILD_SECONDS_DEFAULT = 12;
export const BUILD_SECONDS_BIG = 20;
export const BUILD_SECONDS_TOWN_CENTER = 40;
export const BIG_BUILD_TILES = new Set<TileType>([
  TileType.KnightPost, TileType.ChurchPost, TileType.Tavern, TileType.TailorShop, TileType.Blacksmith,
  TileType.LuxuryWorkshop, TileType.Brewery, TileType.Market, TileType.GoldShop, TileType.WardStone, TileType.Bloomery,
  TileType.Stables, TileType.SiegeWorkshop, TileType.Keep,
]);
// ---- Towers (ROADMAP §8 item 6; separate from the Archery Range) ----
// A free-standing 1x1 building with no workers and no population slot. Every tick each Tower counts down
// its cooldown; off cooldown it shoots the nearest hostile mob within range (a ranged AttackEffect, the
// arrow VFX the archers used). Upgraded in place to level 3 (place a Tower on a Tower, or the info
// panel's Upgrade): faster, harder and slightly longer shots. Max HP is the big-building class
// (BUILDING_HP_BIG x BUILDING_HP_LEVEL_MULT). Damage is flat: no army / Town Center multipliers.
export const TOWER_STATS = [
  { damage: 8, cooldownSeconds: 1.5, rangeTiles: 7 },
  { damage: 12, cooldownSeconds: 1.1, rangeTiles: 7.5 },
  { damage: 18, cooldownSeconds: 0.8, rangeTiles: 8 },
];
// Cost to build (level 1), then to upgrade to level 2 / level 3.
export const TOWER_COSTS: Cost[] = [
  { ...BUILD_COSTS[TileType.Tower] },
  { wood: 30, rock: 30 },
  { wood: 45, rock: 50 },
];
export const HERO_INVENTORY_CAP = 40;
// Total XP at which level 1..10 starts (index = level - 1).
export const HERO_LEVEL_XP = [0, 40, 100, 180, 280, 400, 550, 730, 940, 1200];
export const HERO_MAX_LEVEL = HERO_LEVEL_XP.length;
// Per level above 1: +4% damage dealt (multiplicative on the gear's), +6% of the base max HP (the player's
// base is 100, so +6 HP; a hero's base is its class HP).
export const HERO_LEVEL_DAMAGE_PCT = 4;
export const HERO_LEVEL_MAX_HP = 6;
// XP for a kill (killing blow by that player): 10 per mob, x3 Hunger-marked, 60 a mini-boss elite, 250 the Warlord.
export const HERO_XP_PER_KILL = 10;
export const HERO_XP_MARKED_MULT = 3;
export const HERO_XP_BOSS: Record<BossTier, number> = { warlord: 250, elite: 60 };
// Floors so stacked gear can't zero damage taken or freeze movement.
export const HERO_MIN_DAMAGE_TAKEN_MULT = 0.25;
export const HERO_MIN_SPEED_MULT = 0.5;
// Relic drop chances: a destroyed camp hearth; an armoured kind (EQUIP_ARMOURED_KINDS) or Hunger-marked
// mob (not a boss). The Ogre Warlord and every mini-boss elite always drop one.
export const RELIC_HEARTH_CHANCE = 0.15;
export const RELIC_ELITE_MOB_CHANCE = 0.08;
// Plain tiered pieces pulled from the colony stock: same strength as the soldiers' tier multipliers
// (WEAPON_DAMAGE_MULT x1.2 / 1.4 / 1.7 = +20 / 40 / 70%; ARMOUR_DAMAGE_TAKEN_MULT x0.85 / 0.7 / 0.55). `t` is the
// pack item's tier 1-3 (bronze / iron / steel) = armoury stock tier t + 1 (the hero takes no tier-1 wood / leather).
export const PLAIN_GEAR: Record<EquipSlot, { slot: ItemSlotKind; kind: string; names: string[]; stats: (tier: number) => ItemStats }> = {
  weapon: {
    slot: "weapon", kind: "sword", names: ["Iron Arming Sword", "Steel Arming Sword", "Tempered Steel Arming Sword"],
    stats: (t) => ({ damagePct: Math.round((WEAPON_DAMAGE_MULT[t + 1] - 1) * 100) }),
  },
  armour: {
    slot: "chest", kind: "cuirass", names: ["Bronze Cuirass", "Steel Breastplate", "Tempered Steel Breastplate"],
    stats: (t) => ({ damageTakenPct: Math.round((ARMOUR_DAMAGE_TAKEN_MULT[t + 1] - 1) * 100) }),
  },
};
// The Sworn Relics: unique named pieces, at most one of each per profile (owned or equipped).
export const RELIC_CATALOGUE: { relicId: string; slot: ItemSlotKind; kind: string; name: string; icon: string; stats: ItemStats }[] = [
  { relicId: "oathkeeperHelm", slot: "head", kind: "helm", name: "Oathkeeper's Helm", icon: "relicHelm", stats: { damageTakenPct: -15, maxHp: 20 } },
  { relicId: "gorrathHide", slot: "chest", kind: "cuirass", name: "Gorrath's Hide", icon: "relicChest", stats: { damageTakenPct: -40, maxHp: 30 } },
  { relicId: "vhorrunStride", slot: "legs", kind: "greaves", name: "Vhorrun's Stride", icon: "relicLegs", stats: { moveSpeedPct: 15, damageTakenPct: -10 } },
  { relicId: "wardStoneAegis", slot: "offhand", kind: "shield", name: "Aegis of the Ward Stone", icon: "relicShield", stats: { damageTakenPct: -20, maxHp: 15 } },
  { relicId: "swornOathblade", slot: "weapon", kind: "sword", name: "The Sworn Oathblade", icon: "relicSword", stats: { damagePct: 60, attackSpeedPct: 10 } },
  { relicId: "gunneTooth", slot: "weapon", kind: "spear", name: "Gunne's Tooth", icon: "relicSpear", stats: { damagePct: 55, moveSpeedPct: 10 } },
  { relicId: "morvainWhisper", slot: "weapon", kind: "bow", name: "Morvain's Whisper", icon: "relicBow", stats: { damagePct: 40, attackSpeedPct: 30 } },
  { relicId: "abbeyEmberstaff", slot: "weapon", kind: "staff", name: "Abbey Emberstaff", icon: "relicStaff", stats: { damagePct: 35, spellPowerPct: 40 } },
];
// The chance that a body's armour was made by the nearest town's culture; else it is stolen from any of them.
export const MOB_ARMOUR_LOCAL_CHANCE = 0.6;
// Q3b.5 rare pieces: named gear no shop or smith sells and no trader buys, found only on bodies (RARE_DROP_*). `tier` is
// the armoury tier (2-4); as a hero's pack item it is tier - 1 (as plain gear) with a modest edge over the plain piece
// of that tier (PLAIN_GEAR: +20 / 40 / 70% damage, -15 / 30 / 45% damage taken), and its condition applies as on any
// piece. Hero-only: a soldier's kit counts tiers alone, so it would lose what makes it rare.
export const RARE_GEAR: { rareId: string; slot: EquipSlot; heroSlot: ItemSlotKind; kind: string; tier: number; name: string; stats: ItemStats; culture?: ArmourCulture }[] = [
  { rareId: "hookjawFalchion", slot: "weapon", heroSlot: "weapon", kind: "sword", tier: 2, name: "Hookjaw Falchion", stats: { damagePct: 28, attackSpeedPct: 5 } },
  { rareId: "wolfpeltBrigandine", slot: "armour", heroSlot: "chest", kind: "cuirass", tier: 2, name: "Wolfpelt Brigandine", stats: { damageTakenPct: -19, maxHp: 8 } },
  { rareId: "blackPineSpear", slot: "weapon", heroSlot: "weapon", kind: "spear", tier: 3, name: "Black Pine Spear", stats: { damagePct: 48, moveSpeedPct: 5 } },
  { rareId: "hollowmoorWarbow", slot: "weapon", heroSlot: "weapon", kind: "bow", tier: 3, name: "Hollowmoor Warbow", stats: { damagePct: 46, attackSpeedPct: 8 } },
  { rareId: "ironholdScale", slot: "armour", heroSlot: "chest", kind: "cuirass", tier: 3, name: "Ironhold Scale", culture: "ironhold", stats: { damageTakenPct: -34, maxHp: 10 } },
  { rareId: "gravewardLongsword", slot: "weapon", heroSlot: "weapon", kind: "sword", tier: 4, name: "Graveward Longsword", stats: { damagePct: 80, attackSpeedPct: 5 } },
  { rareId: "captainsHarness", slot: "armour", heroSlot: "chest", kind: "cuirass", tier: 4, name: "Knight-Captain's Harness", stats: { damageTakenPct: -50, maxHp: 15 } },
];
// ---- Hero phase 3: heroes (ROADMAP "Hero phase 3: heroes") ----
// A hero is a colonist of kind "hero" with a class (HERO_CLASS_STATS) and a name; its id is stable across
// deaths and its profile "hero:<id>" (same list as the players') holds XP / level / equipment. It is
// recruited at a Keep (at most one per Keep level), counts HERO_POPULATION_COST toward the Keep's
// settlement, fights as a soldier of its class's role, never deserts or despawns, and comes back from
// death at a dawn / dusk window for a gold fee.
export const HERO_KEY_PREFIX = "hero:";
// Q3.14 companion roles (companionRoles.ts). A fifth of what the army eats is wasted (spilt, spoilt, stolen on the
// march); a quartermaster cuts that waste by a quarter per role level (level 1 to 4: the army eats 95% .. 80%).
export const ARMY_FOOD_WASTE = 0.2;
export const QM_WASTE_CUT_PER_LEVEL = 0.25;
// Practice (skill XP, WORKER_XP_LEVELS 100 / 300 / 700): the quartermaster per soldier fed at dawn, the steward per
// dawn, the captain per member of the task force led at dawn.
export const QM_XP_PER_SOLDIER = 1;
export const STEWARD_XP_PER_DAY = 20;
export const CAPTAIN_XP_PER_MEMBER = 2;
// ---- Q3.4 army upkeep and logistics (armyUpkeep.ts). Every number of the army's upkeep is here, except the
// mercenary wage per tier, which is TROOPS[kind].wage in shared/src/towns.ts (militia 1, spearman / archer 2,
// pikeman 3, knight 4, cavalry 5 gold a dawn). Q3.13 targets (QUEUE-2026-12-19.md): one town feeds and pays 40
// soldiers by day 10 and 120 by day 30 (mostly own militia / spearmen / archers, a tenth knights: 40 eat 118 food and
// draw 38 gold a day, 120 eat 354 and draw 114). The NPC towns' soldiers use the same rates (Q3.11 townUpkeep).
// Wages: a soldier hired from a town (a mercenary) draws the full TROOPS wage; your own trained soldiers (barracks,
// posts) draw this share of it. Unpaid this many dawns running, your own desert (mercenaries go home after
// UNPAID_DAYS_BEFORE_LEAVING, 2).
export const OWN_WAGE_SHARE = 0.5;
export const OWN_UNPAID_DAYS_BEFORE_LEAVING = 3;
// Food: each soldier eats FOOD_PER_COLONIST_PER_DAY x this ration by kind (riders feed a horse too), then x the
// quartermaster's quartermasterFoodMult. Q3.13: a foot soldier's field ration is half a working villager's share (at a
// full share a town of 50 feeds only about 50 soldiers the year round); riders eat more for the horse. Unfed this
// many dawns running and a soldier leaves (a mercenary goes home, your own desert), on top of the starvation damage
// everyone takes.
export const ARMY_RATION: Record<"militia" | "spearman" | "archer" | "pikeman" | "knight" | "cavalry", number> = {
  militia: 0.5, spearman: 0.5, archer: 0.5, pikeman: 0.5, knight: 0.75, cavalry: 1,
};
export const UNFED_DAYS_BEFORE_LEAVING = 2;
// Q4b.6: a player's army short of food goes through three stages by the dawns running a soldier went unfed. From the
// first, its morale falls by HUNGER_MORALE a dawn (and by SHORTAGE_MORALE for each of ammunition, repair kits and
// medicine the host is out of). From UNFED_DAYS_BEFORE_LEAVING, a share of the unfed leave each dawn, growing by
// DESERT_SHARE_STEP. From STARVE_FROM_DAY those still there lose STARVE_FRAC of full health a dawn. (NPC towns keep
// their own rule: warbands.ts townUpkeep.)
export const HUNGER_MORALE = 15;
export const HUNGER_MORALE_MAX = 60;
export const SHORTAGE_MORALE = 5;
export const DESERT_SHARE = 0.2;
export const DESERT_SHARE_STEP = 0.1;
export const STARVE_FROM_DAY = 4;
export const STARVE_FRAC = 0.3;
// Carry capacity: how much food (in a villager's days of food, x FOOD_PER_COLONIST_PER_DAY; a foot soldier eats half
// that, so Q3.13 halved these to keep the days an army away can go) the army can have packed for soldiers
// away from home. What it limits today: soldiers farther than ARMY_HOME_RANGE_TILES from every Town Center of the clan
// eat from the army's pack, not the stores; the pack refills from the stores each dawn by a share of the capacity.
// Each soldier carries ARMY_CARRY_PER_SOLDIER on their back; pack mules and army wagons are bought in the Towns
// window (gold, once); each Cellar at home is a storehouse that keeps food packed for the army.
export const ARMY_HOME_RANGE_TILES = 48;
export const ARMY_CARRY_PER_SOLDIER = 1;
export const ARMY_CARRY_PER_MULE = 5;
export const ARMY_CARRY_PER_WAGON = 20;
export const ARMY_CARRY_PER_STOREHOUSE = 10;
export const ARMY_MULE_COST = 40;
export const ARMY_WAGON_COST = 150;
// Resupply: each dawn the pack refills by this share of the capacity, plus the quartermaster's share per role level
// (level 4: 85%), before the soldiers away eat. With no quartermaster a full pack of backs alone feeds an army away
// for 3 days, then half of it.
export const ARMY_RESUPPLY_SHARE = 0.25;
// Q4b.5 full kit: beside food the army packs ammunition, repair kits (the army's own, spoils.kits) and medicine, for
// SUPPLY_DAYS days of its use; food takes the rest of the room. Use is per soldier a day away from home, before the
// quartermaster's saving (which counts for all of it): every soldier uses a little of each, archers most of the
// ammunition, a wounded soldier (under WOUNDED_FRAC health) one dose of medicine. Load is per piece, in a villager's
// days of food like the capacity. SUPPLY_FROM: pieces made from one wood / one herbs when packing at home.
export const SUPPLY_DAYS = 5;
export const SUPPLY_USE = { ammo: 0.1, ammoRanged: 0.5, kits: 0.02, medicine: 0.05, wounded: 1 };
export const SUPPLY_LOAD = { ammo: 0.1, kits: 1, medicine: 0.1 };
export const SUPPLY_FROM = { ammo: 5, medicine: 2 };
export const WOUNDED_FRAC = 0.8;
// What they do each day away: a dose heals MEDICINE_HEAL_FRAC of full health; with kits worn gear mends by
// KIT_MEND, without it wears by KIT_WEAR (never under KIT_WEAR_FLOOR); archers out of ammunition do NO_AMMO_DAMAGE.
export const MEDICINE_HEAL_FRAC = 0.3;
export const KIT_MEND = 5;
export const KIT_WEAR = 4;
export const KIT_WEAR_FLOOR = 20;
export const NO_AMMO_DAMAGE = 0.6;
// Q4b.7 supply caravans: one leaves the nearest town at dawn for a host away, with what the pack lacks (at most the
// resupply share of the capacity). The chance of a raid adds up over the road: RISK_PER_TILE everywhere, and near a
// hostile place RISK_PER_HAZARD x its weight (WAGON_HAZARD_*; a hostile town, and a band on the march, count as a camp).
// Raiders carry CARAVAN_TAKEN of the goods off to the nearest camp within CARAVAN_CAMP_TILES; the rest is spoilt.
export const CARAVAN_RISK_PER_TILE = 0.0002;
export const CARAVAN_RISK_PER_HAZARD = 0.0006;
export const CARAVAN_TAKEN = 0.5;
export const CARAVAN_CAMP_TILES = 60;
// Q4b.8 foraging (forage.ts): a host at rest gathers for FORAGE_HOURS game hours. Each soldier brings FORAGE_DAYS days'
// food for one, x the land's and the season's yield. A region holds FORAGE_REGION_FOOD (x the land's yield) and grows
// FORAGE_REGROW of it back a day. The town there dislikes it: 1 relation for each FORAGE_FOOD_PER_RELATION, at most
// FORAGE_RELATION_MAX at a time; a region with a town of your own costs nothing.
export const FORAGE_HOURS = 4;
export const FORAGE_DAYS = 1.5;
export const FORAGE_LAND: Record<"plains" | "forest" | "hills" | "marsh" | "lake" | "sea", number> = { plains: 1, forest: 1.1, hills: 0.5, marsh: 0.6, lake: 0.9, sea: 0.4 };
export const FORAGE_SEASON = [0.8, 1, 1.3, 0.3];
export const FORAGE_REGION_FOOD = 400;
export const FORAGE_REGROW = 0.1;
export const FORAGE_FOOD_PER_RELATION = 12;
export const FORAGE_RELATION_MAX = 15;
// Q4b.9 temporary camps (hostCamps.ts): what each part costs in wood and takes in game hours with the host there. While
// the host is in camp its store adds CAMP_STORE to what the army can carry; the healer brings a soldier from nothing to
// full health in 1 / CAMP_HEAL_PER_DAY days; the smithy mends CAMP_MEND_PER_HOUR points a game hour on every worn piece, a
// repair kit for each CAMP_KIT_POINTS of them; the lookout sees CAMP_LOOKOUT_TILES far. A camp nobody is at falls apart in
// CAMP_DECAY_DAYS days; under half, its healer, smithy and lookout are of no use until it is repaired.
export const CAMP_COST = { make: 60, healer: 40, smithy: 60, lookout: 50 };
export const CAMP_HOURS = { make: 2, healer: 1, smithy: 1.5, lookout: 1 };
export const CAMP_MAX = 3;
export const CAMP_NEAR_TILES = 20;
export const CAMP_APART_TILES = 40;
export const CAMP_STORE = 150;
export const CAMP_HEAL_PER_DAY = 1;
export const CAMP_MEND_PER_HOUR = 3;
export const CAMP_KIT_POINTS = 100;
export const CAMP_LOOKOUT_TILES = 64;
export const CAMP_LOOKOUT_BAND_TILES = 160;
export const CAMP_DECAY_DAYS = 3;
// Q4b.11 the roads by season and weather (today.ts roadsNow): how much longer a host and a supply caravan take. Rain or a
// storm leaves mud for the rest of the day and the next morning; snow lies the rest of the day and all the next. Soldiers
// away from home eat WINTER_RATION_MULT x their ration in winter.
export const ROAD_SLOW = { dry: { host: 1, caravan: 1 }, mud: { host: 1.2, caravan: 1.5 }, winter: { host: 1.25, caravan: 1.4 }, snow: { host: 1.5, caravan: 2 } };
export const WINTER_RATION_MULT = 1.25;
// How full the player has the army packed (x capacity). Over the capacity the host is slower on the world map: by the
// same measure it is overloaded, down to OVERLOAD_MIN_PACE.
export const PACK_FILLS = [0.5, 1, 1.5];
export const OVERLOAD_MIN_PACE = 0.4;
// Q3b.2 looting (server/src/spoils.ts). The hero loots a body by hand (E within LOOT_HAND_REACH_TILES): its pieces go
// with the army (carried). After a battle (bodies the colony's side made within LOOT_GATHER_RADIUS_TILES of the hero,
// no enemy fighting within that radius for LOOT_QUIET_TICKS, and at least one of the hero's followers or the clan's
// soldiers within it) the troops gather the rest into the party pack. Bodies that still hold gear outlast the dawn
// that clears the other graves, for LOOT_BODY_KEEP_TICKS (then scavengers have it), at most LOOT_BODY_MAX of them.
// Carried pieces: LOOT_CARRY_HERO plus LOOT_CARRY_PER_SOLDIER a soldier, per pack mule and per army wagon.
export const LOOT_HAND_REACH_TILES = 1.5;
export const LOOT_GATHER_RADIUS_TILES = 18;
export const LOOT_QUIET_TICKS = 5 * TICK_RATE;
export const LOOT_BODY_KEEP_TICKS = 2 * GAME_DAY_TICKS;
export const LOOT_BODY_MAX = 300;
export const LOOT_CARRY_HERO = 6;
export const LOOT_CARRY_PER_SOLDIER = 2;
export const LOOT_CARRY_PER_MULE = 10;
export const LOOT_CARRY_PER_WAGON = 30;
// Q3b.3 looting both ways (server/src/bandLoot.ts). A fallen soldier's body holds its gear; with none of its side's
// fighters within LOOT_GATHER_RADIUS_TILES (the enemy holds the field) a band mob within BAND_STRIP_REACH_TILES strips it
// into its band's loot (BAND_LOOT_MAX pieces a band, the best kept; the rest stay on the body). A hero beaten by a band
// loses BAND_HERO_CARRY_SHARE of the army's carried spoils (the best first) to it. Each dawn a held piece wears by
// BAND_LOOT_WEAR_PER_DAY (not below MOB_GEAR_MIN_CONDITION). Each band member killed drops its share of the band's loot
// on its body (the last one all of it); a band gone from the world loses it.
export const BAND_STRIP_REACH_TILES = 6;
export const BAND_LOOT_MAX = 16;
export const BAND_HERO_CARRY_SHARE = 0.5;
export const BAND_LOOT_WEAR_PER_DAY = 2;
// Q3b.4 worn gear (server/src/heroes.ts "worn gear"). A piece's effect falls with its condition on every wearer (hero,
// soldiers, mobs): factor = 1 - (1 - floor) * t^2, t = (100 - condition) / (100 - MOB_GEAR_MIN_CONDITION), so light
// wear barely shows (80%: 98%) and a battered piece is at the floor (5%: WEAR_*_FLOOR). A weapon's whole damage scales
// (never below bare hands); armour's protection (1 - damage taken) scales. Gear never breaks (5 at worst). The player's
// side wears more slowly than mobs (MOB_*_WEAR_*): HERO_ / SOLDIER_ rates per blow taken (each armour piece) and per
// blow struck. Value: a piece's gold value is GEAR_VALUE_NEW (by stock tier 1..4) x GEAR_VALUE_FLOOR + (1 -
// GEAR_VALUE_FLOOR) x (condition - 5) / 95; a trader pays GEAR_SELL_SHARE of that. Repair: a Blacksmith job restores up
// to REPAIR_BATCH of the clan's most worn pieces (stock, soldiers, heroes) to 100 for REPAIR_GOLD_PER_TIER x tier x
// (damage share) gold each plus REPAIR_WOOD, in REPAIR_TICKS (forging one new piece: 10-15 s and its metal). A repair
// kit restores REPAIR_KIT_RESTORE to each piece the hero wears; the smith makes one for REPAIR_KIT_COST in
// REPAIR_KIT_TICKS (into the army's carry), a trader sells one for REPAIR_KIT_PRICE gold (into the pack).
export const WEAR_WEAPON_FLOOR = 0.6;
export const WEAR_ARMOUR_FLOOR = 0.6;
export const HERO_ARMOUR_WEAR_PER_HIT = 0.5;
export const HERO_WEAPON_WEAR_PER_STRIKE = 0.25;
export const SOLDIER_ARMOUR_WEAR_PER_HIT = 0.5;
export const SOLDIER_WEAPON_WEAR_PER_STRIKE = 0.25;
export const GEAR_VALUE_NEW: Record<EquipSlot, number[]> = { weapon: [5, 20, 40, 60], armour: [8, 30, 60, 90] };
export const GEAR_VALUE_FLOOR = 0.2;
export const GEAR_SELL_SHARE = 0.5;
export const REPAIR_BATCH = 6;
export const REPAIR_GOLD_PER_TIER = 3;
export const REPAIR_WOOD = 1;
export const REPAIR_TICKS = 8 * TICK_RATE;
export const REPAIR_KIT_RESTORE = 30;
export const REPAIR_KIT_COST = { gold: 4, wood: 1 };
export const REPAIR_KIT_TICKS = 5 * TICK_RATE;
export const REPAIR_KIT_PRICE = 15;
export const QM_RESUPPLY_PER_LEVEL = 0.15;
// One sheet tab per hero: at most this many in the colony.
export const HERO_MAX_TOTAL = 9;
export const HERO_RECRUIT_TICKS = 10 * TICK_RATE;
export const HERO_RESPAWN_FEE_BASE = 50;
export const HERO_RESPAWN_FEE_PER_LEVEL = 25;
export const HERO_RECRUIT_COST: Record<HeroClass, Cost> = {
  champion: { gold: 120, iron: 20 },
  marksman: { gold: 100, wood: 30 },
  mage: { gold: 140, rock: 20 },
};
export const HERO_NAMES = [
  "Aldric", "Brannoc", "Cedwyn", "Daria", "Edric", "Fenna", "Garrow", "Hild", "Isolde", "Jorund",
  "Kestrel", "Leofric", "Maelis", "Osric", "Rowena", "Sigrun", "Tamsin", "Ulric", "Wynne", "Yseult",
];
// ---- Hero phase 4: spells (ROADMAP "Hero phase 4: spells") ----
// The spell table (SPELLS) lives in protocol.ts so the client's tooltips use the same numbers. Every
// profile (the player's and each hero's) has learned spells + 4 spell slots; a spell has a cooldown per
// caster (no mana). Damage / heal / shield amounts scale with the caster's spellPowerMult (gear + a mage's
// SPELL_MAGE_BASE_PCT). Status effects (burn, slow, curse, ward shield, rally buff) and summons live in
// small transient maps (spellStatuses / summonedUntil) and are NOT saved: a load starts with none.
export const SPELL_MAGE_BASE_PCT = 25;
// Level-up spell grants: one at each of these levels, the next unlearned spell of the class's order.
export const SPELL_GRANT_LEVELS = [2, 4, 6, 8, 10];
export const SPELL_LEARN_ORDER: Record<HeroClass | "player", SpellId[]> = {
  player: ["fireBolt", "heal", "ward", "thunder", "rallyBanner"],
  champion: ["rallyBanner", "ward", "curse", "thunder", "heal"],
  marksman: ["fireBolt", "curse", "frost", "thunder", "rallyBanner"],
  mage: ["fireBolt", "frost", "thunder", "heal", "curse", "summon"],
};
// Spell Tomes: the Ogre Warlord always drops one, a mini-boss elite TOME_ELITE_CHANCE, a destroyed camp
// hearth TOME_HEARTH_CHANCE (to the killer, else every connected player's pack, like relics).
export const TOME_ELITE_CHANCE = 0.5;
export const TOME_HEARTH_CHANCE = 0.1;
// The Church sells the two basic spells to the player (colony gold).
export const CHURCH_SPELL_PRICES: Partial<Record<SpellId, number>> = { heal: 80, ward: 120 };
// A cast reaches this far past the spell's range (tiles), so a click on a target's edge still counts.
export const SPELL_RANGE_SLACK_PX = TILE_SIZE / 2;
// Hero auto-cast: rules are checked every SPELL_AUTO_EVERY_TICKS; thresholds per rule.
export const SPELL_AUTO_EVERY_TICKS = 5;
export const SPELL_AUTO_HEAL_BELOW = 0.6;
export const SPELL_AUTO_WARD_HURT_TICKS = 2 * TICK_RATE;
export const SPELL_AUTO_RALLY_ENGAGED = 4;
export const SPELL_AUTO_SUMMON_SCAN_TILES = 6;
// ---- The raids' siege engines (updateMob hands them to updateSiegeMob once released) ----
// A ram looks for a closed gate within RAM_GATE_SCAN_TILES first, then breaches walls / hits buildings
// like any mob (pickBuildingTarget); units only when it stands next to one and has no building to hit.
export const RAM_GATE_SCAN_TILES = 25;
export const SIEGE_RETARGET_TICKS = 2 * TICK_RATE;
export const BUILDING_NAMES: Partial<Record<TileType, string>> = {
  [TileType.CityWatch]:"City Watch", [TileType.Prison]: "Prison",
  [TileType.Rampart]:"Rampart wall",[TileType.WallLadder]:"Wall ladder",
  [TileType.LargeGateH]:"Large gate",[TileType.LargeGateV]:"Large gate",
  [TileType.WideBridgeH]:"Wide drawbridge",[TileType.WideBridgeV]:"Wide drawbridge",
  ...UPGRADE_NAMES,
  [TileType.BigHouse]: "Cottage",
  [TileType.HouseLevel2]: "Cottage",
  [TileType.CastleLevel2]: "Hall of the Sworn",
  [TileType.CastleLevel3]: "Hall of the Sworn",
  [TileType.MilitiaCamp2]: "Militia Camp",
  [TileType.MilitiaCamp3]: "Militia Camp",
  [TileType.Market]: "Bazaar",
  [TileType.GoldShop]: "Trading Post",
  [TileType.WardStone]: "Ward Stone",
  [TileType.FarmPlot]: "Farm Plot",
  [TileType.Wall]: "Wood Wall",
  [TileType.StoneWall]: "Stone Wall",
  [TileType.Gate]: "Gate",
  [TileType.PropFence]: "Fence",
  [TileType.FenceGate]: "Fence Gate",
  [TileType.Moat]: "Moat",
  [TileType.Drawbridge]: "Drawbridge",
  [TileType.RiverBridge]: "Wooden Bridge",
  [TileType.StoneBridge]: "Stone Bridge",
  [TileType.WoodDoor]: "Wood Door",
  [TileType.StoneDoor]: "Stone Door",
  [TileType.WoodWindow]: "Wood Window",
  [TileType.StoneWindow]: "Stone Window",
  [TileType.WoodFloor]: "Wood Floor",
  [TileType.StoneFloor]: "Stone Floor",
  [TileType.Bed]: "Bed",
  [TileType.Table]: "Table",
  [TileType.Chair]: "Chair",
  [TileType.Chest]: "Chest",
  [TileType.Shelf]: "Shelf",
  [TileType.Hearth]: "Hearth",
  [TileType.Lamp]: "Lamp",
  [TileType.Rug]: "Rug",
  [TileType.Workbench]: "Workbench",
  [TileType.Statue]: "Statue",
  [TileType.WeaponRack]: "Weapon Rack",
  [TileType.LongTable]: "Long Table",
  [TileType.Wardrobe]: "Wardrobe",
  [TileType.MedicineChest]: "Medicine Chest",
  // Forts phase B.
  [TileType.Tent]: "Tent",
  [TileType.SiteKeep]: "Chief's hall",
  [TileType.RuinedKeep]: "Ruined keep",
  [TileType.Road]: "Road",
  [TileType.CobbleRoad]: "Cobble Road",
  [TileType.SiegeWorkshop]: "Siege Workshop",
};
export const pct = (fraction: number) => `${Math.round(fraction * 100)}%`;
// ---- Off-screen fight notifiers (ROADMAP "Off-screen fight notifiers — landed 2026-10-23") ----
// Every blow between a mob and the other side (a soldier/colonist/player hitting a mob, a mob hitting
// a colonist/player/building) is logged as a FightHit. Every FIGHT_SCAN_TICKS, scanFights drops hits
// older than FIGHT_WINDOW_SECONDS and clusters the rest by proximity (FIGHT_CLUSTER_TILES) into
// activeFights, keeping each fight's id while it lasts. Each snapshot then carries the player's own
// relevant subset (fightsForPlayer), spliced into the shared payload by withPlayerFights.
export const FIGHT_SCAN_TICKS = Math.round(TICK_RATE / 2);
export const FIGHT_WINDOW_TICKS = FIGHT_WINDOW_SECONDS * TICK_RATE;
// Bounds the work in a huge battle: the oldest hits go first past FIGHT_MAX_HITS, and only the
// FIGHT_MAX_TRACKED biggest clusters are kept.
export const FIGHT_MAX_HITS = 3000;
export const FIGHT_MAX_TRACKED = 32;
// Intensity thresholds (combatants / damage per second).
export const FIGHT_BATTLE_COMBATANTS = 5;
export const FIGHT_BATTLE_DPS = 20;
export const FIGHT_MAJOR_COMBATANTS = 12;
export const FIGHT_MAJOR_DPS = 60;
export const FIGHT_RAID_LABELS: Partial<Record<MobKind, string>> = {
  wolf: "Wolf pack",
  banditClubman: "Bandit raid",
  banditArcher: "Bandit raid",
  banditElite: "Bandit raid",
  skeleton: "Dark host",
  giantSpider: "Dark host",
  darkShaman: "Dark host",
};
// Interest management (worlds bigger than this): view distance (half-screen at max zoom-out) + margin.
export const SNAPSHOT_CULL_MIN_WORLD = 192;
export const SNAPSHOT_VIEW_TILES = 60;
// Strategy mode phase 1: a setView rect is capped at this half extent (tiles), padded by the margin, and
// accepted at most once per SET_VIEW_MIN_MS per socket (the client sends at most 5/s).
export const STRATEGY_VIEW_MAX_HALF_TILES = 140;
export const STRATEGY_VIEW_MARGIN_TILES = 4;
export const SET_VIEW_MIN_MS = 100;
export const dt = 1 / TICK_RATE;

// ---- Village life (2026-11-03, docs/colony2d/PLAN-village-life.md) ----
// Phase 1: the colony starts with this many people (the Town Center builder + free villagers). Nobody is spawned on
// demand: a new or emptied post is a vacancy (respawnQueue) filled by a free villager; the dead stay dead.
export const STARTING_PEOPLE = 10;
// A person is a child for this many game days after birth (children don't work or train).
export const CHILD_MATURE_DAYS = 4;
// Vacancies are matched to free villagers this often (ticks).
export const VACANCY_FILL_INTERVAL_TICKS = TICK_RATE;
// Phase 2: births (couples since 2026-11-06; was one 50% roll per settlement, 2 days apart). At each dawn a
// settlement's adults pair up into couples (people.ts settlementCouples, stable Person.partner); each couple rolls
// BIRTH_CHANCE_PER_COUPLE for a child, at most once per COUPLE_BIRTH_COOLDOWN_DAYS, while the settlement has a free
// bed (several births a dawn, stopping at the cap) and the colony holds BIRTH_MIN_FOOD food.
export const BIRTH_CHANCE_PER_COUPLE = 0.45;
export const COUPLE_BIRTH_COOLDOWN_DAYS = 3;
export const BIRTH_MIN_FOOD = 20;
// Phase 6 balance (2026-11-10): and at least this many days of the colony's upkeep (people x FOOD_PER_COLONIST_PER_DAY):
// a 10-person start no longer has 2-4 babies in its first days while its 80 grain runs out.
export const BIRTH_MIN_FOOD_DAYS = 2;
// Immigrants: ~IMMIGRANTS_PER_WEEK at happiness 100, none below IMMIGRATION_MIN_HAPPINESS (linear in between),
// accumulated at each dawn and only arriving where a settlement has a free bed.
// Tuning 2026-11-03: 2 -> 3 (10-day probes: 0-1 immigrant at the fresh colony's 43-57 % happiness).
export const IMMIGRANTS_PER_WEEK = 5;
// Tuning 2026-11-03: 40 -> 25 (a fresh colony sits at 43-57 %, which gave almost no immigrants).
export const IMMIGRATION_MIN_HAPPINESS = 15;
export const DAYS_BEFORE_EVENTS = 2; // Q6.6 (director.ts)
export const YOUNG_CAMP_DAYS = 10;
export const YOUNG_CAMP_PEOPLE = 8; // Q6.5 (people.ts peopleDawnForClan)
// Prisoners held at a bandit / monster camp or fort hearth (rolled when the hearth is registered, saved with it):
// PRISONERS_PER_CAMP, +1 per PRISONER_DISTANCE_STEP_TILES from the start (at most +PRISONER_DISTANCE_MAX_BONUS).
// Freed when it falls; they join the nearest settlement at once, beds or not (F10).
// Tuning 2026-11-06: [1, 3] -> [2, 4], plus the distance bonus (getting people was too hard).
export const PRISONERS_PER_CAMP: [number, number] = [3, 6];
export const PRISONER_DISTANCE_STEP_TILES = 35;
export const PRISONER_DISTANCE_MAX_BONUS = 4;
// A few small camps (with prisoners) a short march from the start: NEAR_START_CAMPS of them, NEAR_START_CAMP_RING
// tiles from the first Town Center (not scaled with the map).
export const NEAR_START_CAMPS: [number, number] = [2, 3];
export const NEAR_START_CAMP_RING: [number, number] = [20, 34];
// Region worlds (worldgen version 25+) get one: STARTER_CAMP_TEMPLATE with STARTER_CAMP_GUARDS guards, in the same ring.
export const STARTER_CAMP_TEMPLATE = "t1-captive-pen";
export const STARTER_CAMP_GUARDS = 2;
// Phase 3: training a soldier at a unit building takes one free adult villager + one weapon and one armour of the
// building's tier. Soldier levels (2026-12-11): training is instant; the soldier comes out at the building's troop
// level (SOLDIER_XP_LEVELS). One click trains at most TRAIN_BATCH_MAX ("Max" = as many as room, free adults and gear
// allow).
export const TRAIN_BATCH_MAX = 50;
// Phase 4: free villagers help on construction sites at this fraction of a builder's rate.
export const VILLAGER_BUILD_RATE = 0.5;
// Phase 4: the levy. A Town Center's "Call to arms" turns its adult civilians (free villagers and workers) into
// militia for VILLAGE_LEVY_TICKS (half a game day: a whole night); survivors then go back to their old jobs. Next
// call VILLAGE_LEVY_COOLDOWN_TICKS after the last one.
export const VILLAGE_LEVY_TICKS = Math.round(GAME_DAY_TICKS / 2);
export const VILLAGE_LEVY_COOLDOWN_TICKS = GAME_DAY_TICKS;
// Raid muster (2026-12-30): raiders within RAID_MUSTER_TILES of a Town Center with fewer soldiers than raiders near it: its
// villagers take up spears by themselves, RAID_MUSTER_PER_RAIDER for each raider the soldiers do not match, and go back
// once no raider is within RAID_MUSTER_CLEAR_TILES.
export const RAID_MUSTER_TILES = 20;
export const RAID_MUSTER_CLEAR_TILES = 30;
export const RAID_MUSTER_PER_RAIDER = 2;
// Q1.1: person names (first + family name, unique among the living) are in shared/src/personNames.ts.
// Q4c.3 boats (sailing.ts). Boarding and stepping ashore reach this far (over the shallows); white water carries a hull along at
// RAPIDS_PUSH tiles a second, and a rock takes this share of the hull and, half the time, of the cargo. A yard mends the boats
// moored by it: BOAT_MEND_HP a second for BOAT_MEND_WOOD wood.
export const BOAT_BOARD_TILES = 4;
export const RAPIDS_PUSH = 1.5, RAPIDS_CARGO_LOSS = 0.3;
export const RAPIDS_HULL_DAMAGE: [number, number] = [0.1, 0.3];
// Q4c.4 ferries: how far a landing may lie from the berth, how long a boat waits for more to board, the longest crossing (s),
// how much shorter than the way on foot the ferry must be, the seats a cart takes, the widest water to "the far bank".
export const FERRY_LAND_TILES = 8, FERRY_LOAD_TICKS = 60, FERRY_MAX_SECONDS = 120, FERRY_SHORTER = 1.5, FERRY_WAGON_SEATS = 8, FAR_BANK_TILES = 90;
// Q4c.5 goods on the water: the gold of goods a boat loads per unit of its hold (a barge 1000; the best wagon 350), the time to
// unload, how far a barge may lie from the town it supplies from, and how far from a host there may be water to land at.
export const BOAT_CARGO_GOLD = 2.5, BOAT_LOAD_TICKS = 20 * TICK_RATE, BARGE_SEARCH_TILES = 40, BARGE_LANDING_TILES = 24;
// Q4c.6 the host by sea: its ships lie within this of it; the time to board and to land; by sea only where that takes at most
// this share of the time by land.
export const FLEET_NEAR_TILES = 40, EMBARK_TICKS = 100, SEA_WORTH = 0.8;
// Q4c.7 pirates: from which day, how many of a crew, at most so many ships and one per so many tiles of sea; how far they see
// and grapple; their pace (x a sea ship's); the share they take of a cargo nobody guards; the longest fight.
export const PIRATE_DAY = 6, PIRATE_CREW: [number, number] = [6, 14], PIRATE_MAX = 5, PIRATE_SEA_TILES = 100_000, PIRATE_SIGHT_TILES = 30, PIRATE_GRAPPLE_TILES = 3, PIRATE_PACE = 0.85, PIRATE_PLUNDER = 0.5, SEA_FIGHT_SECONDS = 240;
// Q4c.10 how far along the rapids beside it a Lock works.
export const LOCK_REACH_TILES = 48;
// Storms at sea (seaPerils.ts): open sea lies farther than so many tiles from land. After the grace a storm takes this share of a
// hull each second it is out there (a sound sea ship lasts out even the longest), in waves of so many seconds' worth.
export const STORM_SHELTER_TILES = 8, STORM_GRACE_TICKS = 20 * TICK_RATE, STORM_WAVE = 6;
export const STORM_HULL_PER_S: Record<BoatKind, number> = { rowboat: 0.0065, fishingBoat: 0.0042, riverBarge: 0.0032, seaShip: 0.0022 };
// A boat lost out at sea: each soldier's chance to drown (sharks about: more), and what is left of the hero's health.
export const DROWN_CHANCE = 0.35, DROWN_SHARKS = 0.15, WASHED_ASHORE_HP = 0.6;
// Fire in a boarding fight (seaFight.ts): what one volley of fire arrows lights (0-1) and how often; how it grows and how much of it each
// hand puts out a second; the share of the hull a full blaze eats a second; the chance a second to jump to the ship alongside;
// the pirates' own fire arrows (a second, once they are losing).
export const FIRE_LIT = 0.3, FIRE_AGAIN_TICKS = 6 * TICK_RATE, FIRE_GROWS = 0.024, FIRE_DOUSE = 0.0014, FIRE_HULL = 0.032, FIRE_JUMP = 0.012, PIRATE_FIRE = 0.03;
// Sea beasts (seaBeasts.ts). Every BEAST_ROLL_TICKS a boat with somebody aboard, out at sea, may meet some: sharks the small boats,
// the serpent anything bigger than a rowboat, far from land, oftener in a storm.
export const BEAST_ROLL_TICKS = 5 * TICK_RATE;
export const SHARK = { day: 2, chance: 0.12, rest: GAME_DAY_TICKS / 4, offshore: 5, speed: 4.8, bite: 3, biteHero: 4, every: 3 * TICK_RATE, stay: 45 * TICK_RATE, meat: 6 };
export const SERPENT = { day: 6, chance: 0.04, chanceStorm: 0.12, rest: GAME_DAY_TICKS, offshore: 12, speed: 5.4, stalk: 12 * TICK_RATE, giveUp: 45 * TICK_RATE,
  every: 52, windup: 12, reachPx: 38, hull: 0.02, stay: 90 * TICK_RATE, stayUnarmed: 25 * TICK_RATE, meat: 60, gold: 60 };
// Q4c.8 what a fishing boat at a yard of yours brings in a day: meals for so many people (its own crew of two eat one).
export const FISH_CATCH_RATIONS = 6;
export const BOAT_MEND_HP = 4, BOAT_MEND_WOOD = 0.25, BOAT_MEND_RADIUS_TILES = 8;
// Village life phase 5: hero death -> heir. The heir keeps this share of the hero's XP (level re-derived) and of the
// clan's gold (the rest is the cost of the succession).
export const HEIR_SKILL_SHARE = 0.5;
export const HEIR_GOLD_SHARE = 0.5;
