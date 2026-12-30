// The hero under orders (James, 2026-12-30): in strategy mode the hero is commanded like a unit. A right-click walks them
// there or sends them at an enemy; left alone they hit back at whoever hurts them, without chasing. The client says with
// every input message whether the player is in strategy mode (`away`); back in adventure mode the keys have them again and
// the order is gone. Orders only steer the hero's own walk and swing (p.input, queuePlayerAttack), so speed, breath,
// cooldowns and collisions are those of play by hand.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { attackSpec, combatWeapon } from "@colony/shared/combatRules";
import { mobs, state } from "./state.js";
import type { Mob, Player } from "./types.js";
import { collidesAt, findAdjacentWalkable, isWalkableTile, walkPath } from "./pathfinding.js";
import { queuePlayerAttack } from "./playerCombat.js";
import { heroProfileOf } from "./heroes.js";
import { worldCombatSight } from "./worldPlayerStrike.js";
import { sendTo } from "./net.js";

const PROVOKED_TICKS = TICK_RATE * 5;
const REPLAN_TICKS = Math.round(TICK_RATE / 2);
const STUCK_TICKS = TICK_RATE;
const MAX_STUCK = 4;
const LOOK_AHEAD_TILES = 10;

type Order = { kind: "move"; x: number; y: number } | { kind: "attack"; targetId: string };
interface Led {
  order?: Order;
  path: { x: number; y: number }[]; // world px
  goal: string; plannedAt: number;
  hp: number; provokedUntil: number;
  fromX: number; fromY: number; movedAt: number; stuck: number;
}
const led = new WeakMap<Player, Led>();
export const heroLed = (p: Player) => led.has(p);
export const heroOrderOf = (p: Player) => led.get(p)?.order;

// Every input message. Away (strategy mode): the orders steer, not the keys.
export function heroInput(p: Player, dx: number, dy: number, away: boolean) {
  if (away && !p.interior) {
    if (!led.has(p)) { led.set(p, { path: [], goal: "", plannedAt: 0, hp: p.hp, provokedUntil: 0, fromX: p.x, fromY: p.y, movedAt: 0, stuck: 0 }); p.input = { dx: 0, dy: 0 }; }
    return;
  }
  led.delete(p);
  p.input = { dx, dy };
}

export function handleHeroOrder(p: Player, msg: { x?: unknown; y?: unknown; targetId?: unknown }) {
  const s = led.get(p);
  if (!s || p.dead || p.interior) return;
  s.path = []; s.goal = ""; s.stuck = 0; s.movedAt = state.spellTick;
  if (typeof msg.targetId === "string") {
    if (mobs.has(msg.targetId)) s.order = { kind: "attack", targetId: msg.targetId };
  } else if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
    const inside = (v: number, max: number) => Math.min(Math.max(v, TILE_SIZE / 2), max - TILE_SIZE / 2);
    s.order = { kind: "move", x: inside(msg.x as number, state.worldWidth), y: inside(msg.y as number, state.worldHeight) };
  } else s.order = undefined; // stop
}

const tileOf = (v: number) => Math.floor(v / TILE_SIZE);
const reachOf = (p: Player) => attackSpec(combatWeapon(heroProfileOf(p).equipment.weapon?.kind), false, false, 0).reach;
const fair = (m: Mob) => m.hp > 0 && !m.kind.startsWith("town");

function plan(p: Player, s: Led, x: number, y: number): boolean {
  s.plannedAt = state.spellTick;
  s.goal = `${tileOf(x)},${tileOf(y)}`;
  const open = isWalkableTile(tileOf(x), tileOf(y)), goal = open ? { x: tileOf(x), y: tileOf(y) } : findAdjacentWalkable(tileOf(x), tileOf(y));
  const tiles = goal && walkPath({ x: tileOf(p.x), y: tileOf(p.y) }, goal);
  if (!tiles) { s.path = []; return false; }
  s.path = tiles.map((t) => ({ x: (t.x + 0.5) * TILE_SIZE, y: (t.y + 0.5) * TILE_SIZE }));
  // The spot itself last, where a body fits.
  if (open && !collidesAt(x, y)) { s.path.pop(); s.path.push({ x, y }); }
  return true;
}
function clearLine(p: Player, to: { x: number; y: number }): boolean {
  const n = Math.ceil(Math.hypot(to.x - p.x, to.y - p.y) / 8);
  let x = p.x, y = p.y;
  for (let k = 1; k <= n; k++) {
    const nx = p.x + ((to.x - p.x) * k) / n, ny = p.y + ((to.y - p.y) * k) / n;
    if (collidesAt(nx, ny, x, y)) return false;
    x = nx; y = ny;
  }
  return true;
}
// Steers along the path; true at its end.
function walk(p: Player, s: Led): boolean {
  // Straight to the farthest point in the clear, so they do not walk in tile steps.
  for (let k = Math.min(LOOK_AHEAD_TILES, s.path.length - 1); k > 0; k--) if (clearLine(p, s.path[k])) { s.path.splice(0, k); break; }
  const near = Math.max(4, (p.moveSpeed ?? 0) / TICK_RATE);
  while (s.path.length && Math.hypot(s.path[0].x - p.x, s.path[0].y - p.y) <= near) s.path.shift();
  if (!s.path.length) return true;
  p.input = { dx: s.path[0].x - p.x, dy: s.path[0].y - p.y };
  const len = Math.hypot(p.input.dx, p.input.dy);
  p.input.dx /= len; p.input.dy /= len;
  return false;
}
// Not getting anywhere: plan again, and after a few tries give up.
function held(p: Player, s: Led): boolean {
  const now = state.spellTick;
  if (Math.hypot(p.x - s.fromX, p.y - s.fromY) > 6) { s.fromX = p.x; s.fromY = p.y; s.movedAt = now; s.stuck = 0; return false; }
  if (now - s.movedAt < STUCK_TICKS) return false;
  s.movedAt = now; s.path = []; s.goal = "";
  return ++s.stuck >= MAX_STUCK;
}
function strike(p: Player, m: Mob) {
  if (!p.attackCooldownTicks) queuePlayerAttack(p, false, Math.atan2(m.y - p.y, m.x - p.x));
}
const giveUp = (p: Player, s: Led, text: string) => { s.order = undefined; s.path = []; p.input = { dx: 0, dy: 0 }; sendTo(p, { type: "event", category: "build", text }); };

// Each tick before the hero moves (sim.ts).
export function stepHeroOrders(p: Player) {
  const s = led.get(p);
  if (!s) return;
  const now = state.spellTick;
  if (p.hp < s.hp) s.provokedUntil = now + PROVOKED_TICKS;
  s.hp = p.hp;
  p.input = { dx: 0, dy: 0 };
  const o = s.order;
  if (o?.kind === "move") {
    if (!s.path.length && !plan(p, s, o.x, o.y)) return giveUp(p, s, "Your hero finds no way there");
    if (walk(p, s)) { s.order = undefined; return; }
    if (held(p, s)) giveUp(p, s, "Your hero can get no farther");
    return;
  }
  const reach = reachOf(p);
  if (o) {
    const m = mobs.get(o.targetId);
    if (!m || m.hp <= 0) { s.order = undefined; s.path = []; return; }
    if (Math.hypot(m.x - p.x, m.y - p.y) <= reach * 0.85 && worldCombatSight(p, m)) { s.movedAt = now; s.path = []; s.goal = ""; strike(p, m); return; }
    const goal = `${tileOf(m.x)},${tileOf(m.y)}`;
    if ((goal !== s.goal || !s.path.length) && now - s.plannedAt >= REPLAN_TICKS && !plan(p, s, m.x, m.y)) return giveUp(p, s, "Your hero finds no way to that enemy");
    if (s.path.length) walk(p, s);
    if (held(p, s)) giveUp(p, s, "Your hero can not reach that enemy");
    return;
  }
  // No order: hit back, from where they stand.
  if (now >= s.provokedUntil) return;
  let best: Mob | undefined, at = reach;
  for (const m of mobs.values()) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d < at && fair(m) && worldCombatSight(p, m)) { best = m; at = d; }
  }
  if (best) strike(p, best);
}
