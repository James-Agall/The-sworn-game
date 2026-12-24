// Q4b.7 Supply caravans: a host away from home is resupplied from the clan's towns over the roads of the world map
// (hostTravel.ts planRoute), numbers only, like the host itself. One leaves the nearest town each dawn with what the
// pack lacks (armyUpkeep.ts packCaravan), follows the host if it has moved on, and may be raided: the chance adds up
// over the road, faster near hostile places (the trade wagons' own hazards, wagons.ts).
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { COLONIST_SPEED, CARAVAN_CAMP_TILES, CARAVAN_RISK_PER_HAZARD, CARAVAN_RISK_PER_TILE, CARAVAN_TAKEN, ROAD_SLOW, WAGON_HAZARD_CAMP, WAGON_HAZARD_SITE } from "./constants.js";
import type { Colonist } from "./types.js";
import { type CaravanGoods, type RoadPoint, type SupplyCaravan, repace, roadPosition, roadUnits, supplyCaravans } from "./onRoad.js";
import { armySoldiers, hostOf, isAway, logisticsOf, packCaravan, unpackCaravan } from "./armyUpkeep.js";
import { hashId, worldRng } from "./abstract.js";
import { type Clan, sites, state } from "./state.js";
import { clanById, forEachClan, withClan } from "./clans.js";
import { tierOf } from "./diplomacy.js";
import { hazardsNow, nearestPlaceName } from "./wagons.js";
import { planRoute } from "./hostTravel.js";
import { warbandTile, warbands } from "./warbands.js";
import { gameDay, roadsNow } from "./today.js";
import { newId } from "./repeatable.js";
import { broadcastEvent } from "./net.js";

const FOLLOW_TILES = 12;
// Q4b.11: carts are slower than people in mud and snow.
const cartSlow = () => ROAD_SLOW[roadsNow()].caravan;
type Hazard = ReturnType<typeof hazardsNow>[number];

// What threatens this clan's caravans: the wagons' hazards, hostile towns, and bands on the march.
export function caravanHazards(clan: number): Hazard[] {
  const out = hazardsNow();
  for (const s of sites.values()) if (s.faction === "human" && !s.cleared && !s.captured && tierOf(clan, s) === "hostile") out.push({ x: s.keepX, y: s.keepY, r: WAGON_HAZARD_SITE.radius, w: WAGON_HAZARD_SITE.weight });
  for (const b of warbands.values()) if (!b.fromSite) { const at = warbandTile(b); out.push({ x: at.x, y: at.y, r: WAGON_HAZARD_CAMP.radius, w: WAGON_HAZARD_CAMP.weight }); }
  return out;
}
// The chance of a raid somewhere on the way, and, for a roll `u`, the tick of the way at which it comes.
export function raidOn(path: RoadPoint[], hz: Hazard[], u: number): { risk: number; at?: number } {
  let safe = 1, at: number | undefined;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], tiles = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.round(tiles / 4));
    for (let k = 1; k <= steps; k++) {
      const f = k / steps, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      const near = hz.reduce((n, h) => n + ((x - h.x) ** 2 + (y - h.y) ** 2 <= h.r * h.r ? h.w : 0), 0);
      safe *= 1 - Math.min(0.5, (tiles / steps) * (CARAVAN_RISK_PER_TILE + near * CARAVAN_RISK_PER_HAZARD));
      if (at === undefined && 1 - safe >= u) at = Math.round(a.t + (b.t - a.t) * f);
    }
  }
  return { risk: 1 - safe, ...(at === undefined ? {} : { at }) };
}
const list = (g: CaravanGoods) => [[g.food, "food"], [g.ammo, "ammunition"], [g.kits, "repair kits"], [g.medicine, "medicine"]].filter(([n]) => (n as number) >= 1).map(([n, k]) => `${Math.floor(n as number)} ${k}`).join(", ");

function setPath(v: SupplyCaravan, path: RoadPoint[]) {
  const roll = raidOn(path, caravanHazards(v.clan), worldRng(hashId(v.id), state.cycleTick)());
  Object.assign(v, { path, slow: cartSlow(), start: state.cycleTick, risk: roll.risk, raidAt: roll.at === undefined ? undefined : state.cycleTick + roll.at });
}
const tile = (c: Colonist) => ({ x: c.x / TILE_SIZE, y: c.y / TILE_SIZE });
// Where the active clan's host is (its first soldier away), if it is away.
const hostAt = () => hostOf(armySoldiers(roadUnits())).find((c) => isAway(c));

// Sends one from the town nearest the host. Undefined: nothing to send, or no way.
export function sendCaravan(clan: Clan): SupplyCaravan | undefined {
  const lead = hostAt();
  if (!lead) return undefined;
  const to = tile(lead), from = state.townCenters.filter((t) => (t.clan ?? 0) === clan.id).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y))[0];
  const path = from && planRoute(from, to, COLONIST_SPEED / cartSlow());
  if (!path) return undefined;
  const goods = packCaravan(hostOf(armySoldiers(roadUnits())), [...supplyCaravans.values()].filter((v) => v.clan === clan.id).map((v) => v.goods));
  if (goods.food + goods.ammo + goods.kits + goods.medicine < 1) return undefined;
  const v: SupplyCaravan = { id: newId(), clan: clan.id, from: from.name ?? "home", goods, start: state.cycleTick, path, risk: 0 };
  setPath(v, path);
  supplyCaravans.set(v.id, v);
  broadcastEvent("build", `A supply caravan leaves ${v.from} for the host: ${list(goods)}. ${v.risk < 0.1 ? "The road is quiet" : v.risk < 0.3 ? "The road is risky" : "The road is dangerous"}`);
  return v;
}
function raided(v: SupplyCaravan) {
  supplyCaravans.delete(v.id);
  const at = roadPosition(v, state.cycleTick);
  // Raiders carry a part off to their camp, to be won back there; the rest is spoilt.
  const camp = [...sites.values()].filter((s) => !s.cleared && !s.captured && (s.faction !== "human" || tierOf(v.clan, s) === "hostile")).map((s) => ({ s, d: Math.hypot(s.keepX - at.x, s.keepY - at.y) }))
    .filter((c) => c.d <= CARAVAN_CAMP_TILES).sort((a, b) => a.d - b.d)[0]?.s;
  const taken = camp ? Math.floor(v.goods.food * CARAVAN_TAKEN) : 0;
  if (camp && taken) camp.stock.grain = (camp.stock.grain ?? 0) + taken;
  broadcastEvent("raid", `Raiders fell on the supply caravan from ${v.from} ${nearestPlaceName(at.x, at.y)}: ${list(v.goods)} lost${taken ? `, ${taken} food of it carried off to ${camp!.sighted ? camp!.name : "a camp near by"}` : ""}`);
}

// Once a second (sim.ts).
export function stepSupplyCaravans() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  forEachClan((clan) => {
    const l = logisticsOf(clan);
    // The day the host is first away counts as sent: it left home packed.
    if (l.sentDay === gameDay()) return;
    if (l.sentDay !== undefined && !l.noCaravans && hostAt()) sendCaravan(clan);
    l.sentDay = gameDay();
  });
  for (const v of [...supplyCaravans.values()]) withClan(clanById(v.clan), () => {
    const moved = repace(v, cartSlow(), state.cycleTick);
    if (v.raidAt !== undefined) v.raidAt = moved(v.raidAt);
    if (v.raidAt !== undefined && state.cycleTick >= v.raidAt) return raided(v);
    if (state.cycleTick < v.start + v.path[v.path.length - 1].t) return;
    const lead = hostAt(), end = v.path[v.path.length - 1];
    // The host has moved on: after it.
    if (lead && Math.hypot(tile(lead).x - end.x, tile(lead).y - end.y) > FOLLOW_TILES) {
      const path = planRoute(end, tile(lead), COLONIST_SPEED / cartSlow());
      if (path) return setPath(v, path);
    }
    supplyCaravans.delete(v.id);
    unpackCaravan(v.goods);
    broadcastEvent("build", `The supply caravan from ${v.from} reaches the host: ${list(v.goods)}`);
  });
}
