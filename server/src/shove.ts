// The hero's shove (shield bash / kick) and the slide it causes (SHOVE-GUARDBREAK-2026-11-28.md). Numbers: SHOVE_RULES in
// shared/src/enemyCombat.ts. The outcome (bounce / guard break / interrupt / push) is decided by duelCombat.shoveEnemy; this file finds
// the target, then moves the pushed body a few px per tick, collision-checked, and turns a stopped slide into a slam.
// World and hostile interiors (mines, caves, ruins, camps) use the same code with their own collision (`ShoveArena`).
import { SHOVE_RULES, ENEMY_WEIGHT, type EnemyWeight } from '@colony/shared/enemyCombat';
import { attackSpec, strikeContains, type CombatStrike, type ShoveKind, type ShoveResult } from '@colony/shared/combatRules';
import { TILE_SIZE, type MobKind } from '@colony/shared/protocol';
import { mobBodyRadius } from "./unitKinds.js";
import { shoveEnemy, forceStagger } from './duelCombat.js';
import { mobs } from './state.js';
import { damageMob } from './combat.js';

import { canStepPixel, isWalkableTile } from './pathfinding.js';
import { worldCombatSight } from './worldPlayerStrike.js';
import type { Mob, Player } from './types.js';

interface Body { kind: MobKind; x: number; y: number; hp: number; path: unknown[]; id?: string }
export interface ShoveArena<B extends Body> {
  scale: number;                                    // px per body unit (1 in the world, TILE_SIZE inside)
  heroId: string;
  others: () => Iterable<B>;                        // bodies a slide can bowl into
  radius: (b: B) => number;                         // body radius, px
  canStep: (b: B, x: number, y: number) => boolean; // may the body's centre move to (x, y) (body units)
  damage: (b: B, n: number) => void;
  weight: (b: B) => EnemyWeight;
  report: (r: ShoveResult, at: { x: number; y: number }) => void; // at: px; slams are reported when the slide stops
  px: (b: B) => { x: number; y: number };           // the body in the hero's px space (the client draws effects there)
}
interface Push { vx: number; vy: number; left: number; arena: ShoveArena<Body> }
let pushes = new WeakMap<object, Push>();
export function resetPushes() { pushes = new WeakMap(); }

// The shove's cone, as a strike (reach and arc from SHOVE_RULES).
export function shoveStrike(angle: number): CombatStrike {
  const s = attackSpec('sword', false, false, angle);
  s.reach = SHOVE_RULES.reach; s.arc = SHOVE_RULES.arc; s.maxTargets = 1;
  return s;
}

// A shove lands on `b` (from: the hero in the body's scaled px space). Starts the slide and returns the outcome.
export function shoveBody<B extends Body>(b: B, from: { x: number; y: number }, kind: ShoveKind, arena: ShoveArena<B>): ShoveResult {
  const { result, push } = shoveEnemy(b, from, arena.weight(b));
  const dist = SHOVE_RULES.pushPx[kind] * push;
  if (dist > 0) {
    const ex = b.x * arena.scale - from.x, ey = b.y * arena.scale - from.y, d = Math.hypot(ex, ey) || 1, per = dist / SHOVE_RULES.pushTicks / arena.scale;
    pushes.set(b, { vx: ex / d * per, vy: ey / d * per, left: SHOVE_RULES.pushTicks, arena: arena as unknown as ShoveArena<Body> });
    b.path = [];
  }
  arena.report(result, arena.px(b));
  return result;
}

// Once a tick per body, before its own AI: true while it is sliding (the AI skips this tick).
export function stepPush(b: Body): boolean {
  const p = pushes.get(b);
  if (!p) return false;
  if (b.hp <= 0) { pushes.delete(b); return false; }
  const A = p.arena, nx = b.x + p.vx, ny = b.y + p.vy;
  const slam = (stagger: number) => {
    pushes.delete(b);
    A.damage(b, SHOVE_RULES.slamDamage);
    if (b.hp > 0) forceStagger(b, stagger, A.heroId, A.scale);
    A.report('slam', A.px(b));
  };
  if (!A.canStep(b, nx, ny)) { slam(SHOVE_RULES.slamStagger); return true; }
  const r = A.radius(b);
  for (const o of A.others()) {
    if (o === b || o.hp <= 0) continue;
    const ox = (o.x - nx) * A.scale, oy = (o.y - ny) * A.scale, gap = Math.hypot(ox, oy);
    // bowling: the slide runs into another body (only when heading toward it)
    if (gap < r + A.radius(o) && ox * p.vx + oy * p.vy > 0) { forceStagger(o, SHOVE_RULES.bowlStagger, A.heroId, A.scale); slam(SHOVE_RULES.bowlStagger); return true; }
  }
  b.x = nx; b.y = ny;
  if (--p.left <= 0) pushes.delete(b);
  return true;
}

const WORKERS = new Set<MobKind>(['townFarmer', 'townMiner', 'townPriest', 'townHerald']);
// World: the nearest mob in the shove cone (in sight) is shoved; with none in reach the shove is a 'miss'.
export function worldShove(p: Player, angle: number, kind: ShoveKind, report: ShoveArena<Mob>['report']): ShoveResult {
  const s = shoveStrike(angle);
  let best: Mob | undefined, bd = Infinity;
  for (const m of mobs.values()) {
    if (m.hp <= 0 || WORKERS.has(m.kind) || Math.abs(m.x - p.x) > 80 || Math.abs(m.y - p.y) > 80) continue;
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d < bd && strikeContains(s, p, m, mobBodyRadius(m)) && worldCombatSight(p, m)) { best = m; bd = d; }
  }
  if (!best) { report('miss', { x: p.x + Math.cos(angle) * SHOVE_RULES.reach, y: p.y + Math.sin(angle) * SHOVE_RULES.reach }); return 'miss'; }
  return shoveBody(best, { x: p.x, y: p.y }, kind, {
    scale: 1, heroId: p.id, others: () => mobs.values(), radius: mobBodyRadius, report, px: m => ({ x: m.x, y: m.y }),
    weight: m => ENEMY_WEIGHT[m.kind] ?? 'medium',
    damage: (m, n) => damageMob(m, n, 'p:' + p.id),
    // the body's leading edge must fit (walls, solid tiles, buildings, closed gates); no squeezing between two diagonal solids
    canStep: (m, x, y) => {
      const dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy) || 1, r = Math.min(10, mobBodyRadius(m)), lx = dx / d * r, ly = dy / d * r;
      if (!canStepPixel(m.x + lx, m.y + ly, x + lx, y + ly)) return false;
      const otx = Math.floor(m.x / TILE_SIZE), oty = Math.floor(m.y / TILE_SIZE), ntx = Math.floor((x + lx) / TILE_SIZE), nty = Math.floor((y + ly) / TILE_SIZE);
      return !(ntx !== otx && nty !== oty && !isWalkableTile(ntx, oty) && !isWalkableTile(otx, nty));
    },
  });
}
