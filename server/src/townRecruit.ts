// Recruiting from towns (after Mount & Blade): every discovered settlement offers villagers and soldiers, better ones
// the better it likes the clan, new faces every few days. Someone of the clan (hero or soldier) must be at its walls
// to collect them, and they join whoever did. Soldiers hired this way are paid every dawn, count against a party limit
// and can be promoted once they have the experience.
import { TILE_SIZE, TRADE_GOODS, TileType } from "@colony/shared/protocol";
import { recruitGone } from "./recruit/talk.js";
import { hired, paidFor, round2, seen, taken } from "./townLedger.js";
import { caravansFor } from "./wagons.js";
import { jobGroupRows } from "./work.js";
import {
  PROMOTIONS, TROOPS, UNPAID_DAYS_BEFORE_LEAVING, VOLUNTEERS, VOLUNTEER_REFRESH_DAYS,
  type MarketPrice, type PartySoldier, type TownOffer, type TownSnapshot, type TownsSnapshot, type TroopKind,
} from "@colony/shared/towns";
import { colonists, sites, state } from "./state.js";
import { clanById, clanIdAtIndex, withClan } from "./clans.js";
import { tileIndicesOfAny } from "./chunks.js";
import { broadcastEvent } from "./net.js";
import { clanInRange, discountOf, heldFor, priceTierOf, sellCeiling, standingTown, tilesToWalls, unitPrice } from "./diplomacy.js";
import { relationOf } from "./sites.js";
import { OWN_UNPAID_DAYS_BEFORE_LEAVING, TRADE_BASE_PRICE, TRADE_RANGE_TILES } from "./constants.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { spawnSoldierAt } from "./creative.js";
import { roomForNewcomer } from "./people.js";
import { desertColonist, foodSnapshot, newPerson, spawnVillager, transplantPerson } from "./colonists.js";
import { FOLLOW_MAX, followerAnywhere, followersInsideForSave, followersOf, removeFollower } from "./followers.js";
import { armySoldiers, armyUpkeepView, buyLogistics, isMercenary, soldierWage } from "./armyUpkeep.js";
import { setSoldierLevel, soldierLevelOf } from "./soldierLevels.js";
import { currentWorldSeed } from "./worldbase.js";
import { AGGRESSIVE_VOLUNTEER_EXTRA, AGGRESSIVE_VOLUNTEER_LEVEL_BONUS, VOLUNTEER_LEVEL_MAX, isAggressive } from "./townPersonality.js";
import { gameDay } from "./today.js";
import { sendEvent } from "./construction.js";
import type { Colonist, Player, SiteState } from "./types.js";

// `live`: someone of the clan is there now, so what it sees is written down.
function marketOf(s: SiteState, clan: number, live: boolean): TownSnapshot["market"] {
  const key = `${clan}|${s.num}`;
  if (live) {
    const tier = priceTierOf(clan, s);
    seen.set(key, {
      day: gameDay(),
      discount: discountOf(tier),
      prices: TRADE_GOODS.map((good) => {
        const stock = Math.floor(s.stock[good] ?? 0);
        const held = heldFor(s, good);
        return { good, stock, held, base: TRADE_BASE_PRICE[good], ...(sellCeiling(good) === undefined ? {} : { ceiling: sellCeiling(good) }), buy: round2(unitPrice(good, "buy", tier, held)), sell: round2(unitPrice(good, "sell", tier, held)) };
      }),
    });
  }
  const page = seen.get(key);
  return page ? { age: gameDay() - page.day, live, discount: page.discount ?? 1, prices: page.prices } : undefined;
}

const periodOf = (day: number) => Math.floor(day / VOLUNTEER_REFRESH_DAYS);
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// The town's volunteers today. Each kind has its own slots, so a change of standing never brings a taken one back.
// Which of them turned up varies a little by town and period: one in five of a kind's extra places stays empty.
function offersOf(s: SiteState, clan: number): TownOffer[] {
  const table = VOLUNTEERS[priceTierOf(clan, s)];
  if (!table) return [];
  const period = periodOf(gameDay());
  const out: TownOffer[] = [];
  // Q3.8: an aggressive town has one more of each soldier kind, a level higher.
  const fierce = isAggressive(s);
  const level = fierce ? Math.min(VOLUNTEER_LEVEL_MAX, table.level + AGGRESSIVE_VOLUNTEER_LEVEL_BONUS) : table.level;
  for (const [kind, n] of table.list) {
    const count = fierce && kind !== "villager" ? n + AGGRESSIVE_VOLUNTEER_EXTRA : n;
    for (let i = 0; i < count; i++) {
      const slot = `${kind}${i}`;
      if (i > 0 && hash(`${currentWorldSeed()}|${s.id}|${period}|${slot}`) % 5 === 0) continue;
      if (taken.has(`${clan}|${s.num}|${period}|${slot}`)) continue;
      out.push({ slot, kind, level: kind === "villager" ? 0 : level, cost: TROOPS[kind].cost, wage: TROOPS[kind].wage });
    }
  }
  return out;
}

const hiredOf = (clan: number) => Array.from(hired).filter(([id, h]) => h.clan === clan && followerAnywhere(id));

// Why this town will not give up volunteers to the clan right now ("" = it will).
function townProblem(s: SiteState, clan: number, player: Player): string {
  if (s.provoked) return "Up in arms: they will not send anyone";
  const tier = priceTierOf(clan, s);
  if (tier === "hostile" || tier === "wary") return "They do not trust you enough (reach Neutral)";
  if (!clanInRange(s, clan, player)) return `Send your hero or a soldier to its walls (within ${TRADE_RANGE_TILES} tiles)`;
  return "";
}

// Why this volunteer cannot be taken on ("" = can).
// Q3.2: no party cap; wages and food keep a war band.
function offerProblem(o: TownOffer): string {
  if ((state.stock.gold ?? 0) < o.cost && !state.creative) return `Needs ${o.cost} gold`;
  if (o.kind === "villager") return roomForNewcomer() ? "" : "No free bed: build a house";
  return "";
}

// Q3.3: a promotion needs one of the clan's own finished buildings for the new kind (towns still offer any tier).
const TRAINERS: Partial<Record<TroopKind, { tiles: TileType[]; name: string }>> = {
  spearman: { tiles: [TileType.MilitiaPost, TileType.MilitiaCamp2, TileType.MilitiaCamp3], name: "Militia Camp" },
  pikeman: { tiles: [TileType.MilitiaPost, TileType.MilitiaCamp2, TileType.MilitiaCamp3], name: "Militia Camp" },
  knight: { tiles: [TileType.KnightPost, TileType.CastleLevel2, TileType.CastleLevel3], name: "Knight Post" },
  cavalry: { tiles: [TileType.Stables], name: "Stables" },
  archer: { tiles: [TileType.ArcherPost], name: "Archery Range" },
};
function trainerProblem(to: TroopKind, clan: number): string {
  const t = TRAINERS[to];
  if (!t || tileIndicesOfAny(t.tiles).some((i) => clanIdAtIndex(i) === clan)) return "";
  return `Needs your own ${t.name}`;
}

export function townsSnapshot(player: Player): TownsSnapshot {
  const clan = player.clan ?? 0;
  return withClan(clanById(clan), () => {
    const towns: TownSnapshot[] = [];
    for (const s of sites.values()) {
      if (!standingTown(s) || !s.sighted) continue;
      const reason = townProblem(s, clan, player);
      const market = marketOf(s, clan, reason === "");
      towns.push({
        num: s.num, name: s.name, x: s.keepX, y: s.keepY, tier: priceTierOf(clan, s), relation: Math.round(relationOf(clan, s.id)), reason,
        ...(s.personality ? { personality: s.personality } : {}),
        daysToRefresh: (periodOf(gameDay()) + 1) * VOLUNTEER_REFRESH_DAYS - gameDay(),
        ...(market ? { market } : {}),
        offers: offersOf(s, clan).map((o) => ({ ...o, ...(reason || offerProblem(o) ? { blocked: reason || offerProblem(o) } : {}) })),
      });
    }
    const soldiers: PartySoldier[] = hiredOf(clan).map(([id, h]) => {
      const c = followerAnywhere(id)!.c;
      const level = soldierLevelOf(c);
      return {
        id, name: c.heroName ?? c.person?.name ?? TROOPS[h.kind].label, kind: h.kind, level, wage: TROOPS[h.kind].wage, unpaid: h.unpaid,
        promotions: (PROMOTIONS[h.kind] ?? []).map((p) => {
          const blocked = level < p.level ? `Needs level ${p.level}` : trainerProblem(p.to, clan) || ((state.stock.gold ?? 0) < p.cost && !state.creative ? `Needs ${p.cost} gold` : "");
          return { to: p.to, cost: p.cost, ...(blocked ? { blocked } : {}) };
        }),
      };
    });
    const holdings = TRADE_GOODS.map((good) => {
      const paid = paidFor(clan, good);
      return { good, have: Math.floor(state.stock[good] ?? 0), ...(paid === undefined ? {} : { paid }) };
    });
    const food = foodSnapshot();
    const army = armyUpkeepView(followersInsideForSave().filter((x) => !x.knockedOut), food.days);
    return {
      foodPerDay: food.perDay, foodDays: food.days,
      towns, soldiers, wages: army.wages, army, gold: Math.floor(state.stock.gold ?? 0),
      holdings, caravans: caravansFor(clan), jobs: jobGroupRows(clan),
    };
  });
}

// Where the clan's collector stands at this town: the hero, else one of its units.
function collectorAt(s: SiteState, clan: number, player: Player): { x: number; y: number; hero: boolean } | null {
  const near = (x: number, y: number) => tilesToWalls(s, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)) <= TRADE_RANGE_TILES;
  if (!player.dead && near(player.x, player.y)) return { x: player.x, y: player.y, hero: true };
  for (const u of colonists.values()) if ((u.clan ?? 0) === clan && u.hp > 0 && near(u.x, u.y)) return { x: u.x, y: u.y, hero: false };
  return null;
}

export function handleTownHire(player: Player, num: unknown, slot: unknown) {
  if (player.dead) return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const s = Array.from(sites.values()).find((x) => x.num === num);
    if (!standingTown(s) || !s.sighted) return;
    const offer = offersOf(s, clan).find((o) => o.slot === slot);
    if (!offer) return sendEvent(player, "build", "That volunteer is no longer there");
    const why = townProblem(s, clan, player) || offerProblem(offer);
    if (why) return sendEvent(player, "build", why);
    const at = collectorAt(s, clan, player);
    if (!at) return;
    if (offer.kind === "villager") {
      const tc = roomForNewcomer()!;
      const v = spawnVillager(tc, newPerson("immigrant"));
      broadcastEvent("build", `${v.person!.name} leaves ${s.name} to settle with you`);
    } else {
      // They fall in behind the hero while there is room in the party, else march home to a Town Center.
      const follows = at.hero && !player.interior && followersOf(player).length < FOLLOW_MAX;
      const home = state.townCenters.find((t) => (t.clan ?? 0) === clan);
      const tile = !follows && home ? findAdjacentWalkable(home.x, home.y) : findAdjacentWalkable(Math.floor(at.x / TILE_SIZE), Math.floor(at.y / TILE_SIZE));
      const c = tile && spawnSoldierAt(offer.kind, (tile.x + 0.5) * TILE_SIZE, (tile.y + 0.5) * TILE_SIZE, clan, { level: offer.level, gear: offer.level });
      if (!c) return sendEvent(player, "build", "There is no room for them to fall in: move a few steps");
      c.heroName = newPerson("immigrant").name;
      setSoldierLevel(c, offer.level);
      if (follows) c.follow = player.profileKey;
      hired.set(c.id, { clan, kind: offer.kind, unpaid: 0 });
      broadcastEvent("build", `${c.heroName}, a ${TROOPS[offer.kind].label.toLowerCase()} of ${s.name}, ${follows ? "joins your party" : home ? "sets off for your Town Center" : "joins your soldiers there"}`);
    }
    if (!state.creative) state.stock.gold -= offer.cost;
    taken.add(`${clan}|${s.num}|${periodOf(gameDay())}|${offer.slot}`);
  });
}

export function handleTownDismiss(player: Player, id: unknown) {
  if (player.dead || typeof id !== "string") return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const h = hired.get(id);
    const who = followerAnywhere(id);
    if (!h || h.clan !== clan || !who) return;
    hired.delete(id);
    removeFollower(id);
    recruitGone(id, false);
    broadcastEvent("build", `${who.c.heroName ?? "A soldier"} is paid off and goes home`);
  });
}

export function handleTownPromote(player: Player, id: unknown, to: unknown) {
  if (player.dead || typeof id !== "string") return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const h = hired.get(id);
    const old = colonists.get(id);
    if (!h || h.clan !== clan) return;
    if (!old) return sendEvent(player, "build", "They must be out on their feet to be promoted");
    const p = PROMOTIONS[h.kind]?.find((x) => x.to === to);
    if (!p) return;
    if (soldierLevelOf(old) < p.level) return sendEvent(player, "build", `Needs level ${p.level}`);
    const noTrainer = trainerProblem(p.to, clan);
    if (noTrainer) return sendEvent(player, "build", noTrainer);
    if (!state.creative && (state.stock.gold ?? 0) < p.cost) return sendEvent(player, "build", `Needs ${p.cost} gold`);
    const tile = { x: Math.floor(old.x / TILE_SIZE), y: Math.floor(old.y / TILE_SIZE) };
    const fresh = spawnSoldierAt(p.to as Exclude<TroopKind, "villager">, old.x, old.y, clan, { level: soldierLevelOf(old), gear: old.armourTier ?? 1, stance: old.stance })
      ?? spawnSoldierAt(p.to as Exclude<TroopKind, "villager">, (tile.x + 0.5) * TILE_SIZE, (tile.y + 0.5) * TILE_SIZE, clan, { level: soldierLevelOf(old) });
    if (!fresh) return sendEvent(player, "build", "Move them onto open ground first");
    const keep: Partial<Colonist> = { heroName: old.heroName, follow: old.follow, soldierXp: old.soldierXp, weaponTier: old.weaponTier, armourTier: old.armourTier };
    transplantPerson(old, fresh);
    Object.assign(fresh, keep);
    h.kind = p.to;
    if (!state.creative) state.stock.gold -= p.cost;
    broadcastEvent("build", `${fresh.heroName} is now a ${TROOPS[p.to].label.toLowerCase()}`);
  });
}

// sim.ts at dawn, in the clan's context: wages for the whole army (Q3.4, armyUpkeep.ts soldierWage), mercenaries
// first and longest-serving first, then your own trained soldiers. Fractions of gold add up; the bill is paid in whole
// gold. Unpaid mercenaries go home after a warning day; your own desert after OWN_UNPAID_DAYS_BEFORE_LEAVING.
export function townWagesDawn(clan: number) {
  let short = 0, bill = 0, leaveNext = 0;
  const gold = state.stock.gold ?? 0;
  const pays = (wage: number) => state.creative || Math.ceil(bill + wage - 1e-9) <= gold;
  for (const [id, h] of hired) {
    if (h.clan !== clan) continue;
    const who = followerAnywhere(id);
    if (!who) { hired.delete(id); continue; }
    // Laid up: no wage and no grievance until they are back on their feet.
    if (who.downed) continue;
    const c = who.c;
    const wage = soldierWage(c);
    if (pays(wage)) {
      bill += wage;
      h.unpaid = 0;
    } else if (++h.unpaid >= UNPAID_DAYS_BEFORE_LEAVING) {
      broadcastEvent("build", `${c.heroName ?? "A soldier"} leaves: no wages for ${h.unpaid} days`);
      hired.delete(id);
      removeFollower(id);
      recruitGone(id, false);
    } else if (h.unpaid >= UNPAID_DAYS_BEFORE_LEAVING - 1) leaveNext++;
    else short++;
  }
  let deserted = 0;
  for (const c of armySoldiers(followersInsideForSave().filter((x) => !x.knockedOut))) {
    if (isMercenary(c)) continue;
    const wage = soldierWage(c);
    if (pays(wage)) { bill += wage; delete c.unpaidDays; continue; }
    c.unpaidDays = (c.unpaidDays ?? 0) + 1;
    if (c.unpaidDays < OWN_UNPAID_DAYS_BEFORE_LEAVING) { if (c.unpaidDays === OWN_UNPAID_DAYS_BEFORE_LEAVING - 1) leaveNext++; else short++; continue; }
    deserted++;
    removeFollower(c.id);
    desertColonist(c);
  }
  if (!state.creative) state.stock.gold = gold - Math.ceil(bill - 1e-9);
  if (deserted) broadcastEvent("build", `${deserted} of your soldier${deserted === 1 ? "" : "s"} deserted: no wages for ${OWN_UNPAID_DAYS_BEFORE_LEAVING} days`);
  if (leaveNext) broadcastEvent("build", `Wages run out: ${leaveNext} soldier${leaveNext === 1 ? "" : "s"} leave${leaveNext === 1 ? "s" : ""} at next dawn unless paid`);
  if (short) broadcastEvent("build", `No gold for ${short} soldier${short === 1 ? "" : "s"}' wages: pay soon or they leave`);
  const period = periodOf(gameDay());
  for (const key of taken) if (Number(key.split("|")[2]) < period) taken.delete(key);
}

// Q3.4: buy a pack mule or an army wagon for the army's carry capacity.
export function handleTownLogistics(player: Player, buy: unknown) {
  if (player.dead) return;
  withClan(clanById(player.clan ?? 0), () => {
    const text = buyLogistics(buy);
    if (text) sendEvent(player, "build", text);
  });
}
