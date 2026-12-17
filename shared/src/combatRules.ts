import { TILE_SIZE, type MobKind } from './protocol.js';
import type { EnemyRole, TelegraphShape } from './enemyCombat.js';

// The right mouse button of an armed hero (2026-12-17): the left one strikes, so soldiers could not be clicked at all. With
// no foe within RIGHT_SELECT_CLEAR_PX of the hero it selects (a click, or a dragged box); else it raises the shield, unless
// Ctrl is held.
export const RIGHT_SELECT_CLEAR_PX=320;
export const rightMouseSelects=(ctrl:boolean,nearestFoePx:number)=>ctrl || nearestFoePx>RIGHT_SELECT_CLEAR_PX;
export const combatStanceActive=(armed:boolean,controlsEnabled:boolean)=>armed && controlsEnabled;
export type CombatWeapon = 'unarmed' | 'sword' | 'axe' | 'spear' | 'bow' | 'staff';
export interface CombatStrike {
  weapon: CombatWeapon; heavy: boolean; mounted: boolean; ranged: boolean;
  angle: number; reach: number; width: number; arc: number; maxTargets: number;
  damageMult: number; windup: number; recovery: number; guardBreak: boolean;
}
// Outcome of a hero's shove (SHOVE-GUARDBREAK-2026-11-28.md): pushed back, slammed into a wall / another enemy, bounced off a heavy
// (or a heavy wind-up's super-armour), guard broken, light wind-up interrupted, or nothing in reach.
export type ShoveResult = 'push' | 'slam' | 'bounce' | 'break' | 'interrupt' | 'miss';
export type ShoveKind = 'bash' | 'kick';
export interface CombatLive {
  arrow?:{x:number;y:number;angle:number};
  // 'shove': a shield bash / kick in progress (see `shove`); 'brace': right mouse held without a shield (no protection, Space kicks).
  phase: 'charge' | 'windup' | 'recovery' | 'guard' | 'dodge' | 'ready' | 'shove' | 'brace';
  angle: number; progress: number; heavy: boolean; weapon: CombatWeapon;
  dodgeCooldown: number; counter?: boolean;
  feedback?: 'block' | 'parry' | 'guardBreak' | 'dodge';
  shove?: ShoveKind; shoveCooldown?: number;
  // The latest shove outcome, for a few ticks (id grows per event so a client plays each one once); x / y: the enemy, in the
  // same space as the hero (world px, or interior px).
  shoveFx?: { id: number; result: ShoveResult; kind: ShoveKind; x: number; y: number };
}
export type DuelStyle = 'reckless' | 'defender' | 'keeper' | 'archer';
export interface DuelLive {
  phase: 'windup' | 'recovery' | 'stagger' | 'guard'; style: DuelStyle;
  x: number; y: number; angle: number; reach: number; progress: number;
  // Ticks left in this phase and the phase's total length (readable timing for players, clients and the simulator).
  left: number; total: number;
  // The attack being wound up / recovered from (shape drives the ground telegraph) and the enemy's role.
  attack?: { id: string; shape: TelegraphShape; heavy: boolean; arc?: number; width?: number; radius?: number; offset?: number };
  role?: EnemyRole;
  // Projectiles in flight (bolts released by this enemy), px in the same space as x / y.
  shots?: { x: number; y: number; angle: number; heavy: boolean; speed: number; width: number }[];
  // Guard broken by a hero's shove: ticks left and the full length (no guard, no bash, full damage from the front).
  broken?: { left: number; total: number };
}
export const COMBAT_CHARGE_TICKS = 8;
export const COMBAT_MAX_CHARGE_TICKS = 22;
export const COMBAT_BUFFER_TICKS = 3;
export const COMBAT_DODGE_TICKS = 4;
export const COMBAT_DODGE_COOLDOWN = 26;
// Sidestep i-frames: the hero cannot be hurt by any enemy blow, bolt or slam from the moment the sidestep starts for this
// many ticks (the sidestep itself moves for COMBAT_DODGE_TICKS). A dodge pressed up to this many ticks before an impact
// negates it; pressed later, or earlier, it only helps by moving the hero out of the committed shape.
export const COMBAT_DODGE_IFRAME_TICKS = 5;
// ---- Stamina (Phase B) ----
// Server-authoritative pool (PlayerSnapshot.stamina). Every swing, sidestep, spell and held / struck guard spends it; regeneration is slow and
// pauses for `regenDelay` ticks after any spend. At 0 the hero is EXHAUSTED until it climbs back above `exhaustedRecover`: no heavy attacks, no
// sidestep, no spells, light swings only at `exhaustedDamageMult` damage and `exhaustedExtraRecovery` more recovery ticks. A swing that hits
// nothing adds the weapon's `miss` recovery ticks, so swinging at air costs time as well as breath.
export const COMBAT_STAMINA = {
  max: 100, regenPerTick: .5, regenDelay: 24, exhaustedRecover: 20, exhaustedRegenMult: .7,
  exhaustedDamageMult: .5, exhaustedExtraRecovery: 4,
  dodge: 16, spell: 15, guardHoldPerTick: .35, blockCost: 10, guardBrokenCost: 25,
  woundedMaxMult: .6, // after dying (death cost, see COMBAT-DEPTH doc): lower pool for a while
} as const;
// ---- Weapon identity (Phase B): data only; attackSpec above holds reach / arc / timing ----
//   light / heavy   stamina cost of a swing
//   miss            extra recovery ticks when a swing connects with nothing
//   closeRange/Mult damage multiplier against a target nearer than closeRange px (spear tip needs space, bow needs distance)
//   guardLight      damage multiplier of a LIGHT blow into a frontal enemy guard (sword .4; the axe splits shields)
//   spellMult       spell power multiplier while wielded (staff)
export interface WeaponRules { light: number; heavy: number; miss: number; closeRange?: number; closeMult?: number; guardLight: number; spellMult: number }
export const WEAPON_RULES: Record<CombatWeapon, WeaponRules> = {
  unarmed: { light: 6, heavy: 15, miss: 4, guardLight: .4, spellMult: 1 },
  sword: { light: 8, heavy: 22, miss: 6, guardLight: .4, spellMult: 1 },                                   // balanced
  axe: { light: 12, heavy: 32, miss: 10, guardLight: .6, spellMult: 1 },                                   // slow, hungry, splits guards
  spear: { light: 9, heavy: 24, miss: 5, closeRange: 22, closeMult: .65, guardLight: .4, spellMult: 1 },   // reach and thrust, weak up close
  bow: { light: 10, heavy: 24, miss: 6, closeRange: 70, closeMult: .8, guardLight: .4, spellMult: 1 },     // range, weak up close, heavy stamina
  staff: { light: 6, heavy: 15, miss: 5, guardLight: .4, spellMult: 1.3 },                                 // weak melee, stronger spells
};
export function combatStaminaCost(action: 'light' | 'heavy' | 'dodge' | 'spell', weapon: CombatWeapon = 'sword'): number {
  return action === 'dodge' ? COMBAT_STAMINA.dodge : action === 'spell' ? COMBAT_STAMINA.spell : WEAPON_RULES[weapon][action];
}
export function combatWeapon(kind?: string): CombatWeapon {
  return kind === 'sword' || kind === 'axe' || kind === 'spear' || kind === 'bow' || kind === 'staff' ? kind : 'unarmed';
}
export function attackSpec(weapon: CombatWeapon, heavy = false, mounted = false, angle = 0, speed = 1): CombatStrike {
  const rows = {
    unarmed: [heavy ? 34 : 30, .95, 10, 1, heavy ? 1.4 : 1, heavy ? 5 : 3, heavy ? 10 : 7],
    sword: [44, 1.95, 12, 3, heavy ? 1.5 : 1, heavy ? 6 : 3, heavy ? 11 : 7],
    axe: [42, 1.65, 12, heavy ? 3 : 2, heavy ? 1.75 : 1, heavy ? 10 : 5, heavy ? 16 : 10],
    spear: [heavy ? 82 : 64, .6, heavy ? 13 : 11, heavy ? 2 : 1, heavy ? 1.5 : 1, heavy ? 7 : 4, heavy ? 12 : 8],
    bow: [TILE_SIZE * (heavy ? 7 : 5), .12, 6, 1, heavy ? 1.6 : 1, heavy ? 2 : 5, heavy ? 10 : 8],
    staff: [40, 1.2, 10, 1, heavy ? .8 : .55, heavy ? 6 : 4, heavy ? 12 : 9],
  }[weapon];
  return { weapon, heavy, mounted, ranged: weapon === 'bow', angle, reach: rows[0] + (mounted && weapon !== 'bow' ? 8 : 0),
    arc: rows[1], width: rows[2], maxTargets: rows[3], damageMult: rows[4],
    windup: Math.max(2, Math.round(rows[5] / Math.max(.5, speed))), recovery: Math.max(4, Math.round(rows[6] / Math.max(.5, speed))),
    guardBreak: heavy && weapon === 'axe' };
}
export function facingPoint(angle: number, from: {x:number;y:number}, target: {x:number;y:number}, halfArc = 1.2): boolean {
  const dx=target.x-from.x, dy=target.y-from.y, d=Math.hypot(dx,dy);
  return d < .01 || (dx*Math.cos(angle)+dy*Math.sin(angle))/d >= Math.cos(halfArc);
}
export function strikeContains(s: CombatStrike, from:{x:number;y:number}, at:{x:number;y:number}, radius=8):boolean {
  const dx=at.x-from.x,dy=at.y-from.y,d=Math.hypot(dx,dy),along=dx*Math.cos(s.angle)+dy*Math.sin(s.angle);
  if(d>s.reach+radius||along < -radius*.25)return false;
  if(s.weapon==='spear'||s.ranged)return along>=0&&along<=s.reach+radius&&Math.abs(-dx*Math.sin(s.angle)+dy*Math.cos(s.angle))<=s.width+radius;
  return d<radius||along/d>=Math.cos(s.arc/2+Math.asin(Math.min(.5,radius/Math.max(radius,d))));
}
export function duelStyle(kind: MobKind, ranged=false):DuelStyle {
  if(ranged)return 'archer';
  if(kind==='armoredOrc'||kind==='banditElite'||kind==='townKnight')return 'defender';
  if(kind==='goblinRider'||kind==='skeleton'||kind==='townGuard')return 'keeper';
  return 'reckless';
}
// Does an enemy's committed wind-up (as broadcast in DuelLive) hit a target standing at `at`? Same geometry the server
// resolves at impact (duelCombat.stepDuel), exposed so clients, tests and the combat simulator read telegraphs identically.
export function duelThreatens(d: Pick<DuelLive,'style'|'x'|'y'|'angle'|'reach'|'attack'>, at:{x:number;y:number}, radius=8):boolean {
  const a = d.attack;
  if (a?.shape === 'circle') {
    const cx = d.x + Math.cos(d.angle) * (a.offset ?? 0), cy = d.y + Math.sin(d.angle) * (a.offset ?? 0);
    return Math.hypot(at.x - cx, at.y - cy) <= (a.radius ?? 0) + radius;
  }
  const line = a ? a.shape === 'line' || a.shape === 'bolt' : d.style === 'archer' || d.style === 'keeper';
  const s = attackSpec(line ? 'spear' : 'sword', false, false, d.angle);
  s.reach = d.reach; s.arc = a?.arc ?? (d.style === 'reckless' ? 1.6 : 1.2); s.width = a?.width ?? (d.style === 'keeper' ? 8 : 6);
  return strikeContains(s, { x: d.x, y: d.y }, at, radius);
}
