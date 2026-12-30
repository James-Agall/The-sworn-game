// autosolve.ts (James, 2026-12-30): battles no player is part of are worked out in numbers. While no hero is near and no
// strategy camera looks at a fight, its soldiers and enemies stand off the per-tick AI (no walking, paths, crowding or
// target scans: sim.ts asks autosolved()) and once a second ROUNDS seconds of blows are dealt between them, with the real
// blows of units.ts / mobs.ts, so gear, levels, armour, loot, prisoners, morale and routs count as they do in a live
// fight. Towers in reach shoot along. The moment a player comes near, everyone goes on live from where the fight stands.
// Only who can walk to one another takes part: a wall between them, a gate to break or a camp's fire is played out live.
// Nothing here is saved (health is with the units): a loaded game finds the fight again. SWORN_AUTOSOLVE=0 turns it off.
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { COLONIST_BODY_RADIUS, MOB_ATTACK_COOLDOWN_TICKS } from "./constants.js";
import { clans, colonists, mobs, players, raidGroups, state } from "./state.js";
import type { Colonist, Mob } from "./types.js";
import { clanIdAtIndex, enterClan, resetClan, withClan } from "./clans.js";
import { tileIndicesOf } from "./chunks.js";
import { damageColonist, damageMob, isTowerTarget, meleeAttackerCap, towerCooldownTicks, towerStatsForLevel } from "./combat.js";
import { getBuildingLevel, isHostileOwner, ownerAt, tileOfPixel } from "./tiles.js";
import { siteNumAsleep, siteNumNeutral } from "./siteLookup.js";
import { isGuardOrMilitiaKind, isSiegeKind } from "./unitKinds.js";
import { guardStrike, noteStruck, unitStats } from "./units.js";
import { wearMobWeapon } from "./heroes.js";
import { blowMultOnColonist, fatigueDamageMultOnMob } from "./battle.js";
import { soldierBlockChance } from "./soldierLevels.js";
import { combatPractice, defenceBlockChance } from "./personStats.js";
import { mobBodyRadius } from "./unitKinds.js";
import { isRoutedUnit } from "./tactics.js";
import { unitOrderKind } from "./orders.js";
import { releaseRaidMob } from "./raids.js";
import { isWalkableTile } from "./pathfinding.js";
import { broadcastEvent } from "./net.js";

export const autosolve = { on: process.env.SWORN_AUTOSOLVE !== "0" };
// Seconds of fighting per second; a player this near is part of it; how far round a fight its fighters are gathered.
const ROUNDS = 8, WATCH_TILES = 40, GATHER_TILES = 14, TELL_FROM = 5;

type Fighter = Colonist | Mob;
interface Fight {
  id: number;
  x: number;
  y: number;
  round: number;
  men: Map<string, number>; // id -> clan
  foes: Set<string>;
  // The round from which a fighter is in reach of the other side (it has to walk there first), and who it is on.
  ready: Map<string, number>;
  on: Map<string, string>;
  // For the report: who took part, by clan, and how many fell.
  sent: Map<number, number>;
  met: number;
  slain: number;
  lost: Map<number, number>;
}
const fights = new Map<number, Fight>();
const busy = new Map<string, Fight>();
let nextId = 1;
export const autosolved = (id: string) => busy.has(id);
export const autosolveView = () => [...fights.values()].map((f) => ({ x: f.x, y: f.y, round: f.round, men: f.men.size, foes: f.foes.size }));

const reachPx = GATHER_TILES * TILE_SIZE;
const soldier = (c: Colonist | undefined): c is Colonist =>
  !!c && c.hp > 0 && !c.ghost && isGuardOrMilitiaKind(c.kind) && !isSiegeKind(c.kind) && (c.state as string) !== "inside" && !isRoutedUnit(c.id) && unitOrderKind(c) !== "retreat";
const foe = (m: Mob | undefined): m is Mob =>
  !!m && m.hp > 0 && isTowerTarget(m) && !m.deck && !m.visitor && !m.warbandId && !m.siteWorker && !m.creativeNeutral && !isSiegeKind(m.kind) && m.tactic !== "rout" && m.tactic !== "leave";
// (A hero down or in a building there counts as there.)
export const watched = (x: number, y: number) =>
  [...players.values()].some((p) => Math.hypot(p.x - x, p.y - y) <= WATCH_TILES * TILE_SIZE || (p.view && Math.abs(p.view.x - x) <= p.view.halfW + reachPx && Math.abs(p.view.y - y) <= p.view.halfH + reachPx));

// The tiles one can walk to from the middle of a fight, within GATHER_TILES.
function ground(x: number, y: number): Set<number> {
  const c = tileOfPixel(x, y), W = state.WORLD_TILES_X, seen = new Set([c.y * W + c.x]), queue = [c];
  for (const t of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = t.x + dx, ny = t.y + dy, i = ny * W + nx;
    if (seen.has(i) || Math.abs(nx - c.x) > GATHER_TILES || Math.abs(ny - c.y) > GATHER_TILES || !isWalkableTile(nx, ny)) continue;
    seen.add(i);
    queue.push({ x: nx, y: ny });
  }
  return seen;
}
const middle = (units: Fighter[]) => ({ x: units.reduce((s, u) => s + u.x, 0) / units.length, y: units.reduce((s, u) => s + u.y, 0) / units.length });
const nearest = <T extends Fighter>(u: Fighter, others: T[]): T | undefined => {
  let best: T | undefined, bestD = Infinity;
  for (const o of others) { const d = Math.hypot(o.x - u.x, o.y - u.y); if (d < bestD) { best = o; bestD = d; } }
  return best;
};

// Takes in every fighter of both sides on ground joined to the fight.
function gather(f: Fight) {
  const open = ground(f.x, f.y), W = state.WORLD_TILES_X;
  const here = (u: Fighter) => Math.abs(u.x - f.x) <= reachPx && Math.abs(u.y - f.y) <= reachPx && open.has(Math.floor(u.y / TILE_SIZE) * W + Math.floor(u.x / TILE_SIZE));
  const men: Colonist[] = [], foes: Mob[] = [], fresh: Fighter[] = [];
  for (const m of mobs.values()) {
    if (!foe(m) || !here(m) || (busy.has(m.id) && busy.get(m.id) !== f)) continue;
    // Still in its band's column: only once the band has met the enemy.
    if (m.groupId !== null) {
      if (raidGroups.get(m.groupId)?.engagedTick === undefined) continue;
      releaseRaidMob(m);
    }
    foes.push(m);
    if (!f.foes.has(m.id)) { f.foes.add(m.id); f.met++; fresh.push(m); }
  }
  for (const c of colonists.values()) {
    if (!soldier(c) || !here(c) || (busy.has(c.id) && busy.get(c.id) !== f)) continue;
    men.push(c);
    if (!f.men.has(c.id)) { f.men.set(c.id, c.clan ?? 0); f.sent.set(c.clan ?? 0, (f.sent.get(c.clan ?? 0) ?? 0) + 1); fresh.push(c); }
  }
  for (const u of fresh) {
    busy.set(u.id, f);
    u.path = [];
    const other = nearest<Fighter>(u, f.foes.has(u.id) ? men : foes);
    const { speed, range } = f.foes.has(u.id) ? (u as Mob) : unitStats(u as Colonist);
    // (Both walk: half the way each.)
    f.ready.set(u.id, f.round + (other ? Math.max(0, Math.hypot(other.x - u.x, other.y - u.y) - range) / Math.max(1, speed) / 2 : 0));
  }
}
function free(f: Fight, id: string) {
  f.men.delete(id); f.foes.delete(id); f.on.delete(id); f.ready.delete(id);
  busy.delete(id);
}
function end(f: Fight) {
  for (const id of [...f.men.keys(), ...f.foes]) free(f, id);
  fights.delete(f.id);
}

// How many can strike one body at once (a big one is seldom ringed all the way round: half the extra places).
const room = (f: Fight, t: Fighter) => {
  const man = meleeAttackerCap(COLONIST_BODY_RADIUS);
  return f.foes.has(t.id) ? Math.floor((man + Math.max(man, meleeAttackerCap(mobBodyRadius(t as Mob)))) / 2) : man;
};
// Whom a fighter strikes: the same one till it falls, first the nearest; melee takes the other side's front first.
function pick<T extends Fighter>(f: Fight, u: Fighter, melee: boolean, front: T[], all: T[], load: Map<string, number>): T | undefined {
  const cap = (t: T) => !melee || (load.get(t.id) ?? 0) < room(f, t);
  const pool = melee && front.length ? front : all;
  let t = all.find((o) => o.id === f.on.get(u.id) && o.hp > 0 && cap(o));
  if (!t) {
    const open = pool.filter((o) => o.hp > 0 && cap(o));
    t = f.on.has(u.id) ? open[Math.floor(Math.random() * open.length)] : nearest(u, open);
  }
  if (!t) return undefined;
  f.on.set(u.id, t.id);
  if (melee) load.set(t.id, (load.get(t.id) ?? 0) + 1);
  return t;
}
const blows = (cooldown: number) => { const n = TICK_RATE / (Math.max(0, cooldown) + 1); return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); };

// One mob's blow on a soldier (as in mobs.ts updateMob).
function mobBlow(m: Mob, c: Colonist) {
  const blow = m.damage * fatigueDamageMultOnMob(m) * wearMobWeapon(m);
  const block = (c.soldierXp !== undefined ? soldierBlockChance(c) : 0) + defenceBlockChance(c), blocked = block > 0 && Math.random() < block;
  noteStruck(c, m);
  combatPractice(c, blocked ? 1 : 2);
  if (!blocked) damageColonist(c, blow * blowMultOnColonist(m.x, m.y, c, !m.melee));
}

// One second of the fight.
function round(f: Fight, towers: { key: string; damage: number; cooldown: number; clan: number }[]) {
  const men = [...f.men.keys()].map((id) => colonists.get(id)).filter(soldier), foes = [...f.foes].map((id) => mobs.get(id)).filter(foe);
  if (!men.length || !foes.length) return;
  const stats = new Map(men.map((c) => [c.id, unitStats(c)]));
  const menFront = men.filter((c) => stats.get(c.id)!.melee), foeFront = foes.filter((m) => m.melee);
  const onMen = new Map<string, number>(), onFoes = new Map<string, number>();
  const alive = (u: Fighter) => u.hp > 0 && (f.men.has(u.id) ? colonists.has(u.id) : mobs.has(u.id));
  const strikeMan = (c: Colonist) => {
    const s = stats.get(c.id)!;
    for (let n = blows(s.cooldown); n > 0 && alive(c); n--) {
      const m = pick(f, c, s.melee, foeFront.filter(alive), foes.filter(alive), onFoes);
      if (!m) return;
      c.targetMobId = m.id;
      c.attackCooldownTicks = 0;
      enterClan(c.clan);
      guardStrike(c, m, s);
      resetClan();
    }
  };
  const strikeMob = (m: Mob) => {
    for (let n = blows(MOB_ATTACK_COOLDOWN_TICKS); n > 0 && alive(m); n--) {
      const c = pick(f, m, m.melee, menFront.filter(alive), men.filter(alive), onMen);
      if (!c) return;
      m.targetType = "colonist";
      m.targetId = c.id;
      enterClan(c.clan);
      mobBlow(m, c);
      resetClan();
    }
  };
  // In a mixed order, so neither side always has the first blow.
  const turn = [...men, ...foes].filter((u) => (f.ready.get(u.id) ?? 0) <= f.round).map((u) => ({ u, r: Math.random() })).sort((a, b) => a.r - b.r);
  for (const { u } of turn) if (alive(u)) { if (f.men.has(u.id)) strikeMan(u as Colonist); else strikeMob(u as Mob); }
  for (const t of towers) for (let n = blows(t.cooldown); n > 0; n--) {
    const pool = (t.clan < 0 ? men : foes).filter(alive), hit = pool[Math.floor(Math.random() * pool.length)];
    if (!hit) break;
    enterClan(t.clan < 0 ? (hit as Colonist).clan : t.clan);
    if (t.clan < 0) damageColonist(hit as Colonist, t.damage); else damageMob(hit as Mob, t.damage, "b:" + t.key);
    resetClan();
  }
}
// The towers that reach the fight (clan -1: a hostile town's). They go on shooting live as well, hence a round less a second.
function towersAt(f: Fight) {
  const out: { key: string; damage: number; cooldown: number; clan: number }[] = [];
  for (const i of tileIndicesOf(TileType.Tower)) {
    const tx = i % state.WORLD_TILES_X, ty = Math.floor(i / state.WORLD_TILES_X), level = getBuildingLevel(tx, ty), s = towerStatsForLevel(level);
    if (Math.hypot((tx + 0.5) * TILE_SIZE - f.x, (ty + 0.5) * TILE_SIZE - f.y) > s.rangeTiles * TILE_SIZE) continue;
    const hostile = isHostileOwner(ownerAt(i));
    if (hostile && (siteNumAsleep(ownerAt(i)) || siteNumNeutral(ownerAt(i)))) continue;
    out.push({ key: `${tx},${ty}`, damage: s.damage, cooldown: towerCooldownTicks(level), clan: hostile ? -1 : clanIdAtIndex(i) });
  }
  return out;
}

function report(f: Fight) {
  const fled = f.met - f.slain;
  for (const [id, n] of f.sent) {
    const clan = clans.find((c) => c.id === id), lost = f.lost.get(id) ?? 0;
    const won = !f.foes.size;
    // (Called back without a loss, or a trifle: not worth a word.)
    if (!clan || (!lost && (!won || f.met < TELL_FROM))) continue;
    const people = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const text = `${won ? "Won" : "Lost"} out of your sight: ${people(n, "soldier", "soldiers")} against ${people(f.met, "enemy", "enemies")}, ${f.slain} slain${won && fled > 0 ? `, ${fled} fled` : ""}, ${lost || "none"} of yours fell`;
    withClan(clan, () => broadcastEvent(won ? "milestone" : "death", text));
  }
}

// Every tick, before the units and mobs move (sim.ts); it works once a second.
export function updateAutosolve() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  if (!autosolve.on) { for (const f of [...fights.values()]) end(f); return; }
  // New ones: a soldier and an enemy that are after each other, unseen.
  for (const m of mobs.values()) {
    if (m.targetType !== "colonist" || !m.targetId || busy.has(m.id) || !foe(m) || m.groupId !== null) continue;
    const c = colonists.get(m.targetId);
    if (soldier(c)) open(c, m);
  }
  for (const c of colonists.values()) {
    if (!c.targetMobId || busy.has(c.id) || !soldier(c)) continue;
    const m = mobs.get(c.targetMobId);
    if (foe(m) && m.groupId === null) open(c, m);
  }
  const effects = state.pendingEffects.length;
  for (const f of [...fights.values()]) {
    const units = [...f.men.keys()].map((id) => colonists.get(id)).filter((c): c is Colonist => !!c);
    if (units.length) Object.assign(f, middle(units));
    // (Seen now: on with it live.)
    if (watched(f.x, f.y)) { end(f); continue; }
    gather(f);
    const towers = towersAt(f);
    for (let i = 0; i < ROUNDS && f.men.size && f.foes.size; i++, f.round++) {
      round(f, i ? towers : []);
      for (const id of [...f.foes]) if (!foe(mobs.get(id))) { if (!mobs.has(id)) f.slain++; free(f, id); }
      for (const [id, clan] of [...f.men]) {
        if (soldier(colonists.get(id))) continue;
        if (!colonists.has(id)) f.lost.set(clan, (f.lost.get(clan) ?? 0) + 1);
        free(f, id);
      }
    }
    if (f.men.size && f.foes.size) continue;
    report(f);
    end(f);
  }
  // Nobody is there to see the blows.
  state.pendingEffects.length = Math.min(state.pendingEffects.length, effects);
}
function open(c: Colonist, m: Mob) {
  const f = busy.get(m.id) ?? busy.get(c.id);
  if (f || Math.hypot(c.x - m.x, c.y - m.y) > reachPx) return;
  const at = { x: c.x, y: c.y };
  if (watched(at.x, at.y)) return;
  const t = tileOfPixel(m.x, m.y);
  if (!ground(at.x, at.y).has(t.y * state.WORLD_TILES_X + t.x)) return;
  const fight: Fight = { id: nextId++, ...at, round: 0, men: new Map(), foes: new Set(), ready: new Map(), on: new Map(), sent: new Map(), met: 0, slain: 0, lost: new Map() };
  fights.set(fight.id, fight);
  gather(fight);
}
