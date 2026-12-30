// clearing.ts: the "clear" order (James, 2026-12-30). Troops sent at a bandit camp, a cave, a ruin or an overrun mine of
// your own march there, fight whoever stands outside, then break the camp's fire or go in and fight what is inside (six
// at a time, out of sight), search the place and walk home with it all: goods, gear, prisoners on a rope and the
// villagers they freed. Nothing is in your stores until they are back. The order itself runs as an order group (orders.ts,
// kind "clear"); what they carry is saved with the clan (ClanProgress.clearings), so a loaded game goes on where it was.
// Troops given another order midway keep what they carry and hand it over whenever they next come home. If all of them
// fall, the goods are lost, the prisoners slip away and the freed villagers find their own way home.
import { PLAYER_SPEED, TICK_RATE, TILE_SIZE, type ArmyOrder, type BoundView, type EquipSlot } from "@colony/shared/protocol";
import { MARCH } from "@colony/shared/prison";
import { MINE_ASSAULT_MAX_SOLDIERS } from "@colony/shared/mines";
import { ENCOUNTER_LABEL, encounterAnchor, encounterKind } from "@colony/shared/encounters";
import { LOOT_CARRY_PER_SOLDIER } from "./constants.js";
import { clans, colonists, gravestones, hearths, mobs, orderGroups, orderGroupOfUnit, players, state, type Clan } from "./state.js";
import type { Colonist, HearthState, OrderGroup, Player, TileCoord } from "./types.js";
import { clanById, clanIdAt, clanTownCenters, withClan } from "./clans.js";
import { centroidOf, clearHooks, finishArmyOrder, formGroupAt, groupMembers, haltUnit, startGroupOrder, updateAttackMove } from "./orders.js";
import { campStructureHearth, fallHooks, hearthApproachTile, sendAgainstHearth, standingHearthAt } from "./hearths.js";
import { isWalledCampPiece } from "./overgrownLandmarks.js";
import { assaultRound, ensureEnteredEncounter, isMineInfested, mineRecAt } from "./mines.js";
import { troopLoot } from "./adventureLoot.js";
import { freedHooks, settleCaptives } from "./people.js";
import { gatherForTroops } from "./spoils.js";
import type { Clearing, Stage } from "./clearingSave.js";
import { spoilsOfClan } from "./spoilsData.js";
import { stockAddPiece } from "./heroes.js";
import { handOver, trailBehind, stepTo } from "./captives.js";
import { canBePrisoner, prisonersFrom } from "./prisoners.js";
import { heldBy, holdNew, type Held } from "./prisonStore.js";
import { findAdjacentWalkable, findPath } from "./pathfinding.js";
import { shuffled } from "./worldgen.js";
import { inBounds, tileIndex, tileOfPixel, tileToPixelCenter } from "./tiles.js";
import { broadcastEvent } from "./net.js";

type XY = { x: number; y: number };
const BEFORE_CAMP_TILES = 8, AT_DOOR_TILES = 4, HOME_TILES = 9, QUIET_S = 3, SEARCH_MAX_S = 40, FIGHT_MAX_S = 240, SEARCH_TILES = 14, OUT_BELOW = 1 / 3, ROUND_S = 2;
const far = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listOf = (clan: Clan) => (clan.progress.clearings ??= []);
// Running: which order (and group) a clearing goes with, and when its stage began.
const runs = new Map<Clearing, { g: OrderGroup; order: ArmyOrder; since: number; quiet: number }>();
const byOrder = new WeakMap<ArmyOrder, Clearing>();

// ---- what can be cleared ----
interface Place { tx: number; ty: number; name: string; hearth?: HearthState; door?: boolean }
export function clearPlaceAt(tx: number, ty: number, clan: number): Place | null {
  if (!inBounds(tx, ty)) return null;
  const h = standingHearthAt(tx, ty) ?? campStructureHearth(tx, ty);
  if (h?.siteKind === "encampment") return { tx: h.x, ty: h.y, name: "bandit camp", hearth: h };
  let at: TileCoord = { x: tx, y: ty };
  if (isWalledCampPiece(tx, ty)) at = { x: Math.floor(tx / 32) * 32 + 16, y: Math.floor(ty / 32) * 32 + 26 };
  const tile = state.tiles[tileIndex(at.x, at.y)], kind = encounterKind(tile);
  if (kind) {
    const a = encounterAnchor(at.x, at.y, tile), r = mineRecAt(a.x, a.y);
    return r && !isMineInfested(a.x, a.y) ? null : { tx: a.x, ty: a.y, name: ENCOUNTER_LABEL[kind].toLowerCase(), door: true };
  }
  if (isMineInfested(tx, ty) && clanIdAt(tx, ty) === clan) return { tx, ty, name: "mine", door: true };
  return null;
}

// ---- what they carry ----
// Runs `fn` with whatever it pays into the clan's stores (goods, items, gear, freed captives) going to the troops instead.
function carrying(clan: Clan, c: Clearing, at: XY, fn: () => void) {
  withClan(clan, () => {
    const stock = state.stock as Record<string, number>, before = { ...stock }, items = structuredClone(clan.progress.items) as Record<string, number[]>;
    const worn = { armour: [...state.equipment.armour], weapon: [...state.equipment.weapon] }, pack = new Set(spoilsOfClan(clan).carry);
    const take = freedHooks.take;
    freedHooks.take = (n) => { for (let i = 0; i < n; i++) c.freed.push({ x: at.x, y: at.y }); };
    try { fn(); } finally { freedHooks.take = take; }
    for (const k of Object.keys(stock)) {
      const more = stock[k] - (before[k] ?? 0);
      if (more > 0) { c.goods[k] = (c.goods[k] ?? 0) + more; stock[k] -= more; }
    }
    for (const [id, grades] of Object.entries(clan.progress.items as Record<string, number[]>)) grades.forEach((n, q) => {
      const more = n - (items[id]?.[q] ?? 0);
      if (more > 0) { (c.items[id] ??= grades.map(() => 0))[q] += more; grades[q] -= more; }
    });
    for (const slot of ["armour", "weapon"] as EquipSlot[]) state.equipment[slot].forEach((n, t) => {
      const more = n - (worn[slot][t] ?? 0);
      if (more > 0) { state.equipment[slot][t] -= more; for (let i = 0; i < more; i++) c.gear.push({ slot, tier: t + 1, condition: 100 }); }
    });
    const sp = spoilsOfClan(clan);
    for (const p of sp.carry.filter((p) => !pack.has(p))) { sp.carry.splice(sp.carry.indexOf(p), 1); const { id: _, body: __, ...g } = p; c.gear.push(g); }
  });
}
const boundWith = (clan: Clan, c: Clearing) => heldBy(clan).filter((h) => h.at === "troop" && c.units.includes(h.by ?? ""));
const loaded = (clan: Clan, c: Clearing) => c.gear.length > 0 || c.freed.length > 0 || [...Object.values(c.goods), ...Object.values(c.items).flat()].some((n) => n > 0) || boundWith(clan, c).length > 0;

function carriedText(clan: Clan, c: Clearing): string {
  const out: string[] = [];
  for (const [k, n] of Object.entries(c.goods)) if (n > 0) out.push(`${Math.round(n)} ${k}`);
  const things = Object.values(c.items).flat().reduce((a, b) => a + b, 0), bound = boundWith(clan, c).length;
  if (things) out.push(plural(things, "other find"));
  if (c.gear.length) out.push(plural(c.gear.length, "piece") + " of gear");
  if (bound) out.push(plural(bound, "prisoner"));
  if (c.freed.length) out.push(plural(c.freed.length, "rescued villager"));
  return out.length > 1 ? `${out.slice(0, -1).join(", ")} and ${out.at(-1)}` : out[0] ?? "nothing";
}
function deliver(clan: Clan, c: Clearing) {
  const text = carriedText(clan, c), any = loaded(clan, c);
  withClan(clan, () => {
    const stock = state.stock as Record<string, number>, items = clan.progress.items as Record<string, number[]>, sp = spoilsOfClan(clan);
    for (const [k, n] of Object.entries(c.goods)) stock[k] = (stock[k] ?? 0) + n;
    for (const [id, grades] of Object.entries(c.items)) { const own = (items[id] ??= grades.map(() => 0)); grades.forEach((n, q) => (own[q] = (own[q] ?? 0) + n)); }
    // (A rare piece is the hero's: it waits in the party pack.)
    for (const g of c.gear) if (g.rare) sp.carry.push({ ...g, id: `s${sp.next++}`, from: g.from ?? `the ${c.name}` }); else stockAddPiece(g.slot, g.tier, g.condition);
    if (any) broadcastEvent("milestone", `Your troops are home from the ${c.name} with ${text}`);
    const bound = boundWith(clan, c);
    if (bound.length) handOver(clan, bound);
  });
  settle(clan, c);
  drop(clan, c);
}
function settle(clan: Clan, c: Clearing) {
  if (!c.freed.length) return;
  const n = c.freed.length;
  c.freed = [];
  settleCaptives({ siteId: `cleared:${c.tx},${c.ty}`, siteKind: "encampment", x: c.tx, y: c.ty, hp: 0, maxHp: 1, destroyed: true, faction: "bandit", garrison: 0 } as HearthState, clan.id, n);
}
function drop(clan: Clan, c: Clearing) {
  const l = listOf(clan), i = l.indexOf(c);
  if (i >= 0) l.splice(i, 1);
  runs.delete(c);
}

// ---- the order ----
const clanOfUnits = (members: Colonist[]) => clanById(members[0].clan ?? 0);
const tell = (clan: Clan, text: string, kind: "build" | "death" | "milestone" = "build") => withClan(clan, () => broadcastEvent(kind, text));
const leaderOf = (clan: Clan): Player | undefined => [...players.values()].find((p) => (p.clan ?? 0) === clan.id);
const townNear = (at: XY) => clanTownCenters().map((t) => ({ t, d: far(at, tileToPixelCenter(t)) })).sort((a, b) => a.d - b.d)[0];

function march(g: OrderGroup, members: Colonist[], order: ArmyOrder, to: XY) {
  order.x = to.x; order.y = to.y;
  delete order.facing;
  formGroupAt(g, members, to.x, to.y, undefined, undefined);
}
// Begins (or, after a halt for a fight on the way, takes up again) the stage the clearing is in.
function begin(c: Clearing, g: OrderGroup, order: ArmyOrder, members: Colonist[]) {
  const clan = clanOfUnits(members), at = centroidOf(members), run = runs.get(c)!;
  order.stage = c.stage;
  if (c.stage === "go") {
    const place = clearPlaceAt(c.tx, c.ty, clan.id), door = place && (place.hearth ? hearthApproachTile(place.hearth, at.x, at.y) : findAdjacentWalkable(c.tx, c.ty));
    // (Beaten by others meanwhile: they still go and see what lies there when near.)
    if (!door) return leave(c, g, members, `The ${c.name} is already cleared`);
    if (!findPath(tileOfPixel(members[0].x, members[0].y), door)) return leave(c, g, members, `Your troops find no way to the ${c.name}`);
    march(g, members, order, tileToPixelCenter(door));
  } else if (c.stage === "fight") {
    const h = clearPlaceAt(c.tx, c.ty, clan.id)?.hearth;
    if (h) for (const m of members) sendAgainstHearth(m, { id: h.siteId, x: h.x, y: h.y });
  } else if (c.stage === "inside" || c.stage === "search") {
    for (const m of members) haltUnit(m);
  } else {
    const home = withClan(clan, () => townNear(at));
    if (!home) { deliver(clan, c); return finishArmyOrder(g, members); }
    const t = tileToPixelCenter(home.t), d = Math.hypot(at.x - t.x, at.y - t.y) || 1;
    const spot = findAdjacentWalkable(Math.floor((t.x + ((at.x - t.x) / d) * 5 * TILE_SIZE) / TILE_SIZE), Math.floor((t.y + ((at.y - t.y) / d) * 5 * TILE_SIZE) / TILE_SIZE)) ?? { x: home.t.x, y: home.t.y + 3 };
    march(g, members, order, tileToPixelCenter(spot));
  }
  run.since = state.cycleTick;
}
function stage(c: Clearing, to: Stage, g: OrderGroup, order: ArmyOrder, members: Colonist[]) {
  c.stage = to;
  const run = runs.get(c)!;
  run.quiet = 0;
  g.engaged = false;
  g.clearSince = -1;
  g.startedTick = state.cycleTick;
  begin(c, g, order, members);
}
// Nothing (more) to do there.
function leave(c: Clearing, g: OrderGroup, members: Colonist[], why: string) {
  const clan = clanOfUnits(members);
  tell(clan, why);
  if (loaded(clan, c)) return stage(c, "home", g, g.current!, members);
  drop(clan, c);
  finishArmyOrder(g, members);
}

clearHooks.valid = (tx, ty, clan) => !!clearPlaceAt(tx, ty, clan);
clearHooks.start = (g, order, members) => {
  const clan = clanOfUnits(members);
  let c = byOrder.get(order);
  if (!c) {
    const place = clearPlaceAt(order.tileX!, order.tileY!, clan.id);
    if (!place) { tell(clan, "There is nothing left to clear there"); return finishArmyOrder(g, members); }
    c = { units: members.map((m) => m.id), sent: members.length, tx: place.tx, ty: place.ty, name: place.name, stage: "go", goods: {}, items: {}, gear: [], freed: [], beaten: [] };
    // What they still carry from before comes along.
    for (const o of listOf(clan).filter((o) => o.held && o.units.some((id) => c!.units.includes(id)))) {
      for (const [k, n] of Object.entries(o.goods)) c.goods[k] = (c.goods[k] ?? 0) + n;
      for (const [k, l] of Object.entries(o.items)) c.items[k] = l.map((n, q) => n + (c!.items[k]?.[q] ?? 0));
      for (const h of boundWith(clan, o)) h.by = members[0].id;
      c.gear.push(...o.gear);
      c.freed.push(...o.freed);
      drop(clan, o);
    }
    listOf(clan).push(c);
    byOrder.set(order, c);
    order.tileX = place.tx; order.tileY = place.ty;
    tell(clan, `${plural(members.length, "soldier")} set${members.length === 1 ? "s" : ""} out to clear the ${c.name}`);
  }
  if (!runs.has(c)) runs.set(c, { g, order, since: state.cycleTick, quiet: 0 });
  begin(c, g, order, members);
};
// Every ORDER_UPDATE_TICKS (orders.ts updateOrderGroups).
clearHooks.step = (g, members, order) => {
  const c = byOrder.get(order), run = c && runs.get(c);
  if (!c || !run) return finishArmyOrder(g, members);
  const clan = clanOfUnits(members), at = centroidOf(members), door = tileToPixelCenter({ x: c.tx, y: c.ty }), secs = (state.cycleTick - run.since) / TICK_RATE;
  c.units = members.map((m) => m.id);
  if (c.stage === "go") {
    const place = clearPlaceAt(c.tx, c.ty, clan.id);
    if (!place) return far(at, door) < SEARCH_TILES ? stage(c, "search", g, order, members) : leave(c, g, members, `The ${c.name} is already cleared`);
    const near = members.filter((m) => far(m, door) <= (place.hearth ? BEFORE_CAMP_TILES : AT_DOOR_TILES)).length;
    const arrive = () => stage(c, place.hearth ? "fight" : "inside", g, order, members);
    if (near * 2 >= members.length && !(g.engaged && !place.hearth)) return arrive();
    updateAttackMove(g, members, arrive, false);
  } else if (c.stage === "fight") {
    const h = clearPlaceAt(c.tx, c.ty, clan.id)?.hearth;
    if (!h) return stage(c, "search", g, order, members);
    if (secs > FIGHT_MAX_S) return leave(c, g, members, `Your troops cannot break the ${c.name}`);
    for (const m of members) if (!m.targetMobId && !m.targetHearthId) sendAgainstHearth(m, { id: h.siteId, x: h.x, y: h.y });
  } else if (c.stage === "search") {
    const box = SEARCH_TILES * TILE_SIZE;
    const fight = [...mobs.values()].some((m) => Math.abs(m.x - at.x) < box && Math.abs(m.y - at.y) < box && m.hp > 0 && (m.targetId || state.cycleTick - m.lastDamagedTick < 2 * TICK_RATE));
    if (fight || !run.quiet) run.quiet = state.cycleTick;
    if ((state.cycleTick - run.quiet) / TICK_RATE < QUIET_S && secs < SEARCH_MAX_S) return;
    carrying(clan, c, at, () => {
      const got = gatherForTroops(clan, at, box, Math.max(0, members.length * LOOT_CARRY_PER_SOLDIER - c.gear.length), members[0].id);
      c.gear.push(...got.gear);
    });
    const caught = c.beaten.filter((k) => canBePrisoner(k)), out = tileToPixelCenter(findAdjacentWalkable(c.tx, c.ty) ?? { x: c.tx, y: c.ty });
    for (const kind of caught.slice(0, prisonersFrom(caught.length))) Object.assign(holdNew(clan, kind), { at: "troop" as const, by: members[0].id, ...out });
    c.beaten = [];
    if (loaded(clan, c)) tell(clan, `Your troops leave the ${c.name} with ${carriedText(clan, c)}`);
    stage(c, "home", g, order, members);
  } else if (c.stage === "home") {
    const done = () => { deliver(clan, c); finishArmyOrder(g, members); };
    const home = withClan(clan, () => townNear(at));
    if (!home || home.d <= HOME_TILES) return done();
    updateAttackMove(g, members, done, false);
  }
};
// Out of sight while they fight inside (units.ts asks before anything else).
clearHooks.inside = (u) => {
  const o = orderGroupOfUnit.get(u.id)?.current;
  return o?.kind === "clear" && o.stage === "inside";
};

// A round of the fight inside: there is room for six at the front, who take turns.
function fightInside(clan: Clan, c: Clearing, g: OrderGroup, order: ArmyOrder, members: Colonist[]) {
  const door = tileToPixelCenter(findAdjacentWalkable(c.tx, c.ty) ?? { x: c.tx, y: c.ty });
  ensureEnteredEncounter(c.tx, c.ty);
  let left = 0;
  carrying(clan, c, door, () => {
    const r = assaultRound(c.tx, c.ty, shuffled(members).slice(0, MINE_ASSAULT_MAX_SOLDIERS), leaderOf(clan));
    c.beaten.push(...r.killed);
    left = r.left;
    if (!left) troopLoot(`${c.tx},${c.ty}`, (n) => tell(clan, `${n === 1 ? "A locked coffer is" : `${n} locked coffers are`} left in the ${c.name}: that takes a hero with the keys`));
  });
  const up = groupMembers(g).filter((m) => m.hp > 0);
  if (!up.length) return;
  if (left && up.length >= c.sent * OUT_BELOW) return;
  if (left) {
    tell(clan, `Your troops are driven out of the ${c.name}: ${plural(left, "enemy", "enemies")} remain${left === 1 ? "s" : ""} inside`, "death");
    c.beaten = [];
    return stage(c, "home", g, order, up);
  }
  stage(c, "search", g, order, up);
}

// The camp's fire put out by troops on this order: its plunder and captives go with them (hearths.ts damageHearth).
fallHooks.run = (key, h, fall) => {
  const id = key?.startsWith("c:") ? key.slice(2) : "", o = orderGroupOfUnit.get(id)?.current, c = o && byOrder.get(o);
  if (!c || !runs.has(c)) return fall();
  carrying(clanById(colonists.get(id)?.clan ?? 0), c, tileToPixelCenter(h), fall);
};

// Every tick (sim.ts).
export function updateClearings(dt: number) {
  const second = state.cycleTick % TICK_RATE === 0;
  for (const clan of clans) for (const c of [...(clan.progress.clearings ?? [])]) {
    const units = c.units.map((id) => colonists.get(id)).filter((u): u is Colonist => !!u && u.hp > 0);
    if (!units.length) {
      if (loaded(clan, c) || !c.held) tell(clan, `None of the troops sent to the ${c.name} are left${loaded(clan, c) ? ": what they carried is lost" : ""}`, "death");
      const slipped = new Set(boundWith(clan, c));
      if (slipped.size) clan.progress.prison = heldBy(clan).filter((h) => !slipped.has(h));
      settle(clan, c);
      drop(clan, c);
      continue;
    }
    // Those they lead walk in a line behind the first of them.
    const lead = units[0], line: XY[] = [];
    for (const h of boundWith(clan, c)) { h.by = lead.id; h.x ??= lead.x; h.y ??= lead.y; line.push(h as Held & XY); }
    line.push(...c.freed);
    line.forEach((h, i) => stepTo(h, trailBehind(lead, MARCH.FIRST_TILES + i * MARCH.GAP_TILES), dt, PLAYER_SPEED * MARCH.KEEP_UP));
    if (!second) continue;
    const run = runs.get(c);
    if (c.held) {
      c.units = units.map((u) => u.id);
      if (!loaded(clan, c)) drop(clan, c);
      else if (units.some((u) => (withClan(clan, () => townNear(u))?.d ?? 0) <= HOME_TILES)) deliver(clan, c);
    } else if (!run) {
      // A loaded game: on with it.
      const order: ArmyOrder = { kind: "clear", tileX: c.tx, tileY: c.ty };
      byOrder.set(order, c);
      startGroupOrder(units, order);
    } else if (orderGroups.get(run.g.id) !== run.g || run.g.current !== run.order) {
      runs.delete(c);
      if (loaded(clan, c)) c.held = true; else drop(clan, c);
    } else if (c.stage === "inside" && state.cycleTick % (ROUND_S * TICK_RATE) === 0) fightInside(clan, c, run.g, run.order, units);
  }
}

// The freed villagers on their way (snapshot `bound`: drawn without a rope).
export function freedForSnapshot(): BoundView[] {
  return clans.flatMap((clan) => (clan.progress.clearings ?? []).flatMap((c) => c.freed.map((f, i): BoundView => [`boundfree${clan.id}-${c.tx}-${c.ty}-${i}`, "banditClubman", Math.round(f.x), Math.round(f.y)])));
}
