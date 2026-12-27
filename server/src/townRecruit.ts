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
  TROOPS, UNPAID_DAYS_BEFORE_LEAVING, VOLUNTEERS, VOLUNTEER_REFRESH_DAYS,
  type ArmyMember, type ArmyPlace, type ArmyStrip, type ArmySnapshot, type MarketPrice, type PartySoldier, type TownOffer, type TownSnapshot,
  type TownsSnapshot, type TroopKind,
} from "@colony/shared/towns";
import { PARTY_ROLES } from "@colony/shared/partyLife";
import { colonists, heroProfiles, moraleRegimentOfUnit, playerMorale, sites, state } from "./state.js";
import { playerMoraleBase } from "./tactics.js";
import { clanById, clanIdAtIndex, townCentersOfClan, withClan } from "./clans.js";
import { garrisonRows } from "./garrison.js";
import { tileIndicesOfAny } from "./chunks.js";
import { broadcastEvent } from "./net.js";
import { clanInRange, discountOf, heldFor, priceTierOf, sellCeiling, standingTown, tilesToWalls, unitPrice } from "./diplomacy.js";
import { relationOf } from "./sites.js";
import { HERO_KEY_PREFIX, OWN_UNPAID_DAYS_BEFORE_LEAVING, TRADE_BASE_PRICE, TRADE_RANGE_TILES } from "./constants.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { spawnSoldierAt } from "./creative.js";
import { roomForNewcomer } from "./people.js";
import { desertColonist, foodSnapshot, newPerson, releaseToVillage, settlementOf, spawnVillager, transplantPerson } from "./colonists.js";
import { unitOnRoad } from "./onRoad.js";
import { FOLLOW_MAX, joinHeroArmy, stopFollowing, followerAnywhere, followerInside, followersInsideForSave, followersOf, knockedOutFollowers, removeFollower } from "./followers.js";
import { armySoldiers, armyUpkeepView, buyLogistics, logisticsOf, setPackFill, shortageMorale, isAway, isMercenary, soldierUpkeep, soldierWage, type SoldierUpkeep, upkeepRule } from "./armyUpkeep.js";
import { roleOf } from "./companionRoles.js";
import { lootCarryCap, spoilsOf } from "./spoils.js";
import { stockAddPiece } from "./heroes.js";
import { haltUnit, isCommandable, leaveOrderGroup } from "./orders.js";
import { setSoldierLevel, soldierLevelOf } from "./soldierLevels.js";
import { currentWorldSeed } from "./worldbase.js";
import { AGGRESSIVE_VOLUNTEER_EXTRA, AGGRESSIVE_VOLUNTEER_LEVEL_BONUS, VOLUNTEER_LEVEL_MAX, isAggressive } from "./townPersonality.js";
import { gameDay } from "./today.js";
import { sendEvent } from "./construction.js";
import type { Colonist, Player, SiteState } from "./types.js";
import { TROOP_LINES, promotionsFor, troopName, type TroopLineId } from "@colony/shared/troopLines";
import { joinLine, lineOfTown } from "./townLines.js";
import { modOffers } from "@colony/shared/mods";
import { talksFor } from "./treaties.js";
import { boatOffers, boatRows, havens } from "./ports.js";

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
  const tier = priceTierOf(clan, s), table = VOLUNTEERS[tier];
  if (!table) return [];
  // Q4.9: villagers as everywhere, soldiers of the town's own line.
  const line = lineOfTown(s);
  const list: [TroopKind, number][] = [...table.list.filter(([k]) => k === "villager"), ...(TROOP_LINES[line].offers[tier] ?? [])];
  const period = periodOf(gameDay());
  const out: TownOffer[] = [];
  // Q3.8: an aggressive town has one more of each soldier kind, a level higher.
  const fierce = isAggressive(s);
  const level = fierce ? Math.min(VOLUNTEER_LEVEL_MAX, table.level + AGGRESSIVE_VOLUNTEER_LEVEL_BONUS) : table.level;
  for (const [kind, n] of list) {
    const count = fierce && kind !== "villager" ? n + AGGRESSIVE_VOLUNTEER_EXTRA : n;
    for (let i = 0; i < count; i++) {
      const slot = `${kind}${i}`;
      if (i > 0 && hash(`${currentWorldSeed()}|${s.id}|${period}|${slot}`) % 5 === 0) continue;
      if (taken.has(`${clan}|${s.num}|${period}|${slot}`)) continue;
      out.push({ slot, kind, name: troopName(kind, line), level: kind === "villager" ? 0 : level, cost: TROOPS[kind].cost, wage: TROOPS[kind].wage * upkeepRule() });
    }
  }
  // Q7.12: a mod's soldiers come beside the town's own, as many as the mod says.
  for (const { line: own, troop } of modOffers(line, tier)) for (let i = 0; i < troop.count; i++) {
    const slot = `${own}:${i}`;
    if (!taken.has(`${clan}|${s.num}|${period}|${slot}`)) out.push({ slot, kind: troop.kind, name: troop.name, line: own, level, cost: troop.cost, wage: TROOPS[troop.kind].wage * upkeepRule() });
  }
  return out;
}

const hiredOf = (clan: number) => Array.from(hired).filter(([id, h]) => h.clan === clan && followerAnywhere(id));

// Why this town will not give up volunteers to the clan right now ("" = it will).
export function townProblem(s: SiteState, clan: number, player: Player): string {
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

// A mercenary's promotions (PROMOTIONS: level, own trainer building, gold).
function promotionsOf(kind: TroopKind, level: number, clan: number, line?: TroopLineId): PartySoldier["promotions"] {
  return promotionsFor(kind, line).map((p) => {
    const blocked = level < p.level ? `Needs level ${p.level}` : trainerProblem(p.to, clan) || ((state.stock.gold ?? 0) < p.cost && !state.creative ? `Needs ${p.cost} gold` : "");
    return { to: p.to, name: troopName(p.to, line), cost: p.cost, ...(blocked ? { blocked } : {}) };
  });
}

// Soldiers in rooms with a hero draw wages; knocked-out ones are laid up (no wage, no food).
const armyExtra = () => followersInsideForSave().filter((x) => !x.knockedOut);
// A town the clan holds that `c` stands at (its garrison), else undefined.
function garrisonOf(c: Colonist, clan: number): SiteState | undefined {
  const tx = Math.floor(c.x / TILE_SIZE), ty = Math.floor(c.y / TILE_SIZE);
  for (const s of sites.values()) if (s.captured && (s.owner?.clan ?? -1) === clan && tilesToWalls(s, tx, ty) <= 2) return s;
  return undefined;
}

// Q4.1 the party screen: everyone in the army in one place. Built in the active clan's context from the same
// per-soldier upkeep the Towns window adds up (armyUpkeep.ts soldierUpkeep), so `army` is that window's figure exactly.
export function armyRoster(player: Player): { snap: ArmySnapshot; food: ReturnType<typeof foodSnapshot> } {
  const clan = state.clan.id;
  const food = foodSnapshot();
  const extra = armyExtra();
  const list = soldierUpkeep(extra);
  const garrisons = garrisonRows();
  const army = armyUpkeepView(extra, food.days, list);
  const placeOf = (c: Colonist, away: boolean, down: boolean): { place: ArmyPlace; where: string } => {
    if (down) return { place: "down", where: "Knocked out: laid up" };
    if (unitOnRoad(c.id)) return { place: "road", where: "On the road with your host" };
    if (followerInside(c.id)) return { place: "indoors", where: "Indoors with the hero" };
    if (c.follow) return { place: "follow", where: c.follow === player.profileKey ? "Follows you" : `Follows ${heroProfiles.get(c.follow)?.heroName ?? "another hero"}` };
    if (c.marchWith) return { place: "march", where: c.marchWith === player.profileKey ? "Marches with your army" : `Marches with ${heroProfiles.get(c.marchWith)?.heroName ?? "another hero"}` };
    const duty = c.garrison && townCentersOfClan(clan).find((t) => t.id === c.garrison);
    if (duty) return { place: "garrison", where: `Garrison: ${garrisons.find((r) => r.id === duty.id)!.name}` };
    const g = garrisonOf(c, clan);
    if (g) return { place: "garrison", where: `Garrison: ${g.name}` };
    if (!away) return { place: "home", where: `At home: ${settlementOf(c)?.name ?? "your town"}` };
    return { place: "away", where: "Away from home" };
  };
  const member = (c: Colonist, u: Partial<SoldierUpkeep>, down: boolean): ArmyMember => {
    const hero = c.kind === "hero";
    const kind = (hired.get(c.id)?.kind ?? c.kind) as TroopKind | "hero";
    const level = hero ? heroProfiles.get(HERO_KEY_PREFIX + c.id)?.level ?? 1 : soldierLevelOf(c);
    const mercenary = !hero && hired.has(c.id);
    const role = hero ? roleOf(c.id) : undefined;
    const noDismiss = hero ? "A Keep hero is not paid off" : mercenary ? "" : down ? "Knocked out: revive them first"
      : c.callUp ? "A levy: it stands down at its Town Center" : unitOnRoad(c.id) ? "Halt your host first" : !colonists.has(c.id) ? "Bring them out into the open first" : "";
    const noMarch = marchProblem(c);
    return {
      id: c.id, name: c.heroName ?? c.person?.name ?? (hero ? "Hero" : TROOPS[kind as TroopKind]?.label ?? c.kind), kind, level, mercenary,
      ...placeOf(c, u.away ?? (colonists.has(c.id) && isAway(c)), down),
      hp: Math.max(0, Math.ceil(c.hp)), maxHp: c.maxHp,
      food: Math.round((u.food ?? 0) * 10) / 10, wage: Math.round((u.wage ?? 0) * 10) / 10,
      unpaid: hired.get(c.id)?.unpaid ?? c.unpaidDays ?? 0, unfed: c.unfedDays ?? 0,
      armour: c.armourTier ?? 0, armourCond: c.armourTier ? Math.round(c.armourCond ?? 100) : 0,
      weapon: c.weaponTier ?? 0, weaponCond: c.weaponTier ? Math.round(c.weaponCond ?? 100) : 0,
      ...(role ? { role: PARTY_ROLES.find((r) => r.id === role)!.label } : {}),
      promotions: mercenary ? promotionsOf(kind as TroopKind, level, clan, c.line) : [],
      ...(c.line && !hero ? { troop: troopName(kind as TroopKind, c.line) } : {}),
      ...(noDismiss ? { noDismiss } : {}),
      ...(noMarch ? { noMarch } : {}),
    };
  };
  const members = list.map((u) => member(u.c, u, false));
  const ours = (c: Colonist) => (c.clan ?? 0) === clan;
  for (const c of knockedOutFollowers()) if (ours(c) && (c.kind === "hero" || armySoldiers([c]).includes(c))) members.push(member(c, {}, true));
  for (const c of [...colonists.values(), ...extra]) if (c.kind === "hero" && ours(c)) members.push(member(c, {}, false));
  const sp = spoilsOf();
  // Q4.13 the strategy screen's army strip: the party screen's own numbers, small enough to send once a second.
  // Q4.12: morale is the soldiers' average regiment morale (tactics.ts; one in no regiment stands at the clan's base
  // morale, set by its happiness); wounded is under half health or knocked out; ammo and medicine in days.
  const base = playerMoraleBase();
  let moraleSum = 0;
  for (const u of list) moraleSum += playerMorale.get(moraleRegimentOfUnit.get(u.c.id) ?? "")?.morale ?? Math.max(0, base - shortageMorale([u.c]));
  const strip: ArmyStrip = {
    foodDays: army.foodDays, packDays: army.packDays, goldDays: army.goldDays, soldiers: army.soldiers, morale: Math.round(list.length > 0 ? moraleSum / list.length : base),
    wounded: members.filter((m) => m.place === "down" || m.hp < m.maxHp * 0.5).length, down: members.filter((m) => m.place === "down").length, ammo: army.supplies.find((s) => s.id === "ammo")!.days,
    medicine: army.supplies.find((s) => s.id === "medicine")!.days, load: army.load, capacity: army.capacity, pace: army.pace,
  };
  return {
    food,
    snap: {
      garrisons, army, strip, members, followers: followersOf(player).length, followMax: FOLLOW_MAX,
      marching: members.filter((m) => m.place === "march").length, gold: Math.floor(state.stock.gold ?? 0),
      spoils: { carried: sp.carry.length, cap: lootCarryCap(), kits: sp.kits ?? 0 },
    },
  };
}
// Q4.2: why `c` cannot march with the army now ("" = it can).
function marchProblem(c: Colonist): string {
  if (!colonists.has(c.id)) return c.knockedOut ? "Knocked out: revive them first" : "Indoors with the hero";
  if (c.callUp || c.levyOf) return "A levy: it serves its Town Center";
  if (c.adventureOwner || !isCommandable(c)) return "Takes no army orders";
  return "";
}
// `armyMarch { id, on }` (the party screen): on, the unit marches with this hero's army (a follower leaves the party
// for it); off, it stays where it stands (a follower leaves the party too).
export function handleArmyMarch(player: Player, id: unknown, on: unknown) {
  if (player.dead || typeof id !== "string") return;
  withClan(clanById(player.clan ?? 0), () => {
    const c = colonists.get(id);
    if (!c || (c.clan ?? 0) !== (player.clan ?? 0) || (c.kind !== "hero" && !armySoldiers([c]).includes(c))) return;
    const why = marchProblem(c);
    if (why) return sendEvent(player, "build", why);
    const name = c.heroName ?? c.person?.name ?? "A soldier";
    if (c.follow) stopFollowing(c);
    leaveOrderGroup(c.id);
    if (on === true) {
      c.marchWith = player.profileKey;
      sendEvent(player, "build", `${name} marches with your army`);
    } else {
      delete c.marchWith;
      haltUnit(c);
      sendEvent(player, "build", `${name} stays here`);
    }
  });
}
export function armySnapshot(player: Player): ArmySnapshot {
  return withClan(clanById(player.clan ?? 0), () => armyRoster(player).snap);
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
        num: s.num, name: s.name, x: s.keepX, y: s.keepY, line: lineOfTown(s), talks: talksFor(s, clan, player), tier: priceTierOf(clan, s), relation: Math.round(relationOf(clan, s.id)), reason,
        ...(s.personality ? { personality: s.personality } : {}),
        daysToRefresh: (periodOf(gameDay()) + 1) * VOLUNTEER_REFRESH_DAYS - gameDay(),
        ...(market ? { market } : {}),
        ...(boatOffers(s, reason) ? { boats: boatOffers(s, reason) } : {}),
        offers: offersOf(s, clan).map((o) => ({ ...o, ...(reason || offerProblem(o) ? { blocked: reason || offerProblem(o) } : {}) })),
      });
    }
    // Q4.1: the hired soldiers and the army's upkeep come from the party screen's roster.
    const { snap, food } = armyRoster(player);
    const byId = new Map(snap.members.map((m) => [m.id, m]));
    const soldiers: PartySoldier[] = hiredOf(clan).map(([id, h]) => {
      const m = byId.get(id);
      const c = followerAnywhere(id)!.c;
      const level = m?.level ?? soldierLevelOf(c);
      return {
        id, name: m?.name ?? c.heroName ?? TROOPS[h.kind].label, kind: h.kind, troop: troopName(h.kind, c.line), level, wage: TROOPS[h.kind].wage * upkeepRule(), unpaid: h.unpaid,
        promotions: m?.promotions ?? promotionsOf(h.kind, level, clan, c.line),
      };
    });
    const holdings = TRADE_GOODS.map((good) => {
      const paid = paidFor(clan, good);
      return { good, have: Math.floor(state.stock[good] ?? 0), ...(paid === undefined ? {} : { paid }) };
    });
    const army = snap.army;
    return {
      foodPerDay: food.perDay, foodDays: food.days,
      towns, soldiers, wages: army.wages, army, gold: Math.floor(state.stock.gold ?? 0),
      holdings, caravans: caravansFor(clan), jobs: jobGroupRows(clan), boats: boatRows(), havens: havens().map((h) => h.name),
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
      // They fall in behind the hero while there is room in the party, else (Q4.2) march with its army; hired by
      // another of your units, they march home to a Town Center.
      const home = state.townCenters.find((t) => (t.clan ?? 0) === clan);
      const tile = !at.hero && home ? findAdjacentWalkable(home.x, home.y) : findAdjacentWalkable(Math.floor(at.x / TILE_SIZE), Math.floor(at.y / TILE_SIZE));
      const c = tile && spawnSoldierAt(offer.kind, (tile.x + 0.5) * TILE_SIZE, (tile.y + 0.5) * TILE_SIZE, clan, { level: offer.level, gear: offer.level });
      if (!c) return sendEvent(player, "build", "There is no room for them to fall in: move a few steps");
      c.heroName = newPerson("immigrant").name;
      setSoldierLevel(c, offer.level);
      joinLine(c, offer.line ?? lineOfTown(s));
      const joined = at.hero ? joinHeroArmy(c, player) : undefined;
      hired.set(c.id, { clan, kind: offer.kind, unpaid: 0 });
      broadcastEvent("build", `${c.heroName}, a ${offer.name.toLowerCase()} of ${s.name}, ${joined === "follow" ? "joins your party" : joined ? "joins your army's march" : home ? "sets off for your Town Center" : "joins your soldiers there"}`);
    }
    if (!state.creative) state.stock.gold -= offer.cost;
    taken.add(`${clan}|${s.num}|${periodOf(gameDay())}|${offer.slot}`);
  });
}

// Dismiss from the Towns window or the party screen (Q4.1). A mercenary is paid off and goes home; one of your own
// trained soldiers stands down and goes back to the village as a villager, the gear back in the armoury (as worn as
// it was). Either way the wage stops.
export function handleTownDismiss(player: Player, id: unknown) {
  if (player.dead || typeof id !== "string") return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const h = hired.get(id);
    const who = followerAnywhere(id);
    if (!who || (who.c.clan ?? 0) !== clan) return;
    if (h) {
      if (h.clan !== clan) return;
      hired.delete(id);
      removeFollower(id);
      recruitGone(id, false);
      broadcastEvent("build", `${who.c.heroName ?? "A soldier"} is paid off and goes home`);
      return;
    }
    const c = colonists.get(id);
    const why = !armySoldiers().some((x) => x.id === id) ? (who.downed ? "Knocked out: revive them first" : "Bring them out into the open first")
      : c?.callUp ? "A levy: it stands down at its Town Center" : "";
    if (why || !c) return sendEvent(player, "build", why || "They cannot be dismissed now");
    leaveOrderGroup(id);
    delete c.marchWith;
    for (const slot of ["armour", "weapon"] as const) {
      const tier = slot === "armour" ? c.armourTier : c.weaponTier;
      if (tier) stockAddPiece(slot, tier, slot === "armour" ? c.armourCond : c.weaponCond);
    }
    delete c.armourTier;
    delete c.weaponTier;
    const name = c.person?.name ?? c.heroName ?? "A soldier";
    releaseToVillage(c);
    broadcastEvent("build", `${name} stands down and goes back to the village`);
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
    const p = promotionsFor(h.kind, old.line).find((x) => x.to === to);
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
    joinLine(fresh, old.line);
    h.kind = p.to;
    if (!state.creative) state.stock.gold -= p.cost;
    broadcastEvent("build", `${fresh.heroName} is now a ${troopName(p.to, old.line).toLowerCase()}`);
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
export function handleTownLogistics(player: Player, buy: unknown, fill?: unknown, caravans?: unknown) {
  if (player.dead && !player.onRoad) return;
  withClan(clanById(player.clan ?? 0), () => {
    // Q4b.5: how full the army is packed.
    if (fill !== undefined) return void setPackFill(fill);
    // Q4b.7: hold the supply caravans back, or let them go.
    if (typeof caravans === "boolean") { logisticsOf().noCaravans = caravans ? undefined : true; return; }
    const text = buyLogistics(buy);
    if (text) sendEvent(player, "build", text);
  });
}
