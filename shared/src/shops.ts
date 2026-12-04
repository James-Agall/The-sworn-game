// shops.ts: worker shops (docs/colony2d/PLAN-worker-shops.md; WORKER-SHOPS-2026-12-04.md). Every worker has a store:
// what their trade SELLS (its output), what it BUYS (its inputs), the wares they always have (items, once a day) and a
// few SPECIALS that rotate every SHOP_SPECIAL_DAYS days (some only for a customer they like). Pure data and pure
// helpers, shared by the server (server/src/shops.ts: settlement stores, the colony's own stores) and the tests.
//
// Prices: a worker sits INSIDE the town hall's spread for the same good. With the hall's buy price B and sell price S
// (diplomacy.ts unitPrice: relation tier, today's volume), a worker sells to you at B - (SHOP_BUY_SHARE + p) x (B - S)
// and buys from you at S + (SHOP_SELL_SHARE + p) x (B - S), p = the personal share (their opinion of you and your
// Trading skill, at most SHOP_PERSONAL_MAX). The shares add up to less than 1, so nobody in a settlement ever buys a
// good for more than anyone there sells it: no profit loop between the hall and its workers, or between two workers.
import { TileType, type TradeGood } from "./protocol.js";
import type { ItemId } from "./progression.js";
import { nameHash } from "./namedRoles.js";

export type ShopTrade =
  | "smith" | "tailor" | "weaver" | "farmer" | "shepherd" | "hunter" | "brewer" | "baker" | "miller"
  | "woodcutter" | "carpenter" | "mason" | "miner" | "herbalist" | "beekeeper" | "cooper" | "potter";

// One item offer: n of `item` (grade 1-3), or a piece of gear for the hero; `price` gold before the relation tier and the
// personal share; `opinion` = the keeper's opinion of you it needs (0: anyone).
export interface ShopOffer {
  id: string;
  label: string;
  price: number;
  opinion: number;
  item?: ItemId;
  n?: number;
  grade?: 1 | 2 | 3;
  gear?: { slot: "weapon" | "head" | "chest" | "offhand"; tier: 1 | 2 | 3; kind?: string };
}
export interface ShopTradeDef {
  label: string;
  // "forge", "bakery", ...: "<name>'s forge".
  place: string;
  sells: TradeGood[];
  buys: TradeGood[];
  // offers[0] is the ware always on the shelf (once a game day); the rest rotate as specials.
  offers: ShopOffer[];
}

const o = (id: string, label: string, price: number, extra: Partial<ShopOffer> = {}): ShopOffer => ({ id, label, price, opinion: 0, ...extra });

export const SHOP_TRADES: Record<ShopTrade, ShopTradeDef> = {
  smith: { label: "Smith", place: "forge", sells: ["tools"], buys: ["iron", "wood"], offers: [
    o("bronzeTools", "Bronze tools", 45, { item: "bronzeTools", n: 1 }),
    o("ironPick", "Iron pickaxe", 60, { item: "ironPick", n: 1 }),
    o("fineBlade", "A fine blade (steel sword)", 150, { opinion: 30, gear: { slot: "weapon", tier: 2, kind: "sword" } }),
    o("steelHelm", "Steel helmet", 90, { opinion: 20, gear: { slot: "head", tier: 2 } }),
  ] },
  tailor: { label: "Tailor", place: "shop", sells: ["clothes"], buys: ["wool"], offers: [
    o("tunic", "Wool tunic (Good)", 14, { item: "tunic", n: 1, grade: 2 }),
    o("boots", "Boots (Good)", 16, { item: "boots", n: 1, grade: 2 }),
    o("fineCoat", "Fine winter coat", 36, { opinion: 30, item: "coat", n: 1, grade: 3 }),
  ] },
  weaver: { label: "Weaver", place: "loom", sells: ["clothes"], buys: ["wool"], offers: [
    o("hempSeeds", "Hemp seeds (6)", 8, { item: "hempSeeds", n: 6 }),
    o("tunic", "Wool tunic (Good)", 14, { item: "tunic", n: 1, grade: 2 }),
    o("fineTunic", "Fine wool tunic", 18, { opinion: 20, item: "tunic", n: 1, grade: 3 }),
  ] },
  farmer: { label: "Farmer", place: "farm", sells: ["grain", "fruit"], buys: ["tools"], offers: [
    o("wheatSeeds", "Wheat seeds (8)", 6, { item: "wheatSeeds", n: 8 }),
    o("goldenBeetSeeds", "Rare seeds: golden beet (2)", 50, { item: "goldenBeetSeeds", n: 2 }),
    o("honeyMelonSeeds", "Rare seeds: honey melon (2)", 50, { item: "honeyMelonSeeds", n: 2 }),
    o("saffronBulbs", "Rare saffron bulbs (2)", 46, { opinion: 30, item: "saffronBulbs", n: 2 }),
  ] },
  shepherd: { label: "Shepherd", place: "fold", sells: ["wool", "meat"], buys: ["grain"], offers: [
    o("hide", "Sheepskins (3 hides)", 12, { item: "hide", n: 3 }),
    o("shears", "Shears", 20, { item: "shears", n: 1 }),
    o("cheese", "Ewe's cheese (3)", 15, { opinion: 20, item: "cheese", n: 3, grade: 2 }),
  ] },
  hunter: { label: "Hunter", place: "lodge", sells: ["meat"], buys: ["wood"], offers: [
    o("warmFurs", "Warm furs (4 hides)", 16, { item: "hide", n: 4 }),
    o("smokedMeat", "Smoked venison (4)", 14, { item: "smokedMeat", n: 4 }),
    o("fineBoots", "Fur-lined boots (Fine)", 24, { opinion: 30, item: "boots", n: 1, grade: 3 }),
  ] },
  brewer: { label: "Brewer", place: "brew house", sells: [], buys: ["grain", "fruit"], offers: [
    o("ale", "Ale (3, Good)", 15, { item: "ale", n: 3, grade: 2 }),
    o("hopSeeds", "Hop cuttings (4)", 10, { item: "hopSeeds", n: 4 }),
    o("fineAle", "The brewer's best ale (2, Fine)", 16, { opinion: 30, item: "ale", n: 2, grade: 3 }),
  ] },
  baker: { label: "Baker", place: "bakery", sells: [], buys: ["grain"], offers: [
    o("bread", "Bread (4, Good)", 14, { item: "bread", n: 4, grade: 2 }),
    o("flatbread", "Flatbread (4)", 8, { item: "flatbread", n: 4 }),
    o("starter", "Sourdough starter", 20, { opinion: 25, item: "sourdoughStarter", n: 1 }),
  ] },
  miller: { label: "Miller", place: "mill", sells: [], buys: ["grain"], offers: [
    o("flour", "Flour (6)", 9, { item: "flour", n: 6 }),
    o("hay", "Hay (6)", 6, { item: "hay", n: 6 }),
    o("millstone", "A dressed millstone", 30, { opinion: 25, item: "millstone", n: 1 }),
  ] },
  woodcutter: { label: "Woodcutter", place: "lodge", sells: ["wood"], buys: ["tools"], offers: [
    o("charcoal", "Charcoal (6)", 9, { item: "charcoal", n: 6 }),
    o("timberProps", "Timber props (2)", 12, { item: "timberProps", n: 2 }),
    o("stoneAxe", "A good axe", 10, { item: "stoneAxe", n: 1 }),
  ] },
  carpenter: { label: "Carpenter", place: "yard", sells: [], buys: ["wood"], offers: [
    o("timberProps", "Timber props (3)", 16, { item: "timberProps", n: 3 }),
    o("carpenterTools", "Carpenter's tools", 35, { item: "carpenterTools", n: 1 }),
    o("woodenPlow", "A wooden plow", 20, { opinion: 20, item: "woodenPlow", n: 1 }),
  ] },
  mason: { label: "Mason", place: "yard", sells: ["rock"], buys: ["tools"], offers: [
    o("bricks", "Bricks (8)", 14, { item: "bricks", n: 8 }),
    o("roofTiles", "Roof tiles (4)", 14, { item: "roofTiles", n: 4 }),
    o("limestone", "Limestone (6)", 8, { item: "limestone", n: 6 }),
  ] },
  miner: { label: "Miner", place: "pit", sells: ["iron", "rock"], buys: ["tools", "meat"], offers: [
    o("coal", "Coal (6)", 10, { item: "coal", n: 6 }),
    o("copperOre", "Copper ore (6)", 12, { item: "copperOre", n: 6 }),
    o("tinOre", "Tin ore (6)", 12, { item: "tinOre", n: 6 }),
    o("gems", "A rough gem", 40, { opinion: 40, item: "gems", n: 1 }),
  ] },
  herbalist: { label: "Herbalist", place: "garden", sells: ["fruit"], buys: [], offers: [
    o("herbs", "Herbs (5)", 12, { item: "herbs", n: 5 }),
    o("honeyMelonSeeds", "Rare seeds: honey melon (1)", 26, { opinion: 25, item: "honeyMelonSeeds", n: 1 }),
    o("saffronBulbs", "Rare saffron bulbs (1)", 26, { opinion: 25, item: "saffronBulbs", n: 1 }),
  ] },
  beekeeper: { label: "Beekeeper", place: "hives", sells: ["fruit"], buys: ["wood"], offers: [
    o("herbs", "Herbs (3)", 8, { item: "herbs", n: 3 }),
    o("honeyMelonSeeds", "Rare seeds: honey melon (2)", 50, { item: "honeyMelonSeeds", n: 2 }),
    o("melonTart", "Honey melon tart (Good)", 18, { opinion: 25, item: "melonTart", n: 1, grade: 2 }),
  ] },
  cooper: { label: "Cooper", place: "cooperage", sells: [], buys: ["wood", "iron"], offers: [
    o("salt", "Salt (4)", 10, { item: "salt", n: 4 }),
    o("saltedMeat", "A cask of salted meat (4)", 14, { item: "saltedMeat", n: 4 }),
    o("smokedMeat", "Smoked meat (4)", 14, { item: "smokedMeat", n: 4 }),
  ] },
  potter: { label: "Potter", place: "pottery", sells: [], buys: ["wood"], offers: [
    o("clayPot", "Clay pots (2)", 10, { item: "clayPot", n: 2 }),
    o("tableware", "Tableware (4, Good)", 18, { item: "tableware", n: 4, grade: 2 }),
    o("crucible", "A crucible", 25, { opinion: 30, item: "crucible", n: 1 }),
  ] },
};
export const SHOP_TRADE_IDS = Object.keys(SHOP_TRADES) as ShopTrade[];

// Whose store a building is: its keeper (a settlement's interior keeper, or the colony's worker posted there).
// Markets / Trading Posts are the merchant's: they keep the town-hall style trade (every good, hall prices).
export const SHOP_TRADE_BY_TILE: Partial<Record<TileType, ShopTrade>> = {
  [TileType.Blacksmith]: "smith", [TileType.Bloomery]: "smith",
  [TileType.TailorShop]: "tailor",
  [TileType.Bakery]: "baker",
  [TileType.Mill]: "miller",
  [TileType.Tavern]: "brewer", [TileType.Brewery]: "brewer",
  [TileType.HunterHut]: "hunter", [TileType.Smokehouse]: "hunter",
  [TileType.LumberjackPost]: "woodcutter", [TileType.CharcoalBurner]: "woodcutter",
  [TileType.BuildersGuild]: "carpenter",
  [TileType.SheepPen]: "shepherd", [TileType.LivestockBarn]: "shepherd", [TileType.Dairy]: "shepherd",
  [TileType.Kiln]: "potter", [TileType.ClayPit]: "potter",
  [TileType.BarnPost]: "farmer", [TileType.ChickenCoop]: "farmer", [TileType.PigSty]: "farmer",
  [TileType.RockMinePost]: "mason",
  [TileType.IronMinePost]: "miner", [TileType.StampMill]: "miner",
  [TileType.ForagerHut]: "herbalist",
  [TileType.SaltWorks]: "cooper", [TileType.Cellar]: "cooper",
};

// A settlement villager's trade (shared/src/villagerTalk.ts VILLAGER_TRADES ids) -> their store.
export const SHOP_TRADE_BY_VILLAGER: Record<string, ShopTrade> = {
  farmer: "farmer", shepherd: "shepherd", woodcutter: "woodcutter", miller: "miller", weaver: "weaver", mason: "mason",
  herbalist: "herbalist", beekeeper: "beekeeper", cooper: "cooper", potter: "potter", hunter: "hunter", baker: "baker",
};

// ---- tuning ----
// The worker's place inside the hall's spread (see the header): 0.35 of it off the hall's buy price (the hall asks
// 1 / (1 - 0.35 x spread share) more: ~25% at Neutral), 0.25 of it on top of the hall's sell price.
export const SHOP_BUY_SHARE = 0.35;
export const SHOP_SELL_SHARE = 0.25;
// Personal share: up to SHOP_OPINION_SHARE at opinion 100, SHOP_SKILL_SHARE per Trading level above 1; capped.
export const SHOP_OPINION_SHARE = 0.08;
export const SHOP_SKILL_SHARE = 0.02;
export const SHOP_PERSONAL_MAX = 0.14;
// Per worker, per good, per direction, per game day (the settlement's own 40 a day still counts across all its sellers).
export const SHOP_DAILY_CAP_PER_GOOD = 20;
// Opinion (0-100) per clan: +1 per SHOP_GOLD_PER_OPINION gold traded with that person, at most SHOP_OPINION_DAILY_CAP a
// day; +SHOP_OFFER_OPINION for buying a ware or special.
export const SHOP_GOLD_PER_OPINION = 10;
export const SHOP_OPINION_DAILY_CAP = 5;
export const SHOP_OFFER_OPINION = 2;
export const SHOP_OPINION_MAX = 100;
// Specials rotate every SHOP_SPECIAL_DAYS game days; SHOP_SPECIALS_SHOWN of them at a time.
export const SHOP_SPECIAL_DAYS = 3;
export const SHOP_SPECIALS_SHOWN = 2;
// Settlement output at dawn (diplomacy.ts settlementsDawn): raided / besieged in the last day x0.5, grain and fruit in
// winter x0.5, crafted goods only from inputs in the pool (SHOP_CRAFT_INPUTS each, used up).
export const SHOP_RAIDED_OUTPUT = 0.5;
export const SHOP_WINTER_CROP_OUTPUT = 0.5;
export const SHOP_CRAFT_INPUTS: Partial<Record<TradeGood, Partial<Record<TradeGood, number>>>> = { tools: { iron: 2 }, clothes: { wool: 2 } };
// The colony's own stores (phase B: visitors buy there): goods above this reserve in the stockpile are on the shelf, priced
// at base x SHOP_OWN_PRICE; a sale turns the goods into gold (nothing is stocked anywhere).
export const SHOP_OWN_RESERVE = 20;
export const SHOP_OWN_PRICE = 1;

export function personalShare(opinion: number, tradingLevel: number): number {
  return Math.min(SHOP_PERSONAL_MAX, SHOP_OPINION_SHARE * Math.max(0, Math.min(SHOP_OPINION_MAX, opinion)) / SHOP_OPINION_MAX + SHOP_SKILL_SHARE * Math.max(0, tradingLevel - 1));
}

// A worker's unit price from the hall's buy / sell unit prices for the same good (both already for this tier and day).
export function shopUnitFromHall(hallBuy: number, hallSell: number, side: "buy" | "sell", personal: number): number {
  const spread = Math.max(0, hallBuy - hallSell);
  return side === "buy" ? hallBuy - (SHOP_BUY_SHARE + personal) * spread : hallSell + (SHOP_SELL_SHARE + personal) * spread;
}

// Ware / special price: list price x the tier discount x (1 - personal share), whole gold, at least 1.
export function offerPrice(offer: ShopOffer, discount: number, personal: number): number {
  return Math.max(1, Math.round(offer.price * discount * (1 - personal)));
}

// The specials on offer this rotation (stable per keeper and period).
export function specialsFor(trade: ShopTrade, keeperKey: string, day: number): ShopOffer[] {
  const pool = SHOP_TRADES[trade].offers.slice(1);
  const period = Math.floor(day / SHOP_SPECIAL_DAYS);
  if (pool.length <= SHOP_SPECIALS_SHOWN) return pool;
  const start = nameHash(`${keeperKey}:${period}`) % pool.length;
  return Array.from({ length: SHOP_SPECIALS_SHOWN }, (_, i) => pool[(start + i) % pool.length]);
}

export const specialPeriod = (day: number) => Math.floor(day / SHOP_SPECIAL_DAYS);

export function opinionWord(v: number): string {
  return v >= 60 ? "a firm friend" : v >= 30 ? "friendly" : v >= 10 ? "warming to you" : "a stranger to them";
}
