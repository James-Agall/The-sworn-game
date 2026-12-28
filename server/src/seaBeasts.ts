// Beasts of the sea. Sharks circle the small boats and bite at the planks; whoever is aboard may strike back. The sea serpent
// follows a bigger boat as a shadow, and unless it reaches land in time rises beside it and holds it fast: then the deck is ground
// as in a boarding fight (seaFight.ts), the crew fights the serpent, and it strikes at them and at the hull until it is killed,
// has had enough, or the ship goes down. A beast is a mob only while it can be struck. None is saved.
import { BOATS } from "@colony/shared/boats";
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { BEAST_ROLL_TICKS, SERPENT, SHARK } from "./constants.js";
import { floats, type Boat } from "./boats.js";
import { clanById, withClan } from "./clans.js";
import { damageColonist, damageMob, damagePlayer } from "./combat.js";
import { spawnMobAt } from "./creative.js";
import { broadcastEvent } from "./net.js";
import { journeys, roadPosition } from "./onRoad.js";
import { beasts, type Beast } from "./pirates.js";
import { newId } from "./repeatable.js";
import { castOff, clearDeck, crewOf, DECK, hostAboard, layDeck, manDeck, room, sailOn, strength } from "./seaFight.js";
import { leaveBoat } from "./sailing.js";
import { goesDown, heroOf } from "./boatLoss.js";
import { openSea, stormAtSea } from "./seaPerils.js";
import { atSea, journeyShips } from "./seaVoyage.js";
import { clans, mobs, players, state } from "./state.js";
import { isRoutedUnit } from "./tactics.js";
import { gameDay } from "./today.js";
import type { Mob } from "./types.js";

// Until when a clan's boat is left alone by sharks, and everybody by the serpent.
const rest = new Map<string, number>();
let serpentRest = 0;
export function clearBeasts() {
  for (const m of [...mobs.values()]) if (m.kind === "shark" || m.kind === "seaSerpent") mobs.delete(m.id);
  beasts.clear(); rest.clear(); serpentRest = 0;
}
const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
const boatOf = (q: Beast): Boat | undefined => clans[q.clan]?.progress.boats?.find((b) => b.id === q.boat);
const say = (q: Beast, text: string) => withClan(clanById(q.clan), () => broadcastEvent("raid", text));

export function addBeast(kind: Beast["kind"], clan: number, after: { boat?: string; journey?: string }, x: number, y: number): Beast {
  const q: Beast = { id: `beast-${newId()}`, kind, x, y, dir: 0, hp: 0, phase: "follow", since: state.cycleTick, clan, ...after, turn: Math.random() * Math.PI * 2, next: state.cycleTick + SHARK.every };
  beasts.set(q.id, q);
  return q;
}
// It can be struck now: a mob, where it is.
function surface(q: Beast): Mob | undefined {
  const m = spawnMobAt(q.kind, Math.floor(q.x), Math.floor(q.y));
  if (!m) return undefined;
  if (q.hp > 0) m.hp = Math.min(m.maxHp, q.hp);
  Object.assign(m, { x: q.x * TILE_SIZE, y: q.y * TILE_SIZE, deck: q.id, gear: null });
  q.mob = m.id;
  return m;
}
function dive(q: Beast) {
  const m = q.mob && mobs.get(q.mob);
  if (m) { q.hp = m.hp; mobs.delete(m.id); }
  delete q.mob; delete q.struck;
}
const leave = (q: Beast, phase: "leave" | "dead" = "leave") => { dive(q); q.phase = phase; q.since = state.cycleTick; };

// Towards (x, y) through the water; it does not come up on the shore.
function swim(q: Beast, x: number, y: number, speed: number, dt: number): number {
  const dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy), s = Math.min(d, speed * dt);
  if (d < 0.01) return d;
  const nx = q.x + (dx / d) * s, ny = q.y + (dy / d) * s;
  q.dir = Math.atan2(dy, dx);
  if (floats(Math.floor(nx), Math.floor(ny))) { q.x = nx; q.y = ny; }
  return d;
}

// ---- sharks ----
function stepShark(q: Beast, dt: number) {
  const b = boatOf(q), now = state.cycleTick;
  let m = q.mob ? mobs.get(q.mob) : undefined;
  if (q.mob && !m) {
    leave(q, "dead");
    return withClan(clanById(q.clan), () => { state.stock.meat += SHARK.meat; broadcastEvent("raid", `The shark is dead: ${SHARK.meat} meat hauled aboard`); });
  }
  if (!b || b.fight || now - q.since > SHARK.stay || !openSea(b.x, b.y, 2) || (m && m.hp < m.maxHp * 0.35)) return leave(q);
  // Round and round the boat, and now and then straight at it.
  const lunge = now >= q.next, d0 = Math.hypot(q.x - b.x, q.y - b.y);
  if (lunge) {
    if (q.struck === undefined && swim(q, b.x, b.y, SHARK.speed * 1.35, dt) < 1.05) {
      q.struck = now;
      b.hp -= SHARK.bite;
      const hero = heroOf(b);
      if (hero && b.kind === "rowboat" && Math.random() < 0.4) damagePlayer(hero, SHARK.biteHero);
      if (b.hp <= 0) { withClan(clanById(q.clan), () => goesDown(b, "is bitten to pieces by sharks and sinks")); return leave(q); }
    } else if (q.struck !== undefined && now - q.struck > TICK_RATE * 0.6) { delete q.struck; q.next = now + SHARK.every * (0.7 + Math.random() * 0.6); }
  } else {
    if (d0 < 3) q.turn += dt * 1.5;
    swim(q, b.x + Math.cos(q.turn) * 1.8, b.y + Math.sin(q.turn) * 1.8, SHARK.speed, dt);
  }
  if (!m && d0 < 6) m = surface(q);
  if (!m) return;
  m.x = q.x * TILE_SIZE; m.y = q.y * TILE_SIZE;
  // The soldiers aboard do what they can from their seats.
  if (now % TICK_RATE === 0) for (const c of crewOf(b)) {
    const far = c.kind === "archer" ? 6 : 1.9;
    if (d0 <= far && mobs.has(m.id)) damageMob(m, c.kind === "archer" ? 5 : 4, `c:${c.id}`);
  }
}

// ---- the serpent ----
function preyAt(q: Beast): { x: number; y: number } | null {
  if (q.journey) { const j = journeys.get(q.journey); return j && atSea(j, state.cycleTick) ? roadPosition(j, state.cycleTick) : null; }
  const b = boatOf(q);
  return b && !b.fight ? b : null;
}
function stepFollowing(q: Beast, dt: number) {
  const p = preyAt(q), age = state.cycleTick - q.since;
  if (!p || age > SERPENT.giveUp || !openSea(p.x, p.y, SERPENT.offshore - 4)) { if (p) say(q, "The long shadow sinks away into the deep"); return leave(q); }
  q.turn += dt * 0.55;
  const r = Math.max(0.5, 6 * (1 - age / SERPENT.stalk)), d = Math.hypot(p.x - q.x, p.y - q.y);
  swim(q, p.x + Math.cos(q.turn) * r, p.y + Math.sin(q.turn) * r, SERPENT.speed, dt);
  if (d > 28) { say(q, "You have outrun the long shadow"); return leave(q); }
  if (age >= SERPENT.stalk && d < 3) rise(q);
}
function rise(q: Beast) {
  const p = preyAt(q)!, j = q.journey ? journeys.get(q.journey) : undefined;
  if (j) {
    if (!room(p.x, p.y, 5, 4, journeyShips(j))) return leave(q);
    const met = hostAboard(j);
    if (!met) return leave(q);
    q.resume = met.resume; q.fleet = met.ships.map((s) => s.id); q.boat = q.fleet[0];
  }
  const b = boatOf(q)!, [long, high] = DECK[b.kind], at = room(b.x, b.y, long, high + 2, [b]);
  if (!at) return leave(q);
  q.way = { route: b.route, bound: b.bound };
  q.tiles = layDeck(b, at[0], at[1] + 2, q.id);
  manDeck(b, q.tiles);
  Object.assign(q, { x: b.x, y: at[1] + 1.85, dir: 0, phase: "hold", since: state.cycleTick, next: state.cycleTick + 2 * TICK_RATE });
  surface(q);
  say(q, strength(b) ? `A sea serpent rises and throws its coils round your ${label(b)}! Fight it off` : `A sea serpent throws its coils round your ${label(b)}, and nobody aboard can fight it`);
}
function letGo(q: Beast, b: Boat | undefined, phase: "leave" | "dead", held = true) {
  clearDeck(q.tiles ?? []);
  delete q.tiles;
  if (b) withClan(clanById(q.clan), () => castOff(b, q.way, held));
  leave(q, phase);
}
function stepHolding(q: Beast) {
  const b = boatOf(q), now = state.cycleTick, m = q.mob ? mobs.get(q.mob) : undefined;
  if (!b) return letGo(q, undefined, "leave");
  if (!m) {
    letGo(q, b, "dead");
    withClan(clanById(q.clan), () => {
      state.stock.meat += SERPENT.meat; state.stock.gold += SERPENT.gold;
      broadcastEvent("raid", `The sea serpent is dead! ${SERPENT.meat} meat, and ${SERPENT.gold} gold of ships it had swallowed`);
    });
    return sailOn(q);
  }
  m.x = q.x * TILE_SIZE; m.y = q.y * TILE_SIZE;
  const crew = crewOf(b).filter((c) => !isRoutedUnit(c.id)), hero = heroOf(b), armed = crew.length > 0 || !!hero;
  if (now - q.since > (armed ? SERPENT.stay : SERPENT.stayUnarmed)) { say(q, `The serpent has had enough: it lets go of your ${label(b)} and dives`); letGo(q, b, "leave"); return sailOn(q); }
  if (armed && !crew.length && hero!.dead) return sinkIt(q, b, "is crushed in the serpent's coils");
  // It draws back and picks a place on the deck; the blow falls a moment later on whoever still stands there.
  if (now >= q.next) {
    const on = [...crew, ...(hero && !hero.dead ? [hero] : [])], t = on[Math.floor(Math.random() * on.length)];
    q.struck = now; q.landed = false; q.next = now + SERPENT.every;
    q.at = t ? { x: t.x, y: t.y } : { x: b.x * TILE_SIZE, y: b.y * TILE_SIZE };
    q.dir = Math.max(-1, Math.min(1, (q.at.x / TILE_SIZE - q.x) / 2.5));
  }
  if (q.struck !== undefined && !q.landed && now - q.struck >= SERPENT.windup) {
    q.landed = true;
    const hit = (c: { x: number; y: number }) => Math.hypot(c.x - q.at!.x, c.y - q.at!.y) <= SERPENT.reachPx;
    withClan(clanById(q.clan), () => { for (const c of crew.filter(hit).slice(0, 2)) damageColonist(c, m.damage); });
    if (hero && !hero.dead && hit(hero)) damagePlayer(hero, m.damage);
    b.hp -= BOATS[b.kind].hp * SERPENT.hull;
    if (b.hp <= 0) return sinkIt(q, b, "breaks up in the serpent's coils and sinks");
  }
  if (q.struck !== undefined && now - q.struck > SERPENT.windup * 2) delete q.struck;
}
function sinkIt(q: Beast, b: Boat, how: string) {
  letGo(q, b, "leave", false);
  withClan(clanById(q.clan), () => goesDown(b, how));
  // The other ships of a host put everyone ashore too.
  withClan(clanById(q.clan), () => { for (const s of state.progress.boats ?? []) if (q.fleet?.includes(s.id)) leaveBoat(s, true); });
}

// ---- each tick (sim.ts) ----
const LEAVE_TICKS = 2.5 * TICK_RATE;
export function stepSeaBeasts(dt: number) {
  for (const q of [...beasts.values()]) {
    if (q.phase === "leave" || q.phase === "dead") { if (state.cycleTick - q.since > LEAVE_TICKS || state.cycleTick < q.since) beasts.delete(q.id); }
    else if (q.kind === "shark") stepShark(q, dt);
    else if (q.phase === "hold") stepHolding(q);
    else stepFollowing(q, dt);
  }
  if (state.cycleTick % BEAST_ROLL_TICKS === 0 && !state.creative) meet();
}
function meet(rng: () => number = Math.random) {
  const day = gameDay(), now = state.cycleTick, storm = stormAtSea();
  const place = (x: number, y: number, r: number): [number, number] | null => { for (let i = 0; i < 12; i++) { const a = rng() * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (floats(Math.floor(px), Math.floor(py))) return [px, py]; } return null; };
  const serpent = (clan: number, after: { boat?: string; journey?: string }, at: { x: number; y: number }, what: string) => {
    if (day < SERPENT.day || (serpentRest > now && serpentRest <= now + SERPENT.rest) || rng() >= (storm ? SERPENT.chanceStorm : SERPENT.chance) || !openSea(at.x, at.y, SERPENT.offshore)) return;
    const from = place(at.x, at.y, 10);
    if (!from) return;
    serpentRest = now + SERPENT.rest;
    say(addBeast("seaSerpent", clan, after, ...from), `A long dark shadow glides after your ${what}. Make for the land, or stand to arms`);
  };
  for (const clan of clans) for (const b of clan?.progress.boats ?? []) {
    if (b.fight || b.errand || !(b.pilot || b.aboard || b.route)) continue;
    if (b.kind !== "rowboat") serpent(clan.id, { boat: b.id }, b, label(b));
    const key = `${clan.id}:${b.id}`, until = rest.get(key) ?? 0;
    if (b.kind !== "rowboat" && b.kind !== "fishingBoat") continue;
    if (day < SHARK.day || (until > now && until <= now + SHARK.rest) || rng() >= SHARK.chance || !openSea(b.x, b.y, SHARK.offshore)) continue;
    rest.set(key, now + SHARK.rest);
    const n = b.kind === "rowboat" ? 1 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 3);
    let came = 0;
    for (let i = 0; i < n; i++) { const from = place(b.x, b.y, 9 + i); if (from) { addBeast("shark", clan.id, { boat: b.id }, ...from); came++; } }
    if (came) withClan(clan, () => broadcastEvent("raid", came === 1 ? `A fin cuts the water: a shark circles your ${label(b)}` : `Fins cut the water: ${came} sharks circle your ${label(b)}`));
  }
  for (const j of journeys.values()) if (atSea(j, now)) serpent(j.clan, { journey: j.key }, roadPosition(j, now), "ships");
}

// For drawing (protocol.ts `beasts`).
export function beastsPayloadFor(near: ((x: number, y: number) => boolean) | null): [string, Beast["kind"], number, number, number, 0 | 1 | 2 | 3][] {
  const out: ReturnType<typeof beastsPayloadFor> = [];
  for (const q of beasts.values()) {
    const x = Math.round(q.x * TILE_SIZE), y = Math.round(q.y * TILE_SIZE);
    if (!near || near(x, y)) out.push([q.id, q.kind, x, y, Math.round(q.dir * 100) / 100, q.phase === "leave" || q.phase === "dead" ? 3 : q.struck !== undefined ? 1 : q.phase === "hold" ? 2 : 0]);
  }
  return out;
}
