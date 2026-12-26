// Q3.4 Army upkeep and logistics. Every soldier eats and draws a wage each dawn: a mercenary (hired from a town,
// townLedger.ts `hired`) the full TROOPS wage of its kind, your own trained soldiers OWN_WAGE_SHARE of it; riders eat
// more (ARMY_RATION); a quartermaster cuts the army's food waste (companionRoles.ts quartermasterFoodMult) and
// speeds resupply. Soldiers away from home (beyond ARMY_HOME_RANGE_TILES of every Town Center of the clan) eat from
// the army's pack, which holds at most the carry capacity (backs, pack mules, army wagons, Cellars at home) and
// refills from the stores each dawn. Campaign (Q4b.5) builds its supplies on this. The dawn itself runs in
// colonists.ts (meal: armyFoodDawn) and townRecruit.ts (wages: townWagesDawn); the numbers are in constants.ts.
import { roadsNow, winterNow } from "./today.js";
import { TICK_RATE, TILE_SIZE, TileType, UPKEEP_RULE_MULT } from "@colony/shared/protocol";
import { TROOPS, type ArmyDays, type ArmyUpkeep, type SupplyRow, type TroopKind } from "@colony/shared/towns";
import type { BoatFleetRow } from "@colony/shared/boats";
import type { Colonist } from "./types.js";
import { colonists, heroProfiles, state, type Clan } from "./state.js";
import { hired } from "./townLedger.js";
import { type CaravanGoods, supplyCaravans, unitOnRoad } from "./onRoad.js";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAtIndex, inClan } from "./clans.js";
import { spoilsOfClan } from "./spoilsData.js";
import { quartermasterFoodMult, roleHolder, roleLevel } from "./companionRoles.js";
import { isAbbeyClergy, isSoldierKind } from "./unitKinds.js";
import {
  ARMY_CARRY_PER_MULE, ARMY_CARRY_PER_SOLDIER, ARMY_CARRY_PER_STOREHOUSE, ARMY_CARRY_PER_WAGON, ARMY_HOME_RANGE_TILES,
  ARMY_MULE_COST, CAMP_STORE, ROAD_SLOW, WINTER_RATION_MULT, ARMY_RATION, ARMY_RESUPPLY_SHARE, ARMY_WAGON_COST, FOOD_PER_COLONIST_PER_DAY, HERO_KEY_PREFIX,
  HUNGER_MORALE, HUNGER_MORALE_MAX, KIT_MEND, KIT_WEAR, KIT_WEAR_FLOOR, MEDICINE_HEAL_FRAC, OVERLOAD_MIN_PACE, OWN_WAGE_SHARE, PACK_FILLS, QM_RESUPPLY_PER_LEVEL, REPAIR_KIT_COST,
  SHORTAGE_MORALE, SUPPLY_DAYS, SUPPLY_FROM, SUPPLY_LOAD, SUPPLY_USE, WOUNDED_FRAC,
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
// Q6.4: a player's soldiers and crews cost more or less by the world's rules; the towns of others keep the plain rates.
export const upkeepRule = () => (state.rules.upkeep ? UPKEEP_RULE_MULT[state.rules.upkeep] : 1);
export const troopRation = (kind: string) => (ARMY_RATION[kind as SoldierKind] ?? 1) * FOOD_PER_COLONIST_PER_DAY;

// Gold a dawn: a mercenary's full wage, your own soldier's share of it (fractions add up over the army).
export const soldierWage = (c: Colonist) => troopWage(c.kind, isMercenary(c)) * upkeepRule();
// Food units a dawn, after the quartermaster's saving.
// Q4b.11: more in winter, away from a warm house.
export const soldierRation = (c: Colonist) => upkeepRule() * troopRation(c.kind) * quartermasterFoodMult() * (winterNow() && isAway(c) ? WINTER_RATION_MULT : 1);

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
  // Q4b.9: a camp the host is in holds more.
  const camp = c.progress.hostCamps?.some((k) => k.up && k.here && k.worn < 1) ? CAMP_STORE : 0;
  return { ...parts, storehouses: stores, camp, total: parts.backs + parts.mules + parts.wagons + parts.stores + camp };
}
// Share of the capacity the pack refills each dawn: faster with a better quartermaster.
export const resupplyShare = (c: Clan = state.clan) => Math.min(1, ARMY_RESUPPLY_SHARE + QM_RESUPPLY_PER_LEVEL * roleLevel("quartermaster", c));

// ---- Q4b.5 supplies: food, ammunition, repair kits and medicine ----
type Kit = "ammo" | "kits" | "medicine";
const KIT: Kit[] = ["ammo", "kits", "medicine"];
const loadOf = (k: Kit) => SUPPLY_LOAD[k] * FOOD_PER_COLONIST_PER_DAY;
const haveOf = (k: Kit, c: Clan = state.clan) => (k === "kits" ? spoilsOfClan(c).kits ?? 0 : logisticsOf(c)[k] ?? 0);
// Medicine is no cure for hunger.
const wounded = (c: Colonist) => !c.unfedDays && c.hp > 0 && c.hp < c.maxHp * WOUNDED_FRAC;
// The soldiers the pack is for: those away, following or marching with a hero; with none of them, the whole army.
export function hostOf(soldiers: Colonist[]): Colonist[] {
  const out = soldiers.filter((c) => c.follow || c.marchWith || isAway(c));
  return out.length ? out : soldiers;
}
// What these soldiers use a day, after the quartermaster's saving.
export function kitUse(host: Colonist[]): Record<Kit, number> {
  const m = quartermasterFoodMult(), n = host.length;
  return {
    ammo: m * host.reduce((v, c) => v + (c.kind === "archer" ? SUPPLY_USE.ammoRanged : SUPPLY_USE.ammo), 0),
    kits: m * n * SUPPLY_USE.kits,
    medicine: m * (n * SUPPLY_USE.medicine + host.filter(wounded).length * SUPPLY_USE.wounded),
  };
}
export const packFill = (c: Clan = state.clan) => logisticsOf(c).fill ?? 1;
export const packLoad = (c: Clan = state.clan) => logisticsOf(c).pack + KIT.reduce((n, k) => n + haveOf(k, c) * loadOf(k), 0);
// x pace on the world map: 1 up to the capacity, slower by as much as the load is over it.
export function loadPace(soldiers: number, c: Clan = state.clan): number {
  const over = packLoad(c) / Math.max(1, carryCapacity(soldiers, c).total);
  return over <= 1.001 ? 1 : Math.max(OVERLOAD_MIN_PACE, 1 / over);
}
// Packs from the stores toward the fill chosen, at most `share` of the capacity: the kit first, then food.
export function packUp(host: Colonist[], share: number) {
  const l = logisticsOf(), cap = carryCapacity(host.length).total, fill = packFill(), use = kitUse(host);
  let room = Math.max(0, cap * fill - packLoad());
  for (const k of KIT) {
    const want = Math.ceil(use[k] * SUPPLY_DAYS * Math.max(1, fill)) - haveOf(k);
    let n = Math.floor(Math.min(want, Math.max(1, want * share), room / loadOf(k)));
    if (n <= 0) continue;
    if (k === "ammo") {
      const wood = Math.min(Math.ceil(n / SUPPLY_FROM.ammo), Math.max(0, Math.floor(state.stock.wood)));
      state.stock.wood -= wood;
      n = Math.min(n, wood * SUPPLY_FROM.ammo);
      l.ammo = round1((l.ammo ?? 0) + n);
    } else if (k === "medicine") {
      const herbs = state.progress.items.herbs;
      let took = 0;
      for (let i = 0; herbs && i < herbs.length; i++) while (herbs[i] >= 1 && took < Math.ceil(n / SUPPLY_FROM.medicine)) { herbs[i]--; took++; }
      n = Math.min(n, took * SUPPLY_FROM.medicine);
      l.medicine = round1((l.medicine ?? 0) + n);
    } else {
      // The smith makes them, at the forge's own price.
      if (!tileIndicesOf(TileType.Blacksmith).some((i) => clanIdAtIndex(i) === state.clan.id)) continue;
      n = Math.max(0, Math.min(n, Math.floor(state.stock.gold / REPAIR_KIT_COST.gold), Math.floor(state.stock.wood / REPAIR_KIT_COST.wood)));
      state.stock.gold -= n * REPAIR_KIT_COST.gold;
      state.stock.wood -= n * REPAIR_KIT_COST.wood;
      const sp = spoilsOfClan(state.clan);
      sp.kits = (sp.kits ?? 0) + n;
    }
    room = Math.max(0, room - n * loadOf(k));
  }
  // Whole food units only: the stores stay whole numbers.
  let food = Math.floor(Math.min(room, cap * Math.max(1, fill) * share));
  for (const key of ["grain", "fruit", "meat"] as const) {
    const take = Math.min(food, Math.max(0, Math.floor(state.stock[key])));
    state.stock[key] -= take;
    l.pack += take;
    food -= take;
  }
}
// Q4b.7: what a caravan to this host takes from the stores: what the pack lacks, counting those already on the way.
export function packCaravan(host: Colonist[], coming: CaravanGoods[], share = resupplyShare()): CaravanGoods {
  const l = logisticsOf(), sp = spoilsOfClan(state.clan), sum = (k: keyof CaravanGoods) => coming.reduce((n, g) => n + g[k], 0);
  const was = { pack: l.pack, ammo: l.ammo ?? 0, medicine: l.medicine ?? 0, kits: sp.kits ?? 0 };
  const put = (food: number, ammo: number, medicine: number, kits: number) => { l.pack = food; l.ammo = ammo; l.medicine = medicine; sp.kits = kits; };
  const from = { food: was.pack + sum("food"), ammo: was.ammo + sum("ammo"), medicine: was.medicine + sum("medicine"), kits: was.kits + sum("kits") };
  put(from.food, from.ammo, from.medicine, from.kits);
  packUp(host, share);
  const goods = { food: round1(l.pack - from.food), ammo: round1(l.ammo! - from.ammo), medicine: round1(l.medicine! - from.medicine), kits: sp.kits! - from.kits };
  put(was.pack, was.ammo, was.medicine, was.kits);
  return goods;
}
export function unpackCaravan(g: CaravanGoods) {
  const l = logisticsOf(), sp = spoilsOfClan(state.clan);
  l.pack = round1(l.pack + g.food);
  l.ammo = round1((l.ammo ?? 0) + g.ammo);
  l.medicine = round1((l.medicine ?? 0) + g.medicine);
  sp.kits = (sp.kits ?? 0) + g.kits;
}
// A host leaving home: food over the fill chosen goes back to the stores, and the rest is packed at once.
export function packForRoad(host: Colonist[]) {
  const l = logisticsOf(), over = Math.floor(Math.min(l.pack, packLoad() - carryCapacity(host.length).total * packFill()));
  if (over > 0) { l.pack = round1(l.pack - over); state.stock.grain += over; }
  packUp(host, 1);
}
// A day away: what the soldiers use of the kit, and what having it or not does. Returns what ran out.
function useKit(away: Colonist[]): Kit[] {
  const l = logisticsOf(), use = kitUse(away), out: Kit[] = [], sp = spoilsOfClan(state.clan);
  const hurt = away.filter(wounded);
  const ammo = l.ammo ?? 0;
  l.ammo = round1(Math.max(0, ammo - use.ammo));
  for (const c of away) if (c.kind === "archer") { if (ammo > 0) delete c.noAmmo; else c.noAmmo = true; }
  if (ammo > 0 && ammo <= use.ammo) out.push("ammo");
  // Doses for the wounded first; the worst hurt get them.
  const doses = l.medicine ?? 0, m = quartermasterFoodMult();
  let left = doses;
  for (const c of hurt.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)) {
    if (left < m) break;
    left -= m;
    c.hp = Math.min(c.maxHp, c.hp + c.maxHp * MEDICINE_HEAL_FRAC);
  }
  l.medicine = round1(Math.max(0, left - away.length * SUPPLY_USE.medicine * m));
  if (doses > 0 && l.medicine <= 0) out.push("medicine");
  const kits = sp.kits ?? 0, worn = (l.kitWear ?? 0) + use.kits, used = Math.min(kits, Math.floor(worn));
  if (kits > 0) {
    sp.kits = kits - used;
    l.kitWear = worn - Math.floor(worn);
    if (!sp.kits) out.push("kits");
  }
  for (const c of away) for (const key of ["armourCond", "weaponCond"] as const) {
    if (!c[key === "armourCond" ? "armourTier" : "weaponTier"]) continue;
    const now = c[key] ?? 100;
    if (kits > 0) { if (now < 100) c[key] = Math.min(100, now + KIT_MEND); }
    else c[key] = Math.min(now, Math.max(KIT_WEAR_FLOOR, now - KIT_WEAR));
  }
  return out;
}
const SUPPLY_LABEL: Record<Kit, string> = { ammo: "ammunition", kits: "repair kits", medicine: "medicine" };
export function supplyRows(soldiers: Colonist[]): SupplyRow[] {
  const host = hostOf(soldiers), use = kitUse(host), l = logisticsOf();
  const row = (id: SupplyRow["id"], label: string, have: number, a: number, load: number): SupplyRow => ({
    id, label, have: round1(have), use: Math.round(a * 100) / 100, days: a > 0 ? Math.floor((have / a) * 10) / 10 : null, load: round1(have * load),
  });
  return [row("food", "food", l.pack, host.reduce((n, c) => n + soldierRation(c), 0), 1), ...KIT.map((k) => row(k, SUPPLY_LABEL[k], haveOf(k), use[k], loadOf(k)))];
}
// Q4b.6: morale points a soldier is down by for want of food and, away from home, of the rest of the kit.
export function shortageMorale(soldiers: Colonist[], c: Clan = state.clan): number {
  if (!soldiers.length) return 0;
  const hunger = soldiers.reduce((n, u) => n + Math.min(HUNGER_MORALE_MAX, (u.unfedDays ?? 0) * HUNGER_MORALE), 0) / soldiers.length;
  const out = isAway(soldiers[0]) ? KIT.filter((k) => haveOf(k, c) <= 0).length : 0;
  return hunger + out * SHORTAGE_MORALE;
}
// The player's choice of how full to pack (PACK_FILLS).
export function setPackFill(fill: unknown): boolean {
  if (!PACK_FILLS.includes(fill as number)) return false;
  logisticsOf().fill = fill === 1 ? undefined : (fill as number);
  return true;
}

// Dawn, after the home meal: the pack refills from the stores toward the capacity (packUp), then the soldiers away eat
// from it, in order, while it lasts, and use the rest of the kit. Returns those it could not feed, and what ran out.
export function packMeal(away: Colonist[], soldiers: Colonist[]): { unfed: Set<Colonist>; out: string[] } {
  const l = logisticsOf(), unfed = new Set<Colonist>(), host = hostOf(soldiers);
  // Q4b.7: a host away is resupplied by caravan (supplyCaravans.ts), not out of thin air.
  if (!host.some((c) => isAway(c))) packUp(host, resupplyShare());
  for (const c of away) {
    const want = soldierRation(c);
    if (l.pack + 1e-9 >= want) l.pack -= want;
    else unfed.add(c);
  }
  l.pack = round1(l.pack);
  for (const c of soldiers) if (c.noAmmo && !away.includes(c)) delete c.noAmmo;
  return { unfed, out: (away.length ? useKit(away) : []).map((k) => SUPPLY_LABEL[k]) };
}

// Q4c.8: the boats' crews in the totals (crews.ts puts them here; it reads the rates above).
export const fleet = { wages: () => 0, food: () => 0, rows: (): BoatFleetRow[] => [] };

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
  let awayFood = 0, wages = fleet.wages();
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
  let food = fleet.food(), wages = fleet.wages(), away = 0, unpaid = 0, unfed = 0;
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
  const host = hostOf(list.map((s) => s.c)), cap = carryCapacity(host.length), l = logisticsOf(), qm = roleHolder("quartermaster");
  return {
    rows: [...rows.values()].map((r) => ({ ...r, food: round1(r.food), wages: round1(r.wages) })),
    ...armyDays(storeDays, extra, list), fleet: fleet.rows(), soldiers: list.length, food: Math.ceil(food), wages: Math.ceil(wages), away, unpaid, unfed,
    pack: Math.floor(l.pack), capacity: Math.floor(cap.total), resupply: Math.floor(cap.total * resupplyShare()),
    carry: { backs: Math.floor(cap.backs), mules: Math.floor(cap.mules), wagons: Math.floor(cap.wagons), stores: Math.floor(cap.stores) },
    mules: l.mules, wagons: l.wagons, storehouses: cap.storehouses, muleCost: ARMY_MULE_COST, wagonCost: ARMY_WAGON_COST,
    supplies: supplyRows(list.map((s) => s.c)), host: host.length, load: Math.round(packLoad()), pace: Math.round(loadPace(host.length) * 100) / 100, fill: packFill(), fills: PACK_FILLS,
    caravans: [...supplyCaravans.values()].filter((v) => v.clan === state.clan.id).map((v) => ({ from: v.from, seconds: Math.max(0, Math.ceil((v.start + v.path[v.path.length - 1].t - state.cycleTick) / TICK_RATE)), risk: Math.round(v.risk * 100), food: Math.floor(v.goods.food) })),
    caravansHeld: !!l.noCaravans,
    roads: { kind: roadsNow(), ...ROAD_SLOW[roadsNow()], food: winterNow() ? WINTER_RATION_MULT : 1 },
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
  const out: NonNullable<Clan["progress"]["logistics"]> = { mules: Math.floor(n(r.mules)), wagons: Math.floor(n(r.wagons)), pack: round1(n(r.pack)) };
  for (const k of ["ammo", "medicine"] as const) if (n(r[k])) out[k] = round1(n(r[k]));
  if (n(r.kitWear)) out.kitWear = Math.min(1, n(r.kitWear));
  if (typeof r.sentDay === "number" && Number.isInteger(r.sentDay)) out.sentDay = r.sentDay;
  if (r.noCaravans === true) out.noCaravans = true;
  const f = r.forage as NonNullable<typeof out.forage> | undefined;
  if (f && typeof f.hero === "string" && [f.region, f.x, f.y, f.end, f.got].every(Number.isFinite)) out.forage = { hero: f.hero, region: f.region, x: f.x, y: f.y, end: f.end, got: f.got };
  const gone = Object.entries((r.foraged ?? {}) as NonNullable<typeof out.foraged>).filter(([, g]) => n(g?.food) && Number.isInteger(g.day)).map(([k, g]) => [k, { food: g.food, day: g.day }]);
  if (gone.length) out.foraged = Object.fromEntries(gone);
  if (PACK_FILLS.includes(r.fill as number) && r.fill !== 1) out.fill = r.fill as number;
  return Object.values(out).some(Boolean) ? out : undefined;
}
