// Q3.4 Army upkeep and logistics. Every soldier eats and draws a wage each dawn: a mercenary (hired from a town,
// townLedger.ts `hired`) the full TROOPS wage of its kind, your own trained soldiers OWN_WAGE_SHARE of it; riders eat
// more (ARMY_RATION); a quartermaster cuts the army's food waste (companionRoles.ts quartermasterFoodMult) and
// speeds resupply. Soldiers away from home (beyond ARMY_HOME_RANGE_TILES of every Town Center of the clan) eat from
// the army's pack, which holds at most the carry capacity (backs, pack mules, army wagons, Cellars at home) and
// refills from the stores each dawn. Campaign (Q4b.5) builds its supplies on this. The dawn itself runs in
// colonists.ts (meal: armyFoodDawn) and townRecruit.ts (wages: townWagesDawn); the numbers are in constants.ts.
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { TROOPS, type ArmyDays, type ArmyUpkeep, type TroopKind } from "@colony/shared/towns";
import type { Colonist } from "./types.js";
import { colonists, heroProfiles, state, type Clan } from "./state.js";
import { hired } from "./townLedger.js";
import { unitOnRoad } from "./onRoad.js";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAtIndex, inClan } from "./clans.js";
import { quartermasterFoodMult, roleHolder, roleLevel } from "./companionRoles.js";
import { isAbbeyClergy, isSoldierKind } from "./unitKinds.js";
import {
  ARMY_CARRY_PER_MULE, ARMY_CARRY_PER_SOLDIER, ARMY_CARRY_PER_STOREHOUSE, ARMY_CARRY_PER_WAGON, ARMY_HOME_RANGE_TILES,
  ARMY_MULE_COST, ARMY_RATION, ARMY_RESUPPLY_SHARE, ARMY_WAGON_COST, FOOD_PER_COLONIST_PER_DAY, HERO_KEY_PREFIX,
  OWN_WAGE_SHARE, QM_RESUPPLY_PER_LEVEL,
} from "./constants.js";

type SoldierKind = keyof typeof ARMY_RATION;
const round1 = (v: number) => Math.round(v * 10) / 10;

export const logisticsOf = (c: Clan = state.clan) => (c.progress.logistics ??= { mules: 0, wagons: 0, pack: 0 });

// The active clan's soldiers on the map (levies are their vassal's; Abbey clergy are not the colony's). `extra`:
// soldiers off the map in a room (followers.ts), which draw wages but eat nothing, as before.
export function armySoldiers(extra: Colonist[] = []): Colonist[] {
  return [...colonists.values(), ...extra].filter((c) => isSoldierKind(c.kind) && inClan(c) && !c.levyOf && !isAbbeyClergy(c));
}
export const isMercenary = (c: Colonist) => hired.has(c.id);

// The rates by kind, for the clans' soldiers and NPC towns' alike (Q3.11 townUpkeep.ts): gold a dawn (a mercenary's
// full TROOPS wage, an own soldier's OWN_WAGE_SHARE of it) and food units a dawn before any quartermaster.
export function troopWage(kind: string, mercenary: boolean): number {
  const base = TROOPS[kind as TroopKind]?.wage ?? 0;
  return mercenary ? base : base * OWN_WAGE_SHARE;
}
export const troopRation = (kind: string) => (ARMY_RATION[kind as SoldierKind] ?? 1) * FOOD_PER_COLONIST_PER_DAY;

// Gold a dawn: a mercenary's full wage, your own soldier's share of it (fractions add up over the army).
export const soldierWage = (c: Colonist) => troopWage(c.kind, isMercenary(c));
// Food units a dawn, after the quartermaster's saving.
export const soldierRation = (c: Colonist) => troopRation(c.kind) * quartermasterFoodMult();

// Away: farther than ARMY_HOME_RANGE_TILES from every Town Center of the clan. A clan with none is home everywhere.
export function isAway(c: Colonist): boolean {
  const tcs = state.townCenters.filter((t) => (t.clan ?? 0) === (c.clan ?? 0));
  if (!tcs.length) return false;
  const tx = c.x / TILE_SIZE, ty = c.y / TILE_SIZE;
  return tcs.every((t) => Math.hypot(t.x - tx, t.y - ty) > ARMY_HOME_RANGE_TILES);
}

// Carry capacity in food units: each soldier's back, pack mules, army wagons, and Cellars at home (storehouses).
export function carryCapacity(soldiers: number, c: Clan = state.clan) {
  const l = logisticsOf(c), stores = tileIndicesOf(TileType.Cellar).filter((i) => clanIdAtIndex(i) === c.id).length;
  const parts = {
    backs: soldiers * ARMY_CARRY_PER_SOLDIER * FOOD_PER_COLONIST_PER_DAY,
    mules: l.mules * ARMY_CARRY_PER_MULE * FOOD_PER_COLONIST_PER_DAY,
    wagons: l.wagons * ARMY_CARRY_PER_WAGON * FOOD_PER_COLONIST_PER_DAY,
    stores: stores * ARMY_CARRY_PER_STOREHOUSE * FOOD_PER_COLONIST_PER_DAY,
  };
  return { ...parts, storehouses: stores, total: parts.backs + parts.mules + parts.wagons + parts.stores };
}
// Share of the capacity the pack refills each dawn: faster with a better quartermaster.
export const resupplyShare = (c: Clan = state.clan) => Math.min(1, ARMY_RESUPPLY_SHARE + QM_RESUPPLY_PER_LEVEL * roleLevel("quartermaster", c));

// Dawn, after the home meal: the pack refills from the stores (grain, fruit, then meat) toward the capacity, then the
// soldiers away eat from it, in order, while it lasts. Returns those it could not feed.
export function packMeal(away: Colonist[], soldiers: number): Set<Colonist> {
  const l = logisticsOf(), unfed = new Set<Colonist>();
  const cap = carryCapacity(soldiers).total;
  // Whole food units only: the stores stay whole numbers.
  let room = Math.floor(Math.min(Math.max(0, cap - l.pack), cap * resupplyShare()));
  for (const key of ["grain", "fruit", "meat"] as const) {
    const take = Math.min(room, Math.max(0, Math.floor(state.stock[key])));
    state.stock[key] -= take;
    l.pack += take;
    room -= take;
  }
  for (const c of away) {
    const want = soldierRation(c);
    if (l.pack + 1e-9 >= want) l.pack -= want;
    else unfed.add(c);
  }
  l.pack = round1(l.pack);
  return unfed;
}

// Q4.1: one soldier's upkeep. The party screen's rows and every total of the Towns window come from this one list,
// so the two cannot differ. Soldiers off the map in a room draw wages but eat nothing; `unpaid` is the mercenary's
// ledger count, else the own soldier's.
export interface SoldierUpkeep { c: Colonist; mercenary: boolean; onMap: boolean; away: boolean; food: number; wage: number; unpaid: number; unfed: number }
export function soldierUpkeep(extra: Colonist[] = []): SoldierUpkeep[] {
  return armySoldiers(extra).map((c) => {
    // Q4b.2: a host on the road eats like one on the map.
    const onMap = colonists.has(c.id) || !!unitOnRoad(c.id);
    return {
      c, mercenary: isMercenary(c), onMap, away: onMap && isAway(c), food: onMap ? soldierRation(c) : 0, wage: soldierWage(c),
      unpaid: hired.get(c.id)?.unpaid ?? c.unpaidDays ?? 0, unfed: c.unfedDays ?? 0,
    };
  });
}

// Q3.12: days of food (the stores' days, `storeDays`, from the food snapshot), of pack for soldiers away, and of gold.
export function armyDays(storeDays: number | null, extra: Colonist[] = [], rows = soldierUpkeep(extra)): ArmyDays {
  let awayFood = 0, wages = 0;
  for (const r of rows) {
    if (r.away) awayFood += r.food;
    wages += r.wage;
  }
  const days = (have: number, need: number) => (need > 0 ? Math.floor((Math.max(0, have) / need) * 10) / 10 : null);
  return { foodDays: storeDays, packDays: days(logisticsOf().pack, awayFood), goldDays: state.creative ? null : days(state.stock.gold ?? 0, wages) };
}

// The Towns window's army upkeep: food and wages a day for the whole army, by kind and by mercenary / own.
export function armyUpkeepView(extra: Colonist[] = [], storeDays: number | null = null, list = soldierUpkeep(extra)): ArmyUpkeep {
  const rows = new Map<string, ArmyUpkeep["rows"][number]>();
  let food = 0, wages = 0, away = 0, unpaid = 0, unfed = 0;
  for (const s of list) {
    const row = rows.get(s.c.kind) ?? { kind: s.c.kind as TroopKind, hired: 0, own: 0, food: 0, wages: 0 };
    if (s.mercenary) row.hired++;
    else row.own++;
    row.food += s.food;
    row.wages += s.wage;
    food += s.food;
    wages += s.wage;
    if (s.away) away++;
    if (s.unpaid > 0) unpaid++;
    if (s.unfed > 0) unfed++;
    rows.set(s.c.kind, row);
  }
  const cap = carryCapacity(list.length), l = logisticsOf(), qm = roleHolder("quartermaster");
  return {
    rows: [...rows.values()].map((r) => ({ ...r, food: round1(r.food), wages: round1(r.wages) })),
    ...armyDays(storeDays, extra, list), soldiers: list.length, food: Math.ceil(food), wages: Math.ceil(wages), away, unpaid, unfed,
    pack: Math.floor(l.pack), capacity: Math.floor(cap.total), resupply: Math.floor(cap.total * resupplyShare()),
    carry: { backs: Math.floor(cap.backs), mules: Math.floor(cap.mules), wagons: Math.floor(cap.wagons), stores: Math.floor(cap.stores) },
    mules: l.mules, wagons: l.wagons, storehouses: cap.storehouses, muleCost: ARMY_MULE_COST, wagonCost: ARMY_WAGON_COST,
    foodMult: round1(quartermasterFoodMult() * 100) / 100,
    ...(qm ? { quartermaster: { name: heroProfiles.get(HERO_KEY_PREFIX + qm)?.heroName ?? "Your quartermaster", level: roleLevel("quartermaster") } } : {}),
  };
}

// Buying a pack mule or an army wagon (gold, once). Returns the notice.
export function buyLogistics(what: unknown): string {
  if (what !== "mule" && what !== "wagon") return "";
  const cost = what === "mule" ? ARMY_MULE_COST : ARMY_WAGON_COST;
  if (!state.creative && (state.stock.gold ?? 0) < cost) return `A ${what === "mule" ? "pack mule" : "wagon"} costs ${cost} gold`;
  if (!state.creative) state.stock.gold -= cost;
  const l = logisticsOf();
  if (what === "mule") l.mules++;
  else l.wagons++;
  return what === "mule" ? `A pack mule joins the army (${l.mules} now)` : `An army wagon joins the baggage train (${l.wagons} now)`;
}

// Save / load: whole, non-negative counts and pack; nothing kept when all are 0.
export function sanitizeLogistics(raw: unknown): Clan["progress"]["logistics"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  const out = { mules: Math.floor(n(r.mules)), wagons: Math.floor(n(r.wagons)), pack: round1(n(r.pack)) };
  return out.mules || out.wagons || out.pack ? out : undefined;
}
