// Q4c.2 port towns: a town with water deep enough for a hull near its walls sells boats and ships, or hires them out with
// their crew for a few days. The Boats tab of the Towns window shows it (townRecruit.ts townsSnapshot).
import { BOATS, BOAT_HIRE_DAYS, BOAT_KINDS, BOAT_YARD_TILES, type BoatKind, type BoatOffer, type BoatRow, isBoatWater } from "@colony/shared/boats";
import { TILE_SIZE, TICK_RATE, TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./constants.js";
import { journeys } from "./onRoad.js";
import { landCargo } from "./barges.js";
import { addBoat, berths, floats, freeBerth, nearYard } from "./boats.js";
import { leaveBoat } from "./sailing.js";
import { tileIndicesOfAny } from "./chunks.js";
import { clanById, clanIdAtIndex, withClan } from "./clans.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { clans, sites, state } from "./state.js";
import { standingTown } from "./diplomacy.js";
import { tileAtOrNone } from "./tiles.js";
import type { Player, SiteState } from "./types.js";

// How far from the walls its harbour may lie (towns are built off the water; the coast is worth a longer walk), and the
// deep water it takes (a puddle of a lake is no port).
const PORT_RADIUS_TILES = 32, PORT_SEA_RADIUS_TILES = 64, PORT_MIN_TILES = 20;
export interface Port { sea: boolean; berths: [number, number][] }
const known = new WeakMap<SiteState, Port | false>();
export function portOf(s: SiteState): Port | undefined {
  let p = known.get(s);
  if (p === undefined) {
    const all: { x: number; y: number; d: number; sea: boolean }[] = [];
    for (let y = s.y0 - PORT_SEA_RADIUS_TILES; y <= s.y1 + PORT_SEA_RADIUS_TILES; y++) for (let x = s.x0 - PORT_SEA_RADIUS_TILES; x <= s.x1 + PORT_SEA_RADIUS_TILES; x++)
      if (isBoatWater(tileAtOrNone(x, y))) {
        const d = Math.max(s.x0 - x, 0, x - s.x1, s.y0 - y, y - s.y1), sea = tileAtOrNone(x, y) === TileType.SeaWater;
        if ((sea || d <= PORT_RADIUS_TILES) && floats(x, y)) all.push({ x, y, d, sea });
      }
    all.sort((a, b) => a.d - b.d);
    const sea = all.filter((t) => t.sea).length >= PORT_MIN_TILES;
    // A sea port moors its ships on the sea, not on a pond behind the town.
    p = all.length < PORT_MIN_TILES ? false : { sea, berths: all.filter((t) => !sea || t.sea).slice(0, 200).map((t) => [t.x, t.y]) };
    known.set(s, p);
  }
  return p || undefined;
}
const sells = (p: Port, kind: BoatKind) => p.sea || kind !== "seaShip";

// What a port offers; `reason` is why the clan cannot deal there now ("" = it can).
export function boatOffers(s: SiteState, reason: string): BoatOffer[] | undefined {
  const port = portOf(s);
  if (!port) return undefined;
  const gold = state.creative ? Infinity : state.stock.gold ?? 0;
  const why = (cost: number) => reason || (gold < cost ? `Needs ${cost} gold` : "");
  return BOAT_KINDS.filter((k) => sells(port, k)).map((kind) => {
    const d = BOATS[kind], hire = d.hire * BOAT_HIRE_DAYS, noBuy = why(d.price), noHire = why(hire);
    return { kind, price: d.price, hire, days: BOAT_HIRE_DAYS, ...(noBuy ? { noBuy } : {}), ...(noHire ? { noHire } : {}) };
  });
}

// Q4c.3 where the acting clan can send a boat: its own yards and the ports it knows, each with a free berth.
export function havens(kind: BoatKind = "seaShip"): { name: string; x: number; y: number }[] {
  const out: { name: string; x: number; y: number }[] = [];
  const add = (name: string, spots: [number, number][]) => {
    if (!spots.length) return;
    const at = freeBerth(kind, spots);
    let n = 2, unique = name;
    while (out.some((h) => h.name === unique)) unique = `${name} (${n++})`;
    out.push({ name: unique, x: at[0], y: at[1] });
  };
  for (const i of tileIndicesOfAny([...BOAT_YARD_TILES])) {
    if (clanIdAtIndex(i) !== state.clan.id) continue;
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X), yard = state.tiles[i] as TileType;
    add(yard === TileType.Dock ? "your Dock" : "your Shipyard", berths(x, y, yard, 8));
  }
  for (const s of sites.values()) if (s.sighted && standingTown(s) && portOf(s)) add(s.name, portOf(s)!.berths);
  return out;
}

const whereabouts = (x: number, y: number) => {
  const near = [...sites.values()].filter((s) => s.sighted && standingTown(s)).map((s) => ({ s, d: Math.hypot(s.keepX - x, s.keepY - y) })).sort((a, b) => a.d - b.d)[0];
  return nearYard(Math.floor(x), Math.floor(y), 8, state.clan.id) ? "at your yard" : near && near.d < 120 ? `near ${near.s.name}` : `at ${Math.floor(x)}, ${Math.floor(y)}`;
};
// The acting clan's boats, for the Boats tab.
export function boatRows(): BoatRow[] {
  return (state.progress.boats ?? []).map((b) => ({
    id: b.id, kind: b.kind, x: Math.floor(b.x), y: Math.floor(b.y), near: whereabouts(b.x, b.y), hp: Math.round(b.hp), maxHp: BOATS[b.kind].hp,
    ...(b.laidUp ? { laidUp: true as const, blocked: "It has no crew: take one on first" } : {}),
    state: b.laidUp ? "Laid up, no crew" : b.fight ? (b.fight.startsWith("beast") ? "Held by a sea serpent" : "Fighting off pirates") : b.pilot ? "A hero has the helm" : b.ferry ? `Ferry to ${b.ferry.name}` : b.trade ? { out: `Trading: bound for ${b.trade.name}`, sell: `Trading in ${b.trade.name}`, back: `Trading: home from ${b.trade.name}` }[b.trade.leg] : b.errand ? (journeys.has(b.errand) ? "Sailing with the host" : "Carrying supplies to the host") : b.route ? `Bound for ${b.bound}` : "Moored", ...(b.pilot ? { blocked: "Someone has the helm" } : {}), ...(b.ferry ? { ferry: true as const } : {}), ...(b.trade ? { trade: b.trade.leg } : {}), ...(b.errand ? { blocked: "It is with the host" } : {}), ...(b.cargo ? { cargo: Object.entries(b.cargo).map(([k, n]) => `${n} ${k}`).join(", ") } : {}),
    ...(b.hired ? { hired: { from: b.hired.from, days: Math.max(0, Math.round(10 * (b.hired.until - state.cycleTick) / GAME_DAY_TICKS) / 10) } } : {}),
  }));
}

export function handleTownBoat(player: Player, num: unknown, kind: unknown, hire: unknown, problem: (s: SiteState, clan: number, p: Player) => string) {
  if (player.dead) return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const s = [...sites.values()].find((x) => x.num === num);
    if (!standingTown(s) || !s.sighted) return;
    const offer = boatOffers(s, problem(s, clan, player))?.find((o) => o.kind === kind);
    if (!offer) return sendEvent(player, "build", "They have no such boat here");
    const why = hire === true ? offer.noHire : offer.noBuy, cost = hire === true ? offer.hire : offer.price;
    if (why) return sendEvent(player, "build", why);
    addBoat(offer.kind, portOf(s)!.berths, hire === true ? { hired: { from: s.name, until: state.cycleTick + offer.days * GAME_DAY_TICKS } } : {});
    if (!state.creative) state.stock.gold -= cost;
    const what = BOATS[offer.kind].label.toLowerCase();
    broadcastEvent("build", hire === true ? `A ${what} and its crew are hired from ${s.name} for ${offer.days} days: it lies in the harbour` : `A ${what} is bought in ${s.name}: it lies in the harbour`);
  });
}

// Once a second (sim.ts): a hired boat whose time is up goes back.
export function stepBoats() {
  if (state.cycleTick % TICK_RATE) return;
  for (const c of clans) {
    if (!c?.progress.boats?.some((b) => b.hired)) continue;
    withClan(c, () => {
      const day = GAME_DAY_TICKS;
      for (const b of [...state.progress.boats!]) {
        if (!b.hired) continue;
        const left = b.hired.until - state.cycleTick, what = BOATS[b.kind].label.toLowerCase();
        if (left <= 0 && !b.errand && !b.fight) {
          // Its crew puts the hero ashore first.
          leaveBoat(b, true);
          landCargo(b);
          state.progress.boats = state.progress.boats!.filter((x) => x !== b);
          if (!state.progress.boats.length) delete state.progress.boats;
          broadcastEvent("build", `The hired ${what} goes back to ${b.hired.from}: its time is up`);
        } else if (left <= day / 2 && !b.hired.warned) {
          b.hired.warned = true;
          broadcastEvent("build", `The hired ${what} from ${b.hired.from} goes back in half a day`);
        }
      }
    });
  }
}
