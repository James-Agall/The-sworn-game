// Q4c.5 boats that carry goods: a trade run to a port town (more goods than any wagon, sold by the wagons' own rules,
// wagons.ts sellCargo) and the water leg of a supply caravan (supplyCaravans.ts). A boat loads and unloads at the clan's yards.
import { BOATS, type BoatKind } from "@colony/shared/boats";
import { TICK_RATE } from "@colony/shared/protocol";
import { BARGE_LANDING_TILES, BARGE_SEARCH_TILES, BOAT_CARGO_GOLD, BOAT_LOAD_TICKS, WAGON_EXPORT_RESERVE } from "./constants.js";
import { noCrew } from "./crews.js";
import { floats, nearYard, type Boat } from "./boats.js";
import { clanById, withClan } from "./clans.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { planSail, shoreNear } from "./sailing.js";
import { clans, sites, state } from "./state.js";
import { standingTown, tierOf } from "./diplomacy.js";
import type { Player, ResourceKey } from "./types.js";
import { planCargo, sellCargo } from "./wagons.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
const at = (b: Boat): [number, number] => [Math.floor(b.x), Math.floor(b.y)];
export const cargoBudget = (kind: BoatKind) => BOATS[kind].hold * BOAT_CARGO_GOLD;
const atHome = (b: Boat) => nearYard(...at(b), 8, state.clan.id);
export const idle = (b: Boat) => !b.pilot && !b.route && !b.ferry && !b.aboard && !b.trade && !b.errand && !b.fight && !b.laidUp;

function unload(b: Boat): string {
  const gains: string[] = [];
  for (const [k, n] of Object.entries(b.cargo ?? {})) if (n) {
    state.stock[k as ResourceKey] = (state.stock[k as ResourceKey] ?? 0) + n;
    gains.push(`${n} ${k}`);
  }
  delete b.cargo;
  return gains.join(", +");
}
// A boat that is lost to the clan (its hire is up): what it carries is brought home.
export const landCargo = (b: Boat) => { if (b.cargo) unload(b); };

// The Boats tab: load at the yard and trade at a port town; null: turn for home.
export function handleBoatTrade(p: Player, id: unknown, to: unknown, havens: (kind: BoatKind) => { name: string; x: number; y: number }[]) {
  withClan(clanById(p.clan ?? 0), () => {
    const b = state.progress.boats?.find((q) => q.id === id), say = (t: string) => sendEvent(p, "build", t);
    if (!b) return;
    if (to === null) { if (b.trade && b.trade.leg !== "back") goHome(b); return; }
    if (b.laidUp) return say(noCrew(b));
    if (!idle(b)) return say("That boat is busy");
    if (!atHome(b)) return say("It must lie by one of your own yards to load");
    const h = havens(b.kind).find((q) => q.name === to), s = [...sites.values()].find((q) => q.name === to);
    if (!h || !s || !standingTown(s)) return say("Choose a port town to trade with");
    const tier = tierOf(state.clan.id, s);
    if (tier !== "friendly" && tier !== "allied" && tier !== "vassal") return say(`${s.name}: needs Friendly relations`);
    const { cargo, value } = planCargo(cargoBudget(b.kind));
    if (value <= 0) return say(`Nothing to sell (${WAGON_EXPORT_RESERVE} of every good is kept)`);
    const way = planSail(b.kind, at(b), [h.x, h.y]);
    if (!way) return say(`There is no water way for a ${label(b)} from here to ${s.name}${BOATS[b.kind].rapids ? "" : " without rapids"}`);
    for (const [g, q] of Object.entries(cargo)) state.stock[g as ResourceKey] -= q ?? 0;
    b.cargo = { ...cargo };
    b.trade = { site: s.id, name: s.name, home: at(b), value, leg: "out" };
    b.route = way.path; b.bound = s.name;
    broadcastEvent("build", `The ${label(b)} sails to trade in ${s.name} with ${value} gold of goods, about ${Math.max(1, Math.round(way.seconds))} seconds away`);
  });
}
function goHome(b: Boat) {
  const way = planSail(b.kind, at(b), b.trade!.home);
  b.trade!.leg = "back";
  if (way) { b.route = way.path; b.bound = "home"; } else delete b.trade;
}
// Once a second (sim.ts).
export function stepBarges() {
  if (state.cycleTick % TICK_RATE) return;
  for (const c of clans) if (c?.progress.boats?.some((b) => b.trade || b.cargo)) withClan(c, () => {
    for (const b of state.progress.boats!) {
      const t = b.trade;
      // A hero at the helm takes it off its trade; what it carries stays aboard until it lies by a yard again.
      if (b.pilot) { delete b.trade; continue; }
      if (b.route || b.fight) continue;
      if (!t) { if (b.cargo && !b.errand && atHome(b)) { const got = unload(b); broadcastEvent("build", `The ${label(b)} is unloaded: +${got}`); } continue; }
      if (t.leg === "back") { const got = unload(b); delete b.trade; broadcastEvent("build", `The ${label(b)} is home from ${t.name}${got ? `: +${got}` : ""}`); continue; }
      if (t.leg === "out") { t.leg = "sell"; t.until = state.cycleTick + BOAT_LOAD_TICKS; continue; }
      if (state.cycleTick < (t.until ?? 0)) continue;
      const cargo = b.cargo ?? {}, sale = sellCargo(state.clan.id, `s:${t.site}`, cargo, t.value, 1);
      if (!sale) broadcastEvent("raid", `${t.name} turned our ${label(b)} away: it comes back with its goods`);
      else {
        for (const [k, n] of Object.entries({ ...sale.bought, gold: sale.gold })) if (n) cargo[k as ResourceKey] = (cargo[k as ResourceKey] ?? 0) + n;
        broadcastEvent("build", `The ${label(b)} sold its goods in ${t.name}: ${sale.gold} gold${Object.entries(sale.bought).map(([k, n]) => ` + ${n} ${k}`).join("")}, heading home`);
      }
      b.cargo = cargo;
      goHome(b);
    }
  });
}

// ---- supply runs ----
export interface WaterRun { boat: Boat; from: { x: number; y: number }; to: { x: number; y: number }; path: [number, number][]; seconds: number }
// The best way by a free barge (or ship) moored near `from` to a landing near `to`; undefined: no such boat, or no water.
export function waterRun(from: { x: number; y: number }, to: { x: number; y: number }): WaterRun | undefined {
  const boats = (state.progress.boats ?? []).filter((b) => (b.kind === "riverBarge" || b.kind === "seaShip") && !b.cargo && idle(b) && Math.hypot(b.x - from.x, b.y - from.y) <= BARGE_SEARCH_TILES);
  if (!boats.length) return undefined;
  // The water nearest the host.
  const tx = Math.floor(to.x), ty = Math.floor(to.y), spots: [number, number][] = [];
  for (let y = ty - BARGE_LANDING_TILES; y <= ty + BARGE_LANDING_TILES; y++) for (let x = tx - BARGE_LANDING_TILES; x <= tx + BARGE_LANDING_TILES; x++) if (floats(x, y)) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - tx, a[1] - ty) - Math.hypot(b[0] - tx, b[1] - ty));
  const goal = spots.find(([x, y]) => shoreNear(x + 0.5, y + 0.5, 6));
  if (!goal) return undefined;
  let best: WaterRun | undefined;
  for (const b of boats.slice(0, 3)) {
    const way = planSail(b.kind, at(b), goal, 200_000);
    if (way && (!best || way.seconds < best.seconds)) best = { boat: b, from: { x: b.x, y: b.y }, to: { x: goal[0] + 0.5, y: goal[1] + 0.5 }, path: way.path, seconds: way.seconds };
  }
  return best;
}
export function sendBoatHome(b: Boat, home: { x: number; y: number }) {
  delete b.errand;
  const way = planSail(b.kind, at(b), [Math.floor(home.x), Math.floor(home.y)]);
  if (way) { b.route = way.path; b.bound = "home"; }
}
