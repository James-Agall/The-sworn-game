// diplomacy.ts: Forts phase D (PLAN-forts-diplomacy-moats.md §4, §5 direct trade): relation tiers per clan per
// human settlement, relation gains with daily caps / diminishing returns, drift toward neutral, settlement
// production at dawn, and direct trade (prices by tier, stock / purse / daily caps). Relation storage stays the
// phase C hook (sites.ts relationOf / adjustRelation over Clan.relations); per-day counters live in
// SiteState.diplo (saved with the site).
import { noteTrade } from "./townLedger.js";
import { TRADE_SPECIALTY_STOCK, loadGold, unitGold } from "@colony/shared/towns";
import { gameDay } from "./today.js";
import { TILE_SIZE, TRADE_GOODS, RELATION_TIER_NAMES, type BuildingInfo, type RelationTier, type SiteRelationSnapshot, type TradeGood } from "@colony/shared/protocol";
import type { HearthState, Mob, Player, SiteDeeds, SiteDiplo, SiteState } from "./types.js";
import {
  RELATION_ALLIED_MIN, RELATION_CAMP_FAR_BONUS, RELATION_CAMP_FAR_TILES, RELATION_CAMP_NEAR_BONUS,
  RELATION_CAMP_NEAR_TILES, RELATION_DEFEND_DAILY_CAP, RELATION_DEFEND_RANGE_TILES, RELATION_DIMINISH_FLOOR,
  RELATION_DRIFT_PER_DAY, RELATION_FRIENDLY_MIN, RELATION_IDLE_DAYS, RELATION_MAX, RELATION_NEUTRAL, RELATION_NEUTRAL_MIN, RELATION_QUEST_DAILY_CAP,
  RELATION_TRADE_DAILY_CAP, RELATION_VASSAL_KEEP, RELATION_WARY_MIN, SETTLEMENT_CONSUME_FRACTION, SETTLEMENT_GOLD_CAP,
  GOLD_SHOP_PRICES, SETTLEMENT_PRODUCTION, TRADE_BASE_PRICE, settlementStockCap, tradeDailyCap, townGoodScale,
  TRADE_GOLD_PER_RELATION, TRADE_MAX_QTY, TRADE_RANGE_TILES, TRADE_TIER_DISCOUNT,
} from "./constants.js";
import { clans, colonists, sites, state } from "./state.js";
import { adjustRelation, attackerClan, buyTownSoldier, relationOf } from "./sites.js";
import { hashId, worldRng } from "./abstract.js";
import { AGGRESSIVE_CARAVAN_CHANCE, CARAVAN_LOAD, CARAVAN_PRICE, CARAVAN_RANGE_TILES, CARAVAN_WANT, PASSIVE_CARAVAN_CHANCE, AGGRESSIVE_EXTRA_SOLDIERS_MAX, PASSIVE_CONSUME_FACTOR, PASSIVE_INVEST_GOLD, PASSIVE_OUTPUT_FACTOR, PASSIVE_STOCK_CAP_FACTOR, RIVAL_ALARM_RANGE_TILES, RIVAL_ALARM_RELATION_FLOOR, RIVAL_ALARM_RELATION_PER_DAY, RIVAL_ALARM_STRENGTH, isAggressive, isPassive, rivalAlarmExtraSoldiers } from "./townPersonality.js";
import { clanById, townCentersOfClan, withClan } from "./clans.js";
import { clanArmyStrength } from "./threat.js";
import { broadcastEvent } from "./net.js";
import { endVassalage, tryVassalise } from "./vassals.js";
import { kinBond } from "./family.js";
import { settlementDawnOutput } from "./shops.js";
import { townUpkeep } from "./warbands.js";
import { renownOf, renownStanding } from "./renown.js";

export const standingTown = (s: SiteState | undefined): s is SiteState => !!s && s.faction === "human" && !s.cleared && !s.captured;

export function relationTier(value: number, vassal?: boolean): RelationTier {
  if (vassal) return "vassal";
  if (value >= RELATION_ALLIED_MIN) return "allied";
  if (value >= RELATION_FRIENDLY_MIN) return "friendly";
  if (value >= RELATION_NEUTRAL_MIN) return "neutral";
  if (value >= RELATION_WARY_MIN) return "wary";
  return "hostile";
}

// One clan's bookkeeping at a settlement; counters reset on a new game day.
export function diploOf(s: SiteState, clanId: number): SiteDiplo {
  s.diplo ??= {};
  const day = gameDay();
  let d = s.diplo[clanId];
  if (!d) d = s.diplo[clanId] = { day, bought: {}, sold: {}, tradeGain: 0, defendGain: 0, lastGainDay: 0 };
  if (d.day !== day) Object.assign(d, { day, bought: {}, sold: {}, tradeGain: 0, defendGain: 0, questGain: 0 });
  return d;
}

// Forts phase F: "vassal" only for the clan the settlement actually serves (SiteState.vassalOf); every other
// clan tops out at Allied (no vassal prices).
export function tierOf(clanId: number, s: SiteState): RelationTier {
  return relationTier(relationOf(clanId, s.id), s.vassalOf === clanId);
}

// sites.ts adjustRelation: the snapshot is resent; phase F: reaching 100 may make it the clan's vassal
// (vassals.ts tryVassalise), < 70 ends vassalage (endVassalage, which toasts); a tier change toasts the clan.
export function onRelationChanged(clanId: number, s: SiteState, before: number, after: number) {
  state.relationsVersion++;
  if (s.faction !== "human") return;
  const wasVassal = s.vassalOf === clanId;
  const t0 = relationTier(before, wasVassal);
  if (wasVassal && after < RELATION_VASSAL_KEEP) {
    endVassalage(s, `your relation fell below ${RELATION_VASSAL_KEEP}`);
    return;
  }
  if (!wasVassal && after >= RELATION_MAX && tryVassalise(clanId, s)) return;
  const vassal = s.vassalOf === clanId;
  const t1 = relationTier(after, vassal);
  if (t0 === t1) return;
  const order: RelationTier[] = ["hostile", "wary", "neutral", "friendly", "allied", "vassal"];
  const up = order.indexOf(t1) > order.indexOf(t0);
  const extra = t1 === "hostile" ? ": they refuse to trade" : t1 === "wary" ? ": no trade until you mend relations" : up ? ": better prices" : "";
  withClan(clanById(clanId), () => broadcastEvent(up ? "milestone" : "raid", `${s.name} is now ${RELATION_TIER_NAMES[t1]} toward you (${Math.round(after)})${extra}`));
}

// Villager memory: one more good (or bad) deed of this clan at the settlement; never reset.
export function noteDeed(s: SiteState, clanId: number, kind: keyof SiteDeeds) {
  const d = diploOf(s, clanId);
  d.deeds ??= { defended: 0, quests: 0, traded: 0, attacked: 0 };
  d.deeds[kind]++;
}

// A capped, diminishing gain (trade / defence / quest). None from Hostile or while the settlement is up in
// arms against this clan.
export function gainRelation(clanId: number, s: SiteState, raw: number, kind: "trade" | "defend" | "quest"): number {
  if (!standingTown(s) || raw <= 0) return 0;
  if (relationTier(relationOf(clanId, s.id)) === "hostile") return 0;
  if (s.provoked && s.hostileClans?.includes(clanId)) return 0;
  const d = diploOf(s, clanId);
  const cap = kind === "trade" ? RELATION_TRADE_DAILY_CAP : kind === "defend" ? RELATION_DEFEND_DAILY_CAP : RELATION_QUEST_DAILY_CAP;
  const used = kind === "trade" ? d.tradeGain : kind === "defend" ? d.defendGain : d.questGain ?? 0;
  const g = Math.min(cap - used, raw * Math.max(RELATION_DIMINISH_FLOOR, 1 - used / cap));
  if (g <= 0) return 0;
  if (kind === "trade") d.tradeGain += g;
  else if (kind === "defend") d.defendGain += g;
  else d.questGain = used + g;
  d.lastGainDay = d.day;
  noteDeed(s, clanId, kind === "trade" ? "traded" : kind === "defend" ? "defended" : "quests");
  adjustRelation(clanId, s.id, g);
  return g;
}

// Tiles from (tx, ty) to the settlement's rectangle (0 inside).
export function tilesToWalls(s: SiteState, tx: number, ty: number): number {
  return Math.max(s.x0 - tx, 0, tx - s.x1, s.y0 - ty, ty - s.y1);
}

// combat.ts damageMob: a clan unit killed a hostile mob (anything but a settlement's own folk) near a
// settlement's walls: it defended them.
export function noteHostileKill(mob: Mob, attackerKey?: string) {
  if (!attackerKey || !(attackerKey.startsWith("p:") || attackerKey.startsWith("c:"))) return;
  if (mob.siteId && sites.get(mob.siteId)?.faction === "human") return;
  const tx = mob.x / TILE_SIZE;
  const ty = mob.y / TILE_SIZE;
  let clan: number | null = null;
  for (const s of sites.values()) {
    if (!standingTown(s) || tilesToWalls(s, tx, ty) > RELATION_DEFEND_RANGE_TILES) continue;
    clan ??= attackerClan(attackerKey);
    gainRelation(clan, s, 1, "defend");
  }
}

// hearths.ts destroyHearth: a bandit / orc camp or fort keep fell; nearby settlements are grateful.
export function noteCampCleared(h: HearthState, attackerKey?: string) {
  if (sites.get(h.siteId)?.faction === "human") return;
  const clan = attackerClan(attackerKey);
  for (const s of sites.values()) {
    if (!standingTown(s)) continue;
    const d = Math.hypot(s.keepX - h.x, s.keepY - h.y);
    const bonus = d <= RELATION_CAMP_NEAR_TILES ? RELATION_CAMP_NEAR_BONUS : d <= RELATION_CAMP_FAR_TILES ? RELATION_CAMP_FAR_BONUS : 0;
    if (bonus === 0) continue;
    diploOf(s, clan).lastGainDay = gameDay();
    adjustRelation(clan, s.id, bonus);
    withClan(clanById(clan), () => broadcastEvent("milestone", `${s.name} thanks you for clearing the camp (relation +${bonus})`));
  }
}

// sim.ts at dawn: every standing settlement produces its daily goods (worker shops: less after a raid, crops less in
// winter, crafted goods only from inputs; shops.ts settlementDawnOutput) and uses up some of the rest; every
// clan's relation drifts 1 toward neutral when it has gained nothing for RELATION_IDLE_DAYS.
export function settlementsDawn() {
  const day = gameDay();
  for (const s of sites.values()) {
    if (!standingTown(s)) continue;
    const made = SETTLEMENT_PRODUCTION[s.template] ?? {};
    // Q3.8 (townPersonality.ts): a passive town that can afford it invests for more output, slower use and bigger
    // stores; an aggressive one buys a soldier instead.
    const invests = isPassive(s) && (s.stock.gold ?? 0) >= PASSIVE_INVEST_GOLD;
    if (invests) s.stock.gold = (s.stock.gold ?? 0) - PASSIVE_INVEST_GOLD;
    const capFactor = invests ? PASSIVE_STOCK_CAP_FACTOR : 1;
    const consume = SETTLEMENT_CONSUME_FRACTION * (invests ? PASSIVE_CONSUME_FACTOR : 1);
    for (const good of TRADE_GOODS) {
      const have = s.stock[good] ?? 0;
      const planned = Math.round((made[good] ?? 0) * (invests ? PASSIVE_OUTPUT_FACTOR : 1));
      const add = settlementDawnOutput(s, good, planned);
      s.stock[good] = planned > 0 ? Math.min(Math.max(settlementStockCap(good) * capFactor, have), (s.stock[good] ?? 0) + add) : Math.floor(have * (1 - consume));
    }
    s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + (made.gold ?? 0));
    // Q3.11 (warbands.ts townUpkeep): its soldiers eat and draw wages by the player's rates; true when it can keep one more.
    const canKeepMore = townUpkeep(s);
    // Q3.10 (townPersonality.ts RIVAL_ALARM_*): an aggressive town answers the biggest army of a clan near it with
    // more soldiers, and cools toward every clan whose army alarms it.
    const alarm = new Map<number, number>();
    if (isAggressive(s)) {
      for (const clan of clans) {
        if (townCentersOfClan(clan.id).some((t) => Math.hypot(t.x - s.keepX, t.y - s.keepY) <= RIVAL_ALARM_RANGE_TILES)) alarm.set(clan.id, clanArmyStrength(clan.id));
      }
      if (canKeepMore) buyTownSoldier(s, AGGRESSIVE_EXTRA_SOLDIERS_MAX + rivalAlarmExtraSoldiers(Math.max(0, ...alarm.values())));
    }
    for (const clan of clans) {
      const v = clan.relations[s.num];
      // Q4.10: a clan that pays it tribute does not alarm it.
      if ((alarm.get(clan.id) ?? 0) >= RIVAL_ALARM_STRENGTH && s.vassalOf !== clan.id && !s.diplo?.[clan.id]?.pact?.pays) {
        const now = v ?? RELATION_NEUTRAL;
        if (now > RIVAL_ALARM_RELATION_FLOOR) adjustRelation(clan.id, s.id, -Math.min(RIVAL_ALARM_RELATION_PER_DAY, now - RIVAL_ALARM_RELATION_FLOOR));
        continue;
      }
      // Q3b.6: towns drift back toward a higher standing for a clan of renown (renown.ts).
      const rest = RELATION_NEUTRAL + renownStanding(renownOf(clan)), now = v ?? RELATION_NEUTRAL;
      if (now === rest || (v === undefined && rest === RELATION_NEUTRAL)) continue;
      const last = s.diplo?.[clan.id]?.lastGainDay ?? 0;
      if (day - last < RELATION_IDLE_DAYS) continue;
      const step = Math.min(RELATION_DRIFT_PER_DAY, Math.abs(now - rest));
      adjustRelation(clan.id, s.id, now > rest ? -step : step);
    }
  }
  townCaravansDawn();
}

// Q3.8 caravans between towns, by numbers (NPC towns have no wagons of their own; wagons.ts runs the clans'): each
// standing town rolls a dawn (passive towns, which invest in trade, far more often) to ship up to CARAVAN_LOAD of the
// good it makes and holds most of to the nearest standing town within CARAVAN_RANGE_TILES that is short of it; the
// buyer pays CARAVAN_PRICE x base price from its purse.
export const caravanStats = { sent: 0, goods: 0, sentBy: {} as Record<string, number> };
export function townCaravansDawn() {
  const day = gameDay();
  const towns = [...sites.values()].filter(standingTown);
  for (const s of towns) {
    if (!s.personality) continue;
    const rng = worldRng(hashId(s.id), day, 7);
    if (rng() >= (isPassive(s) ? PASSIVE_CARAVAN_CHANCE : AGGRESSIVE_CARAVAN_CHANCE)) continue;
    const made = Object.keys(SETTLEMENT_PRODUCTION[s.template] ?? {}).filter((g): g is TradeGood => g !== "gold" && (TRADE_GOODS as readonly string[]).includes(g));
    const good = made.sort((a, b) => (s.stock[b] ?? 0) - (s.stock[a] ?? 0))[0];
    if (!good || (s.stock[good] ?? 0) < CARAVAN_LOAD * townGoodScale(good)) continue;
    let to: SiteState | undefined;
    let best = CARAVAN_RANGE_TILES;
    for (const t of towns) {
      const d = Math.hypot(t.keepX - s.keepX, t.keepY - s.keepY);
      if (t !== s && (t.stock[good] ?? 0) < CARAVAN_WANT * townGoodScale(good) && d <= best) [to, best] = [t, d];
    }
    if (!to) continue;
    const price = TRADE_BASE_PRICE[good] * CARAVAN_PRICE;
    const qty = Math.min(Math.round(CARAVAN_LOAD * townGoodScale(good)), Math.floor((to.stock.gold ?? 0) / price));
    if (qty <= 0) continue;
    s.stock[good] = (s.stock[good] ?? 0) - qty;
    to.stock[good] = (to.stock[good] ?? 0) + qty;
    to.stock.gold = (to.stock.gold ?? 0) - Math.ceil(qty * price);
    s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + Math.ceil(qty * price));
    caravanStats.sent++;
    caravanStats.goods += qty;
    caravanStats.sentBy[s.id] = (caravanStats.sentBy[s.id] ?? 0) + 1;
  }
}

// Family: kin by a diplomatic marriage (family.ts kinBond) trade at vassal (family) prices unless relations soured.
export function priceTierOf(clanId: number, s: SiteState): RelationTier {
  const t = tierOf(clanId, s);
  return t !== "hostile" && t !== "wary" && kinBond(s, clanId) ? "vassal" : t;
}

export function discountOf(tier: RelationTier): number {
  return tier === "vassal" || tier === "allied" || tier === "friendly" ? TRADE_TIER_DISCOUNT[tier] : TRADE_TIER_DISCOUNT.neutral;
}

// What a town counts itself as holding for its prices: its stores, plus plenty of what it makes itself.
export const heldFor = (s: SiteState, good: TradeGood) =>
  Math.floor(s.stock[good] ?? 0) + (SETTLEMENT_PRODUCTION[s.template]?.[good] ? TRADE_SPECIALTY_STOCK : 0);

// Just under the gold shop's price for the goods it sells, so gold cannot be turned into more gold.
export const sellCeiling = (good: TradeGood) => {
  const shop = GOLD_SHOP_PRICES[good];
  return shop ? (0.95 * shop.cost) / shop.amount : undefined;
};

export function unitPrice(good: TradeGood, side: "buy" | "sell", tier: RelationTier, held: number): number {
  return unitGold(TRADE_BASE_PRICE[good], side, discountOf(tier), held, sellCeiling(good));
}

export function batchGold(good: TradeGood, side: "buy" | "sell", tier: RelationTier, held: number, qty: number): number {
  return loadGold(TRADE_BASE_PRICE[good], side, discountOf(tier), held, qty, sellCeiling(good));
}

// The player (or one of the clan's living colonists) within TRADE_RANGE_TILES of the walls.
export function clanInRange(s: SiteState, clanId: number, player?: Player): boolean {
  const near = (x: number, y: number) => tilesToWalls(s, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)) <= TRADE_RANGE_TILES;
  if (player && !player.dead && near(player.x, player.y)) return true;
  for (const u of colonists.values()) if ((u.clan ?? 0) === clanId && u.hp > 0 && near(u.x, u.y)) return true;
  return false;
}

// Why the clan cannot trade here now ("" = it can).
function tradeProblem(s: SiteState, clanId: number, player?: Player): string {
  if (!standingTown(s)) return "Nobody left to trade with";
  if (s.provoked) return "Up in arms: they refuse to trade";
  const tier = tierOf(clanId, s);
  if (tier === "hostile") return "Hostile: they refuse to trade";
  if (tier === "wary") return "Wary: no trade until relations reach Neutral";
  if (!clanInRange(s, clanId, player)) return `Walk up to the walls (within ${TRADE_RANGE_TILES} tiles)`;
  return "";
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function tradeInfoFor(s: SiteState, player?: Player): BuildingInfo["trade"] | undefined {
  if (!standingTown(s)) return undefined;
  const clanId = player?.clan ?? 0;
  const tier = tierOf(clanId, s);
  const pt = priceTierOf(clanId, s);
  const d = diploOf(s, clanId);
  const reason = tradeProblem(s, clanId, player);
  return {
    siteName: s.name, relation: Math.round(relationOf(clanId, s.id)), tier, discount: discountOf(pt),
    gold: Math.floor(s.stock.gold ?? 0), canTrade: reason === "", reason,
    goods: TRADE_GOODS.map((good) => {
      const stock = Math.floor(s.stock[good] ?? 0);
      return {
        good, stock, cap: settlementStockCap(good),
        buy: round2(unitPrice(good, "buy", pt, heldFor(s, good))),
        sell: round2(unitPrice(good, "sell", pt, heldFor(s, good))),
        buyLeft: Math.max(0, Math.min(stock, tradeDailyCap(good) - (d.bought[good] ?? 0))),
        sellLeft: Math.max(0, Math.min(settlementStockCap(good) - stock, tradeDailyCap(good) - (d.sold[good] ?? 0))),
      };
    }),
  };
}

// Runs in the sender's clan context (index.ts handleMessage): state.stock is that clan's stock.
// Returns the toast text (also sent to the clan) or the refusal reason.
export function handleTradeWithSite(player: Player | undefined, s: SiteState | undefined, good: unknown, qtyIn: unknown, side: unknown): { ok: boolean; text: string } {
  const clanId = state.clan.id;
  if (!s || !TRADE_GOODS.includes(good as TradeGood) || (side !== "buy" && side !== "sell")) return { ok: false, text: "Bad trade" };
  if (typeof qtyIn !== "number" || !Number.isInteger(qtyIn) || qtyIn < 1 || qtyIn > TRADE_MAX_QTY) return { ok: false, text: `Trade 1-${TRADE_MAX_QTY} units` };
  const g = good as TradeGood;
  const problem = tradeProblem(s, clanId, player);
  if (problem) return { ok: false, text: problem };
  const tier = priceTierOf(clanId, s);
  const d = diploOf(s, clanId);
  const theirs = Math.floor(s.stock[g] ?? 0);
  let qty: number;
  let gold: number;
  if (side === "buy") {
    const n0 = d.bought[g] ?? 0;
    qty = Math.min(qtyIn, theirs, tradeDailyCap(g) - n0);
    if (qty <= 0) return { ok: false, text: theirs <= 0 ? `${s.name} has no ${g} left` : `${s.name} sells no more ${g} today` };
    gold = batchGold(g, "buy", tier, heldFor(s, g), qty);
    if ((state.stock.gold ?? 0) < gold) return { ok: false, text: `Not enough gold (${gold} needed)` };
    state.stock.gold -= gold;
    state.stock[g] = (state.stock[g] ?? 0) + qty;
    s.stock[g] = theirs - qty;
    s.stock.gold = Math.min(SETTLEMENT_GOLD_CAP, (s.stock.gold ?? 0) + gold);
    d.bought[g] = n0 + qty;
    noteTrade(clanId, g, qty, gold);
  } else {
    const n0 = d.sold[g] ?? 0;
    qty = Math.min(qtyIn, Math.floor(state.stock[g] ?? 0), tradeDailyCap(g) - n0, settlementStockCap(g) - theirs);
    if (qty <= 0) return { ok: false, text: (state.stock[g] ?? 0) < 1 ? `You have no ${g}` : `${s.name} buys no more ${g} today` };
    const purse = Math.floor(s.stock.gold ?? 0);
    gold = batchGold(g, "sell", tier, heldFor(s, g), qty);
    while (qty > 0 && gold > purse) gold = batchGold(g, "sell", tier, heldFor(s, g), --qty);
    if (qty <= 0) return { ok: false, text: `${s.name} cannot afford it (purse ${purse} gold)` };
    if (gold <= 0) return { ok: false, text: "Too little to be worth it: sell more at once" };
    state.stock[g] -= qty;
    state.stock.gold = (state.stock.gold ?? 0) + gold;
    s.stock[g] = theirs + qty;
    s.stock.gold = purse - gold;
    d.sold[g] = n0 + qty;
    noteTrade(clanId, g, -qty, gold);
  }
  const gained = gainRelation(clanId, s, gold / TRADE_GOLD_PER_RELATION, "trade");
  const text = `${side === "buy" ? "Bought" : "Sold"} ${qty} ${g} ${side === "buy" ? "from" : "to"} ${s.name} for ${gold} gold${gained >= 0.05 ? ` (relation +${gained.toFixed(1)})` : ""}`;
  broadcastEvent("build", text);
  return { ok: true, text };
}

// Snapshot `relations` for one clan: every sighted standing settlement.
export function relationsForSnapshot(clanId: number): SiteRelationSnapshot[] {
  const out: SiteRelationSnapshot[] = [];
  for (const s of sites.values()) {
    if (!standingTown(s) || !s.sighted) continue;
    out.push({ num: s.num, value: Math.round(relationOf(clanId, s.id)), tier: tierOf(clanId, s) });
  }
  return out;
}
