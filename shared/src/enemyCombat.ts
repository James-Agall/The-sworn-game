// Enemy combat data, shared by the server (duelCombat.ts resolves it) and the client (draws the telegraphs).
// Everything an enemy does to a player in a duel is a row here: which role a kind plays, which attacks it owns, how long
// each attack winds up and recovers, the ground shape it threatens, and whether it can be interrupted. Distances are in
// pixels (a tile is 32 px in the world and in every interior); times are server ticks (20 per second).
//
// TUNING: change numbers in this file only. The server never hard-codes a wind-up, and the client never hard-codes a shape.
import type { MobKind } from './protocol.js';

// ---- roles ----
//   grunt    the plain melee body: a quick swing, now and then a slower overhead that must be sidestepped.
//   brute    slow, high HP, a long visible heavy attack (cleave / ground slam) with a punishable recovery.
//   archer   keeps its distance, fires a projectile you can sidestep, backs away when you close in.
//   flanker  fast; circles round to your back before it lunges (a back hit ignores your shield and hits harder).
//   shielded frontal guard that turns slowly: light blows barely scratch it; use a heavy blow, a guard-break, or its flank.
//   caller   a caster that buffs the enemies near it and keeps summoning; killing it ends both.
export type EnemyRole = 'grunt' | 'brute' | 'archer' | 'flanker' | 'shielded' | 'caller';
export const ENEMY_ROLE: Record<MobKind, EnemyRole> = {
  goblin: 'grunt', wolf: 'flanker', goblinCrossbow: 'archer', orc: 'brute', skeleton: 'shielded', armoredOrc: 'shielded',
  darkShaman: 'caller', giantSpider: 'flanker', troll: 'brute', ogre: 'brute',
  banditClubman: 'grunt', banditArcher: 'archer', banditElite: 'brute', halfLatch: 'grunt',
  batteringRam: 'brute', catapult: 'archer', goblinRider: 'flanker',
  townGuard: 'grunt', townArcher: 'archer', townKnight: 'shielded',
  townFarmer: 'grunt', townMiner: 'grunt', townPriest: 'grunt', townHerald: 'grunt',
  caveSpider: 'flanker', caveBat: 'flanker', shark: 'flanker', seaSerpent: 'brute',
};

// ---- attacks ----
// cone    a fan in front of the enemy (arc = full angle in radians), reach from its centre.
// line    a narrow thrust (width = half width), reach from its centre.
// circle  a ground slam: a disc of `radius` centred `offset` px in front of the enemy.
// bolt    a projectile released at the end of the wind-up; it flies on the committed line and can be sidestepped.
export type TelegraphShape = 'cone' | 'line' | 'circle' | 'bolt';
export interface EnemyAttack {
  id: string;
  shape: TelegraphShape;
  windup: number;            // ticks of visible wind-up; the geometry is committed when it starts (a sidestep beats it)
  recovery: number;          // ticks of recovery after the blow (the enemy is punishable: HEAVY_PUNISH_MULT when `heavy`)
  reachMult: number;         // cone / line / bolt range as a multiple of the mob's engagement range
  arc?: number;              // cone: full angle (radians)
  width?: number;            // line / bolt: half width (px)
  radius?: number;           // circle: radius (px)
  offset?: number;           // circle: distance of the centre in front of the enemy (px)
  speed?: number;            // bolt: flight speed (px per tick)
  damageMult: number;
  heavy: boolean;            // guard-break: a raised shield is smashed (80% damage) unless the block is a timed parry
  interrupt: 'heavy' | 'none' | 'any'; // 'heavy': a heavy player hit during the wind-up cancels it (the enemy staggers); 'any': any hit does
  interruptStagger: number;  // ticks of stagger when interrupted
  parryStagger: number;      // ticks of stagger when the blow is parried
}
export interface EnemyMoves { light: EnemyAttack; heavy?: EnemyAttack; heavyEvery: number }

const swing: EnemyAttack = { id: 'swing', shape: 'cone', windup: 8, recovery: 8, reachMult: 1, arc: 1.6, damageMult: 1, heavy: false, interrupt: 'none', interruptStagger: 0, parryStagger: 7 };
const bash: EnemyAttack = { id: 'bash', shape: 'cone', windup: 12, recovery: 13, reachMult: 1, arc: 1.2, damageMult: 1, heavy: true, interrupt: 'none', interruptStagger: 0, parryStagger: 7 };
const thrust: EnemyAttack = { id: 'thrust', shape: 'line', windup: 10, recovery: 8, reachMult: 1, width: 8, damageMult: 1, heavy: false, interrupt: 'none', interruptStagger: 0, parryStagger: 7 };
const shot: EnemyAttack = { id: 'shot', shape: 'bolt', windup: 12, recovery: 10, reachMult: 1.1, width: 6, speed: 12, damageMult: 1, heavy: false, interrupt: 'none', interruptStagger: 0, parryStagger: 7 };
const lunge: EnemyAttack = { ...swing, id: 'lunge', windup: 6, recovery: 6 };
const orb: EnemyAttack = { ...shot, id: 'orb', windup: 16, recovery: 12, width: 10, speed: 8 };

const heavyOf = (a: Partial<EnemyAttack> & Pick<EnemyAttack, 'id' | 'shape' | 'windup' | 'recovery' | 'damageMult'>): EnemyAttack =>
  ({ reachMult: 1, heavy: true, interrupt: 'heavy', interruptStagger: 14, parryStagger: 18, ...a });

const SMASH = heavyOf({ id: 'smash', shape: 'cone', arc: 1.1, reachMult: 1.35, windup: 14, recovery: 14, damageMult: 1.6 });
const CLEAVE = heavyOf({ id: 'cleave', shape: 'cone', arc: 2.0, reachMult: 1.5, windup: 16, recovery: 16, damageMult: 1.7 });
const TROLL_SWEEP = heavyOf({ id: 'sweep', shape: 'cone', arc: 1.9, reachMult: 1.6, windup: 18, recovery: 18, damageMult: 1.8 });
const SLAM = heavyOf({ id: 'slam', shape: 'circle', radius: 58, offset: 34, windup: 22, recovery: 20, damageMult: 2, interruptStagger: 16, parryStagger: 22 });
const LUNGE_THRUST = heavyOf({ id: 'skewer', shape: 'line', width: 10, reachMult: 1.75, windup: 16, recovery: 14, damageMult: 1.6 });
const CRUSH = heavyOf({ id: 'crush', shape: 'cone', arc: 1.4, reachMult: 1.3, windup: 18, recovery: 18, damageMult: 1.8 });
const POWER_SHOT = heavyOf({ id: 'powershot', shape: 'bolt', width: 9, speed: 16, reachMult: 1.15, windup: 20, recovery: 14, damageMult: 1.7, interrupt: 'none', parryStagger: 7 });

export const ENEMY_STYLE_LIGHT = { reckless: swing, defender: bash, keeper: thrust, archer: shot } as const;
// Every `heavyEvery`-th attack of an enemy is its heavy one (never its first; the phase is hashed from the enemy id so a pack
// does not swing together). A kind without a heavy attack just repeats its light one.
const KIND_MOVES: Partial<Record<MobKind, { light?: EnemyAttack; heavy?: EnemyAttack; heavyEvery?: number }>> = {
  banditClubman: { heavy: SMASH, heavyEvery: 2 },
  townGuard: { heavy: LUNGE_THRUST, heavyEvery: 4 },
  orc: { heavy: CLEAVE, heavyEvery: 2 },
  banditElite: { heavy: CLEAVE, heavyEvery: 2 },
  troll: { heavy: TROLL_SWEEP, heavyEvery: 2 },
  ogre: { heavy: SLAM, heavyEvery: 2 },
  skeleton: { heavy: LUNGE_THRUST, heavyEvery: 4 },
  armoredOrc: { heavy: CRUSH, heavyEvery: 2 },
  townKnight: { heavy: CRUSH, heavyEvery: 2 },
  banditArcher: { heavy: POWER_SHOT, heavyEvery: 4 },
  goblinCrossbow: { heavy: POWER_SHOT, heavyEvery: 4 },
  townArcher: { heavy: POWER_SHOT, heavyEvery: 4 },
  wolf: { light: lunge }, giantSpider: { light: lunge }, goblinRider: { light: lunge }, caveSpider: { light: lunge }, caveBat: { light: lunge },
  darkShaman: { light: orb },
};
export function enemyMoves(kind: MobKind, style: keyof typeof ENEMY_STYLE_LIGHT): EnemyMoves {
  const o = KIND_MOVES[kind];
  return { light: o?.light ?? ENEMY_STYLE_LIGHT[style], heavy: o?.heavy, heavyEvery: o?.heavyEvery ?? 3 };
}
export function pickEnemyAttack(m: EnemyMoves, attackCount: number, phase: number): EnemyAttack {
  return m.heavy && attackCount > 0 && (attackCount + phase) % m.heavyEvery === 0 ? m.heavy : m.light;
}
export function enemyPhase(id: string | undefined, every: number): number {
  if (!id) return 0;
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % every;
}

// ---- punish and interrupt ----
// Damage multiplier against an enemy that is recovering from a heavy attack, or staggered by an interrupt / parry.
export const HEAVY_PUNISH_MULT = 1.3;
export const STAGGER_PUNISH_MULT = 1.25;
// A heavy player blow (not the axe's guard-break) through a frontal guard: damage multiplier and stagger ticks.
export const GUARD_HEAVY_PIERCE_MULT = .8;
export const GUARD_HEAVY_STAGGER = 6;
// A shielded enemy turns its guard at most this fast (radians per tick): circling it at melee range outruns the turn.
export const GUARD_TURN_PER_TICK = .09;

// ---- role behaviour ----
export const ROLE_RULES = {
  archer: { fleeFraction: .5 },                        // backs away when you are within this fraction of its range
  flanker: { orbitRangeTiles: 4, orbitMaxTicks: 50, rearHalfArc: .8, backstabMult: 1.25, orbitMinRadius: 1.6 },
  caller: { buffRangePx: 192, buffMult: 1.25, summonEveryTicks: 160, summonFirstTicks: 60, summonMax: 2, summonKind: 'goblin' as MobKind, summonRangePx: 288 },
} as const;

// Phase B tuning: damage of every blow an enemy lands on a hero in a duel (world and interior), on top of its own damageMult.
export const ENEMY_DUEL_DAMAGE_MULT = 1.10;
// ---- Kite counter (Phase B) ----
// A hero who holds a melee enemy at the end of its reach (the sword outreaches every melee range) is rushed: after `bandTicks` ticks spent
// within `bandMaxMult` x the enemy's range without being in it, grunts and brutes commit a RUSH: a long, narrow, visible lunge (the enemy covers the
// gap in a `burstTicks` burst at `burstSpeedMult` x speed at the end of the wind-up). It is dodgeable and interruptible like any heavy attack.
export const RUSH: EnemyAttack = { id: 'rush', shape: 'line', windup: 10, recovery: 14, reachMult: 1, width: 12, damageMult: 1.15, heavy: false, interrupt: 'heavy', interruptStagger: 12, parryStagger: 12 };
export const KITE_RULES = { roles: ['grunt', 'brute'] as EnemyRole[], bandTicks: 8, bandMaxMult: 7, minMult: 1.15, cooldownTicks: 60, burstTicks: 8, burstSpeedMult: 4.5, reachPad: 26 } as const;

// ---- Shove and guard break (SHOVE-GUARDBREAK-2026-11-28.md) ----
// Weight class of every kind: how far a hero's shove pushes it. light: full push; medium: half; heavy: none, the shover bounces off.
export type EnemyWeight = 'light' | 'medium' | 'heavy';
export const ENEMY_WEIGHT: Record<MobKind, EnemyWeight> = {
  goblin: 'light', wolf: 'light', goblinCrossbow: 'light', darkShaman: 'light', giantSpider: 'light', caveSpider: 'light', caveBat: 'light',
  banditClubman: 'light', banditArcher: 'light', halfLatch: 'light', townArcher: 'light',
  townFarmer: 'light', townMiner: 'light', townPriest: 'light', townHerald: 'light',
  orc: 'medium', skeleton: 'medium', armoredOrc: 'medium', banditElite: 'medium', townGuard: 'medium', townKnight: 'medium', goblinRider: 'medium',
  troll: 'heavy', ogre: 'heavy', shark: 'heavy', seaSerpent: 'heavy', batteringRam: 'heavy', catapult: 'heavy',
};
// The hero's shove: guard (shield) or brace (no shield: right mouse) + tap Space. A shield bash, or a shorter kick without a shield.
//   reach / arc        the short cone in front (px from the hero, full angle in radians)
//   windup / recovery  ticks; `bounceLoss` more recovery when it bounces off a heavy enemy
//   stamina            per kind; `cooldown` ticks between two shoves
//   pushPx / pushTicks how far a LIGHT enemy slides and over how many ticks (`weightPush` scales it per weight class)
//   interruptStagger   a light wind-up shoved is cancelled (heavy wind-ups have super-armour: no push, no interrupt)
//   guardBreakTicks    a raised enemy guard (shielded role, defender bash) shoved is broken this long: full damage, no guard, no bash
//   brokenAttackDelay  the broken enemy's next attack waits this many ticks; `axeBrokenMult` axe light blows into a broken guard
//   slam*              a push stopped by a wall / solid tile / building: +slamDamage and slamStagger; into another enemy: both bowlStagger
//   bounce*            the hero skids back off a heavy enemy for bounceTicks at bounceSpeedMult x walking speed
export const SHOVE_RULES = {
  reach: 30, arc: 1.4, windup: 4, recovery: 10, cooldown: 24, bounceLoss: 6,
  stamina: { bash: 14, kick: 10 }, pushPx: { bash: 48, kick: 32 }, pushTicks: 6,
  weightPush: { light: 1, medium: .5, heavy: 0 } as Record<EnemyWeight, number>,
  interruptStagger: 10, guardBreakTicks: 40, brokenAttackDelay: 10, axeBrokenMult: 1.15,
  slamDamage: 8, slamStagger: 20, bowlStagger: 12,
  bounceTicks: 4, bounceSpeedMult: .6,
} as const;
// The enemy shove: shielded enemies and brutes answer a hero who turtles behind a raised shield for longer than `turtleTicks`
// with a short, telegraphed, damage-free shove that breaks the guard. A sidestep (i-frames), walking out of the wedge or any hit
// during its wind-up beats it.
export const ENEMY_SHOVE: EnemyAttack = { id: 'shove', shape: 'cone', windup: 8, recovery: 10, reachMult: 1, arc: 1, damageMult: 0, heavy: false, interrupt: 'any', interruptStagger: 8, parryStagger: 8 };
export const ENEMY_SHOVE_RULES = { roles: ['shielded', 'brute'] as EnemyRole[], turtleTicks: 30, cooldownTicks: 80, interruptStagger: 8, guardLockTicks: 16 } as const;
