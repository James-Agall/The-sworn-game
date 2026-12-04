// shops.ts: worker shops, phase A (docs/colony2d/PLAN-worker-shops.md; WORKER-SHOPS-2026-12-04.md). Data and prices in
// shared/src/shops.ts.
// - Settlement stores: a settlement's workers (a forge's smith, a bakery's keeper, a farmer on the road ...) open their
//   store from the conversation ("Let me see your wares."). Goods come from the settlement's pool (SiteState.stock: the
//   town hall sells from the same pool, so a raided town has less everywhere) and go to / from the hero's PACK; gold is
//   the clan's. Prices sit inside the hall's spread (cheaper to buy, better to sell), better with that person's opinion
//   of you and your Trading skill. Trading raises the settlement relation as hall trade does. Wares (items, once a day)
//   and rotating specials (some only for a friend). Workers trade by day; at night only the tavern keeper.
// - The settlement's dawn output (diplomacy.ts settlementsDawn) shrinks after a raid / siege, for crops in winter, and
//   crafted goods need their inputs in the pool.
// - The colony's own stores (phase B adds buyers): a workplace of yours with a posted keeper has a shelf (the stockpile
//   above a reserve) and prices; a sale turns goods into gold. Own-people trade (wagons to your own Town Centers) is
//   the same: goods are used up, gold comes home, nothing is stocked anywhere.
import { RELATION_TIER_NAMES, TileType, type BuildingInfo, type TradeGood } from "@colony/shared/protocol";
import { PACK_CAP, PACK_LABEL, PACK_WEIGHT, type NpcRole, type PackGood } from "@colony/shared/herolife";
import {
  SHOP_CRAFT_INPUTS, SHOP_DAILY_CAP_PER_GOOD, SHOP_GOLD_PER_OPINION, SHOP_OFFER_OPINION, SHOP_OPINION_DAILY_CAP, SHOP_OPINION_MAX,
  SHOP_OWN_PRICE, SHOP_OWN_RESERVE, SHOP_RAIDED_OUTPUT, SHOP_TRADES, SHOP_TRADE_BY_TILE, SHOP_TRADE_BY_VILLAGER, SHOP_WINTER_CROP_OUTPUT,
  offerPrice, opinionWord, personalShare, shopUnitFromHall, specialPeriod, specialsFor, type ShopOffer, type ShopTrade,
} from "@colony/shared/shops";
import { villagerTrade } from "@colony/shared/villagerTalk";
import { nameHash, namedRoleName } from "@colony/shared/namedRoles";
import type { Player, ResourceKey, ShopTally, SiteState } from "./types.js";
import { colonists, sites, state } from "./state.js";
import { isNightNow, tileIndex } from "./tiles.js";
import { discountOf, diploOf, gainRelation, gameDay, priceTierOf, standingTown, tierOf, unitPrice } from "./diplomacy.js";
import { GAME_DAY_TICKS, SETTLEMENT_GOLD_CAP, SETTLEMENT_STOCK_CAP, TRADE_BASE_PRICE, TRADE_DAILY_CAP_PER_GOOD, TRADE_GOLD_PER_RELATION, WAGON_INTERNAL_VALUE } from "./constants.js";
import { gainSkill, lifeOf, packWeight, skillLevel, type ChoiceRt } from "./herolife.js";
import { addItem } from "./progression.js";
import { grantFoundEquipment } from "./heroes.js";
import { broadcastEvent } from "./net.js";
import { winterNow } from "./calendar.js";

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

const personalOf = (p: Player, t: ShopTally) => personalShare(t.opinion, skillLevel(lifeOf(p), "trading"));

// A worker's price for the (n0 + 1)-th unit of `g` today (n0 counts the whole settlement's trade with the clan).
export function shopUnitPrice(s: SiteState, clan: number, g: TradeGood, side: "buy" | "sell", personal: number, extra = 0): number {
  const pt = priceTierOf(clan, s);
  const d = diploOf(s, clan);
  const nb = (d.bought[g] ?? 0) + (side === "buy" ? extra : 0);
  const ns = (d.sold[g] ?? 0) + (side === "sell" ? extra : 0);
  return shopUnitFromHall(unitPrice(g, "buy", pt, nb), unitPrice(g, "sell", pt, ns), side, personal);
}

function shopBatch(s: SiteState, clan: number, g: TradeGood, side: "buy" | "sell", personal: number, qty: number): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += shopUnitPrice(s, clan, g, side, personal, i);
  return side === "buy" ? Math.ceil(sum) : Math.floor(sum);
}

// What the hero carries of a good the keeper buys (fish sells as meat).
function carried(p: Player, g: TradeGood): number {
  const pack = lifeOf(p).pack;
  return (pack[g as PackGood] ?? 0) + (g === "meat" ? pack.fish ?? 0 : 0);
}

function offersOf(trade: ShopTrade, s: SiteState, ref: ShopRef): { ware: ShopOffer; specials: ShopOffer[] } {
  return { ware: SHOP_TRADES[trade].offers[0], specials: specialsFor(trade, `${s.id}|${ref.name}`, gameDay()) };
}

function offerBlock(p: Player, t: ShopTally, offer: ShopOffer, special: boolean, price: number): string {
  if (offer.opinion > t.opinion) return `Kept for friends (their opinion of you ${Math.floor(t.opinion)} / ${offer.opinion})`;
  if (special ? t.specials[offer.id] === specialPeriod(gameDay()) : t.wares[offer.id] === gameDay()) return special ? "Sold: new specials in a few days" : "Sold out today";
  if ((state.stock.gold ?? 0) < price) return `Needs ${price} gold`;
  return "";
}

// The store as a dialogue page: who, their opinion, the shelf, what they buy, wares and specials; choices to trade.
// undefined: this person keeps no store.
export function shopPage(p: Player, ref: ShopRef, head = ""): { text: string; choices: ChoiceRt[] } | undefined {
  const trade = shopTradeOf(ref);
  const s = ref.siteId ? sites.get(ref.siteId) : undefined;
  if (!trade || !s) return undefined;
  const def = SHOP_TRADES[trade];
  const clan = state.clan.id;
  const t = tallyOf(s, clan, ref.name);
  const lines: string[] = [];
  if (head) lines.push(head, "");
  lines.push(`${ref.name}, ${def.label.toLowerCase()} of ${s.name}. They see you as ${opinionWord(t.opinion)} (opinion ${Math.floor(t.opinion)}).`);
  const problem = shopProblem(s, ref);
  if (problem) return { text: [...lines, "", `"${problem}."`].join("\n"), choices: [] };
  const personal = personalOf(p, t);
  const pt = priceTierOf(clan, s);
  const d = diploOf(s, clan);
  const choices: ChoiceRt[] = [];
  const life = lifeOf(p);
  const gold = Math.floor(state.stock.gold ?? 0);
  for (const g of def.sells) {
    const shelf = Math.floor(s.stock[g] ?? 0);
    const unit = shopUnitPrice(s, clan, g, "buy", personal);
    const hall = unitPrice(g, "buy", pt, d.bought[g] ?? 0);
    lines.push(`Sells ${label(g).toLowerCase()}: ${shelf} on the shelf, ${unit.toFixed(2)} gold each (town hall ${hall.toFixed(2)}).`);
    const left = Math.min(shelf, SHOP_DAILY_CAP_PER_GOOD - (t.bought[g] ?? 0), TRADE_DAILY_CAP_PER_GOOD - (d.bought[g] ?? 0));
    const room = Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[g as PackGood]);
    for (const n of [1, 5]) {
      const why = left < n ? (shelf < n ? "Not that many on the shelf" : "They sell no more of it to you today") : room < n ? "No room in your pack" : "";
      const cost = why ? 0 : shopBatch(s, clan, g, "buy", personal, n);
      choices.push({ label: `Buy ${n} ${label(g).toLowerCase()} (${cost || Math.ceil(unit * n)} gold).`, action: "shopBuy", arg: `${g}:${n}`, disabled: why || (cost > gold ? `Needs ${cost} gold` : undefined) });
    }
  }
  for (const g of def.buys) {
    const unit = shopUnitPrice(s, clan, g, "sell", personal);
    const hall = unitPrice(g, "sell", pt, d.sold[g] ?? 0);
    lines.push(`Buys ${label(g).toLowerCase()}: ${unit.toFixed(2)} gold each (town hall ${hall.toFixed(2)}).`);
    const have = carried(p, g);
    if (have <= 0) continue;
    const sells = Array.from(new Set([Math.min(5, have), have]));
    for (const n of sells) choices.push({ label: `Sell ${n === have && n > 5 ? `all ${n}` : n} ${label(g).toLowerCase()} (about ${Math.floor(unit * n)} gold).`, action: "shopSell", arg: `${g}:${n}` });
  }
  const { ware, specials } = offersOf(trade, s, ref);
  const disc = discountOf(pt);
  for (const [offer, special] of [[ware, false], ...specials.map((x) => [x, true] as const)] as [ShopOffer, boolean][]) {
    const price = offerPrice(offer, disc, personal);
    const why = offerBlock(p, t, offer, special, price);
    lines.push(`${special ? "Special" : "Today"}: ${offer.label}, ${price} gold${offer.opinion > 0 ? ` (for friends: opinion ${offer.opinion})` : ""}.`);
    choices.push({ label: `Buy ${offer.label} (${price} gold).`, action: "shopOffer", arg: offer.id, disabled: why || undefined });
  }
  lines.push("", `Your gold: ${gold}. Pack ${Math.round(packWeight(life) * 10) / 10} / ${PACK_CAP}.`);
  return { text: lines.join("\n"), choices };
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

function buyGood(p: Player, ref: ShopRef, s: SiteState, t: ShopTally, g: TradeGood, want: number): string {
  const clan = state.clan.id;
  const d = diploOf(s, clan);
  const life = lifeOf(p);
  const shelf = Math.floor(s.stock[g] ?? 0);
  const room = Math.floor((PACK_CAP - packWeight(life) + 1e-9) / PACK_WEIGHT[g as PackGood]);
  let qty = Math.min(want, shelf, SHOP_DAILY_CAP_PER_GOOD - (t.bought[g] ?? 0), TRADE_DAILY_CAP_PER_GOOD - (d.bought[g] ?? 0), room);
  if (qty <= 0) return shelf <= 0 ? `"I've no ${label(g).toLowerCase()} left."` : room <= 0 ? "Your pack is full." : `"That's all I can spare you today."`;
  const personal = personalOf(p, t);
  let gold = shopBatch(s, clan, g, "buy", personal, qty);
  while (qty > 0 && gold > (state.stock.gold ?? 0)) gold = shopBatch(s, clan, g, "buy", personal, --qty);
  if (qty <= 0) return "You cannot afford it.";
  state.stock.gold -= gold;
  life.pack[g as PackGood] = (life.pack[g as PackGood] ?? 0) + qty;
  s.stock[g] = shelf - qty;
  s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + gold);
  d.bought[g] = (d.bought[g] ?? 0) + qty;
  t.bought[g] = (t.bought[g] ?? 0) + qty;
  const rel = afterTrade(p, s, t, gold);
  const text = `Bought ${qty} ${label(g).toLowerCase()} from ${ref.name} for ${gold} gold${rel}`;
  broadcastEvent("build", text);
  return text + ". It is in your pack.";
}

function sellGood(p: Player, ref: ShopRef, s: SiteState, t: ShopTally, g: TradeGood, want: number): string {
  const clan = state.clan.id;
  const d = diploOf(s, clan);
  const life = lifeOf(p);
  const theirs = Math.floor(s.stock[g] ?? 0);
  let qty = Math.min(want, carried(p, g), SHOP_DAILY_CAP_PER_GOOD - (t.sold[g] ?? 0), TRADE_DAILY_CAP_PER_GOOD - (d.sold[g] ?? 0), SETTLEMENT_STOCK_CAP - theirs);
  if (qty <= 0) return carried(p, g) <= 0 ? `You carry no ${label(g).toLowerCase()}.` : `"I'll take no more ${label(g).toLowerCase()} today."`;
  const personal = personalOf(p, t);
  const purse = Math.floor(s.stock.gold ?? 0);
  let gold = shopBatch(s, clan, g, "sell", personal, qty);
  while (qty > 0 && gold > purse) gold = shopBatch(s, clan, g, "sell", personal, --qty);
  if (qty <= 0) return `"I can't pay for it: the town's purse is down to ${purse} gold."`;
  if (gold <= 0) return `"Too little to be worth the counting: bring more at once."`;
  let left = qty;
  for (const k of (g === "meat" ? ["meat", "fish"] : [g]) as PackGood[]) {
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
  const why = offerBlock(p, t, offer, !!special, price);
  if (why) return `${why}.`;
  if (offer.gear) {
    const item = grantFoundEquipment(p, offer.gear.slot, offer.gear.tier, offer.gear.kind);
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

// herolife.ts handleDialogueChoice: "shop" (open), "shopBuy" / "shopSell" ("<good>:<qty>"), "shopOffer" (<offer id>).
// Returns the page to show (the result line on top), or undefined when this person keeps no store.
export function shopChoice(p: Player, ref: ShopRef, action: string, arg: unknown): { text: string; choices: ChoiceRt[] } | undefined {
  const trade = shopTradeOf(ref);
  const s = ref.siteId ? sites.get(ref.siteId) : undefined;
  if (!trade || !s) return undefined;
  if (action === "shop") return shopPage(p, ref);
  const problem = shopProblem(s, ref);
  if (problem) return shopPage(p, ref);
  const t = tallyOf(s, state.clan.id, ref.name);
  const def = SHOP_TRADES[trade];
  let head = "";
  if (action === "shopOffer") head = buyOffer(p, ref, s, trade, t, String(arg ?? ""));
  else {
    const [g, n] = String(arg ?? "").split(":");
    const qty = Number(n);
    const list = action === "shopBuy" ? def.sells : def.buys;
    if (!list.includes(g as TradeGood) || !Number.isInteger(qty) || qty < 1 || qty > 50) head = `"I don't deal in that."`;
    else head = action === "shopBuy" ? buyGood(p, ref, s, t, g as TradeGood, qty) : sellGood(p, ref, s, t, g as TradeGood, qty);
  }
  return shopPage(p, ref, head);
}

// ---- settlement output at dawn (diplomacy.ts settlementsDawn) ----

// What a settlement really makes of `planned` units of a good at dawn: half after a raid or siege in the last day, crops
// half in winter, crafted goods only from their inputs in the pool (used up).
export function settlementDawnOutput(s: SiteState, good: TradeGood, planned: number): number {
  if (planned <= 0) return 0;
  let n = planned;
  if (s.threat || s.provoked || (s.hostileUntilTick ?? -Infinity) > state.cycleTick - GAME_DAY_TICKS) n *= SHOP_RAIDED_OUTPUT;
  if ((good === "grain" || good === "fruit") && winterNow()) n *= SHOP_WINTER_CROP_OUTPUT;
  n = Math.round(n);
  const inputs = Object.entries(SHOP_CRAFT_INPUTS[good] ?? {}) as [TradeGood, number][];
  for (const [g, k] of inputs) n = Math.min(n, Math.floor((s.stock[g] ?? 0) / k));
  for (const [g, k] of inputs) s.stock[g] = (s.stock[g] ?? 0) - n * k;
  return Math.max(0, n);
}

// ---- the colony's own stores (runs in the clan's context) ----

// The store of one of the clan's workplaces (anchor tile): its trade, the posted keeper (null: nobody posted, shut), the
// shelf (stockpile above SHOP_OWN_RESERVE of what the trade sells, at base x SHOP_OWN_PRICE) and what it buys.
export function colonyStoreAt(tx: number, ty: number): BuildingInfo["store"] | undefined {
  const trade = SHOP_TRADE_BY_TILE[state.tiles[tileIndex(tx, ty)] as TileType];
  if (!trade) return undefined;
  const clan = state.clan.id;
  let keeper: string | null = null;
  for (const c of colonists.values()) {
    if (c.hp > 0 && (c.clan ?? 0) === clan && c.kind !== "wagon" && c.postX === tx && c.postY === ty) {
      keeper = c.person?.name ?? SHOP_TRADES[trade].label;
      break;
    }
  }
  const def = SHOP_TRADES[trade];
  return {
    trade, label: def.label, keeper,
    shelf: def.sells.map((g) => ({ good: g, qty: Math.max(0, Math.floor(state.stock[g] ?? 0) - SHOP_OWN_RESERVE), price: round2(TRADE_BASE_PRICE[g] * SHOP_OWN_PRICE) })),
    buys: [...def.buys], buyers: 0,
  };
}

export function colonyStoreLine(st: NonNullable<BuildingInfo["store"]>): string {
  const shelf = st.shelf.map((r) => `${r.qty} ${label(r.good).toLowerCase()} at ${r.price} gold`).join(", ");
  return `${st.keeper ? `${st.keeper}'s store` : "Store (no keeper posted: shut)"}: ${shelf || "wares only"}. No buyers yet: visitors will come.`;
}

// A buyer takes up to `qty` of `good` off the shelf (priceFactor: the buyer's haggle): the goods leave the stockpile, the
// gold comes in. Phase B's visitors call this; nothing is stocked anywhere.
export function sellFromColonyStore(tx: number, ty: number, good: TradeGood, qty: number, priceFactor = 1): { qty: number; gold: number } {
  const st = colonyStoreAt(tx, ty);
  const row = st?.keeper ? st.shelf.find((r) => r.good === good) : undefined;
  if (!row) return { qty: 0, gold: 0 };
  const n = Math.max(0, Math.min(Math.floor(qty), row.qty));
  const gold = Math.floor(n * row.price * priceFactor);
  state.stock[good] = (state.stock[good] ?? 0) - n;
  state.stock.gold = (state.stock.gold ?? 0) + gold;
  return { qty: n, gold };
}

// Own people buy a wagon's cargo (wagons.ts, a delivery to one of the clan's own Town Centers): the goods are used up
// there (the cargo empties, nothing is stocked) and they pay WAGON_INTERNAL_VALUE of its value x the wagon's profit.
export function ownPeopleSale(cargo: Partial<Record<ResourceKey, number>>, value: number, profit: number): number {
  for (const k of Object.keys(cargo)) delete cargo[k as ResourceKey];
  return Math.floor(value * WAGON_INTERNAL_VALUE * profit);
}
