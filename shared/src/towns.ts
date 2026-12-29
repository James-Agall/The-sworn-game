// The Towns window: what each discovered settlement offers (volunteers for hire, after Mount & Blade), the party of
// hired soldiers and their daily wages. The server owns every number; the client only shows them.
import type { TroopLineId } from "./troopLines.js";
import type { ColonistKind, RelationTier, TradeGood, DangerBand, WagonLeg } from "./protocol.js";

// A town's price follows what it holds: with none of a good it asks TRADE_PRICE_SCARCE x the base price, with
// TRADE_STOCK_PLENTY or more only TRADE_PRICE_GLUT x, and every unit traded moves it. A town counts what it makes itself
// as TRADE_SPECIALTY_STOCK more than it holds, so its own produce is always cheap there. The spread round that middle
// price (narrower for friends) makes buying and selling back in one town a loss: the money is in carrying.
export const TRADE_PRICE_SCARCE = 2.4;
export const TRADE_PRICE_GLUT = 0.4;
export const TRADE_STOCK_PLENTY = 200;
export const TRADE_SPECIALTY_STOCK = 150;
export const TRADE_SPREAD = 0.35;
// One unit while the town counts `held` of it; `discount` is the standing's (1 = neutral).
// `ceiling` is the most a town will pay for one: it never pays what you could buy the good for at your own gold shop.
export function unitGold(base: number, side: "buy" | "sell", discount: number, held: number, ceiling = Infinity): number {
  const scarcity = TRADE_PRICE_SCARCE - (TRADE_PRICE_SCARCE - TRADE_PRICE_GLUT) * Math.min(1, Math.max(0, held) / TRADE_STOCK_PLENTY);
  return side === "buy" ? base * scarcity * (1 + TRADE_SPREAD * discount) : Math.min(ceiling, base * scarcity * (1 - TRADE_SPREAD * discount));
}
// `qty` units in one go, whole gold.
export function loadGold(base: number, side: "buy" | "sell", discount: number, held: number, qty: number, ceiling = Infinity): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += unitGold(base, side, discount, side === "buy" ? held - i : held + i, ceiling);
  return side === "buy" ? Math.ceil(sum) : Math.floor(sum);
}

export interface MarketPrice { good: TradeGood; buy: number; sell: number; stock: number; held: number; base: number; ceiling?: number }
// Q4.6: a caravan's finished trip: what came home (gold and goods), or the wagon lost on the way with `value` gold of goods.
export interface CaravanTrip { day: number; dest: string; gold: number; goods: Partial<Record<TradeGood, number>>; value: number; lost?: true }
// Its road on the strategy map: tiles x, y, x, y... from the post to where it trades, and its last trips (newest last).
export interface CaravanRoute { x: number; y: number; dest: string; leg: WagonLeg; danger: DangerBand; route: number[]; trips: CaravanTrip[]; earned: number }
export interface CaravanSnapshot {
  trips: CaravanTrip[];
  earned: number;
  x: number;
  y: number;
  auto: boolean;
  dest?: string;
  good?: TradeGood;
  status: string;
  destinations: { id: string; name: string; blocked?: string }[];
}

export type TroopKind = "villager" | "militia" | "spearman" | "pikeman" | "archer" | "knight" | "cavalry";
export interface TroopDef { label: string; cost: number; wage: number }
export const TROOPS: Record<TroopKind, TroopDef> = {
  villager: { label: "Villager", cost: 30, wage: 0 },
  militia: { label: "Militia", cost: 20, wage: 1 },
  spearman: { label: "Spearman", cost: 45, wage: 2 },
  archer: { label: "Archer", cost: 50, wage: 2 },
  pikeman: { label: "Pikeman", cost: 70, wage: 3 },
  knight: { label: "Knight", cost: 80, wage: 4 },
  cavalry: { label: "Cavalry", cost: 110, wage: 5 },
};

// What a town has to offer at each standing with it ([kind, how many]) and the level its soldiers arrive at.
export const VOLUNTEERS: Partial<Record<RelationTier, { level: number; list: [TroopKind, number][] }>> = {
  neutral: { level: 1, list: [["villager", 2], ["militia", 2]] },
  friendly: { level: 1, list: [["villager", 3], ["militia", 2], ["spearman", 1], ["archer", 1]] },
  allied: { level: 2, list: [["villager", 3], ["spearman", 2], ["archer", 2], ["pikeman", 1], ["knight", 1]] },
  vassal: { level: 2, list: [["villager", 4], ["pikeman", 2], ["archer", 2], ["knight", 2], ["cavalry", 1]] },
};
// New faces every this many days.
export const VOLUNTEER_REFRESH_DAYS = 3;
// Unpaid this many days running and a hired soldier leaves.
export const UNPAID_DAYS_BEFORE_LEAVING = 2;

// Promotions of a hired soldier: needs that level (experience) and costs gold; the new kind draws its own wage.
export const PROMOTIONS: Partial<Record<TroopKind, { to: TroopKind; level: number; cost: number }[]>> = {
  militia: [{ to: "spearman", level: 2, cost: 30 }, { to: "archer", level: 2, cost: 35 }],
  spearman: [{ to: "pikeman", level: 3, cost: 40 }, { to: "knight", level: 3, cost: 60 }],
  knight: [{ to: "cavalry", level: 3, cost: 60 }],
};

// line: a mod's soldier (mods.ts).
export interface TownOffer { line?: import("./troopLines.js").TroopLineId; slot: string; kind: TroopKind; name: string; level: number; cost: number; wage: number; blocked?: string }
// Q4.10: what stands between you and a town, and what can be done about it (`blocked`: why not now).
export type TalkAct = "war" | "peace" | "gift" | "tribute" | "untribute" | "demand" | "work";
export interface TalkOption { act: TalkAct; label: string; note: string; blocked?: string }
export interface TownTalks { state: string; war: boolean; options: TalkOption[] }
export interface TownSnapshot {
  num: number;
  name: string;
  x: number;
  y: number;
  tier: RelationTier;
  relation: number;
  // Q3.8: what the town spends on (server/src/townPersonality.ts); unset for a town without one.
  personality?: "aggressive" | "passive";
  // Q4.9: the way it raises its soldiers (troopLines.ts).
  line: TroopLineId;
  // Q4.10 the Diplomacy tab (server/src/treaties.ts).
  talks: TownTalks;
  // Why nobody can be recruited here now ("" = someone of yours is at its walls).
  reason: string;
  daysToRefresh: number;
  offers: TownOffer[];
  // Prices as last seen (age in days; 0 and live = someone of yours is there now). Unset: never visited.
  // Q4c.2 a port's boats, to buy or to hire (server/src/ports.ts).
  boats?: import("./boats.js").BoatOffer[];
  market?: { age: number; live: boolean; discount: number; prices: MarketPrice[] };
}
export interface PartySoldier { id: string; name: string; kind: TroopKind; troop: string; level: number; wage: number; unpaid: number; promotions: { to: TroopKind; name: string; cost: number; blocked?: string }[] }
// Q3.4 the whole army's upkeep a day (server/src/armyUpkeep.ts): per kind, mercenaries (hired from towns) and your
// own trained soldiers; food in food units, wages in gold. Carry capacity and the pack are food for soldiers away
// from home (`away`); `resupply` is what the pack refills by each dawn.
// Q3.12 days left before troops leave: the home stores' food (null: nobody eats), the pack for soldiers away (null:
// none away) and the gold for wages (null: no wages).
export interface ArmyDays { foodDays: number | null; packDays: number | null; goldDays: number | null }
// Q4b.5 one supply the host carries: pieces packed, what the host uses a day, the days that lasts, its share of the load.
export interface SupplyRow { id: "food" | "ammo" | "kits" | "medicine"; label: string; have: number; use: number; days: number | null; load: number }
export interface ArmyUpkeep extends ArmyDays {
  supplies: SupplyRow[];
  // The soldiers the pack is for, its load (against `capacity`), the pace on the world map that leaves (1: full), how
  // full the player has it packed, and the choices.
  host: number;
  load: number;
  pace: number;
  fill: number;
  fills: number[];
  // Q4b.7 supply caravans on the way (`risk`: percent), and whether the player holds them back.
  caravans: { from: string; seconds: number; risk: number; food: number }[];
  caravansHeld: boolean;
  // Q4b.11 the roads now, how much longer a host and a caravan take on them, and x the food soldiers away eat.
  roads: { kind: "dry" | "mud" | "winter" | "snow"; host: number; caravan: number; food: number };
  rows: { kind: TroopKind; hired: number; own: number; food: number; wages: number }[];
  // Q4c.8 the clan's boats with their crews; `food` and `wages` below count them too.
  fleet: import("./boats.js").BoatFleetRow[];
  soldiers: number;
  food: number;
  wages: number;
  away: number;
  unpaid: number;
  unfed: number;
  pack: number;
  capacity: number;
  resupply: number;
  carry: { backs: number; mules: number; wagons: number; stores: number };
  mules: number;
  wagons: number;
  storehouses: number;
  muleCost: number;
  wagonCost: number;
  // What the army eats per ration after the quartermaster (1: none).
  foodMult: number;
  quartermaster?: { name: string; level: number };
}
// Q4.1 the party screen (server/src/townRecruit.ts armyRoster): everyone in the army, where they are and what they
// cost. `food` and `wage` are the same per-soldier figures the Towns window adds up (armyUpkeep.ts soldierUpkeep), so
// the screen's totals are `army` itself. Keep heroes are listed too (no wage; `role` from companionRoles.ts).
// place: follows the hero, marches with its army (Q4.2: a regiment behind the followers), in a room with the hero, at home (near an own Town Center), in a garrison (at a town the
// clan holds), away (out on the map) or knocked out (laid up: no food, no wage).
export type ArmyPlace = "follow" | "march" | "indoors" | "road" | "home" | "garrison" | "away" | "down";
export interface ArmyMember {
  id: string;
  name: string;
  kind: TroopKind | "hero";
  level: number;
  mercenary: boolean;
  place: ArmyPlace;
  where: string;
  hp: number;
  maxHp: number;
  food: number;
  wage: number;
  unpaid: number;
  unfed: number;
  // Gear tier and condition (0 tier: none; condition 100: as new). Q3b soldiers' armourCond / weaponCond.
  armour: number;
  armourCond: number;
  weapon: number;
  weaponCond: number;
  role?: string;
  // Mercenaries only (PROMOTIONS); own soldiers rise with their building.
  promotions: { to: TroopKind; name: string; cost: number; blocked?: string }[];
  // Q4.9: what a soldier of a town's own line is called ("Hill bowman"; unset: the plain kind).
  troop?: string;
  // Why they cannot be dismissed (unset: they can).
  noDismiss?: string;
  // Q4.2: why they cannot march with the army (unset: they can; heroes and soldiers on the map only).
  noMarch?: string;
}
// Q4.13: the strategy screen's army strip (days are the party screen's; wounded: under half health or knocked out;
// ammo null: nothing carries any yet).
export interface ArmyStrip extends ArmyDays { soldiers: number; morale: number; wounded: number; down: number; /* days of ammunition */ ammo: number | null; /* load against the capacity, and the pace left */ load: number; capacity: number; pace: number; medicine: number | null }
// Q4.7: one town's garrison: soldiers in it, the number the player keeps there, its food and wages a day.
export interface GarrisonRow { id: string; name: string; have: number; want: number; food: number; wage: number; /* Q4.11: a town taken lately: soldiers it needs, days left */ hold?: { need: number; days: number } }
export interface ArmySnapshot {
  garrisons: GarrisonRow[];
  army: ArmyUpkeep;
  strip: ArmyStrip;
  members: ArmyMember[];
  followers: number;
  followMax: number;
  // Q4.2: soldiers marching with the hero's army as regiments.
  marching: number;
  gold: number;
  // Q3b army carry: spoils pieces carried of the cap, repair kits.
  spoils: { carried: number; cap: number; kits: number };
}
// Q3.17: one job of the Jobs tab: post workers now, the target (null: none set), places the buildings offer, free villagers.
export interface JobGroupRow {
  work: string;
  label: string;
  have: number;
  target: number | null;
  places: number;
  idle: number;
}
export interface TownsSnapshot {
  towns: TownSnapshot[];
  soldiers: PartySoldier[];
  // Gold a day for the whole army (mercenaries and your own), and its upkeep in detail.
  wages: number;
  army: ArmyUpkeep;
  // What feeding everyone costs, and how long the stores last (null: nobody eats).
  foodPerDay: number;
  foodDays: number | null;
  gold: number;
  // The clan's trade goods: how many it holds and the average it paid for the ones it bought.
  holdings: { good: TradeGood; have: number; paid?: number }[];
  caravans: CaravanSnapshot[];
  jobs: JobGroupRow[];
  boats: import("./boats.js").BoatRow[];
  // Q4c.3 where a boat can be sent.
  havens: string[];
}
// F3: the one order to everyone with the hero (server quickOrder.ts).
export type TroopOrder = "follow" | "hold" | "charge";
export type ClientTownMessage =
  | { type: "towns" }
  | { type: "townHire"; num: number; slot: string }
  | { type: "townBoat"; num: number; kind: import("./boats.js").BoatKind; hire?: boolean }
  | { type: "boatCrew"; id: string; on: boolean; army?: boolean }
  | { type: "boatOrder"; id: string; to: string | null; ferry?: boolean; trade?: boolean }
  | { type: "townTalk"; num: number; act: TalkAct }
  | { type: "townPromote"; id: string; to: TroopKind; army?: boolean }
  | { type: "townDismiss"; id: string; army?: boolean }
  | { type: "army" }
  // Q4b.1 the world map (campaign.ts): answered with a `worldMap` message.
  // `to`: also the way there, a region's id or a tile (a place on the map).
  | { type: "worldMap"; to?: number | { x: number; y: number } }
  // Q4b.2: the host sets out, turns for somewhere else, or halts where it is (null).
  // `attack` (Q4b.3): the id of the camp, hostile town or band on the map it goes to fight.
  | { type: "hostForage"; on: boolean }
  | { type: "hostCamp"; do: "make" | "healer" | "smithy" | "lookout" | "repair" }
  | { type: "hostTravel"; to: number | { x: number; y: number } | null; attack?: string }
  | { type: "caravanRoutes" }
  | { type: "overlay"; kind: import("./overlays.js").OverlayKind }
  // Q4.2: march with the hero's army (on) or stay where they stand; one order (Hold / Follow me) to the whole army.
  | { type: "armyMarch"; id: string; on: boolean }
  // Q4.7: how many soldiers stay in a town of yours (its id).
  | { type: "armyGarrison"; town: string; count: number }
  | { type: "armyOrder"; order: TroopOrder }
  | { type: "townLogistics"; buy?: "mule" | "wagon"; fill?: number; caravans?: boolean; army?: boolean }
  | { type: "townJobs"; work: string; count: number | null };
export type ColonistTroopKind = Extract<ColonistKind, TroopKind>;
