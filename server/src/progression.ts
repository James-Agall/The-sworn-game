// Progression tree (docs/colony2d/PLAN-progression-tree.md; ROADMAP "Progression tree — landed"): the server side
// of shared/src/progression.ts. Clan items (per quality grade), the sticky unlocked set, placement / upgrade
// gates, hand crafting, the `progression` snapshot and old-save grandfathering.
import { sanitizePrison } from "./prisonStore.js";
import { sanitizeClearings } from "./clearingSave.js";
import { sanitizeReign } from "./reignLog.js";
import { dockLands, fishInStore } from "./fishing.js";
import { DISH_IDS, type DishId } from "@colony/shared/cooking";
import { dishKnown } from "./tavernDishes.js";
import { sanitizeDirector } from "./directorPlan.js";
import { sanitizeCrusade } from "./crusadeView.js";
import { sanitizeModBuildings } from "./modBuildings.js";
import { fineWool, sanitizeMini } from "./minigames/save.js";
import { sanitizeTaverns } from "@colony/shared/tavern";
import { sanitizeSpoils } from "./spoilsData.js";
import { sanitizeRenown } from "./renown.js";
import { sanitizeRoles } from "./companionRoles.js";
import { sanitizeSteward } from "./stewardWords.js";
import { sanitizeHostCamps } from "./hostCampData.js";
import { sanitizeLogistics } from "./armyUpkeep.js";
import { snapshotDirty, GEAR_ITEMS, itemCount, takeItem, addItem } from "./items.js";
import { houseHasChores, isAnimalHouseTile } from "./animals.js";
import { roundInfoLines } from "./rounds.js";
import {KEEPER_XP_PER_SECOND} from '@colony/shared/animals';
import {keeperHasAnimals} from './animals.js';
import { BOAT_KINDS, isBoatKind, isBoatYard } from "@colony/shared/boats";
import { launchBoat, mooredLine, sanitizeBoats } from "./boats.js";
import { mealWorkMult } from "./cooking.js";
import { moodGradeBonus, moodWorkMult } from "./moodMult.js";
import { workPerk } from "./perkHooks.js";
import { PROFESSION_WORK } from "@colony/shared/work";
import { TICK_RATE, TileType, type ProgressionSnapshot } from "@colony/shared/protocol";
import {
  TRADE_TOOLS, type ItemId, type Profession, type ProgressContext, type Recipe, type StockKey, MAX_QUALITY, PROFESSION_LABEL, PROGRESSION,
  PROGRESSION_BUILDING_LABEL, QUALITY_GRADES, TIER_SPEED_BONUS, WORKER_XP_LEVELS, levelForXp, recipeById, recipeCostText,
  FOOD_ITEMS, TABLEWARE_HAPPINESS, TABLEWARE_MIN, chainBuildingTiles, outputCap, stationRecipes, tradeTiles, unmetRequirements, xpToNext,
} from "@colony/shared/progression";
import type { Colonist, Player, ResourceKey } from "./types.js";
import { type Clan, type ClanProgress, clans, colonists, newClanProgress, state } from "./state.js";
import { getBuildingLevel, ownerAt, isNightNow, tileIndex, tileOfPixel } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { clanById, clanIdAtIndex, forEachClan, townCentersOfClan, withClan } from "./clans.js";
import { broadcastEvent } from "./net.js";
import { GAME_DAY_TICKS, UPGRADE_NAMES } from "./constants.js";
import { clayDigSecondsMult, currentBuildingLevel, sendEvent } from "./construction.js";
import { workshopEffectAt } from "./structures.js";
import { buildingLevelWorkMult, villagerJobProfession } from "./work.js";
import { mineWorkMult } from "./mines.js";
import { coldWorkMult } from "./winter.js";
import { CRAFT_RECIPES } from "./constants.js";
import { tradeExtras } from "./tradeExtras.js";
import type { CraftRecipe } from "./types.js";
import { winterCheck } from "./winterCheck.js";
import { modeTipsLeft, sanitizeModeTips } from "./modeTips.js";
import { RANK_GOALS, RANK_NAMES, RANK_UNLOCKS, RANK_UPGRADES, rankLine } from "@colony/shared/ranks";
import { rankHooks, ranksOn } from "./rankHooks.js";
import { tavernTip } from "./tavernTip.js";
import { agriForSave, agriInfo, sanitizeAgri } from "./agri.js";
import { BRONZE_TOOL_SPEED, MINT_GOLD_PER_COIN, JEWELLERY_LUXURIES } from "@colony/shared/industry";
import { complexWorkMult, professionLabourMult, qualityShift, xpGainMult } from "./personStats.js";

// A station with old CRAFT_RECIPES work too (Tailor, Blacksmith, Brewery) does that while no tree recipe is ready.
const CRAFT_MEANWHILE: Record<string, string> = { clothes: "Weaving cloth meanwhile", tools: "Forging tools meanwhile", alcohol: "Brewing plain ale meanwhile", gold: "Carving spare stone for sale meanwhile" };

// True when no gate applies: creative with "Unlock all" on, or the test-only unlock (COLONY_UNLOCK_ALL).
export function gatesOpen(): boolean {
  return state.testUnlockAll || (state.creative && state.creativeUnlockAll);
}

// ---- items ----

// Industry extras: a station's output into the stores; coins struck at the Mint go straight into the treasury
// (MINT_GOLD_PER_COIN gold each x the grade's value, rounded down).
export function produceItem(id: ItemId, n: number, grade: number) {
  if (id !== "coins" && id !== "jewellery") return addItem(id, n, grade);
  const q = Math.min(Math.max(Math.round(grade), 1), MAX_QUALITY);
  if (id === "jewellery") return void (state.stock.luxuryItems += Math.round(n * JEWELLERY_LUXURIES * QUALITY_GRADES[q - 1].value));
  state.stock.gold += Math.floor(n * MINT_GOLD_PER_COIN * QUALITY_GRADES[q - 1].value);
}

// Industry extras: takes one of `id` of exactly `grade` (false when there is none).
export function takeItemOfGrade(id: ItemId, grade: number): boolean {
  const grades = state.progress.items[id];
  if (!grades || (grades[grade - 1] ?? 0) <= 0) return false;
  grades[grade - 1]--;
  snapshotDirty.add(state.clan.id);
  return true;
}

function itemTotals(): Partial<Record<ItemId, number>> {
  const out: Partial<Record<ItemId, number>> = {};
  for (const id of Object.keys(state.progress.items) as ItemId[]) out[id] = itemCount(id);
  for (const id of Object.keys(GEAR_ITEMS) as ItemId[]) out[id] = itemCount(id);
  for (const id of BOAT_KINDS) out[id] = itemCount(id);
  return out;
}

// ---- context ----
// Building types the table's `buildings` gates name (only these are counted).
const GATE_TILES: TileType[] = (() => {
  const set = new Set<TileType>();
  for (const row of Object.values(PROGRESSION.buildings)) {
    for (const req of [row?.requires, ...Object.values(row?.levels ?? {})]) for (const b of req?.buildings ?? []) set.add(b.tile);
  }
  return [...set];
})();

function standingLevels(): Partial<Record<number, number>> {
  const out: Partial<Record<number, number>> = {};
  const W = state.WORLD_TILES_X;
  for (const t of GATE_TILES) {
    let best = 0;
    for (const i of tileIndicesOf(t)) {
      // Another town's buildings (tileOwner) open nothing for the player.
      if (clanIdAtIndex(i) !== state.clan.id || ownerAt(i) !== 0) continue;
      best = Math.max(best, currentBuildingLevel(i % W, Math.floor(i / W), t));
    }
    if (best > 0) out[t] = best;
  }
  return out;
}

export function progressContext(): ProgressContext {
  return {
    items: itemTotals(),
    buildings: standingLevels(),
    day: Math.max(0, Math.floor(state.cycleTick / GAME_DAY_TICKS) - state.clan.foundedDay),
  };
}

function buildingLabel(tile: TileType): string {
  return PROGRESSION_BUILDING_LABEL[tile] ?? UPGRADE_NAMES[tile] ?? "That";
}

// ---- gates ----
// F22: no building is raised to a higher level before the first rank.
const upgradeRank = () => (ranksOn() && RANK_UPGRADES > (state.progress.rank ?? 0) ? [rankLine(RANK_UPGRADES)] : []);
// F24: the town rank a building waits for ("" = none, or reached).
function rankNeeded(tile: TileType): string {
  const rank = RANK_UNLOCKS[tile] ?? 0;
  return ranksOn() && rank > (state.progress.rank ?? 0) ? rankLine(rank) : "";
}
// Why placing `tile` on `current` at (tx, ty) is refused by the tree ("" = allowed). upgradeInPlace: a level-up.
export function progressionBlocker(tile: TileType, current: TileType, tx: number, ty: number, upgradeInPlace: boolean): string {
  if (gatesOpen()) return "";
  const row = PROGRESSION.buildings[tile];
  if (!upgradeInPlace) {
    const rank = rankNeeded(tile);
    if (rank && !state.progress.unlocked.includes(tile)) return `${buildingLabel(tile)} needs: ${rank}`;
    if (!row) return "";
    if (!row.requires || state.progress.unlocked.includes(tile)) return "";
    const unmet = unmetRequirements(row.requires, progressContext());
    return unmet.length > 0 ? `${buildingLabel(tile)} needs: ${unmet.join(", ")}` : "";
  }
  const next = currentBuildingLevel(tx, ty, current) + 1;
  const unmet = [...upgradeRank(), ...unmetUpgrade(tx, ty, current, next)];
  return unmet.length > 0 ? `Level ${next} ${buildingLabel(tile)} needs: ${unmet.join(", ")}` : "";
}

// Unmet gates for raising the station at (tx, ty) to `next`: the table's `levels` row, and (phase 2) the
// upgrade-by-worker rule: a staffed station's best worker must already be level `next`.
function unmetUpgrade(tx: number, ty: number, t: TileType, next: number): string[] {
  const prof = PROGRESSION.stations[t];
  const ctx = { ...progressContext(), workerLevel: prof ? workerLevelAt(tx, ty) : undefined };
  const req = { ...(PROGRESSION.buildings[t]?.levels?.[next as 2 | 3] ?? {}), ...(prof ? { workerLevel: next } : {}) };
  return unmetRequirements(req, ctx, prof ? PROFESSION_LABEL[prof] : "Worker");
}

// Building info lines (null: nothing to show): each worker's profession level and XP, the tier the station works
// at (speed, quality), and the tree gates on the next level.
export function progressionInfo(tx: number, ty: number, t: TileType): string[] | null {
  const prof = PROGRESSION.stations[t];
  const lines: string[] = [];
  const level = currentBuildingLevel(tx, ty, t);
  if (prof) {
    const workers = workersAt(tx, ty);
    for (const c of workers) {
      const xp = Math.floor(c.person!.xp?.[prof] ?? 0);
      const toNext = xpToNext(xp);
      lines.push(`${c.person!.name}: ${PROFESSION_LABEL[prof]} L${levelForXp(xp)} (${xp} XP${toNext === null ? ", master" : `, ${toNext} to next`})`);
    }
    const tier = Math.min(level, workerLevelAt(tx, ty));
    lines.push(...roundInfoLines(tx, ty));
    for (const c of workers) {
      const job = c.postX === tx && c.postY === ty ? stationJobs.get(c.id) : undefined;
      if (job) lines.push(`Making: ${PROGRESSION.items[job.recipe.output].label} (${Math.round(100 * (1 - job.left / job.total))}%)`);
    }
    if (workers.length > 0 && stationRecipes(t).length > 0 && ![...workers].some((c) => c.postX === tx && c.postY === ty && stationJobs.has(c.id))) lines.push(`${CRAFT_RECIPES[t] && [...workers].some((c) => c.state === "crafting") ? CRAFT_MEANWHILE[CRAFT_RECIPES[t]!.output] ?? "Meanwhile" : "Idle"}: ${stationIdleReason(t, level)}`);
    if (t === TileType.IronMinePost || t === TileType.RockMinePost) lines.push(depositLine(tx, ty));
    const tool=missingTradeTool(t);if(tool)lines.push("Waiting for "+PROGRESSION.items[tool].label);
    if (isBoatYard(t) && mooredLine(tx, ty)) lines.push(mooredLine(tx, ty));
    if(t===TileType.CarpentersShop) lines.push("Level 2: one in five batches saves one wood.");
    if(t===TileType.Blacksmith) lines.push("Level 3: 15% chance to improve a batch grade.");
    if (workers.length > 0) lines.push(`Works at tier ${tier} of ${level}: speed x${tierSpeed(tier).toFixed(2)}, quality ${QUALITY_GRADES[Math.min(tier, MAX_QUALITY) - 1].label}`);
  }
  if (!gatesOpen() && level < 3 && (prof || PROGRESSION.buildings[t]?.levels)) {
    const unmet = [...upgradeRank(), ...unmetUpgrade(tx, ty, t, level + 1)];
    if (unmet.length > 0) lines.push(`Level ${level + 1} needs: ${unmet.join(", ")}`);
  }
  // Agriculture extras: the Cellar's protection, an orchard's age, the starter, the iron plow.
  lines.push(...agriInfo(tx, ty, t));
  return lines.length > 0 ? lines : null;
}

// ---- workers (phase 2): XP per profession, levels, the tier a station works at ----
function workersAt(tx: number, ty: number): Colonist[] {
  const out: Colonist[] = [];
  // Rounds: a worker covering this station from another one counts as its worker.
  for (const c of colonists.values()) if ((c.postX === tx && c.postY === ty || c.person?.round?.some((s) => s.x === tx && s.y === ty)) && c.person && !c.training && !c.callUp) out.push(c);
  return out;
}

export function professionOf(c: Colonist): Profession | undefined {
  if (c.postX < 0 || c.postY < 0 || c.postX >= state.WORLD_TILES_X || c.postY >= state.WORLD_TILES_Y) return undefined;
  return PROGRESSION.stations[state.tiles[tileIndex(c.postX, c.postY)] as TileType];
}

export function workerLevel(c: Colonist): number {
  const prof = professionOf(c);
  return prof ? levelForXp(c.person?.xp?.[prof] ?? 0) : 1;
}

// This person's level in the trade of the station type `t` (rounds: not necessarily their current post).
export function workerLevelFor(c: Colonist, t: TileType): number {
  const prof = PROGRESSION.stations[t];
  return prof ? levelForXp(c.person?.xp?.[prof] ?? 0) : 1;
}

// The best level among the station's workers (0: nobody posted).
export function workerLevelAt(tx: number, ty: number): number {
  let best = 0;
  for (const c of workersAt(tx, ty)) best = Math.max(best, workerLevelFor(c, state.tiles[tileIndex(tx, ty)] as TileType));
  return best;
}

function tierSpeed(tier: number): number {
  return 1 + TIER_SPEED_BONUS * (Math.max(1, tier) - 1);
}

// The tier a worker runs its station at: min(station level, worker level), capped at 3 (= its output quality).
export function effectiveTier(c: Colonist): number {
  return Math.min(getBuildingLevel(c.postX, c.postY), workerLevel(c), MAX_QUALITY);
}

// Work-timer step per tick (1 = as before the tree): +25% per effective tier above 1. Off with COLONY_UNLOCK_ALL.
// Winter: x coldWorkMult (out in the cold without warm clothes, a cold home; 1 with seasons off).
// Industry extras: bronze tools in store speed the woodcutters, miners and diggers (BRONZE_TOOL_SPEED).
const TOOL_GRADE_SPEED=[0,.1,.2] as const;
const tradeTools=new Map(Object.entries(TRADE_TOOLS).map(([t,items])=>[Number(t),Object.entries(items!) as [ItemId,number][]]));
export function missingTradeTool(t:TileType){
 if(gatesOpen())return;
 return tradeTools.get(t)?.find(([id,n])=>itemCount(id)<n)?.[0];
}
export function tradeToolSpeed(t:TileType){
 let grade=0;for(const [id] of tradeTools.get(t)??[]){const grades=state.progress.items[id];if(grades)grade=Math.max(grade,grades[2]>0?2:grades[1]>0?1:0);}return Math.max(TOOL_GRADE_SPEED[grade], ((t===TileType.SheepPen || t===TileType.WoolFarm || t===TileType.TailorShop)&&itemCount("ironShears")>0 || t===TileType.CottonFarm && itemCount("ironScythe")>0) ? .2:0);
}
// NPC stats: x Strength for labour trades (personStats.ts; 1 at Strength 5).
// Several workers per work building: x buildingLevelWorkMult (+15% per building level above 1), outside the 1.6 clamp
// on tier + tool speed so a level-2 / level-3 building always adds its bonus.
const perkWork = (c: Colonist) => { const prof = professionOf(c); return workPerk(c.clan ?? 0, prof && PROFESSION_WORK[prof]); }; // F23
export function workSpeed(c: Colonist): number {
  if (state.testUnlockAll || !c.person) return coldWorkMult(c) * moodWorkMult(c) * mealWorkMult(c.clan ?? 0) * perkWork(c) * professionLabourMult(c, professionOf(c));
  return Math.min(1.6,tierSpeed(effectiveTier(c)) + tradeToolSpeed(state.tiles[tileIndex(c.postX,c.postY)] as TileType)) * buildingLevelWorkMult(c) * coldWorkMult(c) * moodWorkMult(c) * mealWorkMult(c.clan ?? 0) * perkWork(c) * bronzeToolMult(professionOf(c)) * professionLabourMult(c, professionOf(c));
}

// Industry extras: x BRONZE_TOOL_SPEED for tool work (felling, mining, digging) while bronze tools are in store.
const BRONZE_TOOL_PROFESSIONS: Profession[] = ["woodcutter", "miner", "digger"];
export function bronzeToolMult(prof: Profession | "hero" | undefined): number {
  if (state.testUnlockAll || !prof || (prof !== "hero" && !BRONZE_TOOL_PROFESSIONS.includes(prof))) return 1;
  const iron=prof==="woodcutter"?"ironAxe":prof==="digger"?"ironShovel":"ironPick";
  return Math.min(1.45,1+(itemCount("bronzeTools")>0?BRONZE_TOOL_SPEED-1:0)+(itemCount(iron)>0?.35:0));
}

// Once a second: every person working a station gains 1 XP in its profession (not at night, sheltering, a child,
// a trainee or levied). A level-up toasts the clan.
export function updateWorkerXp() {
  if (isNightNow()) return;
  for (const c of colonists.values()) {
    if (!c.person || c.person.child || c.training || c.callUp || c.sheltering) continue;
    // Modular building phase 4: a free villager farming a growing zone trains the farmer skill.
    const prof = professionOf(c) ?? villagerJobProfession(c);
    if (stationJobs.has(c.id)) continue; // Recipe workers earn XP on completion.
      if (!prof || (c.state === "idle" && !(prof === "herder" && keeperHasAnimals(c)))) continue;
    const xp = (c.person.xp ??= {});
    const before = levelForXp(xp[prof] ?? 0);
    xp[prof] = (xp[prof] ?? 0) + (prof === "herder" ? KEEPER_XP_PER_SECOND : 1) * xpGainMult(c, prof);
    const after = levelForXp(xp[prof]!);
    if (after > before) {
      const name = c.person.name;
      withClan(clanById(c.clan ?? 0), () => broadcastEvent("build", `${name} is now a level-${after} ${PROFESSION_LABEL[prof]}`));
    }
  }
}

// ---- station recipes (phase 3): an artisan at a tree station works the first recipe it can ----
// trade: the workshop type; ordered: the batch fills that trade's player order for the recipe (else auto-crafting).
interface StationJob { recipe: Recipe; left: number; total: number; units:number; clan:number; trade:TileType; ordered:boolean }
// Colonist id -> its job in progress (not saved: a load restarts every station's current batch).
const stationJobs = new Map<string, StationJob>();

// ---- trade orders (crafting window, PLAN-CRAFTING-2026-12-10 step 2) ----
// ONE order list per trade (workshop type) per clan, shared by every workshop of that type: Make N (a one-off amount)
// and Keep N (keep that many in store) orders, worked top to bottom before the trade's auto-crafting (every recipe
// without an order, in table order). A blocked order is skipped, not waited on. Units already being made at any
// workshop of the trade count towards an order, so several workshops never make more than it asks.
const MAX_ORDER_AMOUNT = 999;
type Order = import("@colony/shared/protocol").StationOrder;
export function tradeOrders(t: TileType, store: ClanProgress = state.progress): Order[] {
  return store.tradeOrders?.[t] ?? [];
}
// Units of `recipeId` the active clan's trade `t` has in progress for its order.
function orderedPending(t: TileType, recipeId: string): number {
  let n = 0;
  for (const [id, j] of stationJobs) {
    if (!j.ordered || j.clan !== state.clan.id || j.trade !== t || j.recipe.id !== recipeId) continue;
    // A batch whose worker died or left the trade's posts is never finished: it must not hold the order back.
    if (jobWorkerAtTrade(id, j)) n += j.units;
  }
  return n;
}
// The batch's worker still lives and holds a post of the batch's trade.
function jobWorkerAtTrade(id: string, j: StationJob): boolean {
  const w = colonists.get(id);
  return !!w && w.postX >= 0 && w.postY >= 0 && w.postX < state.WORLD_TILES_X && w.postY < state.WORLD_TILES_Y && state.tiles[tileIndex(w.postX, w.postY)] === j.trade;
}
// Once a second: a batch whose worker died, left the colony or lost the trade's post is abandoned, and its materials
// go back into its clan's store (as on a round, dropStationJob). A clan that is gone has no store: nothing is paid back
// (clanById would fall back to clan 0).
export function dropLostStationJobs() {
  for (const [id, j] of [...stationJobs]) {
    if (jobWorkerAtTrade(id, j)) continue;
    if (clans[j.clan]) withClan(clanById(j.clan), () => dropStationJob(id));
    else stationJobs.delete(id);
  }
}
// Q7.4: what the stores hold of a recipe's output (a fishers' recipe: of every fish).
const stored = (r: Recipe) => (r.output === "fishCatch" ? fishInStore() : itemCount(r.output));
// Units the order still wants started (<= 0: nothing more to start now).
function orderWants(t: TileType, o: Order, r: Recipe): number {
  const left = o.mode === "make" ? o.amount : o.mode === "keep" ? o.amount - stored(r) : 0;
  return left - orderedPending(t, r.id);
}
// Enough made already for nobody's order (autoCap).
const autoFull = (r: Recipe) => r.autoCap !== undefined && stored(r) >= r.autoCap;
// What a worker of the trade `t` considers, in order: the open player orders, then auto-crafting.
function tradeQueue(t: TileType): { recipe: Recipe; order?: Order }[] {
  const recipes = stationRecipes(t), orders = tradeOrders(t), out: { recipe: Recipe; order?: Order }[] = [];
  for (const o of orders) {
    const r = recipes.find((q) => q.id === o.recipeId);
    if (r && orderWants(t, o, r) > 0) out.push({ recipe: r, order: o });
  }
  for (const r of recipes) if (!r.orderOnly && !autoFull(r) && !orders.some((o) => o.recipeId === r.id)) out.push({ recipe: r });
  return out;
}
// Adds, changes, moves (at) or cancels (mode "auto" / amount 0) the order for recipe `r` of the trade `t`.
function putTradeOrder(store: ClanProgress, t: TileType, r: Recipe, mode: Order["mode"], amount: number, at?: number) {
  const lists = (store.tradeOrders ??= {}), list = (lists[t] ??= []);
  const i = list.findIndex((o) => o.recipeId === r.id);
  const row = i >= 0 ? list.splice(i, 1)[0] : { recipeId: r.id, mode, amount: 0 };
  if (mode !== "auto" && amount > 0) {
    if (row.mode !== mode) delete row.done;
    row.mode = mode;
    row.amount = Math.min(amount, mode === "keep" ? r.cap ?? outputCap(r.output) ?? MAX_ORDER_AMOUNT : MAX_ORDER_AMOUNT);
    list.splice(at === undefined ? (i >= 0 ? i : list.length) : Math.max(0, Math.min(list.length, at)), 0, row);
  }
  if (list.length === 0) delete lists[t];
}
// Old saves: per-building lists ("x,y" keys) become their trade's list. Same recipe at several workshops: Make amounts
// add up, Keep takes the largest; "auto" rows and finished Make rows are dropped (auto-crafting is the default now).
function migrateStationOrders(store: ClanProgress) {
  for (const [key, rows] of Object.entries(store.orders ?? {})) {
    const [x, y] = key.split(",").map(Number);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= state.WORLD_TILES_X || y >= state.WORLD_TILES_Y) continue;
    const t = state.tiles[tileIndex(x, y)] as TileType, recipes = stationRecipes(t);
    for (const o of rows ?? []) {
      const r = recipes.find((q) => q.id === o.recipeId);
      if (!r || (o.mode !== "make" && o.mode !== "keep") || !(o.amount > 0)) continue;
      const have = tradeOrders(t, store).find((q) => q.recipeId === r.id);
      if (!have) putTradeOrder(store, t, r, o.mode, o.amount);
      else if (have.mode === o.mode) have.amount = o.mode === "make" ? Math.min(MAX_ORDER_AMOUNT, have.amount + o.amount) : Math.max(have.amount, o.amount);
    }
  }
  delete store.orders;
}
// Why a recipe of the trade can't be made now ("" = it can), for the order list and building info.
function tradeRecipeBlocker(r: Recipe, info: { built: number; level: number; crafters: number; crafterLevel: number }, ordered = false): string {
  const t = r.station as TileType, prof = PROGRESSION.stations[t];
  if (info.built === 0) return `No ${buildingLabel(t)} built`;
  if (r.dish && !dishKnown(r.dish)) return "Not in your recipe book yet (try goods in the pot at a hearth)";
  const tool = missingTradeTool(t);
  if (tool) return `Waiting for a ${PROGRESSION.items[tool].label}`;
  if (info.crafters === 0) return `No ${prof ? PROFESSION_LABEL[prof] : "worker"} posted`;
  if ((r.workerLevel ?? 1) > info.crafterLevel) return `Needs a level-${r.workerLevel} ${prof ? PROFESSION_LABEL[prof] : "worker"}`;
  if ((r.stationLevel ?? 1) > info.level) return `Needs a level-${r.stationLevel} ${buildingLabel(t)}`;
  if (r.seasonsOnly && state.seasonsOff) return "Not needed (no winters)";
  if (r.cap !== undefined && stored(r) >= r.cap) return `Store full (${stored(r)}/${r.cap})`;
  const short = Object.entries(r.stock ?? {}).filter(([k, n]) => !state.creative && state.stock[k as ResourceKey] < (n ?? 0) + reserveOf(r, k, ordered)).map(([k]) => k);
  for (const [id, n] of Object.entries({ ...(r.items ?? {}), ...(r.needs ?? {}) }) as [ItemId, number][]) if (itemCount(id) < n) short.push(PROGRESSION.items[id].label);
  return short.length > 0 ? `Short of ${short.join(", ")}` : "";
}
function orderStatus(t: TileType, o: Order, r: Recipe, info: Parameters<typeof tradeRecipeBlocker>[1]): string {
  const making = orderedPending(t, r.id);
  if (making > 0) return `Making ${making}`;
  if (o.mode === "keep" && stored(r) >= o.amount) return `Stocked (${stored(r)} in store)`;
  return tradeRecipeBlocker(r, info, true) || "Ready, waiting for a free crafter";
}
const steadyCraft = (r: CraftRecipe) => ({ inputs: r.inputs as Record<string, number>, output: r.output as string, amount: r.outputAmount ?? 1, ...(r.stockCap !== undefined ? { cap: r.stockCap } : {}) });
// The active clan's trades for the crafting window.
function tradeInfos(): import("@colony/shared/protocol").TradeInfo[] {
  const clan = state.clan.id, W = state.WORLD_TILES_X;
  const crafters = new Map<TileType, { n: number; level: number }>();
  const making = new Map<TileType, string[]>();
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !c.person || c.training || c.callUp) continue;
    if (c.postX < 0 || c.postY < 0 || c.postX >= W || c.postY >= state.WORLD_TILES_Y) continue;
    const t = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
    if (stationRecipes(t).length === 0) continue;
    const row = crafters.get(t) ?? { n: 0, level: 0 };
    crafters.set(t, { n: row.n + 1, level: Math.max(row.level, workerLevelFor(c, t)) });
    const job = stationJobs.get(c.id);
    if (job) (making.get(t) ?? making.set(t, []).get(t)!).push(PROGRESSION.items[job.recipe.output].label);
  }
  return tradeTiles().map((t) => {
    let built = 0, level = 0;
    for (const i of tileIndicesOf(t)) {
      if (clanIdAtIndex(i) !== clan || ownerAt(i) !== 0) continue;
      built++;
      level = Math.max(level, currentBuildingLevel(i % W, Math.floor(i / W), t));
    }
    const cr = crafters.get(t) ?? { n: 0, level: 0 };
    const info = { built, level, crafters: cr.n, crafterLevel: cr.level };
    const recipes = stationRecipes(t);
    const orders = tradeOrders(t).flatMap((o) => {
      const r = recipes.find((q) => q.id === o.recipeId);
      return r ? [{ ...o, status: orderStatus(t, o, r, info) }] : [];
    });
    const tool = missingTradeTool(t);
    return { tile: t, ...info, ...(tool ? { tool: PROGRESSION.items[tool].label } : {}), orders, making: making.get(t) ?? [],
      ...(CRAFT_RECIPES[t] ? { steady: steadyCraft(CRAFT_RECIPES[t]) } : {}), ...(t === TileType.Blacksmith && tradeExtras.forge ? { forge: tradeExtras.forge() } : {}) };
  });
}

// Building info: the trade's orders, then its auto-crafted recipes, each with its state.
export function stationOrdersAt(x:number,y:number,t:TileType){
  const recipes=stationRecipes(t), orders=tradeOrders(t);
  const info={built:1,level:getBuildingLevel(x,y),crafters:Math.max(1,workersAt(x,y).length),crafterLevel:Math.max(1,workerLevelAt(x,y))};
  return [...orders.filter(o=>recipes.some(r=>r.id===o.recipeId)),...recipes.filter(r=>!orders.some(o=>o.recipeId===r.id)).map(r=>({recipeId:r.id,mode:"auto" as const,amount:0}))].map(o=>{const r=recipes.find(q=>q.id===o.recipeId)!;return {...o,label:r.label,status:o.mode==="auto"?(r.orderOnly?"Made to order":tradeRecipeBlocker(r,info)||(autoFull(r)?`Enough (${stored(r)}/${r.autoCap} made unasked; order more)`:"Ready")):orderStatus(t,o,r,info)};});
}
// House upgrades (crafting plan step 4): each furniture piece the next level uses up, what is in store and what the
// Carpenter has on order; `note` says why the Carpenter can't make it yet ("" when it can).
export function houseFurnitureRows(need: Partial<Record<ItemId, number>>): { rows: import("@colony/shared/protocol").HouseFurnitureRow[]; note: string } {
  const t = TileType.CarpentersShop, orders = tradeOrders(t);
  const rows = (Object.entries(need) as [ItemId, number][]).map(([id, n]) => {
    const r = stationRecipes(t).find((q) => q.output === id)!, o = orders.find((q) => q.recipeId === r.id), have = itemCount(id);
    const ordered = o?.mode === "make" ? o.amount : o?.mode === "keep" ? Math.max(0, o.amount - have) : 0;
    return { item: id, label: PROGRESSION.items[id].label, need: n, have, ordered, recipeId: r.id, ...(o && o.mode !== "auto" ? { orderMode: o.mode } : {}) };
  });
  const info = tradeInfos().find((q) => q.tile === t)!;
  const note = info.built === 0 ? "No Carpenter's Shop yet: build one (it needs a stone axe), then order the furniture here"
    : info.tool ? `The Carpenter waits for a ${info.tool}`
      : info.crafters === 0 ? "No Carpenter posted at the Carpenter's Shop yet: assign a villager there" : "";
  return { rows, note };
}
// Old per-building message: sets the order of that building's trade.
export function setStationOrder(p:Player,m:Extract<import("@colony/shared/protocol").ClientMessage,{type:"setStationOrder"}>){
 const {tx:x,ty:y}=m;
 if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=state.WORLD_TILES_X||y>=state.WORLD_TILES_Y)return;
 const i=tileIndex(x,y);
 if(clanIdAtIndex(i)!==p.clan||ownerAt(i)!==0)return;
 setTradeOrder(p,{...m,type:"setTradeOrder",tile:state.tiles[i],at:m.first?0:undefined});
}
export function setTradeOrder(p:Player,m:Extract<import("@colony/shared/protocol").ClientMessage,{type:"setTradeOrder"}>){
 if(p.dead||!["auto","make","keep"].includes(m.mode)||!Number.isSafeInteger(m.amount)||m.amount<0)return;
 if(m.at!==undefined&&!Number.isSafeInteger(m.at))return;
 const t=m.tile as TileType, r=stationRecipes(t).find(q=>q.id===m.recipeId);
 if(!r)return;
 const store=clanById(p.clan).progress;
 // `add`: on top of the order as it stands now (a move, amount 0, keeps the row's own mode).
 const row=m.add?tradeOrders(t,store).find(o=>o.recipeId===r.id):undefined, mode=row&&m.amount===0?row.mode:m.mode;
 putTradeOrder(store,t,r,mode,m.add?(row?.mode===mode?row.amount:0)+m.amount:m.amount,m.at);
 snapshotDirty.add(p.clan);
}
// What auto-crafting leaves in the stores (stockReserve). A player's own order may use it up.
const reserveOf = (r: Recipe, k: string, ordered: boolean) => (ordered ? 0 : r.stockReserve?.[k as StockKey] ?? 0);
// Q7.1: the active clan's recipe book.
export { dishKnown };
export function recipeReady(r: Recipe, ordered = false): boolean {
  if (r.dish && !dishKnown(r.dish)) return false;
  if (r.seasonsOnly && state.seasonsOff) return false;
  if (r.cap !== undefined && stored(r) >= r.cap) return false;
  if (!state.creative) for (const [k, n] of Object.entries(r.stock ?? {})) if (state.stock[k as ResourceKey] < (n ?? 0) + reserveOf(r, k, ordered)) return false;
  for (const [id, n] of Object.entries({ ...(r.items ?? {}), ...(r.needs ?? {}) }) as [ItemId, number][]) if (itemCount(id) < n) return false;
  return true;
}

// "Iron bloom: short of Charcoal; Anvil: 1 in store (enough)".
// `level`: the station's (industry extras: recipes that need a higher one say so).
export function stationIdleReason(t: TileType, level = 1): string {
  const parts = stationRecipes(t).filter((r) => !r.dish || dishKnown(r.dish)).filter((r) => !r.orderOnly || tradeOrders(t).some((o) => o.recipeId === r.id && o.mode !== "auto")).map((r) => {
    const name = PROGRESSION.items[r.output].label;
    if (r.seasonsOnly && state.seasonsOff) return `${name}: not needed (no winters)`;
    if ((r.stationLevel ?? 1) > 1 && level < r.stationLevel!) return `${name}: needs a level-${r.stationLevel} ${buildingLabel(t)}`;
    if ((r.cap !== undefined && stored(r) >= r.cap) || (autoFull(r) && !tradeOrders(t).some((o) => o.recipeId === r.id && o.mode !== "auto"))) return `${name}: ${stored(r)} in store (enough)`;
    const ordered = tradeOrders(t).some((o) => o.recipeId === r.id && o.mode !== "auto");
    const short = Object.entries(r.stock ?? {}).filter(([k, n]) => !state.creative && state.stock[k as ResourceKey] < (n ?? 0) + reserveOf(r, k, ordered)).map(([k]) => k);
    for (const [id, n] of Object.entries({ ...(r.items ?? {}), ...(r.needs ?? {}) }) as [ItemId, number][]) if (itemCount(id) < n) short.push(PROGRESSION.items[id].label);
    return short.length > 0 ? `${name}: short of ${short.join(", ")}` : `${name}: ready`;
  });
  return parts.join("; ");
}

export const hasStationJob = (id: string) => stationJobs.has(id);
// Rounds: an unfinished batch is abandoned and its materials go back into store.
export function dropStationJob(id: string) {
  const job = stationJobs.get(id);
  if (!job) return;
  stationJobs.delete(id);
  if (!state.creative) for (const [k, n] of Object.entries(job.recipe.stock ?? {})) state.stock[k as ResourceKey] += n ?? 0;
  for (const [item, n] of Object.entries(job.recipe.items ?? {}) as [ItemId, number][]) produceItem(item, n, 1);
}
// Rounds: what a station has waiting for a worker of `level`. `outputs` are what it could make now; `missing` are
// the items its blocked recipes are short of. Felling and open pasture always have work; an animal house only with chores waiting.
export function stationDemand(x: number, y: number, level: number): { kind: "none" | "work" | "make" | "keep"; outputs?: string[]; missing?: string[] } {
  const t = state.tiles[tileIndex(x, y)] as TileType;
  if (missingTradeTool(t)) return { kind: "none" };
  const recipes = stationRecipes(t);
  if (recipes.length === 0) return { kind: isAnimalHouseTile(t) && !houseHasChores(x, y) ? "none" : "work" };
  const orders = tradeOrders(t);
  const allowed = recipes.filter((r) => (r.workerLevel ?? 1) <= level && (r.stationLevel ?? 1) <= getBuildingLevel(x, y));
  const wanted = (id: string) => {
    const o = orders.find((q) => q.recipeId === id);
    if (!o || o.mode === "auto") { const q = recipes.find((x) => x.id === id)!; return q.orderOnly || autoFull(q) ? null : "work" as const; }
    const r = recipes.find((q) => q.id === id)!;
    return orderWants(t, o, r) > 0 ? o.mode : null;
  };
  const missing = allowed.filter((r) => wanted(r.id) && !recipeReady(r, wanted(r.id) !== "work")).flatMap((r) => Object.keys(r.items ?? {}));
  const ready = allowed.filter((r) => wanted(r.id) && recipeReady(r, wanted(r.id) !== "work"));
  // The older craft (tools, clothes, luxuries) fills the gaps, when it has its materials and room in store.
  const old = CRAFT_RECIPES[t];
  const oldReady = !!old && Object.entries(old.inputs).every(([k, n]) => state.stock[k as ResourceKey] >= (n ?? 0)) && (old.stockCap === undefined || state.stock[old.output] < old.stockCap);
  if (!ready.length) return { kind: oldReady ? "work" : "none", missing };
  const kinds = ready.map((r) => wanted(r.id));
  return { kind: kinds.includes("make") ? "make" : kinds.includes("keep") ? "keep" : "work", outputs: ready.map((r) => r.output), missing };
}

// XP for a finished batch: 1 per STATION_XP_SECONDS of its work (at least 1 per unit), so a trade of few, slow pieces
// (Carpenter, Mason) learns too, not only one that makes many.
// Q6.2 (was 10): a smith or potter at steady work is level 2 in a little over a day; a woodcutter was there in half of one.
export const STATION_XP_SECONDS = 5;
export const batchXp = (r: Recipe, units: number) => Math.max(units, Math.round((r.seconds ?? 30) / STATION_XP_SECONDS));

// Called by updateArtisan; false when the post is not a tree station (the old CRAFT_RECIPES path runs).
export function updateStationWork(c: Colonist): boolean {
  const trade = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
  if (stationRecipes(trade).length === 0) return false;
  c.state = "crafting";
  let job = stationJobs.get(c.id);
  if (!job) {
    // Player orders first (a blocked one is skipped), then auto-crafting.
    const pick = tradeQueue(trade).find(({ recipe: rc, order }) => (rc.workerLevel ?? 1) <= workerLevel(c) && (rc.stationLevel ?? 1) <= getBuildingLevel(c.postX, c.postY) && recipeReady(rc, !!order));
    if (!pick) {
      // Winter: a Tailor with no garment to sew weaves cloth (the old CRAFT_RECIPES path) meanwhile.
      if (CRAFT_RECIPES[trade]) return false;
      c.state = "idle";
      return true;
    }
    const r = pick.recipe;
    // Inputs are taken when the batch starts.
    if (!state.creative) for (const [k, n] of Object.entries(r.stock ?? {})) state.stock[k as ResourceKey] -= n ?? 0;
    for (const [id, n] of Object.entries(r.items ?? {}) as [ItemId, number][]) takeItem(id, n);
    if(!state.creative && r.station===TileType.CarpentersShop && workerLevel(c)>=2 && r.stock?.wood && Math.random()<.2)state.stock.wood++;
    const total = state.instantBuild ? 1 : Math.max(1, Math.round((r.seconds ?? 30) * clayDigSecondsMult(trade, c.postX, c.postY) * TICK_RATE));
    // An order's batch makes only what the order still wants (a Make 1 of a 4-brick recipe makes 1).
    const units = pick.order ? Math.min(r.amount, orderWants(trade, pick.order, r)) : r.amount;
    job = { recipe: r, left: total, total, units, clan: state.clan.id, trade, ordered: !!pick.order };
    stationJobs.set(c.id, job);

  }
  // Modular building phase 2: a station in a workshop room works faster (or slower) by the room's quality.
  const room = workshopEffectAt(c.postX, c.postY);
  // Deep mines: an infested / closed mine yields nothing (its miner has fled or waits), bad air halves the pace.
  const mine = mineWorkMult(c.postX, c.postY);
  if (mine <= 0) {
    c.state = "idle";
    return true;
  }
  job.left -= workSpeed(c) * room.speed * mine * complexWorkMult(c, job.recipe);
  if (job.left <= 0) {
    stationJobs.delete(c.id);
    // Output grade = the tier the station works at (a Blast furnace with a level-2 smelter makes Good blooms); a
    // good workshop room adds a grade (at most Fine).
    // Industry extras: lead glaze (gradeBonus); coins go to the treasury (produceItem).
    // A Make order counts down (the trade's current row: the player may have changed it meanwhile); done, it goes.
    const row=job.ordered?tradeOrders(job.trade).find(o=>o.recipeId===job!.recipe.id):undefined;
    if(row?.mode==="make"){row.amount-=job.units;row.done=(row.done??0)+job.units;if(row.amount<=0)putTradeOrder(state.progress,job.trade,job.recipe,"auto",0);}
    const prof=professionOf(c);
    if (prof && c.person) {
      const xp=c.person.xp ??= {}, before=workerLevel(c);
      xp[prof]=(xp[prof]??0)+batchXp(job.recipe,job.units)*Math.max(job.recipe.workerLevel??1,job.recipe.stationLevel??1)*xpGainMult(c,prof);
      const after=workerLevel(c); if(after>before) broadcastEvent("build", c.person.name+" is now a level-"+after+" "+PROFESSION_LABEL[prof]);
    }
    const made = job.recipe.output;
    if (made === "fishCatch") {
      dockLands(c.postX, c.postY, job.units);
      return true;
    }
    if (isBoatKind(made)) {
      for (let i = 0; i < job.units; i++) launchBoat(made, c.postX, c.postY, trade);
      broadcastEvent("build", `${PROGRESSION.items[made].label} finished: it is moored by the ${buildingLabel(trade)}`);
      return true;
    }
    // NPC stats: Intelligence now and then lifts (or, below 5, drops) the grade (personStats.ts qualityShift).
    produceItem(job.recipe.output, job.units + depositExtra(c), Math.min(3, effectiveTier(c) + room.grade + (job.recipe.stock?.wool ? fineWool(job.recipe.stock.wool, state.stock.wool + job.recipe.stock.wool) : 0) + (job.recipe.gradeBonus ?? 0) + (prof==="smith" && workerLevel(c)>=3 && Math.random()<.15?1:0) + qualityShift(c) + moodGradeBonus(c)));
  }
  return true;
}

// ---- food (phase 4) ----
// Dawn: food items are eaten before grain / meat / fruit, best first. Returns the food units still needed.
// Agriculture extras: not the preserved ones (agri.ts eatPreservedFood, after the grain / meat / fruit).
export function eatFoodItems(needed: number): number {
  for (const f of FOOD_ITEMS) {
    if (f.preserved) continue;
    while (needed > 0 && itemCount(f.id) > 0) {
      takeItem(f.id, 1);
      needed -= f.food;
    }
  }
  return Math.max(0, Math.ceil(needed));
}

// Colony happiness bonus from baked food in store (a variety bonus on top of grain / meat / fruit): bread +8
// (+2 per grade above Poor of the best bread), flatbread +3. 0 with COLONY_UNLOCK_ALL.
export function foodHappinessBonus(): number {
  if (state.testUnlockAll) return 0;
  let bonus = 0;
  for (const f of FOOD_ITEMS) if (itemCount(f.id) > 0) bonus = Math.max(bonus, f.happiness);
  const bread = state.progress.items.bread ?? [];
  const best = bread[2] > 0 ? 3 : bread[1] > 0 ? 2 : 1;
  if (itemCount("bread") > 0) bonus += (best - 1) * 2;
  return bonus;
}

// Clay pit and pottery: tableware in store (TABLEWARE_MIN+ pieces) adds TABLEWARE_HAPPINESS, +1 per grade above Poor of
// the best piece. 0 with COLONY_UNLOCK_ALL.
export function tablewareHappinessBonus(): number {
  if (state.testUnlockAll || itemCount("tableware") < TABLEWARE_MIN) return 0;
  const t = state.progress.items.tableware ?? [];
  return TABLEWARE_HAPPINESS + (t[2] > 0 ? 2 : t[1] > 0 ? 1 : 0);
}

// ---- deposits and prospecting (phase 3) ----
// Every ore / stone deposit has a richness 1-3 (a stable hash of its tile; 50% poor, 35% fair, 15% rich), hidden
// until a prospector has surveyed it. A known fair / rich deposit yields +50% / +100% to its mine.
export const PROSPECT_RADIUS_TILES = 16;
export const PROSPECT_TICKS = TICK_RATE * 150;
const RICHNESS_LABEL = ["poor", "fair", "rich"];

export function depositRichness(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263 + state.worldNoiseSalt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const u = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  return u < 0.5 ? 1 : u < 0.85 ? 2 : 3;
}

export function depositKnown(x: number, y: number): boolean {
  const p = state.progress.prospected ?? [];
  for (let i = 0; i + 2 < p.length; i += 3) if (Math.hypot(p[i] - x, p[i + 1] - y) <= p[i + 2]) return true;
  return false;
}

function depositLine(tx: number, ty: number): string {
  if (!depositKnown(tx, ty)) return "Deposit: unknown (send a prospector from the Build panel)";
  const r = depositRichness(tx, ty);
  return `Deposit: ${RICHNESS_LABEL[r - 1]} (${r}/3)${r > 1 ? `, +${(r - 1) * 50}% yield` : ""}`;
}

// Mine yield bonus: called after each load a miner delivers; a known fair deposit adds 1 every 2nd load, a rich one
// 1 every load.
const richCarry = new Map<string, number>();
export function depositBonus(c: Colonist, resource: "iron" | "rock") {
  state.stock[resource] += depositExtra(c);
}
// The whole extra units a known fair / rich deposit adds to this load (0 off a mine or unknown): the Quarry and the
// Mine (its layers' batches too).
export function depositExtra(c: Colonist): number {
  const t = state.tiles[tileIndex(c.postX, c.postY)] as TileType;
  if ((t !== TileType.IronMinePost && t !== TileType.RockMinePost) || !depositKnown(c.postX, c.postY)) return 0;
  const extra = (richCarry.get(c.id) ?? 0) + (depositRichness(c.postX, c.postY) - 1) * 0.5;
  const whole = Math.floor(extra);
  richCarry.set(c.id, extra - whole);
  return whole;
}

function prospectShort(): string {
  if (state.progress.prospecting) return "A prospector is already out";
  if (!gatesOpen() && (itemCount("stonePick") < 1 || itemCount("stoneKnife") < 1)) return "Needs a Stone pick and a Stone knife";
  if (townCentersOfClan(state.clan.id).length === 0) return "No Town Center";
  return "";
}

// `prospect` message: a prospector surveys PROSPECT_RADIUS_TILES around the player's nearest Town Center for
// PROSPECT_TICKS; then every deposit there shows its richness.
export function handleProspect(player: Player) {
  const why = prospectShort();
  if (why) {
    sendEvent(player, "build", why);
    return;
  }
  const at = tileOfPixel(player.x, player.y);
  const tc = townCentersOfClan(state.clan.id).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
  state.progress.prospecting = { x: tc.x, y: tc.y, untilTick: state.cycleTick + (state.instantBuild ? TICK_RATE : PROSPECT_TICKS) };
  snapshotDirty.add(state.clan.id);
  sendEvent(player, "build", `A prospector sets out from ${tc.name ?? "the Town Center"}`);
}

// Once a second: a prospector whose survey is done reports.
export function updateProspecting() {
  forEachClan(() => {
    const job = state.progress.prospecting;
    if (!job || state.cycleTick < job.untilTick) return;
    state.progress.prospecting = undefined;
    (state.progress.prospected ??= []).push(job.x, job.y, PROSPECT_RADIUS_TILES);
    const counts = [0, 0, 0];
    for (const t of [TileType.IronOre, TileType.Rock, TileType.IronMinePost, TileType.RockMinePost]) {
      for (const i of tileIndicesOf(t)) {
        const x = i % state.WORLD_TILES_X;
        const y = Math.floor(i / state.WORLD_TILES_X);
        if (Math.hypot(x - job.x, y - job.y) <= PROSPECT_RADIUS_TILES) counts[depositRichness(x, y) - 1]++;
      }
    }
    snapshotDirty.add(state.clan.id);
    broadcastEvent("build", `Prospector's report: ${counts[2]} rich, ${counts[1]} fair, ${counts[0]} poor deposits nearby (click a mine to see its richness)`);
  });
}

// Old saves (grandfathering): a worker with no XP in its profession gets the XP of its station's level, so every
// station keeps working at the tier it had.
function grandfatherWorkers(clanId: number) {
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clanId || !c.person) continue;
    const prof = professionOf(c);
    if (!prof || c.person.xp?.[prof] !== undefined) continue;
    (c.person.xp ??= {})[prof] = WORKER_XP_LEVELS[Math.min(getBuildingLevel(c.postX, c.postY), WORKER_XP_LEVELS.length) - 1];
  }
}

// An accepted placement: the building type stays unlocked from now on.
export function markUnlocked(tile: TileType) {
  if (!PROGRESSION.buildings[tile]?.requires || state.progress.unlocked.includes(tile)) return;
  state.progress.unlocked.push(tile);
  snapshotDirty.add(state.clan.id);
}

// ---- hand crafting (the knapping spot: no building, instant) ----
function recipeShort(r: Recipe): string {
  if (!state.creative) {
    for (const [k, n] of Object.entries(r.stock ?? {})) if (state.stock[k as ResourceKey] < (n ?? 0)) return `Not enough ${k}`;
  }
  for (const [id, n] of Object.entries(r.items ?? {}) as [ItemId, number][]) if (itemCount(id) < n) return `Needs ${n} ${PROGRESSION.items[id].label}`;
  // Gap closure G6: kept items a hand recipe needs (shears: a stone knife; milk pail: carpenter's tools).
  for (const [id, n] of Object.entries(r.needs ?? {}) as [ItemId, number][]) if (itemCount(id) < n) return `Needs a ${PROGRESSION.items[id].label} in the stores`;
  // The same cap as a station's worker (no uncapped fallback by hand).
  const cap = outputCap(r.output);
  if (cap !== undefined && stored(r) >= cap) return `${PROGRESSION.items[r.output].label}: ${stored(r)} in store (enough: the cap is ${cap})`;
  return "";
}

export function handleCraftItem(player: Player, recipeId: unknown) {
  const r = typeof recipeId === "string" ? recipeById(recipeId) : undefined;
  if (!r || r.station !== "hand") return;
  const why = recipeShort(r);
  if (why) {
    sendEvent(player, "build", why);
    return;
  }
  if (!state.creative) for (const [k, n] of Object.entries(r.stock ?? {})) state.stock[k as ResourceKey] -= n ?? 0;
  for (const [id, n] of Object.entries(r.items ?? {}) as [ItemId, number][]) takeItem(id, n);
  addItem(r.output, r.amount, 1);
  sendEvent(player, "build", `Crafted: ${PROGRESSION.items[r.output].label}${r.amount > 1 ? ` x${r.amount}` : ""}`);
}

// ---- snapshot (recomputed once a second per clan, or at once after a change) ----
const snapshotCache = new Map<number, { tick: number; snap: ProgressionSnapshot }>();

export function progressionSnapshot(): ProgressionSnapshot {
  const id = state.clan.id;
  const hit = snapshotCache.get(id);
  if (hit && !snapshotDirty.has(id) && Math.abs(state.cycleTick - hit.tick) < TICK_RATE) return hit.snap;
  snapshotDirty.delete(id);
  const snap = buildSnapshot();
  snapshotCache.set(id, { tick: state.cycleTick, snap });
  return snap;
}

const CHAIN_TILES = chainBuildingTiles();

function buildSnapshot(): ProgressionSnapshot {
  const open = gatesOpen();
  const items: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(state.progress.items)) if (v && v.some((n) => n > 0)) items[k] = [...v];
  for (const id of Object.keys(GEAR_ITEMS) as ItemId[]) if (itemCount(id) > 0) items[id] = [itemCount(id), 0, 0];
  for (const id of BOAT_KINDS) if (itemCount(id) > 0) items[id] = [itemCount(id), 0, 0];
  const locked: Record<number, string[]> = {};
  const next: string[] = [];
  if (!open) {
    const ctx = progressContext();
    const rows: { tile: TileType; unmet: string[] }[] = [];
    for (const [key, row] of Object.entries(PROGRESSION.buildings)) {
      const tile = Number(key) as TileType;
      if (!row?.requires || state.progress.unlocked.includes(tile)) continue;
      const unmet = unmetRequirements(row.requires, ctx);
      if (unmet.length > 0) {
        locked[tile] = unmet;
        rows.push({ tile, unmet });
      }
    }
    for (const key of Object.keys(RANK_UNLOCKS)) {
      const tile = Number(key) as TileType, rank = rankNeeded(tile);
      if (rank && !state.progress.unlocked.includes(tile)) locked[tile] = [rank, ...(locked[tile] ?? [])];
    }
    const handLabels = new Set(PROGRESSION.recipes.filter((r) => r.station === "hand").map((r) => PROGRESSION.items[r.output].label));
    // Nearest first: fewest unmet gates; a gate you can craft by hand right now counts half.
    const distance = (r: { unmet: string[] }) => r.unmet.reduce((n, u) => n + (handLabels.has(u) ? 0.5 : 1), 0);
    rows.sort((a, b) => distance(a) - distance(b));
    for (const row of rows.slice(0, 4)) {
      const how = row.unmet.map((u) => (handLabels.has(u) ? `${u} (craft by hand)` : u === PROGRESSION.items.hide.label || u.endsWith(` ${PROGRESSION.items.hide.label}`) ? `${u} (Hunter's Hut kills)` : u));
      next.push(`${buildingLabel(row.tile)}: needs ${how.join(", ")}`);
    }
    const tip = tavernTip();
    if (tip) next.unshift(tip);
    if (rows.length === 0) next.push("Every building in the tree is open. Train your workers to raise station tiers.");
  }
  const crafts = PROGRESSION.recipes
    .filter((r) => r.station === "hand")
    .map((r) => {
      const why = recipeShort(r);
      return { id: r.id, label: r.label, cost: recipeCostText(r), ok: why === "", ...(why ? { why } : {}) };
    });
  const built: number[] = [];
  for (const t of CHAIN_TILES) if (tileIndicesOf(t).some((i) => clanIdAtIndex(i) === state.clan.id && ownerAt(i) === 0)) built.push(t);
  const why = prospectShort();
  const prospect = { label: state.progress.prospecting ? "Prospector out surveying" : "Send a prospector (stone pick + knife)", ok: why === "", reason: why };
  const modeTips = modeTipsLeft(), check = winterCheck();
  const rank = rankHooks.view();
  return { ...(rank ? { rank } : {}), ...(modeTips ? { modeTips } : {}), ...(check ? { winterCheck: check } : {}), open, items, locked, next, crafts, prospect, built, trades: tradeInfos() };
}

// ---- saves ----
export function progressForSave(c: Clan): ClanProgress {
  return {
    items: Object.fromEntries(Object.entries(c.progress.items).map(([k, v]) => [k, [...(v ?? [])]])),
    ...(c.progress.bloodRaid?{bloodRaid:{...c.progress.bloodRaid}}:{}),
    ...(c.progress.raidDay !== undefined ? { raidDay: c.progress.raidDay } : {}),
    ...(c.progress.tradeOrders?{tradeOrders:structuredClone(c.progress.tradeOrders)}:{}),
    unlocked: [...c.progress.unlocked],
    prospected: [...(c.progress.prospected ?? [])],
    ...(c.progress.prospecting ? { prospecting: { ...c.progress.prospecting } } : {}),
    ...(c.progress.winter ? { winter: { day: c.progress.winter.day, cold: [...c.progress.winter.cold], carry: c.progress.winter.carry } } : {}),
    ...(c.progress.agri ? { agri: agriForSave(c.progress.agri) } : {}),
    ...(c.progress.settledDay !== undefined ? { settledDay: c.progress.settledDay } : {}),
    ...(c.progress.smallDays ? { smallDays: c.progress.smallDays } : {}),
    ...(c.progress.prison?.length ? { prison: c.progress.prison } : {}),
    ...(c.progress.rank ? { rank: c.progress.rank } : {}),
    ...(c.progress.rankDone?.length ? { rankDone: [...c.progress.rankDone] } : {}),
    ...(c.progress.newcomers ? { newcomers: { ...c.progress.newcomers } } : {}),
    ...(sanitizeDirector(c.progress.director) ? { director: sanitizeDirector(c.progress.director) } : {}),
    ...(sanitizeModBuildings(c.progress.modBuildings) ? { modBuildings: sanitizeModBuildings(c.progress.modBuildings) } : {}),
    ...(sanitizeCrusade(c.progress.crusade) ? { crusade: sanitizeCrusade(c.progress.crusade) } : {}),
    ...(c.progress.tavernTold ? { tavernTold: true } : {}),
    ...(sanitizeReign(c.progress.reign) ? { reign: sanitizeReign(c.progress.reign) } : {}),
    ...(c.progress.recipeBook?.length ? { recipeBook: [...c.progress.recipeBook] } : {}),
    ...(sanitizeModeTips(c.progress.modeTips).length ? { modeTips: sanitizeModeTips(c.progress.modeTips) } : {}),
    ...(c.progress.firstRaid !== undefined ? { firstRaid: c.progress.firstRaid } : {}),
    ...(c.progress.winterPrepYear !== undefined ? { winterPrepYear: c.progress.winterPrepYear } : {}),
    ...(sanitizeRoles(c.progress.roles) ? { roles: sanitizeRoles(c.progress.roles) } : {}),
    ...(sanitizeSteward(c.progress.steward) ? { steward: sanitizeSteward(c.progress.steward) } : {}),
    ...(sanitizeHostCamps(c.progress.hostCamps) ? { hostCamps: sanitizeHostCamps(c.progress.hostCamps) } : {}),
    ...(sanitizeBoats(c.progress.boats) ? { boats: sanitizeBoats(c.progress.boats) } : {}),
    ...(sanitizeLogistics(c.progress.logistics) ? { logistics: sanitizeLogistics(c.progress.logistics) } : {}),
    ...(sanitizeSpoils(c.progress.spoils) ? { spoils: sanitizeSpoils(c.progress.spoils) } : {}),
    ...(sanitizeRenown(c.progress.renown) ? { renown: sanitizeRenown(c.progress.renown) } : {}),
    ...(c.progress.taverns?.length ? { taverns: sanitizeTaverns(c.progress.taverns) } : {}),
    ...(sanitizeMini(c.progress.minigames) ? { minigames: sanitizeMini(c.progress.minigames) } : {}),
  };
}

// Saves from before the tree are grandfathered: every gated building type the clan owns stays unlocked, and the
// starter kit is in the store.
export function restoreProgress(c: Clan, saved: ClanProgress | undefined) {
  snapshotCache.delete(c.id);
  if (saved) {
    c.progress = { items: {}, orders:structuredClone(saved.orders??{}), tradeOrders:structuredClone(saved.tradeOrders??{}), unlocked: [...(saved.unlocked ?? [])], prospected: [...(saved.prospected ?? [])], prospecting: saved.prospecting };
    if(saved.bloodRaid)c.progress.bloodRaid={...saved.bloodRaid};
    if (typeof saved.raidDay === "number") c.progress.raidDay = saved.raidDay;
    // Crafting window: old per-building orders join their trade's list (the map is loaded by now).
    migrateStationOrders(c.progress);
    const w = saved.winter;
    if (w && typeof w.day === "number" && Array.isArray(w.cold)) c.progress.winter = { day: w.day, cold: w.cold.filter((k) => typeof k === "string"), carry: Number(w.carry) || 0 };
    if (typeof saved.settledDay === "number") c.progress.settledDay = saved.settledDay;
    if (typeof saved.smallDays === "number") c.progress.smallDays = saved.smallDays;
    if (sanitizeReign(saved.reign)) c.progress.reign = sanitizeReign(saved.reign);
    c.progress.prison = sanitizePrison(saved.prison, (saved.spoils as { captives?: unknown } | undefined)?.captives);
    c.progress.clearings = sanitizeClearings(saved.clearings);
    if (typeof saved.rank === "number" && saved.rank > 0) c.progress.rank = Math.min(RANK_NAMES.length - 1, Math.floor(saved.rank));
    if (Array.isArray(saved.rankDone)) c.progress.rankDone = (RANK_GOALS[c.progress.rank ?? 0] ?? []).map((g) => g.count as string).filter((k) => saved.rankDone!.includes(k));
    if (Number.isFinite(saved.newcomers?.next)) c.progress.newcomers = { next: Number(saved.newcomers!.next), came: Number(saved.newcomers!.came) || 0 };
    if (sanitizeDirector(saved.director)) c.progress.director = sanitizeDirector(saved.director);
    if (sanitizeModBuildings(saved.modBuildings)) c.progress.modBuildings = sanitizeModBuildings(saved.modBuildings);
    if (sanitizeCrusade(saved.crusade)) c.progress.crusade = sanitizeCrusade(saved.crusade);
    if (saved.tavernTold === true) c.progress.tavernTold = true;
    const book = Array.isArray(saved.recipeBook) ? DISH_IDS.filter((d) => saved.recipeBook!.includes(d)) : [];
    if (book.length) c.progress.recipeBook = book;
    if (sanitizeModeTips(saved.modeTips).length) c.progress.modeTips = sanitizeModeTips(saved.modeTips);
    if (typeof saved.firstRaid === "number") c.progress.firstRaid = saved.firstRaid;
    if (typeof saved.winterPrepYear === "number") c.progress.winterPrepYear = saved.winterPrepYear;
    const agri = sanitizeAgri(saved.agri);
    if (agri) c.progress.agri = agri;
    const roles = sanitizeRoles(saved.roles);
    if (roles) c.progress.roles = roles;
    const steward = sanitizeSteward(saved.steward);
    if (steward) c.progress.steward = steward;
    const hostCamps = sanitizeHostCamps(saved.hostCamps);
    if (hostCamps) c.progress.hostCamps = hostCamps;
    const boats = sanitizeBoats(saved.boats);
    if (boats) c.progress.boats = boats;
    const logistics = sanitizeLogistics(saved.logistics);
    if (logistics) c.progress.logistics = logistics;
    const spoils = sanitizeSpoils(saved.spoils);
    if (spoils) c.progress.spoils = spoils;
    const renown = sanitizeRenown(saved.renown);
    if (renown) c.progress.renown = renown;
    const mini = sanitizeMini(saved.minigames);
    if (mini) c.progress.minigames = mini;
    const inns = sanitizeTaverns(saved.taverns);
    if (inns) c.progress.taverns = inns;
    for (const [k, v] of Object.entries(saved.items ?? {})) c.progress.items[k as ItemId] = [0, 1, 2].map((i) => v?.[i] ?? 0);
    return;
  }
  c.progress = newClanProgress();
  grandfatherWorkers(c.id);
  for (const key of Object.keys(PROGRESSION.buildings)) {
    const tile = Number(key) as TileType;
    if (tileIndicesOf(tile).some((i) => clanIdAtIndex(i) === c.id)) c.progress.unlocked.push(tile);
  }
}

export function resetProgressCache() {
  snapshotCache.clear();
  snapshotDirty.clear();
  stationJobs.clear();
  richCarry.clear();
}

// testHook "progression": the active clan's tree state.
export function progressionDebug() {
  return { open: gatesOpen(), unlocked: [...state.progress.unlocked], items: itemTotals(), ctx: progressContext(), prospected: [...(state.progress.prospected ?? [])] };
}
