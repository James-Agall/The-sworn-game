// battle.ts: Battle engine (docs PLAN-large-battles.md) - the regiment "central brain".
// Phase 1: a persistent regiment store (state.battleRegiments) that wraps what already exists with NO behaviour
// change: every player order group (id g<N>, orders.ts) and every mob regiment (tactics.ts, regimentKey; stored
// as "n:<key>") is a BattleRegiment. The brain runs at BRAIN_HZ, staggered across regiments (each has a phase),
// and is O(regiments): it reads the members' positions / hp, the group's current order (ORDER plumbing: the
// order is copied in when it starts, see noteRegimentOrder) and the morale models, and keeps the regiment's
// anchor, facing, strength, morale, STATE (the state machine of the plan, derived from what the existing
// per-unit code is doing) and nearest hostile regiment. Later phases move decisions up into this tick.
import { ferryHop, hasHop } from "./ferryHop.js";
import { isWithdrawingMob, regimentKey, tacticsEvent } from "./regimentState.js";
import {findGroundRoute,groundLineClear,needsTravelColumn} from './groundNavigation.js';
import {createTravelColumn,rememberTrail,followTrail,stepTravelColumn,clearColumnDetour,type ColumnSteer} from './travelColumn.js';
import { TICK_RATE, TILE_SIZE, type ArmyOrder } from "@colony/shared/protocol";
import type { BattleRegiment, BattleRegimentState, Colonist, FormationMarch, Mob, OrderGroup } from "./types.js";
import {
  COLONIST_BODY_RADIUS, FORMATION_LOOSE_MELEE, FORMATION_LOOSE_MISSILE, FORMATION_SHIELD_WALL_FRONT_MELEE, FORMATION_SHIELD_WALL_FRONT_MISSILE,
  MORALE_MAX, RETREAT_SPEED_FACTOR, SHIELD_WALL_SPEED_MULT, SKIRMISH_DRIFT_TILES, SKIRMISH_KITE_TILES, dt,
} from "./constants.js";
import {
  battleRegiments, colonists, commandedTargets, mobs, moraleRegimentOfUnit, orderGroupOfUnit, orderGroups, parkedMobs, playerMorale, players,
  raidGroups, regiments, routedUnits, squadMarchSpeed, state,
} from "./state.js";
import { noteFlankHitOnColonist, noteFlankHitOnMob, startRout } from "./tactics.js";
import { engageRaidGroup } from "./raids.js";
import { bodyFitsPixel, canStepPixel, advanceAlongPath, findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { clamp, tileOfPixel, tileToPixelCenter } from "./tiles.js";
import { unitStats } from "./units.js";
import { formGroupAt, rallyUnit } from "./orders.js";

// Brain ticks per second (4 Hz at TICK_RATE 20) and the scan radius for the nearest hostile regiment.
export const BRAIN_TICKS = Math.max(1, Math.round(TICK_RATE / 4));
const BRAIN_SCAN_TILES = 30;
// A mob regiment that had contact this recently is ENGAGED.
const NPC_CONTACT_TICKS = TICK_RATE * 2;

let nextPhase = 0;

function newRegiment(id: string, owner: BattleRegiment["owner"]): BattleRegiment {
  return {
    id, owner, memberIds: [], anchorX: 0, anchorY: 0, facing: 0, shape: "line", order: null, state: "idle",
    stateSince: state.cycleTick, morale: MORALE_MAX, strength: 0, targetRegimentId: null,
    phase: nextPhase++ % BRAIN_TICKS, lastBrainTick: -1,
  };
}

function setState(r: BattleRegiment, s: BattleRegimentState) {
  if (r.state === s) return;
  r.state = s;
  r.stateSince = state.cycleTick;
}

// ORDER plumbing: the order an order group starts (orders.ts startArmyOrder) becomes its regiment's ORDER.
export function noteRegimentOrder(g: OrderGroup, order: ArmyOrder | null) {
  let r = battleRegiments.get(g.id);
  if (!r) {
    const first = colonists.get(g.unitIds.values().next().value ?? "");
    r = newRegiment(g.id, { kind: "clan", clan: first?.clan ?? 0 });
    battleRegiments.set(g.id, r);
  }
  r.order = order;
  g.skirmishFrom = undefined;
}

// The state a player order group is in, from its order and what its members do.
function groupState(g: OrderGroup, members: Colonist[]): BattleRegimentState {
  if (members.some((c) => routedUnits.has(c.id))) return "routing";
  const reg = playerMorale.get(moraleRegimentOfUnit.get(members[0].id) ?? "");
  const o = g.current;
  const fighting = members.some((c) => !!c.targetMobId);
  if (!o) return fighting ? "engaged" : "idle";
  switch (o.kind) {
    case "hold": return fighting ? "engaged" : "hold";
    case "move": case "follow": case "retreat": return "march";
    case "attackMove": return g.engaged || fighting ? "engaged" : reg && reg.morale < MORALE_MAX * 0.4 ? "wavering" : "advance";
    case "attack": case "attackHearth": return fighting ? "engaged" : "advance";
    case "charge": return "charge";
    case "bombard": return "siege";
  }
  return "idle";
}

function npcState(r: BattleRegiment, members: Mob[]): BattleRegimentState {
  const reg = regiments.get(r.id.slice(2));
  if (reg?.routed) return "routing";
  if (reg?.sheltering) return "shelter";
  if (members.some((m) => m.tactic === "flank")) return "flank";
  if (reg && state.cycleTick - reg.lastContactTick <= NPC_CONTACT_TICKS) return "engaged";
  if (members.some((m) => m.targetId !== null)) return "advance";
  return members[0].siteId ? "garrison" : members.some((m) => m.groupId !== null && !m.passive) ? "march" : "idle";
}

// Members' centroid as the anchor, power as strength; Q4.12: and the formation's front centre, half width and depth
// along its facing as its members stand (formationSide).
function summarise(r: BattleRegiment, members: Array<{ x: number; y: number; hp: number; damage?: number }>, dmg: (i: number) => number) {
  let x = 0, y = 0, power = 0;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    x += m.x;
    y += m.y;
    power += Math.max(0, m.hp) * dmg(i);
  }
  r.anchorX = x / members.length;
  r.anchorY = y / members.length;
  r.strength = Math.round(power);
  const fx = Math.cos(r.facing), fy = Math.sin(r.facing);
  let w = 0, d = 0;
  for (const m of members) {
    const dx = m.x - r.anchorX, dy = m.y - r.anchorY;
    w = Math.max(w, Math.abs(dx * -fy + dy * fx));
    d = Math.max(d, Math.abs(dx * fx + dy * fy));
  }
  r.side = { x: r.anchorX + fx * d, y: r.anchorY + fy * d, halfWidth: w, depth: 2 * d };
}
// Q4.12: a standing order group's formation is the one it was formed in (its slots about the front centre it last
// formed at), not wherever its men have stepped to fight.
function slotSide(r: BattleRegiment, g: OrderGroup) {
  if (g.march || !g.lastAt || !g.slotTable || g.facing === undefined) return;
  let w = 0, d = 0;
  for (const o of g.slotTable.offsets.values()) {
    w = Math.max(w, Math.abs(o.ox));
    d = Math.max(d, -o.oy);
  }
  r.side = { x: g.lastAt.x, y: g.lastAt.y, halfWidth: w, depth: d };
}

// Per tick: membership is synced every BRAIN_TICKS (one pass over the order groups and the mobs); each regiment's
// brain runs on its own phase of that cycle.
const npcMembers = new Map<string, Mob[]>();
const groupMembersOf = new Map<string, Colonist[]>();
export function updateBattleBrains() {
  const phase = state.cycleTick % BRAIN_TICKS;
  if (phase === 0) syncRegiments();
  for (const r of battleRegiments.values()) {
    if (r.phase !== phase) continue;
    brainTick(r);
  }
  if (phase === BRAIN_TICKS - 1 && state.cycleTick % COMMANDER_TICKS[state.difficulty] === COMMANDER_TICKS[state.difficulty] - 1) updateCommanders();
}

// ---- Phase 6: enemy battle plans (docs PLAN-large-battles.md §5), a commander layer above the mob regiments ----
// An ARMY is a cluster of siteless (raid / horde) mob regiments whose anchors are within ARMY_CLUSTER_TILES of
// one another (a site's garrison is one regiment already: tactics.ts handles it alone). For armies of two or more
// regiments the commander, every COMMANDER_TICKS (its reaction time by difficulty):
//  - commits the reserve: while one of its regiments is in contact and wavering (morale under the difficulty's
//    line, or outnumbered), its passive raid groups (still standing in formation) engage at once (engageRaidGroup);
//  - retreats the army: in contact with its strength under ARMY_BREAK_FRACTION of its peak, every regiment routs
//    (tactics.ts startRout: raids leave the map, others fall back home).
// Flanking, wall cover and the per-regiment morale / rout stay in tactics.ts (the regiments' own behaviours).
// Difficulty changes reaction time and aggressiveness only (when it commits / gives up), never unit stats.
const ARMY_CLUSTER_TILES = 25;
const COMMANDER_TICKS: Record<string, number> = { easy: TICK_RATE * 2, normal: TICK_RATE, hard: TICK_RATE / 2 };
const ARMY_BREAK_FRACTION: Record<string, number> = { easy: 0.4, normal: 0.3, hard: 0.2 };
const RESERVE_MORALE: Record<string, number> = { easy: 40, normal: 55, hard: 70 };
// A band the world put to sleep out of sight is not lost.
function isParkedBand(id: string): boolean {
  for (const m of parkedMobs.values()) if (m.hp > 0 && `n:${regimentKey(m)}` === id) return true;
  return false;
}
export function updateCommanders() {
  const npc: BattleRegiment[] = [];
  for (const r of battleRegiments.values()) {
    r.army = undefined;
    if (r.owner.kind !== "npc" || r.owner.siteId !== null || r.memberIds.length === 0) continue;
    r.peakStrength = Math.max(r.peakStrength ?? 0, r.strength);
    npc.push(r);
  }
  // Clusters (union by distance; O(regiments^2), a few dozen at most).
  for (const r of npc) {
    if (r.army) continue;
    r.army = r.id;
    const queue = [r];
    for (let i = 0; i < queue.length; i++) {
      for (const o of npc) {
        if (o.army || Math.hypot(o.anchorX - queue[i].anchorX, o.anchorY - queue[i].anchorY) > ARMY_CLUSTER_TILES * TILE_SIZE) continue;
        o.army = r.id;
        queue.push(o);
      }
    }
    // What has fallen of an army still counts: its last group knows the battle is lost.
    const fallen = new Map<string, number>();
    for (const q of queue) {
      for (const [id, peak] of q.allies ?? []) if (!battleRegiments.has(id) && !isParkedBand(id)) fallen.set(id, peak);
      const allies = (q.allies ??= new Map());
      for (const a of queue) if (a !== q) allies.set(a.id, a.peakStrength ?? a.strength);
    }
    if (queue.length >= 2 || fallen.size > 0) commandArmy(queue, [...fallen.values()].reduce((a, b) => a + b, 0));
  }
}

function commandArmy(army: BattleRegiment[], fallenPeak = 0) {
  const d = state.difficulty;
  let strength = 0, peak = fallenPeak;
  let contact: BattleRegiment | null = null;
  let wavering = false;
  for (const r of army) {
    strength += r.strength;
    peak += r.peakStrength ?? r.strength;
    const reg = regiments.get(r.id.slice(2));
    if (!reg || reg.routed || r.state !== "engaged") continue;
    contact ??= r;
    if (reg.morale < RESERVE_MORALE[d] || reg.ratio < 1) wavering = true;
  }
  if (!contact) return;
  const foe = contact.targetRegimentId ? battleRegiments.get(contact.targetRegimentId) : undefined;
  if (peak > 0 && strength < peak * ARMY_BREAK_FRACTION[d]) {
    for (const r of army) {
      const reg = regiments.get(r.id.slice(2));
      if (!reg || reg.routed) continue;
      const members = (npcMembers.get(r.id) ?? []).filter((m) => mobs.has(m.id) && m.hp > 0);
      if (members.length === 0) continue;
      tacticsEvent(reg.id, "armyRetreat", `${Math.round((100 * strength) / peak)}%`);
      startRout(reg, members, foe?.anchorX ?? r.anchorX, foe?.anchorY ?? r.anchorY);
    }
    return;
  }
  if (!wavering) return;
  for (const r of army) {
    const group = raidGroups.get(r.id.slice(2));
    if (!group || group.engagedTick !== undefined || group.state !== "passive") continue;
    engageRaidGroup(group);
    tacticsEvent(group.id, "reserveCommitted", contact.id.slice(2));
  }
}

function syncRegiments() {
  groupMembersOf.clear();
  for (const g of orderGroups.values()) {
    const members: Colonist[] = [];
    for (const id of g.unitIds) {
      const c = colonists.get(id);
      if (c) members.push(c);
    }
    if (members.length === 0) continue;
    groupMembersOf.set(g.id, members);
    let r = battleRegiments.get(g.id);
    if (!r) {
      r = newRegiment(g.id, { kind: "clan", clan: members[0].clan ?? 0 });
      r.order = g.current;
      battleRegiments.set(g.id, r);
    }
  }
  npcMembers.clear();
  for (const m of mobs.values()) {
    if (m.hp <= 0) continue;
    const key = regimentKey(m);
    if (!key) continue;
    const id = "n:" + key;
    const list = npcMembers.get(id);
    if (list) list.push(m);
    else npcMembers.set(id, [m]);
  }
  for (const [id, members] of npcMembers) {
    if (!battleRegiments.has(id)) battleRegiments.set(id, newRegiment(id, { kind: "npc", siteId: members[0].siteId }));
  }
  for (const id of battleRegiments.keys()) {
    if (groupMembersOf.has(id) || npcMembers.has(id)) continue;
    battleRegiments.delete(id);
    for (const u of pairsOf.get(id) ?? []) pairedTarget.delete(u);
    pairsOf.delete(id);
  }
}

// Soldiers without a regiment order are in none: a band faces the middle of the men its members go for.
function membersFoe(members: Mob[]): { x: number; y: number } | null {
  let x = 0, y = 0, n = 0;
  for (const m of members) {
    const t = m.targetId ? (m.targetType === "colonist" ? colonists.get(m.targetId) : m.targetType === "player" ? players.get(m.targetId) : undefined) : undefined;
    if (t) (x += t.x), (y += t.y), n++;
  }
  return n ? { x: x / n, y: y / n } : null;
}

function brainTick(r: BattleRegiment) {
  r.lastBrainTick = state.cycleTick;
  if (r.owner.kind === "clan") {
    const g = orderGroups.get(r.id);
    const members = (groupMembersOf.get(r.id) ?? []).filter((c) => colonists.has(c.id));
    if (!g || members.length === 0) return;
    r.memberIds = members.map((c) => c.id);
    r.order = g.current;
    if (g.facing !== undefined) r.facing = g.facing;
    // Q4.12: a group never given a facing has no front (and so no flank or rear).
    r.faced = g.facing !== undefined;
    r.width = g.width;
    r.shape = members[0].shape ?? "line";
    summarise(r, members, () => 1);
    slotSide(r, g);
    const mreg = playerMorale.get(moraleRegimentOfUnit.get(members[0].id) ?? "");
    r.morale = mreg ? mreg.morale : MORALE_MAX;
    setState(r, groupState(g, members));
    updateFatigue(r);
    r.targetRegimentId = nearestHostile(r);
    clanEdge(r, members);
    skirmishFallBack(r, g, members);
  } else {
    const members = (npcMembers.get(r.id) ?? []).filter((m) => mobs.has(m.id) && m.hp > 0);
    if (members.length === 0) return;
    r.memberIds = members.map((m) => m.id);
    summarise(r, members, (i) => members[i].damage);
    const reg = regiments.get(r.id.slice(2));
    r.morale = reg ? reg.morale : MORALE_MAX;
    setState(r, npcState(r, members));
    updateFatigue(r);
    r.targetRegimentId = nearestHostile(r);
    // Phase 3: a mob regiment faces the regiment it is going for (its flanks / rear are the other sides).
    const o = r.targetRegimentId ? battleRegiments.get(r.targetRegimentId) : undefined;
    const foe = o ? { x: o.anchorX, y: o.anchorY } : membersFoe(members);
    if (foe) {
      r.facing = Math.atan2(foe.y - r.anchorY, foe.x - r.anchorX);
      r.faced = true;
    }
    r.shape = npcFormation(r, members);
    npcEdge(r, members);
  }
}

// Phase 5, FATIGUE (per regiment, per brain tick): marching / advancing / flanking fill it over FATIGUE_MARCH_S,
// fighting / charging / routing over FATIGUE_FIGHT_S; standing (idle / hold / garrison / shelter) empties it over
// FATIGUE_REST_S. Past FATIGUE_WINDED a regiment is winded: blows down to x(1 - FATIGUE_DAMAGE_LOSS) and soldiers'
// speed to x(1 - FATIGUE_SPEED_LOSS) at full fatigue (short fights never reach it).
const FATIGUE_MARCH_S = 180;
const FATIGUE_FIGHT_S = 90;
const FATIGUE_REST_S = 40;
const FATIGUE_WINDED = 0.5;
const FATIGUE_DAMAGE_LOSS = 0.2;
const FATIGUE_SPEED_LOSS = 0.25;
function updateFatigue(r: BattleRegiment) {
  const s = (BRAIN_TICKS / TICK_RATE);
  const st = r.state;
  const rate = st === "march" || st === "advance" || st === "flank" ? 1 / FATIGUE_MARCH_S
    : st === "engaged" || st === "charge" || st === "routing" || st === "wavering" || st === "siege" ? 1 / FATIGUE_FIGHT_S
    : -1 / FATIGUE_REST_S;
  r.fatigue = clamp((r.fatigue ?? 0) + rate * s, 0, 1);
}
function windedOf(id: string | null | undefined): number {
  const f = id ? battleRegiments.get(id)?.fatigue ?? 0 : 0;
  return f <= FATIGUE_WINDED ? 0 : (f - FATIGUE_WINDED) / (1 - FATIGUE_WINDED);
}
export function fatigueDamageMultOnColonist(c: Colonist): number {
  return 1 - FATIGUE_DAMAGE_LOSS * windedOf(orderGroupOfUnit.get(c.id)?.id);
}
export function fatigueSpeedMult(c: Colonist): number {
  return 1 - FATIGUE_SPEED_LOSS * windedOf(orderGroupOfUnit.get(c.id)?.id);
}
// Q4.12: a regiment's tiredness for the banners (0..1; 0 when it has no regiment).
export function fatigueOfGroup(id: string | null | undefined): number {
  return id ? battleRegiments.get(id)?.fatigue ?? 0 : 0;
}
export function fatigueDamageMultOnMob(m: Mob): number {
  const key = regimentKey(m);
  return 1 - FATIGUE_DAMAGE_LOSS * windedOf(key ? "n:" + key : null);
}

// O(regiments): the nearest regiment of the other side (clan vs npc; clan vs another clan) within the scan.
function nearestHostile(r: BattleRegiment): string | null {
  let best: string | null = null;
  let bestD = BRAIN_SCAN_TILES * TILE_SIZE;
  for (const o of battleRegiments.values()) {
    if (o === r || o.memberIds.length === 0) continue;
    const hostile = r.owner.kind === "npc" ? o.owner.kind === "clan" : o.owner.kind === "npc" || o.owner.clan !== r.owner.clan;
    if (!hostile) continue;
    const d = Math.hypot(o.anchorX - r.anchorX, o.anchorY - r.anchorY);
    if (d < bestD) {
      bestD = d;
      best = o.id;
    }
  }
  return best;
}

// testHook "battleRegiments": the store, members as counts.
export function battleRegimentsForTest() {
  return Array.from(battleRegiments.values()).map(({ memberIds, ...r }) => {
    const m = orderGroups.get(r.id)?.march;
    const march = m ? { ax: m.ax, ay: m.ay, heading: m.heading, fold: m.fold, corners: m.path.length, lagging: m.lagging, waiting: m.waiting } : null;
    return { ...r, members: memberIds.length, march };
  });
}

// ---- Phase 2: formation march (docs PLAN-formation-march.md phases 1-2) ----
// A march = anchor + heading + slot table. The anchor (the formation's front centre) follows ONE route per group
// (findPath once, string-pulled); every member steers straight at anchor + R(heading) * its own offset (no per-unit
// pathing; a member whose straight step is blocked falls back to its own path, throttled). The block moves at the
// slowest member's speed x 0.95 and waits while more than MARCH_WAIT_FRACTION of its non-stragglers lag; a member
// lagging for MARCH_STRAGGLE_TICKS is a straggler and no longer holds the block back. Turns wheel at
// MARCH_TURN_RAD_PER_S (the anchor halts while the heading is off by more than MARCH_HALT_TURN_RAD). In a corridor
// narrower than the block the files fold into strips one behind another (same slots, derived offsets) and widen
// again after the choke. At the destination each member gets its final (bank-snapped) slot and the old arrival
// logic takes over. Offsets are kept on the group (slotTable), so the next order to the same group with the same
// width / shape re-uses each member's slot (the block does not mix up again).
const MARCH_MIN_TILES = 4;
const MARCH_SPEED_FACTOR = 0.95;
const MARCH_CATCHUP_FACTOR = 1.25;
const MARCH_AHEAD_FACTOR = 0.8;
const MARCH_TOL_PX = COLONIST_BODY_RADIUS * 2 * 1.5;
const MARCH_LAG_PX = TILE_SIZE * 1.5;
const MARCH_STRAGGLER_PX = TILE_SIZE * 4;
const MARCH_STRAGGLE_TICKS = TICK_RATE * 6;
const MARCH_WAIT_FRACTION = 0.2;
const MARCH_TURN_RAD_PER_S = Math.PI / 2;
const MARCH_HALT_TURN_RAD = Math.PI / 3;
const MARCH_REPATH_TICKS = TICK_RATE / 2;
const MARCH_FOLD_TICKS = TICK_RATE / 2;
const MARCH_WIDEN_TICKS = TICK_RATE * 3;
const MARCH_WIDEN_MAX_TICKS = TICK_RATE * 8;
const MARCH_LOOKAHEAD_TILES = [0, 2, 4];
// After the anchor arrives, members still steer (no per-unit path) to their final slots; one within
// MARCH_SETTLE_PX of it, or everyone after MARCH_SETTLE_TICKS, is handed to the old rally / arrival logic.
const MARCH_SETTLE_PX = TILE_SIZE;
const MARCH_SETTLE_TICKS = TICK_RATE * 10;
const MARCH_LAG_SLOW_FACTOR = 0.4;
const MARCH_FORM_MAX_TICKS = TICK_RATE * 5;

// Units steering in a march this tick -> their moving slot (returnToRally steers them straight at it; their rally
// point stays the final slot, so everything reading rallyX / rallyY sees the destination as before), and their
// per-unit repath throttle.
export const marchSteer = new Map<string, { x: number; y: number } | ColumnSteer>();
const marchRepathAt = new Map<string, number>();

const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function walkablePx(x: number, y: number): boolean {
  return isWalkableTile(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
}
function lineWalkable(ax: number, ay: number, bx: number, by: number): boolean {
  return groundLineClear({x:ax,y:ay},{x:bx,y:by});
}

// Local offsets of the slots: ox across (left of the facing), oy along it (forward), relative to (x, y).
export function slotOffsets(targets: Map<string, { x: number; y: number }>, x: number, y: number, facing: number) {
  const fx = Math.cos(facing), fy = Math.sin(facing);
  const out = new Map<string, { ox: number; oy: number }>();
  for (const [id, s] of targets) {
    const dx = s.x - x, dy = s.y - y;
    out.set(id, { ox: dx * -fy + dy * fx, oy: dx * fx + dy * fy });
  }
  return out;
}
export function slotPoint(o: { ox: number; oy: number }, x: number, y: number, facing: number) {
  const fx = Math.cos(facing), fy = Math.sin(facing);
  return { x: x - fy * o.ox + fx * o.oy, y: y + fx * o.ox + fy * o.oy };
}

export function stopFormationMarch(g: OrderGroup) {
  g.march = undefined;
}

// Starts the march of `members` to their slots `targets` (raw) / `finals` (bank-snapped) formed at (x, y) facing
// `facing`. False = too short / too few: the caller dispatches the old way.
export function startFormationMarch(g: OrderGroup, members: Colonist[], targets: Map<string, { x: number; y: number }>, finals: Map<string, { x: number; y: number }>, x: number, y: number, facing: number): boolean {
  g.march = undefined;
  // A routed regiment flees as individuals.
  if (members.length < 2 || members.some((c) => routedUnits.has(c.id))) return false;
  let cx = 0, cy = 0, speed = Infinity;
  for (const c of members) {
    cx += c.x;
    cy += c.y;
    speed = Math.min(speed, unitStats(c).speed * formationSpeedMult(c));
  }
  cx /= members.length;
  cy /= members.length;
  if (!(speed > 0)) return false;
  const offsets = slotOffsets(targets, x, y, facing);
  let mox = 0, moy = 0;
  for (const o of offsets.values()) {
    mox += o.ox;
    moy += o.oy;
  }
  mox /= offsets.size;
  moy /= offsets.size;
  // The start anchor: where the block's centre is now, heading for the destination.
  const heading = Math.atan2(y - cy, x - cx);
  const s0 = slotPoint({ ox: -mox, oy: -moy }, cx, cy, heading);
  if (Math.hypot(x - s0.x, y - s0.y) < MARCH_MIN_TILES * TILE_SIZE) return false;
  // One route for the anchor (from a walkable tile near the centre), string-pulled to its corners.
  const startTile = walkablePx(s0.x, s0.y) ? tileOfPixel(s0.x, s0.y) : walkablePx(cx, cy) ? tileOfPixel(cx, cy) : tileOfPixel(members[0].x, members[0].y);
  // Q4c.4: a block does not cross a river in step: where the way goes by ferry, each finds it for itself.
  if (ferryHop.running() && hasHop(findPath(startTile, tileOfPixel(x, y)) ?? [])) return false;
  const groundRoute=findGroundRoute({x:s0.x,y:s0.y},{x,y});
  const route = groundRoute ? null : findPath(startTile, tileOfPixel(x, y));
  const pts: { x: number; y: number }[] = groundRoute ? groundRoute.slice(1) : route ? route.map((t) => tileToPixelCenter(t)) : [];
  if(!groundRoute)pts.push({ x, y });
  const path: { x: number; y: number }[] = [];
  let from = { x: s0.x, y: s0.y };
  for (let i = 0; i < pts.length; i++) {
    if (i === pts.length - 1 || !lineWalkable(from.x, from.y, pts[i + 1].x, pts[i + 1].y)) {
      path.push(pts[i]);
      from = pts[i];
    }
  }
  g.march = {
    offsets, finals, path, ax: s0.x, ay: s0.y, heading, facing, fold: 1, formed: false, since: state.cycleTick, foldWant: 1, foldSince: state.cycleTick,
    // A retreat runs RETREAT_SPEED_FACTOR faster (its members' speed is scaled the same in updateGuardColonist).
    speed: speed * MARCH_SPEED_FACTOR * (g.current?.kind === "retreat" ? RETREAT_SPEED_FACTOR : 1),
    lagSince: new Map(), halfWidth: Math.max(TILE_SIZE, ...Array.from(offsets.values(), (o) => Math.abs(o.ox))),
    depth: Math.max(TILE_SIZE, ...Array.from(offsets.values(), (o) => Math.abs(o.oy - moy) * 2)),
  };
  if(needsTravelColumn([{x:s0.x,y:s0.y},...path],g.march.halfWidth))beginColumn(g.march,members);
  return true;
}

function beginColumn(m:FormationMarch,members:Colonist[]):boolean {
 const goal=m.path[m.path.length-1];if(!goal)return false;
 let leader=members[0],best=Infinity;
 for(const c of members){const d=(c.x-m.ax)**2+(c.y-m.ay)**2;if(d<best&&bodyFitsPixel(c.x,c.y,COLONIST_BODY_RADIUS)){best=d;leader=c;}}
 const route=findGroundRoute({x:leader.x,y:leader.y},goal);
 if(!route)return false;
 m.column=createTravelColumn(members,route);m.path=route.slice(1);m.fold=Math.max(2,m.fold);m.formed=true;
 return true;
}
function updateColumnMarch(g:OrderGroup,m:FormationMarch,members:Colonist[]) {
 const column=m.column!,byId=new Map(members.map(c=>[c.id,c]));
 // Fighting and new orders use the existing order/combat rules, without keeping a forced file.
 if(g.engaged||members.some(c=>c.targetMobId||c.targetHearthId)){g.march=undefined;return;}
 column.ids=column.ids.filter(id=>byId.has(id));
 for(const c of members)rememberTrail(column,c);
 let leader=byId.get(column.ids[0]);
 if(!leader){g.march=undefined;return;}
 const end=column.route[column.route.length-1];
 // The head leaves the file for its original final slot. The next soldier then leads the remaining
 // few metres; this drains the whole column instead of leaving its tail permanently short of goal.
 if(Math.hypot(leader.x-end.x,leader.y-end.y)<5){
  const final=m.finals.get(leader.id);m.offsets.delete(leader.id);clearColumnDetour(leader);if(final)rallyUnit(leader,final.x,final.y,g.id);
  column.ids.shift();column.trails.delete(leader.id);leader=byId.get(column.ids[0]);
  if(!leader){g.march=undefined;return;}
 }
 while(column.cursor<column.route.length-1&&Math.hypot(leader.x-column.route[column.cursor].x,leader.y-column.route[column.cursor].y)<5)column.cursor++;
 if(column.lastLeader!==leader.id){column.lastLeader=leader.id;column.blockedSince=undefined;}
 else if(Math.hypot(leader.x-(column.lastX??leader.x),leader.y-(column.lastY??leader.y))<.1){
  column.blockedSince??=state.cycleTick;
  if(state.cycleTick-column.blockedSince>TICK_RATE&&state.cycleTick>=column.repathAt){
   column.repathAt=state.cycleTick+TICK_RATE;const route=findGroundRoute({x:leader.x,y:leader.y},end);
   if(route){column.route=route;column.cursor=1;m.path=route.slice(1);column.blockedSince=undefined;}
  }
 }else column.blockedSince=undefined;
 column.lastX=leader.x;column.lastY=leader.y;
 m.ax=leader.x;m.ay=leader.y;m.waiting=false;m.lagging=0;
 const next=column.route[column.cursor]??end;m.heading=Math.atan2(next.y-leader.y,next.x-leader.x);
 marchSteer.set(leader.id,{...next,column});squadMarchSpeed.set(leader.id,m.speed);
 for(let n=1;n<column.ids.length;n++){
  const c=byId.get(column.ids[n])!,previous=byId.get(column.ids[n-1])!;
  const target=followTrail(column,previous);marchSteer.set(c.id,{...target,column,previous});c.squadId=null;
  squadMarchSpeed.set(c.id,m.speed*Math.min(1.25,Math.max(.8,Math.hypot(c.x-previous.x,c.y-previous.y)/(COLONIST_BODY_RADIUS*2+3))));
 }
}

// The corridor half-width (px) across the heading at the anchor, up to `max`: out to the first run of
// MARCH_WALL_TILES blocked tiles on either side (a lone tree or post is stepped round, not a choke).
const MARCH_WALL_TILES = 3;
function corridorHalfWidth(ax: number, ay: number, heading: number, max: number): number {
  const lx = -Math.sin(heading), ly = Math.cos(heading);
  const stepPx = TILE_SIZE / 2;
  let half = max;
  for (const side of [1, -1]) {
    let run = 0;
    for (let d = stepPx; d <= max + MARCH_WALL_TILES * TILE_SIZE; d += stepPx) {
      if (walkablePx(ax + lx * d * side, ay + ly * d * side)) {
        run = 0;
      } else if (++run >= MARCH_WALL_TILES * 2) {
        half = Math.min(half, d - run * stepPx);
        break;
      }
    }
  }
  return Math.max(TILE_SIZE / 2, half);
}

// The offset of a slot with the block folded into `fold` strips (strip j of the files walks j depths behind).
function foldedOffset(o: { ox: number; oy: number }, fold: number, halfWidth: number, depth: number) {
  if (fold <= 1) return o;
  const strip = (2 * halfWidth) / fold;
  const j = Math.min(fold - 1, Math.max(0, Math.floor((o.ox + halfWidth) / strip)));
  return { ox: o.ox + halfWidth - j * strip - strip / 2, oy: o.oy - j * (depth + TILE_SIZE / 2) };
}

// Per tick, after updateSquadMarch: moves every marching group's anchor and its members' slot targets.
export function updateFormationMarch() {
  marchSteer.clear();
  for (const g of orderGroups.values()) {
    const m = g.march;
    if (!m) continue;
    const members: Colonist[] = [];
    for (const id of g.unitIds) {
      const c = colonists.get(id);
      if (c && m.offsets.has(id)) members.push(c);
    }
    if (members.length === 0) {
      g.march = undefined;
      continue;
    }
    if(m.column){updateColumnMarch(g,m,members);continue;}
    if(state.cycleTick>=(m.columnCheckAt??0)){
      m.columnCheckAt=state.cycleTick+TICK_RATE/2;
      if(needsTravelColumn([{x:m.ax,y:m.ay},...m.path],m.halfWidth)&&beginColumn(m,members)){updateColumnMarch(g,m,members);continue;}
    }
    if (m.settleSince !== undefined) {
      settleMarch(g, m, members);
      continue;
    }
    // Heading: toward the next corner; over the last two tiles, the final facing.
    const wp = m.path[0];
    const toGo = Math.hypot(wp.x - m.ax, wp.y - m.ay);
    const last = m.path.length === 1;
    const want = last && toGo < TILE_SIZE * 2 ? m.facing : toGo > 0.5 ? Math.atan2(wp.y - m.ay, wp.x - m.ax) : m.heading;
    const off = angleDiff(want, m.heading);
    const turn = MARCH_TURN_RAD_PER_S * dt;
    m.heading = Math.abs(off) <= turn ? want : m.heading + Math.sign(off) * turn;
    // Narrowing: fold the files into strips when the corridor (at the anchor and MARCH_LOOKAHEAD_TILES ahead) is
    // narrower than the block. Folding applies once wanted for MARCH_FOLD_TICKS; widening only once wanted for as
    // long as the folded column takes to clear the choke (MARCH_WIDEN_TICKS to MARCH_WIDEN_MAX_TICKS), so a ragged forest edge does not
    // re-shuffle the block every second. Over the window the least change wanted is the one applied.
    let corridor = Infinity;
    const hx0 = Math.cos(m.heading), hy0 = Math.sin(m.heading);
    for (const ahead of MARCH_LOOKAHEAD_TILES) {
      corridor = Math.min(corridor, corridorHalfWidth(m.ax + hx0 * ahead * TILE_SIZE, m.ay + hy0 * ahead * TILE_SIZE, m.heading, m.halfWidth + TILE_SIZE / 2));
    }
    const fold = Math.max(1, Math.min(8, Math.ceil(m.halfWidth / Math.max(TILE_SIZE / 2, corridor))));
    if (fold === m.fold || (fold > m.fold) !== (m.foldWant > m.fold)) {
      m.foldWant = fold;
      m.foldSince = state.cycleTick;
    } else {
      m.foldWant = fold > m.fold ? Math.min(m.foldWant, fold) : Math.max(m.foldWant, fold);
      const column = ((m.fold - 1) * (m.depth + TILE_SIZE / 2)) / Math.max(1, m.speed);
      const need = fold > m.fold ? MARCH_FOLD_TICKS : Math.min(MARCH_WIDEN_MAX_TICKS, Math.max(MARCH_WIDEN_TICKS, column * TICK_RATE));
      if (state.cycleTick - m.foldSince >= need) {
        m.fold = m.foldWant;
        m.foldSince = state.cycleTick;
      }
    }
    // Lag: who is behind its slot (stragglers excluded after MARCH_STRAGGLE_TICKS).
    let lagging = 0, counted = 0;
    const targets: { c: Colonist; x: number; y: number; d: number }[] = [];
    for (const c of members) {
      const p = slotPoint(foldedOffset(m.offsets.get(c.id)!, m.fold, m.halfWidth, m.depth), m.ax, m.ay, m.heading);
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      targets.push({ c, x: p.x, y: p.y, d });
      if (c.targetMobId) continue;
      const since = m.lagSince.get(c.id);
      if (d > MARCH_LAG_PX) {
        if (since === undefined) m.lagSince.set(c.id, state.cycleTick);
        else if (state.cycleTick - since >= MARCH_STRAGGLE_TICKS && d > MARCH_STRAGGLER_PX) continue;
        lagging++;
      } else if (since !== undefined) {
        m.lagSince.delete(c.id);
      }
      counted++;
    }
    // Not yet formed up: the anchor waits for the block; formed, a lagging block only slows it (a re-fold or a
    // choke must not freeze the march).
    const lag = lagging > Math.max(0, counted * MARCH_WAIT_FRACTION);
    // A block that cannot form up (members stuck between the lag and straggler distances) goes after MARCH_FORM_MAX_TICKS.
    if (!lag || state.cycleTick - m.since >= MARCH_FORM_MAX_TICKS) m.formed = true;
    const wait = (lag && !m.formed) || Math.abs(angleDiff(want, m.heading)) > MARCH_HALT_TURN_RAD;
    m.lagging = lagging;
    m.waiting = wait;
    if (!wait) {
      let step = m.speed * dt * (lag ? MARCH_LAG_SLOW_FACTOR : 1);
      while (step > 0 && m.path.length > 0) {
        const p = m.path[0];
        const d = Math.hypot(p.x - m.ax, p.y - m.ay);
        if (d <= step) {
          m.ax = p.x;
          m.ay = p.y;
          step -= d;
          if (m.path.length === 1) break;
          m.path.shift();
        } else {
          m.ax += ((p.x - m.ax) / d) * step;
          m.ay += ((p.y - m.ay) / d) * step;
          step = 0;
        }
      }
    }
    const dest = m.path[m.path.length - 1];
    if (m.path.length === 1 && Math.hypot(dest.x - m.ax, dest.y - m.ay) < 0.5 && Math.abs(angleDiff(m.facing, m.heading)) < 0.01) {
      // Arrived: the members settle into their final slots (settleMarch), then the old arrival logic takes over.
      m.settleSince = state.cycleTick;
      settleMarch(g, m, members);
      continue;
    }
    const hx = Math.cos(m.heading), hy = Math.sin(m.heading);
    for (const t of targets) {
      const c = t.c;
      const x = clamp(t.x, 1, state.WORLD_TILES_X * TILE_SIZE - 1);
      const y = clamp(t.y, 1, state.WORLD_TILES_Y * TILE_SIZE - 1);
      c.squadId = null;
      marchSteer.set(c.id, { x, y });
      // Catch-up: behind its slot runs at +25%, ahead slows, else block speed.
      const along = (c.x - x) * hx + (c.y - y) * hy;
      const f = t.d > MARCH_TOL_PX ? (along < 0 ? MARCH_CATCHUP_FACTOR : MARCH_AHEAD_FACTOR) : 1;
      squadMarchSpeed.set(c.id, m.speed * f);
    }
  }
}

// The anchor has arrived: members steer straight at their final (bank-snapped) slots; a member within
// MARCH_SETTLE_PX (or everyone after MARCH_SETTLE_TICKS) is handed to the old rally logic (a short straight-in, no
// path search for 1000 units in one tick).
function settleMarch(g: OrderGroup, m: FormationMarch, members: Colonist[]) {
  const timeUp = state.cycleTick - m.settleSince! >= MARCH_SETTLE_TICKS;
  for (const c of members) {
    const s = m.finals.get(c.id);
    if (!s || timeUp || Math.hypot(s.x - c.x, s.y - c.y) <= MARCH_SETTLE_PX) {
      m.offsets.delete(c.id);
      marchRepathAt.delete(c.id);
      if (s) rallyUnit(c, s.x, s.y, g.id);
      continue;
    }
    c.squadId = null;
    marchSteer.set(c.id, s);
    squadMarchSpeed.set(c.id, m.speed);
  }
  if (m.offsets.size === 0) g.march = undefined;
}

// returnToRally for a marching member: straight at its moving slot (true = handled). A blocked straight step falls
// back to the member's own path (re-planned at most every MARCH_REPATH_TICKS).
export function marchSteerStep(c: Colonist, dt: number, speed: number): boolean {
  const t = marchSteer.get(c.id);
  if (!t) {clearColumnDetour(c,true);return false;}
  if("column" in t){stepTravelColumn(c,t,dt,speed);return true;}
  const dx = t.x - c.x, dy = t.y - c.y;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (dist <= step) {
    if (canStepPixel(c.x,c.y,t.x,t.y)) {
      c.x = t.x;
      c.y = t.y;
      c.path = [];
    }
    c.state = "returning";
    return true;
  }
  // Straight, else sliding along one axis (round a lone tree / corner), else its own path.
  const sx = (dx / dist) * step, sy = (dy / dist) * step;
  for (const [mx, my] of [[sx, sy], [Math.sign(sx) * Math.min(step, Math.abs(dx)), 0], [0, Math.sign(sy) * Math.min(step, Math.abs(dy))]]) {
    if ((mx === 0 && my === 0) || !canStepPixel(c.x,c.y,c.x+mx,c.y+my)) continue;
    c.x += mx;
    c.y += my;
    c.path = [];
    c.state = "returning";
    return true;
  }
  if (c.path.length === 0 && state.cycleTick >= (marchRepathAt.get(c.id) ?? 0)) {
    marchRepathAt.set(c.id, state.cycleTick + MARCH_REPATH_TICKS);
    const goal = walkablePx(t.x, t.y) ? tileOfPixel(t.x, t.y) : findAdjacentWalkable(Math.floor(t.x / TILE_SIZE), Math.floor(t.y / TILE_SIZE));
    c.path = (goal && findPath(tileOfPixel(c.x, c.y), goal)) || [];
  }
  if (c.path.length > 0) advanceAlongPath(c, dt, speed);
  c.state = "returning";
  return true;
}

// ---- Phase 3: contact lines (docs PLAN-large-battles.md §3) ----
// Spatial buckets of mobs and soldiers (GRID_CELL_PX), rebuilt lazily once per tick: target scans read the cells
// near them instead of every unit on the map. A query returns a superset (GRID_SLACK_PX covers movement since the
// rebuild); callers keep their exact distance tests, so results only differ on exact ties.
const GRID_CELL_PX = TILE_SIZE * 4;
const GRID_SLACK_PX = TILE_SIZE;
type Grid<T> = { tick: number; cells: Map<number, T[]> };
const mobGrid: Grid<Mob> = { tick: -1, cells: new Map() };
const colonistGrid: Grid<Colonist> = { tick: -1, cells: new Map() };
const cellKey = (cx: number, cy: number) => (cy + 1) * 65536 + (cx + 1);
function rebuild<T extends { x: number; y: number }>(g: Grid<T>, all: Iterable<T>) {
  g.tick = state.cycleTick;
  g.cells.clear();
  for (const u of all) {
    const k = cellKey(Math.floor(u.x / GRID_CELL_PX), Math.floor(u.y / GRID_CELL_PX));
    const list = g.cells.get(k);
    if (list) list.push(u);
    else g.cells.set(k, [u]);
  }
}
function near<T extends { id: string; x: number; y: number }>(g: Grid<T>, live: Map<string, T>, x: number, y: number, r: number): T[] {
  if (g.tick !== state.cycleTick) rebuild(g, live.values());
  const out: T[] = [];
  const rr = r + GRID_SLACK_PX;
  const x0 = Math.floor((x - rr) / GRID_CELL_PX), x1 = Math.floor((x + rr) / GRID_CELL_PX);
  const y0 = Math.floor((y - rr) / GRID_CELL_PX), y1 = Math.floor((y + rr) / GRID_CELL_PX);
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const list = g.cells.get(cellKey(cx, cy));
      if (!list) continue;
      for (const u of list) if (live.get(u.id) === u) out.push(u);
    }
  }
  return out;
}
// Mobs / colonists within about `r` px of (x, y) (a superset: filter by exact distance).
export const mobsNear = (x: number, y: number, r: number) => near(mobGrid, mobs, x, y, r);
export const colonistsNear = (x: number, y: number, r: number) => near(colonistGrid, colonists, x, y, r);

// ENGAGEMENT EDGES. Per brain tick, a regiment of at least EDGE_MIN_MEMBERS whose nearest hostile regiment's front
// is within EDGE_CONTACT_TILES of its own front gets an edge (midpoint + normal toward the enemy) and pairs its
// melee front rank (within FRONT_DEPTH_PX of the front-most member) with the opposing front rank: each soldier to
// the nearest foe on the edge that has fewer than EDGE_PAIR_CAP partners. pickGuardTarget / pickMobTarget take the
// pair when it is still valid (O(1)) and only scan otherwise. Small skirmishes (below EDGE_MIN_MEMBERS) are unchanged.
const EDGE_MIN_MEMBERS = 12;
const EDGE_CONTACT_TILES = 6;
const FRONT_DEPTH_PX = TILE_SIZE * 1.25;
const EDGE_PAIR_CAP = 2;
// unit id (colonist or mob) -> its paired foe's id; per regiment, the ids it paired (cleared on its next tick).
const pairedTarget = new Map<string, string>();
const pairsOf = new Map<string, string[]>();
export const pairedTargetOf = (id: string) => pairedTarget.get(id);

// Phase 4, VOLLEYS: a regiment's ranged members (rangeOf > 0) each get a target in the foe regiment within their
// range, spread at most RANGED_PAIR_CAP to a foe (nearest first): the regiment shoots at the regiment it faces,
// across its whole depth, instead of every archer picking the nearest mob. Runs for any regiment of at least
// VOLLEY_MIN_MEMBERS, before contact; the pickers take a volley pair only while it is in range.
const VOLLEY_MIN_MEMBERS = 4;
const RANGED_PAIR_CAP = 3;
type Body = { id: string; x: number; y: number };
function updateVolleys<A extends Body, B extends Body>(r: BattleRegiment, own: A[], foes: B[], rangeOf: (a: A) => number, foeOk: (b: B) => boolean, ids: string[]) {
  r.volleys = 0;
  if (own.length < VOLLEY_MIN_MEMBERS || foes.length === 0) return;
  const shooters = own.filter((a) => rangeOf(a) > 0);
  if (shooters.length === 0) return;
  const targets = foes.filter(foeOk);
  const load = new Array<number>(targets.length).fill(0);
  for (const a of shooters) {
    const range = rangeOf(a);
    let best = -1, bestD = range;
    for (let i = 0; i < targets.length; i++) {
      if (load[i] >= RANGED_PAIR_CAP) continue;
      const dd = Math.hypot(targets[i].x - a.x, targets[i].y - a.y);
      if (dd <= bestD) {
        bestD = dd;
        best = i;
      }
    }
    if (best < 0) continue;
    load[best]++;
    pairedTarget.set(a.id, targets[best].id);
    ids.push(a.id);
    r.volleys++;
  }
}

function updateEdge<A extends Body, B extends Body>(r: BattleRegiment, own: A[], foes: B[], frontOk: (a: A) => boolean, foeOk: (b: B) => boolean, rangeOf: (a: A) => number) {
  for (const id of pairsOf.get(r.id) ?? []) pairedTarget.delete(id);
  pairsOf.delete(r.id);
  r.edge = null;
  const o = r.targetRegimentId ? battleRegiments.get(r.targetRegimentId) : undefined;
  const ids: string[] = [];
  if (o) updateVolleys(r, own, foes, rangeOf, foeOk, ids);
  if (ids.length > 0) pairsOf.set(r.id, ids);
  if (!o || own.length < EDGE_MIN_MEMBERS || foes.length === 0) return;
  let nx = o.anchorX - r.anchorX, ny = o.anchorY - r.anchorY;
  const d = Math.hypot(nx, ny);
  if (d < 1) return;
  nx /= d;
  ny /= d;
  const proj = (u: Body) => u.x * nx + u.y * ny;
  let ownFront = -Infinity, foeFront = Infinity;
  for (const a of own) ownFront = Math.max(ownFront, proj(a));
  for (const b of foes) foeFront = Math.min(foeFront, proj(b));
  if (foeFront - ownFront > EDGE_CONTACT_TILES * TILE_SIZE) return;
  const mid = (ownFront + foeFront) / 2;
  // The edge point: the regiment's anchor moved onto the midline.
  const ap = proj({ id: "", x: r.anchorX, y: r.anchorY });
  r.edge = { x: r.anchorX + nx * (mid - ap), y: r.anchorY + ny * (mid - ap), nx, ny, foe: o.id, pairs: 0 };
  const front = own.filter((a) => proj(a) >= ownFront - FRONT_DEPTH_PX && frontOk(a));
  const theirs = foes.filter((b) => proj(b) <= foeFront + FRONT_DEPTH_PX && foeOk(b));
  if (front.length === 0 || theirs.length === 0) return;
  const load = new Array<number>(theirs.length).fill(0);
  const volleys = ids.length;
  for (const a of front) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < theirs.length; i++) {
      if (load[i] >= EDGE_PAIR_CAP) continue;
      const dd = Math.hypot(theirs[i].x - a.x, theirs[i].y - a.y);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    if (best < 0) break;
    load[best]++;
    pairedTarget.set(a.id, theirs[best].id);
    ids.push(a.id);
  }
  pairsOf.set(r.id, ids);
  r.edge.pairs = ids.length - volleys;
}

// Called from brainTick: player regiments pair their melee soldiers, mob regiments their melee mobs.
function clanEdge(r: BattleRegiment, members: Colonist[]) {
  const foes = r.targetRegimentId ? (npcMembers.get(r.targetRegimentId) ?? []).filter((m) => mobs.has(m.id) && m.hp > 0) : [];
  updateEdge(r, members, foes,
    (c) => unitStats(c).melee && !routedUnits.has(c.id) && !commandedTargets.has(c.id),
    (m) => !m.passive && m.tactic !== "rout" && m.tactic !== "leave" && !isWithdrawingMob(m),
    (c) => {
      const st = unitStats(c);
      return st.melee || c.holdFire || c.kind === "catapult" || routedUnits.has(c.id) || commandedTargets.has(c.id) ? 0 : st.range;
    });
}
function npcEdge(r: BattleRegiment, members: Mob[]) {
  const o = r.targetRegimentId ? battleRegiments.get(r.targetRegimentId) : undefined;
  const foes = o && o.owner.kind === "clan" ? (groupMembersOf.get(o.id) ?? []).filter((c) => colonists.has(c.id)) : [];
  updateEdge(r, members, foes, (m) => m.melee && !m.passive, (c) => !routedUnits.has(c.id), (m) => (m.melee || m.passive ? 0 : m.range));
}

// FLANK / REAR. A blow on a member of a formed regiment (at least FLANK_MIN_MEMBERS, not routing) from outside its
// front arc hits harder: front (within 60 deg of its facing) x1, flank x1.25, rear (beyond 120 deg) x1.5.
const FLANK_MIN_MEMBERS = 6;
export const FLANK_MULT = 1.25;
export const REAR_MULT = 1.5;
const COS_60 = 0.5;
function regimentFacing(id: string | null | undefined): number | null {
  const r = id ? battleRegiments.get(id) : undefined;
  if (!r || r.memberIds.length < FLANK_MIN_MEMBERS || r.state === "routing") return null;
  // An enemy band with nobody to face yet has no flank; nor has a group of soldiers never given a facing.
  if (!r.faced) return null;
  return r.facing;
}
export function directionMult(fromX: number, fromY: number, def: { x: number; y: number }, facing: number | null): number {
  if (facing === null) return 1;
  const dx = fromX - def.x, dy = fromY - def.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return 1;
  const cos = (dx * Math.cos(facing) + dy * Math.sin(facing)) / d;
  return cos >= COS_60 ? 1 : cos <= -COS_60 ? REAR_MULT : FLANK_MULT;
}
// The multiplier for a blow from (fromX, fromY) on a soldier / on a mob.
export function directionMultOnColonist(fromX: number, fromY: number, c: Colonist): number {
  return directionMult(fromX, fromY, c, regimentFacing(orderGroupOfUnit.get(c.id)?.id));
}
export function directionMultOnMob(fromX: number, fromY: number, m: Mob): number {
  const key = regimentKey(m);
  return directionMult(fromX, fromY, m, regimentFacing(key ? "n:" + key : null));
}

// Q4.12 FORMATIONS. What a formed regiment's shape does to a blow on one of its members (constants FORMATION_*): a
// shield wall (its melee members) turns most arrows and some blows from its front arc; loose order lets fewer arrows
// find a man and more blows land on one alone. Not formed (regimentFacing null: under FLANK_MIN_MEMBERS, routing, an
// enemy band facing nobody): no effect. `dir` is directionMult's answer for the same blow (1 = frontal).
export function formationTakenMult(shape: string | undefined, dir: number, missile: boolean, defMelee: boolean): number {
  if (shape === "shieldWall") {
    if (dir !== 1 || !defMelee) return 1;
    return missile ? FORMATION_SHIELD_WALL_FRONT_MISSILE : FORMATION_SHIELD_WALL_FRONT_MELEE;
  }
  if (shape === "loose") return missile ? FORMATION_LOOSE_MISSILE : FORMATION_LOOSE_MELEE;
  return 1;
}
// The whole multiplier for a blow on a soldier / a mob (flank / rear x formation), and the morale it costs: a blow on
// the flank or rear of a formed regiment shakes it (tactics.ts noteFlankHit*, by attack angle against its facing).
// The damage multiplier goes by the struck man (which way he faces); the morale by where the attacker stands against
// the whole formation (an enemy that has pushed into the ranks of a melee is at its front, not on its flank).
export function blowMultOnColonist(fromX: number, fromY: number, c: Colonist, missile: boolean): number {
  const id = orderGroupOfUnit.get(c.id)?.id;
  const facing = regimentFacing(id);
  if (facing === null) return 1;
  const dir = directionMult(fromX, fromY, c, facing);
  const side = formationSide(battleRegiments.get(id!)!, fromX, fromY);
  if (side !== "front") noteFlankHitOnColonist(c, side === "rear");
  return dir * formationTakenMult(c.shape, dir, missile, unitStats(c).melee);
}
export function blowMultOnMob(fromX: number, fromY: number, m: Mob, missile: boolean): number {
  const key = regimentKey(m);
  const id = key ? "n:" + key : null;
  const facing = regimentFacing(id);
  if (facing === null) return 1;
  const r = battleRegiments.get(id!)!;
  const dir = directionMult(fromX, fromY, m, facing);
  const side = formationSide(r, fromX, fromY);
  if (side !== "front") noteFlankHitOnMob(m, side === "rear");
  return dir * formationTakenMult(r.shape, dir, missile, m.melee);
}
// Q4.12: where (x, y) lies against a formed regiment's formation (r.side: front centre, half width, depth): behind its
// back rank (FORMATION_SIDE_MARGIN_TILES clear of it) = rear; beside its ends and not ahead of its front = flank;
// anything else (ahead of it, or in among its ranks) = front.
const FORMATION_SIDE_MARGIN_TILES = 1;
export function formationSide(r: BattleRegiment, x: number, y: number): "front" | "flank" | "rear" {
  const s = r.side;
  if (!s) return "front";
  const fx = Math.cos(r.facing), fy = Math.sin(r.facing);
  const dx = x - s.x, dy = y - s.y;
  const along = dx * fx + dy * fy;
  const lat = Math.abs(dx * -fy + dy * fx);
  const m = FORMATION_SIDE_MARGIN_TILES * TILE_SIZE;
  if (along < -s.depth - m) return "rear";
  if (lat > s.halfWidth + m && along <= 0) return "flank";
  return "front";
}
// A shield wall moves at SHIELD_WALL_SPEED_MULT (only melee units can be set to one: orders.ts handleRegimentSettings).
export function formationSpeedMult(c: Colonist): number {
  return c.shape === "shieldWall" ? SHIELD_WALL_SPEED_MULT : 1;
}
// Q4.12: an enemy band picks its own formation each brain tick. A band of mostly melee troops holding its ground (a
// camp's garrison, a band sheltering or holding a choke) that is being shot at from beyond reach (the regiment it faces
// is a third or more archers, none of them within SHIELD_WALL_REACH_TILES) locks shields; otherwise it fights in line.
// state.testNpcFormation (tests) overrides it.
const SHIELD_WALL_REACH_TILES = 2.5;
function npcFormation(r: BattleRegiment, members: Mob[]): string {
  const forced = state.testNpcFormation?.get(r.id.slice(2));
  if (forced) return forced;
  if (!r.targetRegimentId || r.state === "routing") return "line";
  const holding = r.owner.kind === "npc" && (r.owner.siteId !== null || r.state === "shelter" || regiments.get(r.id.slice(2))?.plan?.id === "hold_choke");
  if (!holding) return "line";
  const foes = groupMembersOf.get(r.targetRegimentId);
  if (!foes || foes.length === 0) return "line";
  let ranged = 0;
  let near = Infinity;
  for (const c of foes) {
    if (!unitStats(c).melee) ranged++;
    near = Math.min(near, Math.hypot(c.x - r.anchorX, c.y - r.anchorY));
  }
  if (ranged * 3 < foes.length) return "line";
  let melee = 0;
  let spread = 0;
  for (const m of members) {
    if (m.melee) melee++;
    spread = Math.max(spread, Math.hypot(m.x - r.anchorX, m.y - r.anchorY));
  }
  if (melee * 2 <= members.length || near - spread <= SHIELD_WALL_REACH_TILES * TILE_SIZE) return "line";
  return "shieldWall";
}

// Phase 4, ANTI-CAVALRY: a spear / pike in a formed regiment (regimentFacing set) struck from its front arc is
// braced: a charging rider gets no charge bonus on it (mobs.ts). Spears / pikes already hit riders harder
// (GOBLIN_RIDER_DAMAGE_TAKEN) and town spearmen hit the player's cavalry harder (MOB_ANTI_CAVALRY_MULT).
export function bracedAgainst(fromX: number, fromY: number, c: Colonist): boolean {
  if (c.kind !== "spearman" && c.kind !== "pikeman") return false;
  const facing = regimentFacing(orderGroupOfUnit.get(c.id)?.id);
  return facing !== null && directionMult(fromX, fromY, c, facing) === 1;
}

// Phase 4, SKIRMISH: a regiment of skirmishing ranged soldiers only falls back SKIRMISH_STEP_TILES as a block
// (formGroupAt: the same slots and facing) when a foe melee unit comes within SKIRMISH_KITE_TILES of its edge, at
// most every SKIRMISH_STEP_TICKS and no further than SKIRMISH_DRIFT_TILES from where its order formed it; only
// while standing (no order, hold, or a finished move). Single archers still kite on their own (units.ts kiteStep).
const SKIRMISH_STEP_TILES = 3;
const SKIRMISH_STEP_TICKS = TICK_RATE * 2;
function skirmishFallBack(r: BattleRegiment, g: OrderGroup, members: Colonist[]) {
  if (!g.lastAt || g.march || members.length < VOLLEY_MIN_MEMBERS) return;
  const o = g.current;
  if (o && o.kind !== "hold" && o.kind !== "move") return;
  if (state.cycleTick - (g.skirmishAt ?? -Infinity) < SKIRMISH_STEP_TICKS) return;
  if (!members.every((c) => c.skirmish && !unitStats(c).melee && c.kind !== "catapult" && !routedUnits.has(c.id))) return;
  const foes = r.targetRegimentId ? npcMembers.get(r.targetRegimentId) : undefined;
  if (!foes) return;
  let radius = 0;
  for (const c of members) radius = Math.max(radius, Math.hypot(c.x - r.anchorX, c.y - r.anchorY));
  let threat: Mob | null = null;
  let best = radius + SKIRMISH_KITE_TILES * TILE_SIZE;
  for (const m of foes) {
    if (!m.melee || m.passive || m.hp <= 0 || m.tactic === "rout" || m.tactic === "leave" || isWithdrawingMob(m)) continue;
    const d = Math.hypot(m.x - r.anchorX, m.y - r.anchorY);
    if (d < best) {
      best = d;
      threat = m;
    }
  }
  if (!threat || best < 1) return;
  const from = (g.skirmishFrom ??= { ...g.lastAt });
  const k = (SKIRMISH_STEP_TILES * TILE_SIZE) / best;
  const x = g.lastAt.x + (r.anchorX - threat.x) * k;
  const y = g.lastAt.y + (r.anchorY - threat.y) * k;
  if (Math.hypot(x - from.x, y - from.y) > SKIRMISH_DRIFT_TILES * TILE_SIZE || !walkablePx(x, y)) return;
  g.skirmishAt = state.cycleTick;
  formGroupAt(g, members, x, y, g.facing, g.width);
  g.skirmishFrom = from;
}

// Phase 7 (LOD for huge fights): a mob of an engaged regiment with nothing in aggro range does not look for a
// building (each pick is Dijkstra searches: 2-3 s of a 30 s 1000 vs 1000 profile); it closes on the nearest
// soldier of the regiment its regiment fights (the rear ranks follow the front instead of wandering off).
export function regimentFoeFor(m: Mob): Colonist | null {
  const key = regimentKey(m);
  const r = key ? battleRegiments.get("n:" + key) : undefined;
  if (!r || !r.targetRegimentId || (r.state !== "engaged" && !r.edge)) return null;
  const foes = groupMembersOf.get(r.targetRegimentId);
  if (!foes) return null;
  let best: Colonist | null = null;
  let bestD = BRAIN_SCAN_TILES * TILE_SIZE;
  for (const c of foes) {
    if (c.hp <= 0 || colonists.get(c.id) !== c) continue;
    const d = Math.hypot(c.x - m.x, c.y - m.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
