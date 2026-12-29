// shops.ts: worker shops (docs/colony2d/PLAN-worker-shops.md; WORKER-SHOPS-2026-12-04.md). Data and prices in
// shared/src/shops.ts; visitors and lodging in visitors.ts.
// - Settlement stores (phase A, panel in phase B): a settlement's workers (a forge's smith, a bakery's keeper, a farmer on
//   the road ...) open their store from the conversation ("Let me see your wares."): the store panel (StoreView "w").
//   Each keeper has their own shelf (SiteState.shelves: up to SHOP_SHELF_MAX of a good, refilled from the settlement's
//   pool at the first look of a day, empty for the day after an attack or a siege); the pool stays the one truth (the
//   hall sells from it too, a worker never sells more than it holds). Goods go to / from the hero's PACK; gold is the
//   clan's. Prices sit inside the hall's spread, better with opinion, Trading skill and a won haggle (once a day per
//   keeper). Trading raises the settlement relation as hall trade does. Workers trade by day; at night only the tavern.
// - The settlement's dawn output (diplomacy.ts settlementsDawn) shrinks after a raid / siege, for crops in winter, and
//   crafted goods need their inputs in the pool.
// - The colony's own stores (phase B): a workplace with a posted keeper has a shelf: the trade's goods and items above a
//   keep-in-stock reserve, the ones marked for sale, at a price setting (cheap / fair / dear). Visitors (visitors.ts) and
//   other clans' heroes buy there; a sale turns goods into gold, nothing is stocked anywhere. Own-people trade (wagons to
//   your own Town Centers) is the same rule (ownPeopleSale).
import { perkHooks } from "./perkHooks.js";
import { gradedWorth } from "./minigames/save.js";
import { noteTrade } from "./townLedger.js";
import { unitGold } from "@colony/shared/towns";
import { RELATION_TIER_NAMES, TILE_SIZE, TileType, armourCultureOf, type BuildingInfo, type StorePriceSetting, type StoreRow, type StoreView, type TradeGood } from "@colony/shared/protocol";
import { PACK_CAP, PACK_LABEL, PACK_WEIGHT, type NpcRole, type PackGood } from "@colony/shared/herolife";
import {
  SHOP_BUY_SHARE, SHOP_SELL_SHARE, SHOP_CRAFT_INPUTS, SHOP_DAILY_CAP_PER_GOOD, SHOP_DEFAULT_RESERVE, SHOP_GOLD_PER_OPINION, SHOP_HAGGLE_SOUR,
  SHOP_ITEM_RESERVE, SHOP_OFFER_OPINION, SHOP_OPINION_DAILY_CAP, SHOP_OPINION_MAX, SHOP_RAIDED_OUTPUT, SHOP_RESERVE_MAX, SHOP_SHELF_MAX,
  SHOP_TRADES, SHOP_TRADE_BY_TILE, SHOP_TRADE_BY_VILLAGER, SHOP_WINTER_CROP_OUTPUT, STORE_PRICES, SHOP_HAGGLE_SHARE, haggleChance, haggleWidth, offerPrice, opinionWord,
  ownShelfEntries, personalShare, shopUnitFromHall, specialPeriod, specialsFor, type ShelfEntry, type ShopOffer, type ShopTrade, type StorePrice,
} from "@colony/shared/shops";
import { PROGRESSION, QUALITY_GRADES, type ItemId } from "@colony/shared/progression";
import { villagerTrade } from "@colony/shared/villagerTalk";
import { nameHash, namedRoleName } from "@colony/shared/namedRoles";
import { addItem, itemCount, takeBestItem, takeItem } from "./items.js";
import { gameDay, winterNow } from "./today.js";
import type { Player, ResourceKey, ShopTally, SiteState } from "./types.js";
import { colonists, sites, state } from "./state.js";
import { anchorOfTile, inBounds, isNightNow, tileIndex, tileOfPixel } from "./tiles.js";
import { discountOf, diploOf, gainRelation, heldFor, priceTierOf, sellCeiling, standingTown, tierOf, unitPrice } from "./diplomacy.js";
import { GAME_DAY_TICKS, SETTLEMENT_GOLD_CAP, TRADE_BASE_PRICE, settlementStockCap, tradeDailyCap, TRADE_GOLD_PER_RELATION, TRADE_RANGE_TILES, WAGON_INTERNAL_VALUE } from "./constants.js";
import { activeShopTalk, gainSkill, lifeOf, packWeight, skillLevel, type ChoiceRt } from "./herolife.js";

import { grantFoundEquipment } from "./heroes.js";
import { broadcastEvent, sendTo } from "./net.js";


import { clanById, clanIdAt, withClan } from "./clans.js";

// Who the hero is talking to (herolife.ts Talk is structurally one of these).
export interface ShopRef {
  role: NpcRole;
  name: string;
  siteId?: string;
  mobId?: string;
  inside?: { anchor: { x: number; y: number }; tavern?: boolean };
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const label = (g: TradeGood) => PACK_LABEL[g as PackGood] ?? g;
const itemLabel = (i: ItemId) => PROGRESSION.items[i]?.label ?? i;
const isGood = (k: string): k is TradeGood => k in TRADE_BASE_PRICE;

// The store of this person, if they keep one: a settlement keeper by their building (the merchant keeps the town-hall
// style trade instead), or a settlement villager by their trade. Your own people never sell to you.
export function shopTradeOf(ref: ShopRef): ShopTrade | undefined {
  const s = ref.siteId ? sites.get(ref.siteId) : undefined;
  if (!standingTown(s)) return undefined;
  if (ref.inside) {
    if (ref.role !== "trader" && ref.role !== "smith") return undefined;
    if (ref.role === "trader" && ref.name === namedRoleName(s.id, "trader")) return undefined;
    return SHOP_TRADE_BY_TILE[state.tiles[tileIndex(ref.inside.anchor.x, ref.inside.anchor.y)] as TileType];
  }
  if (ref.role === "villager" && ref.mobId) return SHOP_TRADE_BY_VILLAGER[villagerTrade(nameHash(ref.mobId)).id];
  return undefined;
}

// Why this store will not trade now ("" = it will). Runs in the hero's clan context.
function shopProblem(s: SiteState, ref: ShopRef): string {
  if (!standingTown(s)) return "Nobody left to trade with";
  if (s.provoked) return "Up in arms: they refuse to trade";
  const tier = tierOf(state.clan.id, s);
  if (tier === "hostile" || tier === "wary") return `${RELATION_TIER_NAMES[tier]}: no trade until relations reach Neutral`;
  if (isNightNow() && !ref.inside?.tavern) return "Shut for the night: come back in the morning";
  return "";
}

function tallyOf(s: SiteState, clan: number, key: string): ShopTally {
  const d = diploOf(s, clan);
  d.shops ??= {};
  const day = gameDay();
  let t = d.shops[key];
  if (!t) t = d.shops[key] = { opinion: 0, day, bought: {}, sold: {}, gain: 0, wares: {}, specials: {} };
  if (t.day !== day) Object.assign(t, { day, bought: {}, sold: {}, gain: 0 });
  return t;
}

// The keeper's opinion of this clan (0 for a stranger).
export function shopOpinion(s: SiteState, clan: number, name: string): number {
  return s.diplo?.[clan]?.shops?.[name]?.opinion ?? 0;
}

// Opinion + Trading skill, plus today's won haggle.
const personalOf = (p: Player, t: ShopTally) => personalShare(t.opinion, skillLevel(lifeOf(p), "trading")) + (t.haggleDay === gameDay() ? t.haggle ?? 0 : 0);

// A worker's price for the (n0 + 1)-th unit of `g` today (n0 counts the whole settlement's trade with the clan).
export function shopUnitPrice(s: SiteState, clan: number, g: TradeGood, side: "buy" | "sell", personal: number, extra = 0): number {
  const pt = priceTierOf(clan, s);
  const d = diploOf(s, clan);
  const held = heldFor(s, g);
  // The worker's margin is worked from the open spread; what a worker pays keeps under the gold shop like the hall.
  const openSell = unitGold(TRADE_BASE_PRICE[g], "sell", discountOf(pt), held + (side === "sell" ? extra : 0));
  // F23: the clan's trade buildings; never so far that a good sells for what it costs.
  personal += Math.max(0, Math.min(perkHooks.of(clan).trade / 100, (1 - SHOP_BUY_SHARE - SHOP_SELL_SHARE) / 2 - 0.02 - personal));
  const price = shopUnitFromHall(unitPrice(g, "buy", pt, held - (side === "buy" ? extra : 0)), openSell, side, personal);
  return side === "sell" ? Math.min(price, sellCeiling(g) ?? Infinity) : price;
}

function shopBatch(s: SiteState, clan: number, g: TradeGood, side: "buy" | "sell", personal: number, qty: number): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += shopUnitPrice(s, clan, g, side, personal, i);
  return side === "buy" ? Math.ceil(sum) : Math.floor(sum);
}

// What the hero carries of a good the keeper buys.
function carried(p: Player, g: TradeGood): number {
  const pack = lifeOf(p).pack;
  return (pack[g as PackGood] ?? 0);
}

// Attacked or besieged within the last game day.
const raidedRecently = (s: SiteState) => !!s.threat || s.provoked || (s.hostileUntilTick ?? -Infinity) > state.cycleTick - GAME_DAY_TICKS;

// This keeper's own shelf today (refilled from the pool at the first look of a day; empty after a raid). What they can
// sell is the shelf, never more than the pool holds.
function shelfOf(s: SiteState, name: string, trade: ShopTrade): Partial<Record<ResourceKey, number>> {
  s.shelves ??= {};
  const day = gameDay();
  let sh = s.shelves[name];
  if (!sh || sh.day !== day) {
    const goods: Partial<Record<ResourceKey, number>> = {};
    for (const g of SHOP_TRADES[trade].sells) goods[g] = raidedRecently(s) ? 0 : Math.min(SHOP_SHELF_MAX, Math.floor(s.stock[g] ?? 0));
    sh = s.shelves[name] = { day, goods };
  }
  return sh.goods;
}
export function workerShelf(s: SiteState, name: string, trade: ShopTrade, g: TradeGood): number {
  return Math.max(0, Math.min(Math.floor(shelfOf(s, name, trade)[g] ?? 0), Math.floor(s.stock[g] ?? 0)));
}

function offersOf(trade: ShopTrade, s: SiteState, ref: ShopRef): { ware: ShopOffer; specials: ShopOffer[] } {
  return { ware: SHOP_TRADES[trade].offers[0], specials: specialsFor(trade, `${s.id}|${ref.name}`, gameDay()) };
}

function offerBlock(t: ShopTally, offer: ShopOffer, special: boolean, price: number): string {
  if (offer.opinion > t.opinion) return `Kept for friends (their opinion of you ${Math.floor(t.opinion)} / ${offer.opinion})`;
  if (special ? t.specials[offer.id] === specialPeriod(gameDay()) : t.wares[offer.id] === gameDay()) return special ? "Sold: new specials in a few days" : "Sold out today";
  if ((state.stock.gold ?? 0) < price) return `Needs ${price} gold`;
  return "";
}

const haggleBlock = (t: ShopTally) => (t.haggleDay === gameDay() ? ((t.haggle ?? 0) > 0 ? "Already agreed a better price today" : "Not again today") : "");

// ---- the settlement worker's store panel (StoreView "w") ----

export function workerStoreView(p: Player, ref: ShopRef, result = ""): StoreView | undefined {
  const trade = shopTradeOf(ref);
  const s = ref.siteId ? sites.get(ref.siteId) : undefined;
  if (!trade || !s) return undefined;
  const def = SHOP_TRADES[trade];
  const clan = state.clan.id;
  const t = tallyOf(s, clan, ref.name);
  const life = lifeOf(p);
  const problem = shopProblem(s, ref);
  const personal = personalOf(p, t);
  const pt = priceTierOf(clan, s);
  const d = diploOf(s, clan);
  const rows: StoreRow[] = [];
  const lines = [`${def.label} of ${s.name}. They see you as ${opinionWord(t.opinion)} (opinion ${Math.floor(t.opinion)}).`];
  if (t.haggleDay === gameDay() && (t.haggle ?? 0) > 0) lines.push("You talked them down today: better prices until tomorrow.");
  for (const g of def.sells) {
    const shelf = workerShelf(s, ref.name, trade, g);
    const room = Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[g as PackGood]);
    const left = Math.max(0, Math.min(shelf, SHOP_DAILY_CAP_PER_GOOD - (t.bought[g] ?? 0), tradeDailyCap(g) - (d.bought[g] ?? 0), room));
    rows.push({ key: g, label: label(g), kind: "good", stock: shelf, buy: round2(shopUnitPrice(s, clan, g, "buy", personal)), buyLeft: problem ? 0 : left, sellLeft: 0, carried: carried(p, g),
      ...(left <= 0 && !problem ? { disabled: shelf <= 0 ? "None on the shelf" : room <= 0 ? "No room in your pack" : "No more for you today" } : {}) });
  }
  for (const g of def.buys) {
    const left = Math.max(0, Math.min(carried(p, g), SHOP_DAILY_CAP_PER_GOOD - (t.sold[g] ?? 0), tradeDailyCap(g) - (d.sold[g] ?? 0), settlementStockCap(g) - Math.floor(s.stock[g] ?? 0)));
    rows.push({ key: g, label: label(g), kind: "good", stock: Math.floor(s.stock[g] ?? 0), sell: round2(shopUnitPrice(s, clan, g, "sell", personal)), buyLeft: 0, sellLeft: problem ? 0 : left, carried: carried(p, g) });
  }
  lines.push(`Town hall for comparison: ${[...def.sells.map((g) => `${label(g).toLowerCase()} ${unitPrice(g, "buy", pt, heldFor(s, g)).toFixed(2)}`), ...def.buys.map((g) => `pays ${unitPrice(g, "sell", pt, heldFor(s, g)).toFixed(2)} for ${label(g).toLowerCase()}`)].join(", ")}.`);
  const { ware, specials } = offersOf(trade, s, ref);
  const disc = discountOf(pt);
  for (const [offer, special] of [[ware, false], ...specials.map((x) => [x, true] as const)] as [ShopOffer, boolean][]) {
    const price = offerPrice(offer, disc, personal);
    const why = problem || offerBlock(t, offer, special, price);
    rows.push({ key: offer.id, label: offer.label + (offer.opinion > 0 ? ` (for friends: ${offer.opinion})` : ""), kind: "item", stock: why ? 0 : 1, buy: price, buyLeft: why ? 0 : 1, sellLeft: 0, carried: 0, offer: special ? "special" : "ware", ...(why ? { disabled: why } : {}) });
  }
  return {
    id: "w", title: `${ref.name}'s ${def.place}`, lines, own: false, gold: Math.floor(state.stock.gold ?? 0),
    pack: { weight: Math.round(packWeight(life) * 10) / 10, cap: PACK_CAP }, rows,
    ...(problem ? { reason: problem } : {}),
    haggle: { label: "Haggle", ...(problem || haggleBlock(t) ? { disabled: problem || haggleBlock(t) } : {}) },
    ...(result ? { result } : {}),
  };
}

// The conversation page beside the panel: a line and the Haggle choice.
export function shopPage(p: Player, ref: ShopRef, head = ""): { text: string; choices: ChoiceRt[] } | undefined {
  const view = workerStoreView(p, ref, head);
  if (!view) return undefined;
  const text = [head, `"Have a look. ${view.reason ? view.reason + "." : "Take what you need."}"`, ...view.lines].filter(Boolean).join("\n");
  return { text, choices: [{ label: "Haggle over the prices.", action: "shopHaggle", ...(view.haggle?.disabled ? { disabled: view.haggle.disabled } : {}) }] };
}

// After a trade: opinion (per gold, daily cap), the settlement relation (as hall trade) and Trading experience.
function afterTrade(p: Player, s: SiteState, t: ShopTally, gold: number, bonus = 0): string {
  const op = Math.max(0, Math.min(SHOP_OPINION_DAILY_CAP - t.gain, gold / SHOP_GOLD_PER_OPINION));
  t.gain += op;
  t.opinion = round2(Math.min(SHOP_OPINION_MAX, t.opinion + op + bonus));
  const rel = gainRelation(state.clan.id, s, gold / TRADE_GOLD_PER_RELATION, "trade");
  gainSkill(p, "trading", Math.max(1, Math.round(gold / 2)));
  return rel >= 0.05 ? ` (relation +${rel.toFixed(1)})` : "";
}

export function buyGood(p: Player, ref: ShopRef, s: SiteState, trade: ShopTrade, t: ShopTally, g: TradeGood, want: number): string {
  const clan = state.clan.id;
  const d = diploOf(s, clan);
  const life = lifeOf(p);
  const shelf = workerShelf(s, ref.name, trade, g);
  const room = Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[g as PackGood]);
  let qty = Math.min(want, shelf, SHOP_DAILY_CAP_PER_GOOD - (t.bought[g] ?? 0), tradeDailyCap(g) - (d.bought[g] ?? 0), room);
  if (qty <= 0) return shelf <= 0 ? `"I've no ${label(g).toLowerCase()} left."` : room <= 0 ? "Your pack is full." : `"That's all I can spare you today."`;
  const personal = personalOf(p, t);
  let gold = shopBatch(s, clan, g, "buy", personal, qty);
  while (qty > 0 && gold > (state.stock.gold ?? 0)) gold = shopBatch(s, clan, g, "buy", personal, --qty);
  if (qty <= 0) return "You cannot afford it.";
  state.stock.gold -= gold;
  life.pack[g as PackGood] = (life.pack[g as PackGood] ?? 0) + qty;
  s.stock[g] = Math.floor(s.stock[g] ?? 0) - qty;
  const sh = shelfOf(s, ref.name, trade);
  sh[g] = Math.max(0, (sh[g] ?? 0) - qty);
  s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + gold);
  d.bought[g] = (d.bought[g] ?? 0) + qty;
  t.bought[g] = (t.bought[g] ?? 0) + qty;
  noteTrade(clan, g, qty, gold);
  const rel = afterTrade(p, s, t, gold);
  const text = `Bought ${qty} ${label(g).toLowerCase()} from ${ref.name} for ${gold} gold${rel}`;
  broadcastEvent("build", text);
  return text + ". It is in your pack.";
}

export function sellGood(p: Player, ref: ShopRef, s: SiteState, t: ShopTally, g: TradeGood, want: number): string {
  const clan = state.clan.id;
  const d = diploOf(s, clan);
  const life = lifeOf(p);
  const theirs = Math.floor(s.stock[g] ?? 0);
  let qty = Math.min(want, carried(p, g), SHOP_DAILY_CAP_PER_GOOD - (t.sold[g] ?? 0), tradeDailyCap(g) - (d.sold[g] ?? 0), settlementStockCap(g) - theirs);
  if (qty <= 0) return carried(p, g) <= 0 ? `You carry no ${label(g).toLowerCase()}.` : `"I'll take no more ${label(g).toLowerCase()} today."`;
  const personal = personalOf(p, t);
  const purse = Math.floor(s.stock.gold ?? 0);
  let gold = shopBatch(s, clan, g, "sell", personal, qty);
  while (qty > 0 && gold > purse) gold = shopBatch(s, clan, g, "sell", personal, --qty);
  if (qty <= 0) return `"I can't pay for it: the town's purse is down to ${purse} gold."`;
  if (gold <= 0) return `"Too little to be worth the counting: bring more at once."`;
  // Phase 7b: Good and Fine work fetches more, as far as the town's purse goes.
  gold = Math.min(purse, Math.floor((gold * gradedWorth(g, qty, Math.floor(state.stock[g] ?? 0) + carried(p, g))) / qty));
  let left = qty;
  for (const k of [g] as PackGood[]) {
    const take = Math.min(left, life.pack[k] ?? 0);
    life.pack[k] = (life.pack[k] ?? 0) - take;
    if (!life.pack[k]) delete life.pack[k];
    left -= take;
  }
  state.stock.gold = (state.stock.gold ?? 0) + gold;
  s.stock[g] = theirs + qty;
  s.stock.gold = purse - gold;
  d.sold[g] = (d.sold[g] ?? 0) + qty;
  t.sold[g] = (t.sold[g] ?? 0) + qty;
  noteTrade(clan, g, -qty, gold);
  const rel = afterTrade(p, s, t, gold);
  const text = `Sold ${qty} ${label(g).toLowerCase()} to ${ref.name} for ${gold} gold${rel}`;
  broadcastEvent("build", text);
  return text + ".";
}

function buyOffer(p: Player, ref: ShopRef, s: SiteState, trade: ShopTrade, t: ShopTally, id: string): string {
  const { ware, specials } = offersOf(trade, s, ref);
  const special = specials.find((x) => x.id === id);
  const offer = special ?? (ware.id === id ? ware : undefined);
  if (!offer) return `"I've nothing like that just now."`;
  const price = offerPrice(offer, discountOf(priceTierOf(state.clan.id, s)), personalOf(p, t));
  const why = offerBlock(t, offer, !!special, price);
  if (why) return `${why}.`;
  if (offer.gear) {
    const item = grantFoundEquipment(p, offer.gear.slot, offer.gear.tier, offer.gear.kind, armourCultureOf(s.template));
    if (!item) return "Your pack is full (40 items).";
  } else if (offer.item) addItem(offer.item, offer.n ?? 1, offer.grade ?? 1);
  state.stock.gold -= price;
  s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + price);
  if (special) t.specials[offer.id] = specialPeriod(gameDay());
  else t.wares[offer.id] = gameDay();
  const rel = afterTrade(p, s, t, price, SHOP_OFFER_OPINION);
  const text = `Bought ${offer.label} from ${ref.name} for ${price} gold${rel}`;
  broadcastEvent("build", text);
  return text + (offer.gear ? ". It is in your pack." : ". It is in your stores.");
}

// Haggle: once per keeper per game day, by the mini game or in words (Speech, Trading and opinion widen both).
// Won: better prices with them for the rest of the day; lost: their opinion sours a little.
export function haggleSetup(p: Player, ref: ShopRef): { why: string; name: string; width: number; opinion: number } {
  const s = ref.siteId ? sites.get(ref.siteId) : undefined, life = lifeOf(p);
  if (!s || !shopTradeOf(ref)) return { why: "They keep no store", name: ref.name, width: 0, opinion: 0 };
  const t = tallyOf(s, state.clan.id, ref.name);
  return { why: shopProblem(s, ref) || haggleBlock(t), name: ref.name, width: haggleWidth(skillLevel(life, "speech"), skillLevel(life, "trading")), opinion: t.opinion };
}
const REASON_BONUS = 0.1; // Q7.6: a good reason, given in words
// Haggling in words (Q7.6): one roll. The Haggle button opens the mini game instead (startHaggle).
export function haggle(p: Player, ref: ShopRef, roll = Math.random(), reason = false): string {
  const q = haggleSetup(p, ref);
  if (q.why) return `"${q.why}."`;
  const life = lifeOf(p), t = tallyOf(sites.get(ref.siteId!)!, state.clan.id, ref.name);
  const chance = haggleChance(skillLevel(life, "speech"), skillLevel(life, "trading"), t.opinion);
  t.haggleDay = gameDay();
  gainSkill(p, "speech", 4);
  if (roll < Math.min(0.95, chance + (reason ? REASON_BONUS : 0))) {
    t.haggle = SHOP_HAGGLE_SHARE;
    return `You haggle, and ${ref.name} gives way: "Fine, fine. For you, a better price today."`;
  }
  t.haggle = 0;
  t.opinion = round2(Math.max(0, t.opinion - SHOP_HAGGLE_SOUR));
  return `You haggle, and ${ref.name} bristles: "My prices are fair. Take them or leave them." (opinion -${SHOP_HAGGLE_SOUR})`;
}
// Q7b.34: the haggling is done (minigames/haggling.ts): deal: the share of the widest deal won (0-1), or null when it
// fell through. One try a keeper a day.
export function agreeHaggle(p: Player, ref: ShopRef, deal: number | null): string {
  const q = haggleSetup(p, ref);
  if (q.why) return `"${q.why}."`;
  const t = tallyOf(sites.get(ref.siteId!)!, state.clan.id, ref.name);
  t.haggleDay = gameDay();
  gainSkill(p, "speech", 4);
  t.haggle = deal === null ? 0 : Math.round(q.width * Math.max(0, Math.min(1, deal)) * 1000) / 1000;
  if (t.haggle > 0) return `${ref.name} gives way: ${(t.haggle * 100).toFixed(1)}% better prices for the rest of the day.`;
  if (deal === null) t.opinion = round2(Math.max(0, t.opinion - SHOP_HAGGLE_SOUR));
  return deal === null ? `${ref.name} bristles: "My prices are fair. Take them or leave them." (opinion -${SHOP_HAGGLE_SOUR})` : `${ref.name} shakes your hand on the usual price.`;
}
// Opens the haggling (the mini game asks for it at the hero's own tile: minigames/places.ts).
function startHaggle(p: Player, ref: ShopRef): string {
  const { why } = haggleSetup(p, ref);
  if (why) return `"${why}."`;
  const at = tileOfPixel(p.x, p.y);
  sendTo(p, { type: "miniGame", op: "ask", tx: at.x, ty: at.y });
  return "";
}

// Q7.6: what the keeper can tell of their own shelves, for talk: real goods and today's prices.
export function shopTalkFacts(p: Player, ref: ShopRef): string[] {
  const trade = shopTradeOf(ref), s = ref.siteId ? sites.get(ref.siteId) : undefined;
  if (!trade || !s) return [];
  const def = SHOP_TRADES[trade], clan = state.clan.id, t = tallyOf(s, clan, ref.name), personal = personalOf(p, t);
  const { ware, specials } = offersOf(trade, s, ref), disc = discountOf(priceTierOf(clan, s));
  const sells = [...def.sells.map((g) => `${label(g).toLowerCase()} at ${round2(shopUnitPrice(s, clan, g, "buy", personal))} gold each`),
    ...[ware, ...specials].filter((o) => o.opinion <= t.opinion).map((o) => `${o.label.toLowerCase()} for ${offerPrice(o, disc, personal)} gold`)];
  return [...(sells.length ? [`You sell ${sells.join(", ")}.`] : []), ...(def.buys.length ? [`You buy ${def.buys.map((g) => label(g).toLowerCase()).join(" and ")}.`] : []),
    t.haggleDay === gameDay() ? "You and the hero have already haggled today; you will not again before tomorrow." : "The hero may haggle with you over your prices once a day."];
}

// herolife.ts handleDialogueChoice: "shop" opens the store (the panel and the page beside it); "shopHaggle" haggles.
// undefined when this person keeps no store.
export function shopChoice(p: Player, ref: ShopRef, action: string, _arg?: unknown): { text: string; choices: ChoiceRt[] } | undefined {
  if (!shopTradeOf(ref)) return undefined;
  const head = action !== "shopHaggle" ? "" : _arg === "reason" || _arg === "said" ? haggle(p, ref, undefined, _arg === "reason") : startHaggle(p, ref);
  const view = workerStoreView(p, ref, head);
  if (view) sendTo(p, { type: "store", view });
  return shopPage(p, ref, head);
}

// ---- settlement output at dawn (diplomacy.ts settlementsDawn) ----

// What a settlement really makes of `planned` units of a good at dawn: half after a raid or siege in the last day, crops
// half in winter, crafted goods only from their inputs in the pool (used up).
export function settlementDawnOutput(s: SiteState, good: TradeGood, planned: number): number {
  if (planned <= 0) return 0;
  let n = planned;
  if (raidedRecently(s)) n *= SHOP_RAIDED_OUTPUT;
  if ((good === "grain" || good === "fruit") && winterNow()) n *= SHOP_WINTER_CROP_OUTPUT;
  n = Math.round(n);
  const inputs = Object.entries(SHOP_CRAFT_INPUTS[good] ?? {}) as [TradeGood, number][];
  for (const [g, k] of inputs) n = Math.min(n, Math.floor((s.stock[g] ?? 0) / k));
  for (const [g, k] of inputs) s.stock[g] = (s.stock[g] ?? 0) - n * k;
  return Math.max(0, n);
}

// ---- the colony's own stores ----

interface StoreConfig {
  forSale: Record<string, boolean>;
  reserve: Record<string, number>;
  price: StorePrice;
  // Today's ledger (reset on a new day): visitors who bought, gold earned, the last few sales.
  day: number;
  buyers: number;
  earned: number;
  sales: string[];
}
// Per clan and store anchor: "<clan>:<x>,<y>".
const configs = new Map<string, StoreConfig>();

function configOf(clan: number, tx: number, ty: number): StoreConfig {
  const k = `${clan}:${tx},${ty}`;
  let c = configs.get(k);
  if (!c) configs.set(k, (c = { forSale: {}, reserve: {}, price: "fair", day: gameDay(), buyers: 0, earned: 0, sales: [] }));
  if (c.day !== gameDay()) Object.assign(c, { day: gameDay(), buyers: 0, earned: 0, sales: [] });
  return c;
}

const entriesOf = (trade: ShopTrade): ShelfEntry[] => ownShelfEntries(trade, label, itemLabel, (g) => TRADE_BASE_PRICE[g]);
const reserveOf = (c: StoreConfig, e: ShelfEntry) => c.reserve[e.key] ?? (e.kind === "good" ? SHOP_DEFAULT_RESERVE[e.key as TradeGood] : SHOP_ITEM_RESERVE);
// Runs in the store's clan context.
const stockOf = (e: ShelfEntry) => (e.kind === "good" ? Math.floor(state.stock[e.key as TradeGood] ?? 0) : itemCount(e.key as ItemId));
const onShelf = (c: StoreConfig, e: ShelfEntry) => (c.forSale[e.key] === false ? 0 : Math.max(0, stockOf(e) - reserveOf(c, e)));
const unitOf = (c: StoreConfig, e: ShelfEntry) => round2(e.unit * STORE_PRICES[c.price].gold);

// The store of a clan workplace (anchor tile), in the store's clan context: trade, keeper (null: nobody posted, shut).
function storeAt(tx: number, ty: number): { trade: ShopTrade; keeper: string | null } | undefined {
  if (!inBounds(tx, ty)) return undefined;
  const trade = SHOP_TRADE_BY_TILE[state.tiles[tileIndex(tx, ty)] as TileType];
  if (!trade) return undefined;
  const clan = state.clan.id;
  for (const c of colonists.values()) {
    if (c.hp > 0 && (c.clan ?? 0) === clan && c.kind !== "wagon" && c.postX === tx && c.postY === ty) return { trade, keeper: c.person?.name ?? SHOP_TRADES[trade].label };
  }
  return { trade, keeper: null };
}

// What a visitor may take now at this store (store's clan context): the shelf entries with something on them and the
// price setting's sale speed. Empty when the store is shut (no keeper).
export function storeShelf(tx: number, ty: number): { entries: { entry: ShelfEntry; qty: number; unit: number }[]; speed: number; trade: ShopTrade } | undefined {
  const st = storeAt(tx, ty);
  if (!st) return undefined;
  const c = configOf(state.clan.id, tx, ty);
  const entries = st.keeper ? entriesOf(st.trade).map((entry) => ({ entry, qty: onShelf(c, entry), unit: unitOf(c, entry) })).filter((x) => x.qty > 0) : [];
  return { entries, speed: STORE_PRICES[c.price].speed, trade: st.trade };
}

// The building panel's summary (BuildingInfo.store), in the store's clan context.
export function colonyStoreAt(tx: number, ty: number, own = true): BuildingInfo["store"] | undefined {
  const st = storeAt(tx, ty);
  if (!st) return undefined;
  const c = configOf(state.clan.id, tx, ty);
  return {
    trade: st.trade, label: SHOP_TRADES[st.trade].label, keeper: st.keeper, own,
    shelf: entriesOf(st.trade).map((e) => ({ key: e.key, label: e.label, qty: st.keeper ? onShelf(c, e) : 0, price: unitOf(c, e) })),
    buyers: c.buyers, earned: c.earned,
  };
}

export function colonyStoreLine(st: NonNullable<BuildingInfo["store"]>): string {
  const shelf = st.shelf.filter((r) => r.qty > 0).map((r) => `${r.qty} ${r.label.toLowerCase()} at ${r.price}`).join(", ");
  if (!st.keeper) return "Store: no keeper posted, shut";
  return `${st.keeper}'s store: ${shelf || "nothing for sale"}. Today ${st.buyers} buyer${st.buyers === 1 ? "" : "s"}, ${st.earned} gold.`;
}

// A buyer takes up to `qty` of `key` off the shelf (store's clan context; priceFactor: a buyer's haggle). The goods leave the
// stockpile, the gold comes in; nothing is stocked anywhere. Respects the keeper, for-sale marks and reserves.
export function sellFromColonyStore(tx: number, ty: number, key: string, qty: number, priceFactor = 1, buyer = "", newBuyer = false): { qty: number; gold: number } {
  const st = storeAt(tx, ty);
  if (!st?.keeper) return { qty: 0, gold: 0 };
  const c = configOf(state.clan.id, tx, ty);
  const e = entriesOf(st.trade).find((x) => x.key === key);
  if (!e) return { qty: 0, gold: 0 };
  const n = Math.max(0, Math.min(Math.floor(qty), onShelf(c, e)));
  if (n <= 0) return { qty: 0, gold: 0 };
  // Phase 7b: the best pieces go first, and a buyer pays for their quality (QUALITY_GRADES: Good x1.25, Fine x1.5).
  let worth = n;
  if (e.kind === "good") worth = gradedWorth(key, n, Math.floor(state.stock[key as TradeGood] ?? 0));
  if (e.kind === "good") state.stock[key as TradeGood] = (state.stock[key as TradeGood] ?? 0) - n;
  else {
    worth = 0;
    for (let i = 0; i < n; i++) worth += QUALITY_GRADES[(takeBestItem(key as ItemId) || 1) - 1].value;
  }
  const gold = Math.floor(worth * unitOf(c, e) * priceFactor);
  state.stock.gold = (state.stock.gold ?? 0) + gold;
  c.earned += gold;
  if (newBuyer) c.buyers++;
  if (buyer) c.sales = [`${buyer}: ${n} ${e.label.toLowerCase()} (${gold} gold)`, ...c.sales].slice(0, 5);
  return { qty: n, gold };
}

// Other income at a store (visitors.ts: a lodger's night at the tavern), for its ledger. Store's clan context.
export function noteStoreIncome(tx: number, ty: number, gold: number, line: string) {
  const c = configOf(state.clan.id, tx, ty);
  c.earned += gold;
  c.sales = [line, ...c.sales].slice(0, 5);
}

const storeId = (tx: number, ty: number) => `c:${tx},${ty}`;
function parseStoreId(id: string): { tx: number; ty: number } | null {
  const m = /^c:(\d+),(\d+)$/.exec(id);
  if (!m) return null;
  const a = anchorOfTile(Number(m[1]), Number(m[2]));
  return inBounds(a.x, a.y) ? { tx: a.x, ty: a.y } : null;
}

// Why another clan's hero cannot buy here now ("" = can).
function foreignProblem(p: Player, tx: number, ty: number, keeper: string | null): string {
  if (!keeper) return "Nobody keeps this store";
  if (isNightNow()) return "Shut for the night";
  if (p.dead || Math.hypot((tx + 0.5) * TILE_SIZE - p.x, (ty + 0.5) * TILE_SIZE - p.y) / TILE_SIZE > TRADE_RANGE_TILES) return `Walk up to the store (within ${TRADE_RANGE_TILES} tiles)`;
  return "";
}

// A clan store's panel: own (shelf settings) or another clan's (buy). Runs in the viewer's clan context.
export function colonyStoreView(p: Player, tx: number, ty: number, result = ""): StoreView | undefined {
  const owner = clanIdAt(tx, ty);
  const own = owner === (p.clan ?? 0);
  const life = lifeOf(p);
  const gold = Math.floor(state.stock.gold ?? 0);
  const room = (k: string) => (isGood(k) ? Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[k as PackGood]) : 9999);
  return withClan(clanById(owner), () => {
    const st = storeAt(tx, ty);
    if (!st) return undefined;
    const c = configOf(owner, tx, ty);
    const def = SHOP_TRADES[st.trade];
    const problem = own ? "" : foreignProblem(p, tx, ty, st.keeper);
    const rows: StoreRow[] = entriesOf(st.trade).map((e) => {
      const shelf = st.keeper ? onShelf(c, e) : 0;
      const unit = unitOf(c, e);
      if (own) return { key: e.key, label: e.label, kind: e.kind, stock: stockOf(e), buyLeft: 0, sellLeft: 0, carried: 0, forSale: c.forSale[e.key] !== false, reserve: reserveOf(c, e), price: unit };
      const left = problem ? 0 : Math.min(shelf, room(e.key), Math.floor(gold / Math.max(0.01, unit)));
      return { key: e.key, label: e.label, kind: e.kind, stock: shelf, buy: unit, buyLeft: left, sellLeft: 0, carried: isGood(e.key) ? lifeOf(p).pack[e.key as PackGood] ?? 0 : 0, ...(left <= 0 && !problem ? { disabled: shelf <= 0 ? "None on the shelf" : "No room or gold" } : {}) };
    });
    const lines = own
      ? [st.keeper ? `${st.keeper} keeps the ${def.place}.` : "Nobody is posted here: the store is shut.", "Visitors buy what is above the reserve of each good marked for sale.", `Today: ${c.buyers} buyer${c.buyers === 1 ? "" : "s"}, ${c.earned} gold.`]
      : [`${clanById(owner).name}'s ${def.label.toLowerCase()}${st.keeper ? `, kept by ${st.keeper}` : ""}. Bought goods go into your pack, items into your stores.`];
    return {
      id: storeId(tx, ty), title: `${def.label}'s store`, lines, own, gold, pack: { weight: Math.round(packWeight(life) * 10) / 10, cap: PACK_CAP }, rows,
      ...(own ? { price: c.price as StorePriceSetting, sales: [...c.sales] } : {}),
      ...(problem ? { reason: problem } : {}),
      ...(result ? { result } : {}),
    };
  });
}

// Another clan's hero buys at this clan store: their gold pays the owner's treasury, goods into the buyer's pack (items
// into the buyer clan's stores). Runs in the buyer's clan context.
export function foreignStoreBuy(p: Player, tx: number, ty: number, key: string, want: number): string {
  const owner = clanIdAt(tx, ty);
  if (owner === (p.clan ?? 0)) return "You take from your own stockpile, not your own shelves";
  const life = lifeOf(p);
  const buyerClan = state.clan;
  const info = withClan(clanById(owner), () => {
    const st = storeAt(tx, ty);
    if (!st) return null;
    const c = configOf(owner, tx, ty);
    const e = entriesOf(st.trade).find((x) => x.key === key);
    return { st, e, shelf: e && st.keeper ? onShelf(c, e) : 0, unit: e ? unitOf(c, e) : 0 };
  });
  if (!info?.e) return "Not sold here";
  const problem = foreignProblem(p, tx, ty, info.st.keeper);
  if (problem) return problem;
  const room = isGood(key) ? Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[key as PackGood]) : want;
  let qty = Math.min(Math.floor(want), info.shelf, room, Math.floor((state.stock.gold ?? 0) / Math.max(0.01, info.unit)));
  if (qty <= 0) return info.shelf <= 0 ? "None on the shelf" : room <= 0 ? "Your pack is full" : "Not enough gold";
  const sale = withClan(clanById(owner), () => sellFromColonyStore(tx, ty, key, qty, 1, `${buyerClan.name}'s hero`, true));
  qty = sale.qty;
  if (qty <= 0) return "None on the shelf";
  state.stock.gold = (state.stock.gold ?? 0) - sale.gold;
  if (isGood(key)) life.pack[key as PackGood] = (life.pack[key as PackGood] ?? 0) + qty;
  else addItem(key as ItemId, qty);
  gainSkill(p, "trading", Math.max(1, Math.round(sale.gold / 2)));
  return `Bought ${qty} ${info.e.label.toLowerCase()} at ${clanById(owner).name}'s ${SHOP_TRADES[info.st.trade].label.toLowerCase()} for ${sale.gold} gold`;
}

// index.ts "storeAct". Runs in the sender's clan context; answers with the refreshed panel (or closes it).
export function handleStoreAct(p: Player, m: { store?: unknown; act?: unknown; key?: unknown; qty?: unknown; forSale?: unknown; price?: unknown; reserve?: unknown }) {
  const qty = typeof m.qty === "number" && Number.isInteger(m.qty) && m.qty >= 1 && m.qty <= 99 ? m.qty : 0;
  const key = typeof m.key === "string" ? m.key : "";
  if (m.store === "w") {
    const ref = activeShopTalk(p);
    if (!ref || !shopTradeOf(ref)) return sendTo(p, { type: "store", close: true });
    let result = "";
    const s = sites.get(ref.siteId!)!;
    const trade = shopTradeOf(ref)!;
    const problem = shopProblem(s, ref);
    if (m.act === "haggle") result = startHaggle(p, ref);
    else if (m.act === "buy" || m.act === "sell" || m.act === "offer") {
      if (problem) result = `"${problem}."`;
      else {
        const t = tallyOf(s, state.clan.id, ref.name);
        const def = SHOP_TRADES[trade];
        if (m.act === "offer") result = buyOffer(p, ref, s, trade, t, key);
        else if (!qty || !(m.act === "buy" ? def.sells : def.buys).includes(key as TradeGood)) result = `"I don't deal in that."`;
        else result = m.act === "buy" ? buyGood(p, ref, s, trade, t, key as TradeGood, qty) : sellGood(p, ref, s, t, key as TradeGood, qty);
      }
    }
    const view = workerStoreView(p, ref, result);
    return sendTo(p, view ? { type: "store", view } : { type: "store", close: true });
  }
  const at = typeof m.store === "string" ? parseStoreId(m.store) : null;
  if (!at || m.act === "close") return;
  const own = clanIdAt(at.tx, at.ty) === (p.clan ?? 0);
  let result = "";
  if (m.act === "buy" && !own) result = foreignStoreBuy(p, at.tx, at.ty, key, qty || 1);
  else if (m.act === "config" && own) result = configureStore(at.tx, at.ty, key, m.forSale, m.price, m.reserve);
  const view = colonyStoreView(p, at.tx, at.ty, result);
  sendTo(p, view ? { type: "store", view } : { type: "store", close: true });
}

// The owner's shelf settings: a good / item for sale or not, its keep-in-stock reserve, the store's price setting.
export function configureStore(tx: number, ty: number, key: string, forSale: unknown, price: unknown, reserve: unknown): string {
  const st = storeAt(tx, ty);
  if (!st) return "";
  const c = configOf(state.clan.id, tx, ty);
  if (price === "cheap" || price === "fair" || price === "dear") c.price = price;
  const e = entriesOf(st.trade).find((x) => x.key === key);
  if (e && typeof forSale === "boolean") c.forSale[e.key] = forSale;
  if (e && typeof reserve === "number" && Number.isFinite(reserve)) c.reserve[e.key] = Math.max(0, Math.min(SHOP_RESERVE_MAX, Math.floor(reserve)));
  return "";
}

// ---- saves (top-level `shops.configs`) ----
export function storeConfigsForSave(): [string, StoreConfig][] {
  return Array.from(configs.entries(), ([k, c]) => [k, { ...c, forSale: { ...c.forSale }, reserve: { ...c.reserve }, sales: [...c.sales] }]);
}
export function restoreStoreConfigs(saved: unknown) {
  configs.clear();
  if (!Array.isArray(saved)) return;
  for (const row of saved) {
    if (!Array.isArray(row) || typeof row[0] !== "string" || !row[1] || typeof row[1] !== "object") continue;
    const c = row[1] as Partial<StoreConfig>;
    configs.set(row[0], {
      forSale: { ...(c.forSale ?? {}) }, reserve: { ...(c.reserve ?? {}) }, price: c.price === "cheap" || c.price === "dear" ? c.price : "fair",
      day: typeof c.day === "number" ? c.day : 0, buyers: Number(c.buyers) || 0, earned: Number(c.earned) || 0, sales: Array.isArray(c.sales) ? c.sales.filter((x) => typeof x === "string").slice(0, 5) : [],
    });
  }
}

// Own people buy a wagon's cargo (wagons.ts, a delivery to one of the clan's own Town Centers): the goods are used up
// there (the cargo empties, nothing is stocked) and they pay WAGON_INTERNAL_VALUE of its value x the wagon's profit.
export function ownPeopleSale(cargo: Partial<Record<ResourceKey, number>>, value: number, profit: number): number {
  for (const k of Object.keys(cargo)) delete cargo[k as ResourceKey];
  return Math.floor(value * WAGON_INTERNAL_VALUE * profit);
}
