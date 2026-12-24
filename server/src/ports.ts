// Q4c.2 port towns: a town with water deep enough for a hull near its walls sells boats and ships, or hires them out with
// their crew for a few days. The Boats tab of the Towns window shows it (townRecruit.ts townsSnapshot).
import { BOATS, BOAT_HIRE_DAYS, BOAT_KINDS, type BoatKind, type BoatOffer, type BoatRow, isBoatWater } from "@colony/shared/boats";
import { TILE_SIZE, TICK_RATE, TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./constants.js";
import { addBoat, floats } from "./boats.js";
import { withClan, clanById } from "./clans.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { clans, sites, state } from "./state.js";
import { nearestPlaceName } from "./wagons.js";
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
    p = all.length < PORT_MIN_TILES ? false : { sea, berths: all.filter((t) => !sea || t.sea).slice(0, 60).map((t) => [t.x, t.y]) };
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

// The acting clan's boats, for the Boats tab.
export function boatRows(): BoatRow[] {
  return (state.progress.boats ?? []).map((b) => ({
    id: b.id, kind: b.kind, x: Math.floor(b.x), y: Math.floor(b.y), near: nearestPlaceName(Math.floor(b.x), Math.floor(b.y)), hp: Math.round(b.hp), maxHp: BOATS[b.kind].hp,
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
        if (left <= 0) {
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
