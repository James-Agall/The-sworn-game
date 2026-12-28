// Q4c.7 fights on the water. Pirates (seadogs of the bandits) sail the sea once a clan has boats on it; a ship of theirs that
// comes alongside a boat with soldiers or a hero aboard grapples it. The two hulls then lie side by side and their decks are
// ground (decks.ts): both crews are put on them and fight as on land, with nothing special to it, until one side has
// nobody left standing. The winners take the losers' ship. A boat with no fighters aboard is only robbed.
import { reignOf } from "./reignLog.js";
import { BOATS, type BoatKind } from "@colony/shared/boats";
import { TICK_RATE, TILE_SIZE, TileType, type MobKind } from "@colony/shared/protocol";
import { GAME_DAY_TICKS, PIRATE_CREW, PIRATE_DAY, PIRATE_GRAPPLE_TILES, PIRATE_MAX, PIRATE_PACE, PIRATE_PLUNDER, PIRATE_SEA_TILES, PIRATE_SIGHT_TILES, SEA_FIGHT_SECONDS } from "./constants.js";
import { addBoat, floats, type Boat } from "./boats.js";
import { touchTile } from "./chunks.js";
import { clanById, withClan } from "./clans.js";
import { spawnMobAt } from "./creative.js";
import { decks } from "./decks.js";
import { riseAboard } from "./downed.js";
import { standingTown } from "./diplomacy.js";
import { handleHostTravel } from "./hostTravel.js";
import { broadcastEvent } from "./net.js";
import { journeys, roadPosition, type Journey } from "./onRoad.js";
import { fights, hands, pirates, type Fight, type Pirate } from "./pirates.js";
import { newId } from "./repeatable.js";
import { boatLost, boatsPayloadFor, planSail, sailStep, whiteAt } from "./sailing.js";
import { atSea, freeShips, journeyShips } from "./seaVoyage.js";
import { type Clan, clans, colonists, mobs, players, sites, state } from "./state.js";
import { isRoutedUnit } from "./tactics.js";
import { gameDay } from "./today.js";
import type { Colonist, Player } from "./types.js";
import { isSoldierKind } from "./unitKinds.js";

let spawnedDay = -1;

// The deck of each hull, in tiles along and across (the client draws them as large: boatLooks.ts FIGHT_DECK).
export const DECK: Record<BoatKind, [number, number]> = { rowboat: [2, 1], fishingBoat: [2, 1], riverBarge: [4, 2], seaShip: [5, 2] };
const KINDS: MobKind[] = ["banditClubman", "banditClubman", "banditArcher"];

const fighter = (c: Colonist | undefined): c is Colonist => !!c && c.hp > 0 && (isSoldierKind(c.kind) || c.kind === "hero");
const heroOf = (b: Boat): Player | undefined => (b.pilot ? [...players.values()].find((p) => p.profileKey === b.pilot) : undefined);
const crewOf = (b: Boat) => (b.aboard ?? []).map((id) => colonists.get(id)).filter(fighter);
const strength = (b: Boat) => crewOf(b).length + (heroOf(b)?.dead === false ? 1 : 0);
const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();

export function addPirate(x: number, y: number, crew: number, gold = 40 + crew * 8): Pirate {
  const p: Pirate = { id: newId(), boat: { id: "pirate", kind: "seaShip", x: x + 0.5, y: y + 0.5, hp: BOATS.seaShip.hp }, crew: Array.from({ length: crew }, (_, i) => KINDS[i % KINDS.length]), gold, day: gameDay() };
  pirates.set(p.id, p);
  return p;
}

// ---- alongside ----
// Room near (x, y) for hulls one above the other: the top left tile, or null.
function room(x: number, y: number, long: number, high: number): [number, number] | null {
  let best: [number, number] | null = null, bd = Infinity;
  for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
    const d = Math.hypot(dx, dy), x0 = Math.round(x - long / 2) + dx, y0 = Math.round(y - high / 2) + dy;
    if (d >= bd) continue;
    let ok = true;
    for (let b = 0; ok && b < high; b++) for (let a = 0; ok && a < long; a++) ok = floats(x0 + a, y0 + b) && !decks.has((y0 + b) * state.WORLD_TILES_X + x0 + a) && !whiteAt(x0 + a + 0.5, y0 + b + 0.5);
    if (ok) { best = [x0, y0]; bd = d; }
  }
  return best;
}
// The clan's boats (at most two, one on either side) and the pirates grapple. False: no room here.
export function startBoarding(clan: Clan, boats: Boat[], pirate: Pirate, resume?: Fight["resume"]): boolean {
  const own = boats.slice(0, 2), row = [own[0], pirate.boat, ...own.slice(1)], long = Math.max(...row.map((b) => DECK[b.kind][0])), high = row.reduce((n, b) => n + DECK[b.kind][1], 0);
  const at = room(pirate.boat.x, pirate.boat.y, long, high);
  if (!at) return false;
  const f: Fight = { id: newId(), clan: clan.id, pirate, boats: own, tiles: [], since: state.cycleTick, way: new Map(), ...(resume ? { resume } : {}) };
  const spots = new Map<Boat, { x: number; y: number }[]>();
  let y = at[1];
  for (const b of row) {
    const [l, h] = DECK[b.kind], x0 = at[0] + Math.floor((long - l) / 2), here: { x: number; y: number }[] = [];
    for (let ty = y; ty < y + h; ty++) for (let tx = x0; tx < x0 + l; tx++) {
      const i = ty * state.WORLD_TILES_X + tx;
      f.tiles.push(i); decks.add(i); touchTile(i);
      here.push({ x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE });
    }
    if (b !== pirate.boat) f.way.set(b.id, { route: b.route, bound: b.bound });
    delete b.route; delete b.bound;
    b.x = x0 + l / 2; b.y = y + h / 2; b.dir = 0;
    b.fight = f.id;
    spots.set(b, here);
    y += h;
  }
  const spot = (b: Boat, i: number) => { const s = spots.get(b)!, q = s[(i * 3) % s.length], k = Math.floor(i / s.length); return { x: q.x + (k % 2 ? 7 : -5), y: q.y + (k % 3) * 5 - 5 }; };
  for (const b of own) {
    crewOf(b).forEach((c, i) => {
      const s = spot(b, i);
      Object.assign(c, { ...s, path: [], targetMobId: null, state: "idle", rallyX: s.x, rallyY: s.y, rallyTileX: Math.floor(s.x / TILE_SIZE), rallyTileY: Math.floor(s.y / TILE_SIZE) });
    });
    const p = heroOf(b);
    if (p) { Object.assign(p, spot(b, 0)); p.battleAt = state.cycleTick; }
  }
  pirate.crew.forEach((kind, i) => {
    const s = spot(pirate.boat, i), m = spawnMobAt(kind, Math.floor(s.x / TILE_SIZE), Math.floor(s.y / TILE_SIZE));
    if (m) Object.assign(m, { x: s.x, y: s.y, deck: pirate.id });
  });
  fights.set(f.id, f);
  broadcastEvent("raid", `Pirates! ${pirate.crew.length} of them grapple your ${label(own[0])} and come over the side`);
  return true;
}
// A host met on its voyage goes on with it.
function sailOn(f: Fight) {
  const p = f.resume && [...players.values()].find((q) => q.profileKey === f.resume!.key && !q.dead);
  if (p) handleHostTravel(p, f.resume!.to, f.resume!.attack);
}
function endFight(f: Fight, won: boolean | null) {
  fights.delete(f.id);
  for (const i of f.tiles) { decks.delete(i); touchTile(i); }
  const left = hands(f.pirate);
  for (const m of mobs.values()) if (m.deck === f.pirate.id) mobs.delete(m.id);
  delete f.pirate.boat.fight;
  f.pirate.crew = left.map((m) => m.kind);
  f.pirate.restUntil = state.cycleTick + GAME_DAY_TICKS / 2;
  withClan(clanById(f.clan), () => {
    for (const b of f.boats) {
      delete b.fight;
      const way = f.way.get(b.id), p = heroOf(b);
      // Taken to their camp ashore: no longer aboard.
      if (p?.downed?.kind === "captured") delete b.pilot;
      else if (won !== false && p?.dead && p.downed) { p.x = b.x * TILE_SIZE; p.y = b.y * TILE_SIZE; riseAboard(p); }
      if (won !== false && way?.route) { b.route = way.route; b.bound = way.bound; }
      if (won === false) boatLost(b);
    }
    const mine = label(f.boats[0]), theirs = label(f.pirate.boat);
    if (won === false) return broadcastEvent("raid", `The pirates take your ${mine}${f.boats.length > 1 ? " and the ship beside it" : ""}`);
    if (won === null) { broadcastEvent("raid", "The ships are cut loose: neither side could take the other"); return sailOn(f); }
    pirates.delete(f.pirate.id);
    addBoat(f.pirate.boat.kind, [[Math.floor(f.pirate.boat.x), Math.floor(f.pirate.boat.y)]], { hp: Math.max(1, f.pirate.boat.hp), x: f.pirate.boat.x, y: f.pirate.boat.y, cargo: { gold: f.pirate.gold } });
    reignOf(state.clan.id).prize = true;
    broadcastEvent("raid", `The deck is yours: you take the pirates' ${theirs}, with ${f.pirate.gold} gold in its hold (bring it to a yard of yours)`);
    sailOn(f);
  });
}
function stepFight(f: Fight) {
  const own = f.boats.reduce((n, b) => n + crewOf(b).filter((c) => !isRoutedUnit(c.id)).length + (heroOf(b)?.dead === false ? 1 : 0), 0);
  const foes = hands(f.pirate).filter((m) => m.tactic !== "rout").length;
  if (!foes) return endFight(f, true);
  if (!own) return endFight(f, false);
  if (state.cycleTick - f.since > SEA_FIGHT_SECONDS * TICK_RATE) endFight(f, null);
}

// ---- pirates at sea ----
// A host on its voyage is met by them: hero and soldiers stand on their ships again, and sail on after the fight.
function boardHost(j: Journey, pirate: Pirate): boolean {
  const ships = journeyShips(j), hero = [...players.values()].find((p) => p.profileKey === j.key);
  if (!ships.length || !hero) return false;
  const end = j.path[j.path.length - 1], units = j.units.filter((c) => c.hp > 0);
  if (!room(pirate.boat.x, pirate.boat.y, 5, 6)) return false;
  journeys.delete(j.key);
  freeShips({ ...j });
  hero.onRoad = undefined; hero.dead = false;
  ships[0].pilot = j.key;
  let k = 0;
  for (const c of units) {
    while (k < ships.length - 1 && (ships[k].aboard?.length ?? 0) + (k ? 0 : 1) >= BOATS[ships[k].kind].seats) k++;
    (ships[k].aboard ??= []).push(c.id);
    c.aboard = ships[k].id;
    Object.assign(c, { x: ships[k].x * TILE_SIZE, y: ships[k].y * TILE_SIZE });
    colonists.set(c.id, c);
  }
  return startBoarding(clanById(j.clan), ships, pirate, { key: j.key, to: { x: Math.floor(end.x), y: Math.floor(end.y) }, attack: j.attack });
}
const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
// Within sight of a town nobody robs.
const watched = (q: { x: number; y: number }) => [...sites.values()].some((s) => standingTown(s) && Math.hypot(s.keepX - q.x, s.keepY - q.y) < 30) || state.townCenters.some((t) => d2(t, q) < 30);
// Nothing but water a hull floats on between the two: steer straight at it.
function clearWater(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const n = Math.ceil(d2(a, b) * 2);
  for (let k = 1; k <= n; k++) if (!floats(Math.floor(a.x + ((b.x - a.x) * k) / n), Math.floor(a.y + ((b.y - a.y) * k) / n))) return false;
  return true;
}
interface Prey { x: number; y: number; d: number; clan: Clan; boat?: Boat; journey?: Journey }
function preyOf(p: Pirate): Prey | undefined {
  const out: Prey[] = [], sea = (q: { x: number; y: number }) => state.tiles[Math.floor(q.y) * state.WORLD_TILES_X + Math.floor(q.x)] === TileType.SeaWater;
  const add = (q: Omit<Prey, "d">, n: number) => { const d = d2(q, p.boat); if (d <= PIRATE_SIGHT_TILES && n <= p.crew.length * 2 && sea(q) && (d <= PIRATE_GRAPPLE_TILES || !watched(q))) out.push({ ...q, d }); };
  for (const clan of clans) for (const b of clan?.progress.boats ?? [])
    if (!b.fight && !b.errand && (b.route || b.pilot || b.aboard) && (b.robbedUntil ?? 0) <= state.cycleTick) add({ x: b.x, y: b.y, clan, boat: b }, strength(b));
  for (const j of journeys.values()) if (atSea(j, state.cycleTick)) add({ ...roadPosition(j, state.cycleTick), clan: clanById(j.clan), journey: j }, 1 + j.units.length);
  return out.sort((a, b) => a.d - b.d)[0];
}
function rob(clan: Clan, b: Boat, p: Pirate) {
  b.robbedUntil = state.cycleTick + GAME_DAY_TICKS;
  p.restUntil = state.cycleTick + GAME_DAY_TICKS / 2;
  let took = 0;
  for (const [k, n] of Object.entries(b.cargo ?? {})) { const q = Math.ceil((n ?? 0) * PIRATE_PLUNDER); took += q; if (k === "gold") p.gold += q; if ((n ?? 0) > q) b.cargo![k as "wood"] = (n ?? 0) - q; else delete b.cargo![k as "wood"]; }
  withClan(clan, () => broadcastEvent("raid", took ? `Pirates stop your ${label(b)} and take ${took} of its cargo: nobody aboard could fight` : `Pirates stop your ${label(b)}, find nothing worth taking and let it go`));
}
// Every tick (sim.ts).
export function stepPirates(dt: number) {
  if (state.cycleTick % TICK_RATE === 0) { for (const f of [...fights.values()]) stepFight(f); spawnPirates(); }
  for (const p of [...pirates.values()]) {
    const b = p.boat;
    if (b.fight) continue;
    const next = b.route?.[0];
    if (next) { if (Math.hypot(next[0] - b.x, next[1] - b.y) < 0.4) { b.route!.shift(); if (!b.route!.length) delete b.route; } else sailStep(b, next[0] - b.x, next[1] - b.y, dt * PIRATE_PACE); }
    if (state.cycleTick % (TICK_RATE / 4)) continue;
    // A crew too few to fight on goes home.
    if (p.crew.length < 3) { pirates.delete(p.id); continue; }
    const prey = (p.restUntil ?? 0) <= state.cycleTick ? preyOf(p) : undefined;
    if (prey && prey.d <= PIRATE_GRAPPLE_TILES) {
      if (prey.journey) { if (!boardHost(prey.journey, p)) p.restUntil = state.cycleTick + 20 * TICK_RATE; }
      else if (!strength(prey.boat!)) rob(prey.clan, prey.boat!, p);
      else withClan(prey.clan, () => { if (!startBoarding(prey.clan, [prey.boat!], p)) p.restUntil = state.cycleTick + 20 * TICK_RATE; });
    } else if (prey && clearWater(b, prey)) b.route = [[prey.x, prey.y]];
    else if (prey ? !b.route || state.cycleTick % (2 * TICK_RATE) === 0 : !b.route && state.cycleTick % (8 * TICK_RATE) === 0) {
      const to = prey ? [Math.floor(prey.x), Math.floor(prey.y)] : [Math.floor(b.x + (Math.random() - 0.5) * 160), Math.floor(b.y + (Math.random() - 0.5) * 160)];
      if (floats(to[0], to[1]) && (prey || !watched({ x: to[0], y: to[1] }))) b.route = planSail(b.kind, [Math.floor(b.x), Math.floor(b.y)], [to[0], to[1]], prey ? 8_000 : 40_000)?.path ?? b.route;
    }
  }
}
// A new ship now and then, once somebody has boats to rob.
function spawnPirates() {
  const day = gameDay();
  if (state.creative || day < PIRATE_DAY || day === spawnedDay || !clans.some((c) => c?.progress.boats?.length)) return;
  spawnedDay = day;
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, spots: [number, number][] = [];
  let sea = 0;
  for (let i = 0; i < 400; i++) {
    const x = Math.floor(Math.random() * W), y = Math.floor(Math.random() * H);
    if (state.tiles[y * W + x] !== TileType.SeaWater || !floats(x, y)) continue;
    sea++;
    if (!watched({ x, y }) && ![...players.values()].some((p) => Math.hypot(p.x / TILE_SIZE - x, p.y / TILE_SIZE - y) < 50) && room(x, y, 5, 6)) spots.push([x, y]);
  }
  if (pirates.size >= Math.min(PIRATE_MAX, Math.ceil(((sea / 400) * W * H) / PIRATE_SEA_TILES)) || !spots.length) return;
  addPirate(...spots[0], PIRATE_CREW[0] + Math.floor(Math.random() * Math.min(PIRATE_CREW[1] - PIRATE_CREW[0] + 1, day - PIRATE_DAY + 3)));
}

// For drawing, like sailing.ts boatsPayloadFor; clan -1: pirates.
export function piratesPayloadFor(near: ((x: number, y: number) => boolean) | null): ReturnType<typeof boatsPayloadFor> {
  const out: ReturnType<typeof boatsPayloadFor> = [];
  for (const p of pirates.values()) {
    const b = p.boat, x = Math.round(b.x * TILE_SIZE * 10) / 10, y = Math.round(b.y * TILE_SIZE * 10) / 10;
    if (!near || near(x, y)) out.push([p.id, b.kind, x, y, Math.round((b.dir ?? 0) * 100) / 100, b.hp / BOATS[b.kind].hp, -1, b.fight ? 2 : 1]);
  }
  return out;
}
