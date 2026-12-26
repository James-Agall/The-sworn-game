// Q4c.8 the crews of the clan's own boats: so many hands to a kind (BOATS crew), who eat and draw wages each dawn at the rates of
// your own militia (armyUpkeep.ts), after the soldiers. Unpaid or unfed for as long as a soldier would bear it, they go
// ashore, and the boat lies idle until a crew is taken on again. A crew can be paid off to lay a boat up at no cost. A hired
// boat's crew is in its hire. A fishing boat lying at a yard of yours brings in fish (fishing.ts).
import { boatLands } from "./fishing.js";
import { BOATS, type BoatFleetRow } from "@colony/shared/boats";
import { fleet, troopRation, troopWage, upkeepRule } from "./armyUpkeep.js";
import type { Boat } from "./boats.js";
import { nearYard } from "./boats.js";
import { clanById, withClan } from "./clans.js";
import { quartermasterFoodMult } from "./companionRoles.js";
import { FISH_CATCH_RATIONS, FOOD_PER_COLONIST_PER_DAY, OWN_UNPAID_DAYS_BEFORE_LEAVING, UNFED_DAYS_BEFORE_LEAVING } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { sendEvent } from "./construction.js";
import { state } from "./state.js";
import type { Player } from "./types.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
const paid = (b: Boat) => !b.hired && !b.laidUp;
const crewWage = (b: Boat) => (paid(b) ? BOATS[b.kind].crew * troopWage("militia", false) * upkeepRule() : 0);
const crewFood = (b: Boat) => (paid(b) ? BOATS[b.kind].crew * troopRation("militia") * upkeepRule() * quartermasterFoodMult() : 0);
const sum = (f: (b: Boat) => number) => (state.progress.boats ?? []).reduce((n, b) => n + f(b), 0);
export const fleetWages = () => sum(crewWage);
export const fleetFood = () => sum(crewFood);
export const fishes = (b: Boat) => b.kind === "fishingBoat" && !b.laidUp && !b.pilot && !b.route && !b.ferry && !b.trade && !b.errand && !b.fight && nearYard(Math.floor(b.x), Math.floor(b.y), 8, state.clan.id);
export const fishCatch = () => Math.round(FISH_CATCH_RATIONS * FOOD_PER_COLONIST_PER_DAY);

const round1 = (v: number) => Math.round(v * 10) / 10;
export const fleetRows = (): BoatFleetRow[] => (state.progress.boats ?? []).map((b) => ({
  id: b.id, kind: b.kind, crew: b.laidUp ? 0 : BOATS[b.kind].crew, food: round1(crewFood(b)), wages: round1(crewWage(b)),
  ...(b.hired ? { hired: true as const } : {}), ...(b.unpaid ? { unpaid: b.unpaid } : {}), ...(b.unfed ? { unfed: b.unfed } : {}), ...(fishes(b) ? { fish: fishCatch() } : {}),
}));
Object.assign(fleet, { wages: fleetWages, food: fleetFood, rows: fleetRows });
// Why it cannot sail for want of hands, or "".
export const noCrew = (b: Boat) => (b.laidUp ? `The ${label(b)} has no crew: take one on first` : "");

// At dawn, after the soldiers' wages and the meal.
export function crewsDawn() {
  const boats = state.progress.boats;
  if (!boats) return;
  for (const b of boats) if (fishes(b)) boatLands(Math.floor(b.x), Math.floor(b.y), fishCatch()); // Q7.4: the fish of that water
  let gold = 0, food = 0;
  const store = () => Math.max(0, state.stock.grain) + Math.max(0, state.stock.fruit) + Math.max(0, state.stock.meat);
  for (const b of boats) {
    if (!paid(b)) continue;
    const wage = crewWage(b), eat = crewFood(b);
    if (state.creative || Math.ceil(gold + wage - 1e-9) <= (state.stock.gold ?? 0)) { gold += wage; delete b.unpaid; } else b.unpaid = (b.unpaid ?? 0) + 1;
    if (Math.ceil(food + eat - 1e-9) <= store()) { food += eat; delete b.unfed; } else b.unfed = (b.unfed ?? 0) + 1;
    // They leave a boat that lies still, not one out on the water.
    const hungry = (b.unfed ?? 0) >= UNFED_DAYS_BEFORE_LEAVING;
    if ((hungry || (b.unpaid ?? 0) >= OWN_UNPAID_DAYS_BEFORE_LEAVING) && !b.route && !b.pilot && !b.errand && !b.fight && !b.aboard) {
      layUp(b);
      broadcastEvent("build", `The crew of your ${label(b)} goes ashore: ${hungry ? "no food" : "no wages"} for days. It lies idle until you take on another`);
    } else if (b.unfed || b.unpaid) broadcastEvent("build", `The crew of your ${label(b)} has had no ${b.unfed ? "food" : "wages"} today: they will not stay long`);
  }
  if (!state.creative) state.stock.gold -= Math.ceil(gold - 1e-9);
  let left = Math.ceil(food - 1e-9);
  for (const k of ["fruit", "grain", "meat"] as const) { const n = Math.min(left, Math.max(0, Math.floor(state.stock[k]))); state.stock[k] -= n; left -= n; }
}
function layUp(b: Boat) {
  b.laidUp = true;
  delete b.unpaid; delete b.unfed; delete b.ferry; delete b.trade;
}
// The party screen and the Boats tab: pay a crew off, or take one on.
export function handleBoatCrew(p: Player, id: unknown, on: unknown) {
  withClan(clanById(p.clan ?? 0), () => {
    const b = state.progress.boats?.find((q) => q.id === id), say = (t: string) => sendEvent(p, "build", t);
    if (!b || b.hired || !!b.laidUp !== (on === true)) return;
    if (on === true) { delete b.laidUp; return say(`${BOATS[b.kind].crew} ${BOATS[b.kind].crew === 1 ? "hand comes" : "hands come"} aboard the ${label(b)}`); }
    if (b.route || b.pilot || b.errand || b.fight || b.ferry || b.trade || b.aboard) return say("It is under way: moor it first");
    layUp(b);
    say(`The ${label(b)} is laid up: no crew, no cost`);
  });
}
