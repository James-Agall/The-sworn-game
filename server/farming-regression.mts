import {playerStamina} from './src/playerCombat.js';
// In-process regression for the hero's garden and cooking (FARMING-2026-11-30.md; shared/src/cooking.ts,
// server/src/cooking.ts, zones.ts heroFarmApply, adventureLoot.ts). No server, no sockets: a hand-built map (a Town
// Center, a growing zone) and a stub hero.
//   A  garden quality: own plot harvests are graded (Poor bare, Good manured, Fine manured + farming level); a zone tile
//      stays Poor; garden wheat yields x the grade value; a Fine rare harvest gives a seed back
//   B  rare seed drop: cave / ruin / camp chests and caches hold rare seeds, mines never, plain pots never
//   C  cooking: only at a hearth, needs the ingredients, takes the best produce grade, makes a dish of that grade
//   D  buffs: eating applies them (stamina max + regen, warmth, colonist work speed), they count down and expire
//   S  save / load: meal buffs survive the hero-life save round trip; malformed entries are cleaned
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { MEAL, RARE_SEED_ITEMS } from "@colony/shared/cooking";
import { ENERGY_MAX, sanitizeHeroLife } from "@colony/shared/herolife";
import { CropStage } from "@colony/shared/zones";
import { GAME_DAY_TICKS, ZONE_CROP_YIELD } from "./src/constants.js";
import { clans, colonists, mobs, players, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { createZone, addZoneTiles, restoreZones, heroFarmApply, heroFarmCheck, heroFertilise, debugSetCropAt } from "./src/zones.js";
import * as P from "./src/progression.js";
import * as IT from "./src/items.js";
import { lifeOf } from "./src/herolife.js";
import { debugRollLoot } from "./src/adventureLoot.js";
import * as CK from "./src/cooking.js";
import { enterInterior, exitInterior, interiorDebug } from "./src/interiors.js";
import { interiorSolidGrid } from "@colony/shared/interiors";
import type { Player } from "./src/types.js";

const W = 120, H = 100, TCX = 60, TCY = 50;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
let hero: Player;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  state.explored = new Uint8Array(W * H); state.pendingExplored = [];
  colonists.clear(); mobs.clear(); players.clear(); sites.clear(); tileClan.clear();
  clans.length = 1;
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000, name: "Ashford" } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.cycleTick = 10 * GAME_DAY_TICKS;
  state.testUnlockAll = false;
  (state.progress as any).items = {};
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  restoreZones(undefined);
  hero = {
    id: "hero1", profileKey: `farm-test-hero-${Date.now()}`, clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 2.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: () => {} },
  } as unknown as Player;
  players.set(hero.id, hero);
}
const idx = (x: number, y: number) => y * W + x;
// Till, sow, ripen and harvest one tile; optional manure first.
function grow(x: number, y: number, crop: Parameters<typeof heroFarmApply>[3], farmLevel: number, fert: boolean) {
  const i = idx(x, y);
  assert.equal(heroFarmCheck("till", i, 0), "");
  heroFarmApply("till", i, 0, crop);
  heroFarmApply("sow", i, 0, crop);
  if (fert) setFert(i);
  debugSetCropAt(i, { stage: CropStage.Ripe });
  return heroFarmApply("harvest", i, 0, crop, farmLevel)!;
}
// heroFertilise needs manure in the stores: give one each time.
function setFert(i: number) {
  IT.addItem("manure", 1);
  assert.equal(heroFertilise(i, 0), "");
}

freshWorld();

// ---- A: garden quality ----
{
  const a = grow(20, 20, "saffron", 0, false);
  ok(a.grade === 1 && IT.itemCount("saffron") === ZONE_CROP_YIELD.saffron && (state.progress.items.saffron ?? [])[0] === 2, "A1 bare garden saffron: Poor, 2 into the stores");
  const b = grow(21, 20, "goldenBeet", 0, true);
  ok(b.grade === 2 && (state.progress.items.goldenBeet ?? [])[1] === 2 && !b.seed, "A2 manured garden beet: Good, no seed back");
  const c = grow(22, 20, "honeyMelon", 3, true);
  ok(c.grade === 3 && (state.progress.items.honeyMelon ?? [])[2] === 2 && c.seed && IT.itemCount("honeyMelonSeeds") === 1, "A3 manured + farming 3: Fine melon and a seed back");
  const w = grow(23, 20, "wheat", 3, true);
  const plain = grow(24, 20, "wheat", 0, false);
  ok(w.grade === 3 && Math.abs(w.n / plain.n - 1.5) < 1e-9, "A4 Fine garden wheat yields 1.5x a Poor plot");
  // A zone tile: always Poor.
  addZoneTiles(createZone(0, "growing"), [idx(30, 30)]);
  const zi = idx(30, 30);
  heroFarmApply("till", zi, 0, "wheat");
  heroFarmApply("sow", zi, 0, "wheat");
  IT.addItem("manure", 1); heroFertilise(zi, 0);
  debugSetCropAt(zi, { stage: CropStage.Ripe });
  const z = heroFarmApply("harvest", zi, 0, "wheat", 5)!;
  ok(z.grade === 1, "A5 a colony field tile stays Poor");
}

// ---- B: rare seed drop ----
{
  const seeds = (kind: "cave" | "ruin" | "camp" | "mine", obj: "chest" | "cache" | "pot") => {
    let n = 0;
    for (let k = 0; k < 90; k++) {
      const l = debugRollLoot(kind, `site-${kind}`, `${obj}:${k}`, obj as any);
      n += RARE_SEED_ITEMS.filter((s) => (l.items[s] ?? 0) > 0).length;
    }
    return n;
  };
  ok(seeds("cave", "chest") > 20 && seeds("ruin", "cache") > 20 && seeds("camp", "chest") > 20, "B1 cave / ruin / camp chests and caches hold rare seeds");
  ok(seeds("mine", "chest") === 0 && seeds("cave", "pot") === 0, "B2 mines and plain pots never do");
  const all = new Set<string>();
  for (let k = 0; k < 90; k++) for (const s of RARE_SEED_ITEMS) if ((debugRollLoot("cave", "x", `chest:${k}`, "chest" as any).items[s] ?? 0) > 0) all.add(s);
  ok(all.size === 3, "B3 all three rare seeds drop");
}

// ---- C: cooking ----
{
  // Crafting plan step 5: cooking only inside the hall, at its hearth.
  ok(CK.cookingStationNear(hero) === "", "C0 outside the Town Center: no hearth");
  assert.equal(enterInterior(hero, TCX, TCY), "");
  const hall = interiorDebug(hero).view!.map, hearth = hall.props.find((q) => q.prop === "hearth")!, solid = interiorSolidGrid(hall);
  const spot = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]].map(([dx, dy]) => ({ x: hearth.x + dx, y: hearth.y + dy })).find((c) => !solid[c.y * hall.w + c.x])!;
  hero.interior!.x = (spot.x + 0.5) * TILE_SIZE; hero.interior!.y = (spot.y + 0.5) * TILE_SIZE;
  const atHearth = { ...hero.interior! };
  ok(CK.cookingStationNear(hero) !== "", "C1 inside the hall, beside its hearth");
  ok(/milk/i.test(CK.handleCook(hero, "cook", "saffronBroth")), "C2 no milk: refused with the reason");
  IT.addItem("milk", 2);
  const before = { s1: state.progress.items.saffron![0], milk: IT.itemCount("milk") };
  exitInterior(hero);
  ok(/hearth/.test(CK.handleCook(hero, "cook", "saffronBroth")) && IT.itemCount("milk") === 2, "C3 away from a hearth: refused, nothing taken");
  assert.equal(enterInterior(hero, TCX, TCY), "");
  Object.assign(hero.interior!, { x: atHearth.x, y: atHearth.y });
  IT.addItem("saffron", 1, 3);
  CK.handleCook(hero, "cook", "saffronBroth");
  ok((state.progress.items.saffronBroth ?? [])[2] === 1 && IT.itemCount("milk") === before.milk - 1 && state.progress.items.saffron![2] === 0 && state.progress.items.saffron![0] === before.s1,
    "C4 cooked a Fine broth from the Fine saffron (best first), one milk used");
  state.stock.meat = 5;
  CK.handleCook(hero, "cook", "beetStew");
  ok((state.progress.items.beetStew ?? [])[1] === 1 && state.stock.meat === 3, "C5 Good beet stew, 2 meat used");
  IT.addItem("egg", 1); IT.addItem("flour", 1);
  CK.handleCook(hero, "cook", "melonTart");
  ok((state.progress.items.melonTart ?? [])[2] === 1, "C6 Fine melon tart");
  const k = CK.kitchenSnapshot(hero);
  ok(k.dishes.length === 3 && k.dishes.find((d) => d.id === "beetStew")!.stock[1] === 1, "C7 the Kitchen snapshot lists dishes and graded stock");
}

// ---- D: buffs apply and expire ----
{
  const life = lifeOf(hero);
  CK.handleCook(hero, "eat", "beetStew");
  ok(CK.energyMaxOf(life) === ENERGY_MAX && playerStamina(hero)?.max === 100 + MEAL.staminaMax[1] && life.meals!.find((m) => m.kind === "stamina")!.left === MEAL.seconds.stamina[1], "D1 Good stew: +35 max stamina for its time");
  life.energy = 50;
  const regen = CK.tickMeals(life);
  ok(regen === 0 && life.energy === 50, "D2 combat meal does not replenish tool energy");
  CK.handleCook(hero, "eat", "saffronBroth");
  ok(CK.heroMealWarm(hero), "D3 broth: warmed against the cold");
  ok(CK.mealWorkMult(0) === 1, "D4 no tart yet: colonists at normal speed");
  CK.handleCook(hero, "eat", "melonTart");
  ok(Math.abs(CK.mealWorkMult(0) - (1 + MEAL.workSpeed[2])) < 1e-9 && CK.mealWorkMult(1) === 1, "D5 Fine tart: own clan works 25% faster, other clans not");
  ok(/cook some first/.test(CK.handleCook(hero, "eat", "melonTart")), "D6 none left to eat: refused");
  for (const m of life.meals!) if (m.kind !== "warmth") m.left = 1;
  life.energy = CK.energyMaxOf(life);
  CK.tickMeals(life);
  ok(life.meals!.length === 1 && CK.heroMealWarm(hero) && CK.mealWorkMult(0) === 1 && CK.energyMaxOf(life) === ENERGY_MAX && life.energy === ENERGY_MAX,
    "D7 stew and tart expired: max stamina back (energy clamped), work speed back; broth still on");
  life.meals![0].left = 1;
  CK.tickMeals(life);
  ok(life.meals === undefined && !CK.heroMealWarm(hero), "D8 broth expired: no meals left");
}

// ---- S: save / load ----
{
  const life = lifeOf(hero);
  CK.eatMeal(hero, "melonTart", 2);
  CK.eatMeal(hero, "beetStew", 3);
  const back = sanitizeHeroLife(JSON.parse(JSON.stringify(life)))!;
  ok(JSON.stringify(back.meals) === JSON.stringify(life.meals), "S1 meal buffs survive the save round trip");
  const bad = sanitizeHeroLife({ ...JSON.parse(JSON.stringify(life)), meals: [{ kind: "work", grade: 9, left: 99999 }, { kind: "work", grade: 1, left: 5 }, { kind: "evil", grade: 1, left: 5 }, { kind: "warmth", left: -3 }] })!;
  ok(bad.meals!.length === 1 && bad.meals![0].grade === 1 && bad.meals![0].left === 3600, "S2 malformed meals cleaned (bad grade, duplicate, unknown kind, spent)");
  ok(sanitizeHeroLife({ pack: {}, food: 50, rest: 50 })!.meals === undefined, "S3 an older save has no meals");
}

console.log(`farming-regression: ${passed} passed`);
process.exit(0);
