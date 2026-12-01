// Headless combat simulator: runs the REAL player combat (playerCombat.ts), enemy duel code (duelCombat.ts) and mob AI
// (mobs.ts updateMob) in-process in an empty arena, with a scripted player policy, a seeded RNG and no clock.
//
//   COLONY_TEST_HOOKS=1 node --import tsx server/combat-sim.mts [--runs 12] [--weapons sword,axe,spear,bow,staff] [--only ogre,raid] [--policy mash,skilled]
//                                                              [--tiers 0,1,2,3] [--md out.md] [--quiet]
//
// Policies:  mash    attack whenever the weapon is free, walk at the nearest enemy, never dodge or guard
//            kite    attack, then step back during the recovery; never dodge or guard
//            classic the skilled policy without the shove (same code otherwise)
//            skilled reads the enemy telegraphs: dodges (i-frames) or parries them, punishes recoveries, charges a heavy
//                    blow into a raised guard, goes round a shield, kills callers / archers first; shoves (guard / brace + Space)
//                    a raised guard to break it, and a light enemy that has a wall right behind it (slam)
// Gear tiers: 0 = starter sword, no armour, level 1; 1/2/3 = tier-N sword + armour + a shield, levels 3 / 6 / 10.
// Every fight is deterministic from (encounter, policy, tier, run): Math.random is replaced by a seeded generator.
import { TileType as T, HungerMark } from '@colony/shared/protocol';
import { duelThreatens, COMBAT_CHARGE_TICKS, COMBAT_BUFFER_TICKS } from '@colony/shared/combatRules';
import { SHOVE_RULES, ENEMY_WEIGHT } from '@colony/shared/enemyCombat';
import { isSolidTile } from '@colony/shared/protocol';
import { state, players, mobs, wildlife, gates, colonists, attackerSlots, slotClaims, chargeCycle, mobsWithoutRoute, mobsAttackingThisTick } from './src/state.js';
import { pruneSlotClaims } from './src/combat.js';
import { markTileRegistryStale } from './src/chunks.js';
import { heroProfileOf, recomputeHeroProfile } from './src/heroes.js';
import { createRaidMob } from './src/raids.js';
import { handleCombatInput, stepPlayerCombat, playerCombatLive, combatMotion, resetPlayerCombat } from './src/playerCombat.js';
import { duelLive, resetDuels } from './src/duelCombat.js';
import { playerStamina } from './src/playerCombat.js';
import { updateMob } from './src/mobs.js';
import { separateBodies } from './src/pathfinding.js';
import { PLAIN_GEAR, HERO_LEVEL_XP } from './src/constants.js';
import { handleCastSpell } from './src/spells.js';
import { PLAYER_SPEED } from '@colony/shared/protocol';
import { writeFileSync } from 'node:fs';
import type { Player, Mob } from './src/types.js';

// ---------- arena ----------
const W = 64, DT = 1 / 20, MAX_TICKS = 20 * 75;
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: W, worldWidth: W * 32, worldHeight: W * 32, tiles: new Uint8Array(W * W), biomes: new Uint8Array(W * W), siteGrounds: new Uint8Array(W * W), isPaused: false, spellTick: 0, cycleTick: 200, legacyHeroRespawn: false });
markTileRegistryStale();
const CX = 1024, CY = 1024;
let ARENA = [500, 1548];
const messages: object[] = [];
const p = { id: 'sim', profileKey: 'sim', clan: 0, x: CX, y: CY, hp: 100, dead: false, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0, socket: { OPEN: 1, readyState: 1, send: (s: string) => messages.push(JSON.parse(s)) } } as unknown as Player;
players.clear(); players.set(p.id, p); colonists.clear();
const prof = heroProfileOf(p);

// ---------- seeded RNG ----------
function mulberry32(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rng = mulberry32(1);
Math.random = () => rng();
const hashStr = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// ---------- encounters ----------
type Spec = [string, number?]; // [kind, distance in tiles]
export const ENCOUNTERS: Record<string, { label: string; mobs: Spec[]; scale?: number[]; walls?: boolean }> = {};
const single = (k: string, dist = 7) => { ENCOUNTERS[k] = { label: k, mobs: [[k, dist]] }; };
for (const k of ['goblin', 'wolf', 'goblinCrossbow', 'orc', 'skeleton', 'armoredOrc', 'darkShaman', 'giantSpider', 'troll', 'ogre', 'banditClubman', 'banditArcher', 'banditElite', 'goblinRider', 'caveSpider', 'caveBat']) single(k);
ENCOUNTERS['3bandits'] = { label: '3 bandits (2 club + archer)', mobs: [['banditClubman', 6], ['banditClubman', 6.5], ['banditArcher', 8]] };
ENCOUNTERS['camp'] = { label: 'bandit camp (4 club, 2 archer)', mobs: [['banditClubman', 6], ['banditClubman', 6.5], ['banditClubman', 7], ['banditClubman', 7.5], ['banditArcher', 9], ['banditArcher', 9.5]] };
ENCOUNTERS['raid'] = { label: 'raid wave (bandit band: 3 club, 2 archer, 1 elite)', mobs: [['banditClubman', 6], ['banditClubman', 6.5], ['banditClubman', 7], ['banditArcher', 9], ['banditArcher', 9.5], ['banditElite', 8]] };
ENCOUNTERS['orcRaid'] = { label: 'orc raid (3 goblin, 2 orc, crossbow, armoured orc)', mobs: [['goblin', 6], ['goblin', 6.5], ['goblin', 7], ['orc', 7], ['orc', 7.5], ['goblinCrossbow', 9], ['armoredOrc', 8]] };
ENCOUNTERS['darkHost'] = { label: 'dark host (2 skeleton, spider, shaman, troll)', mobs: [['skeleton', 7], ['skeleton', 7.5], ['giantSpider', 7], ['darkShaman', 10], ['troll', 8]] };
ENCOUNTERS['cavePack'] = { label: 'cave pack (2 spider, 2 bat, skeleton)', mobs: [['caveSpider', 6], ['caveSpider', 6.5], ['caveBat', 7], ['caveBat', 7.5], ['skeleton', 8]] };

ENCOUNTERS['ruinPack'] = { label: 'ruin pack (3 skeleton, armoured orc, troll): the interior roster\'s heavy end, run in the open arena', mobs: [['skeleton', 6], ['skeleton', 6.5], ['skeleton', 7], ['armoredOrc', 8], ['troll', 9]] };
// Shove / guard break (SHOVE-GUARDBREAK-2026-11-28.md): a shield wall, and a bandit band fought inside a walled yard (stone ring 5 tiles out).
ENCOUNTERS['shielded3'] = { label: 'shielded3 (armoured orc, 2 skeletons)', mobs: [['armoredOrc', 6], ['skeleton', 6.5], ['skeleton', 7]] };
ENCOUNTERS['yard'] = { label: 'walled yard (4 club, archer; wall ring 5 tiles from the hero)', mobs: [['banditClubman', 3], ['banditClubman', 3.5], ['banditClubman', 4], ['banditClubman', 4.2], ['banditArcher', 4.4]], walls: true };
// Progression-scaled versions: a stronger hero meets bigger groups (raids grow with the day), so the fight does not stay a T0 fight.
for (const [k, label] of [['raid', 'raid wave'], ['orcRaid', 'orc raid'], ['darkHost', 'dark host']] as const) ENCOUNTERS[k + 'X'] = { label: label + ' scaled by tier (x1, x1, x1.5, x2)', mobs: ENCOUNTERS[k].mobs, scale: [1, 1, 1.5, 2] };
// ---------- player gear ----------
const LEVEL_OF_TIER = [1, 3, 6, 10];
let WEAPON = 'sword';
function gear(tier: number) {
  const item = (slot: string, kind: string, stats: object, t: number) => ({ id: `sim-${slot}-${t}`, slot, kind, name: `${kind} T${t}`, tier: t, stats });
  const eq: any = { weapon: item('weapon', WEAPON, PLAIN_GEAR.weapon.stats(Math.max(1, tier)), Math.max(1, tier)) };
  if (tier >= 1) { eq.chest = item('chest', 'cuirass', PLAIN_GEAR.armour.stats(tier), tier); if (WEAPON !== 'bow') eq.offhand = item('offhand', 'shield', {}, tier); }
  prof.equipment = eq; if (WEAPON === 'staff') { (prof as any).spellSlots = ['fireBolt', null, null, null, null, null]; }
  prof.xp = HERO_LEVEL_XP[LEVEL_OF_TIER[tier] - 1];
  recomputeHeroProfile(prof);
}

// ---------- fight ----------
interface Result { won: boolean; died: boolean; timeout: boolean; ticks: number; hpLostPct: number }
type Policy = (ctx: Ctx) => void;
interface Ctx { now: number; foes: Mob[]; rand: () => number; mem: Record<string, any>; tier: number }
const aliveFoes = () => [...mobs.values()].filter(m => m.hp > 0);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.y - a.y, b.x - a.x);
const press = (a: Parameters<typeof handleCombatInput>[1]['action'], angle = 0, on?: boolean) => handleCombatInput(p, { type: 'combat', action: a, angle, ...(on === undefined ? {} : { on }) } as any);
const hasShield = () => prof.equipment.offhand?.kind === 'shield';

function setup(enc: string, tier: number, seed: number) {
  rng = mulberry32(seed);
  resetPlayerCombat(); resetDuels(); mobs.clear(); wildlife.clear(); gates.clear(); attackerSlots.clear(); slotClaims.clear(); chargeCycle.clear(); mobsWithoutRoute.clear(); mobsAttackingThisTick.clear();
  state.tiles.fill(T.Empty);
  if (ENCOUNTERS[enc].walls) for (let ty = 0; ty < W; ty++) for (let tx = 0; tx < W; tx++) { const r = Math.max(Math.abs(tx - 31.5), Math.abs(ty - 31.5)); if (r >= 5 && r < 6) state.tiles[ty * W + tx] = T.Wall; }
  ARENA = ENCOUNTERS[enc].walls ? [CX - 4.5 * 32 + 10, CX + 4.5 * 32 - 10] : [500, 1548];
  markTileRegistryStale(); state.spellTick = 1000; state.cycleTick = 1000 + 200;
  gear(tier);
  Object.assign(p, { x: CX, y: CY, hp: prof.stats.maxHp, dead: false, attackCooldownTicks: 0, input: { dx: 0, dy: 0 }, interior: undefined, poisonTicksRemaining: 0 });
  const base = rng() * Math.PI * 2;
  let n = 0;
  const spec0 = ENCOUNTERS[enc].mobs, want = Math.round(spec0.length * (ENCOUNTERS[enc].scale?.[tier] ?? 1));
  const roster: Spec[] = Array.from({ length: want }, (_, i) => { const [k, d = 7] = spec0[i % spec0.length]; return [k, d + Math.floor(i / spec0.length) * .8] as Spec; });
  for (const [kind, tiles = 7] of roster) {
    const a = base + (rng() - .5) * 1.4, r = tiles * 32;
    const m = createRaidMob(kind as any, { x: 0, y: 0 }, '', false);
    mobs.delete(m.id); // createRaidMob registers the mob under its random id; re-key it deterministically
    Object.assign(m, { id: `m${n++}`, x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r, groupId: null, passive: false, mark: HungerMark.None, targetType: 'player', targetId: p.id });
    mobs.set(m.id, m);
  }
}

function runFight(enc: string, policy: Policy, tier: number, seed: number): Result {
  setup(enc, tier, seed);
  const maxHp = prof.stats.maxHp, mem: Record<string, any> = {}, prng = mulberry32(seed ^ 0x9e3779b9);
  let t = 0;
  for (; t < MAX_TICKS; t++) {
    state.spellTick++; state.cycleTick++;
    if (p.attackCooldownTicks > 0) p.attackCooldownTicks--;
    const foes = aliveFoes();
    if (!foes.length || p.dead || p.hp <= 0) break;
    policy({ now: state.spellTick, foes, rand: prng, mem, tier });
    // movement exactly as sim.ts does it, minus collision (an open arena)
    const { dx, dy, mult } = combatMotion(p), len = Math.hypot(dx, dy) || 1;
    const sp = PLAYER_SPEED * prof.stats.moveSpeedMult * mult;
    p.x += dx / len * sp * DT * (dx || dy ? 1 : 0); p.y += dy / len * sp * DT * (dx || dy ? 1 : 0);
    p.x = Math.max(ARENA[0], Math.min(ARENA[1], p.x)); p.y = Math.max(ARENA[0], Math.min(ARENA[1], p.y)); // a walled arena (the real world clamps at its edge)
    stepPlayerCombat(p);
    const hp0 = p.hp;
    for (const m of [...mobs.values()]) if (m.hp > 0) updateMob(m, DT);
    if (process.env.SIM_TRACE === '2') console.log(`t=${t} p=${p.x.toFixed(0)},${p.y.toFixed(0)} L=${playerCombatLive(p)?.phase} ${[...mobs.values()].map(m => `${m.kind}@${m.x.toFixed(0)},${m.y.toFixed(0)} cd${m.attackCooldownTicks} ${(duelLive(m) as any)?.phase}`).join(' | ')}`);
    if (process.env.SIM_TRACE && p.hp < hp0) console.log(`t=${t} hp ${hp0.toFixed(1)}->${p.hp.toFixed(1)} phase=${playerCombatLive(p)?.phase} n=${mobs.size} foes=${foes.map(m => m.kind + ':' + (duelLive(m) as any)?.phase + ':' + (duelLive(m) as any)?.attack?.id).join(',')}`);
    separateBodies();
    if (state.cycleTick % 20 === 0) pruneSlotClaims();
  }
  const dead = p.dead || p.hp <= 0, won = !dead && !aliveFoes().length;
  return { won, died: dead, timeout: !won && !dead, ticks: t, hpLostPct: dead ? 100 : Math.max(0, (maxHp - p.hp) / maxHp * 100) };
}

// ---------- policies ----------
function nearest(foes: Mob[]) { let b = foes[0]; for (const m of foes) if (dist(m, p) < dist(b, p)) b = m; return b; }
function reachOf(): number { return ({ sword: 44, axe: 42, spear: 64, bow: 160, staff: 40 } as Record<string, number>)[WEAPON] ?? 44; }
function stepToward(m: { x: number; y: number }, stopAt: number) { const d = dist(m, p); if (d > stopAt) p.input = { dx: (m.x - p.x) / d, dy: (m.y - p.y) / d }; else p.input = { dx: 0, dy: 0 }; }
// guard (or brace) + Space, then let go of the guard at once (the shove goes on; the shield does not come back up)
let SHOVES = true; // false: the `classic` policy (skilled without the shove), to read what the shove adds on the same code
function tryShove(angle: number): boolean {
  if (!SHOVES) return false;
  const L = playerCombatLive(p), st = playerStamina(p);
  if (L?.shoveCooldown || (L && L.phase !== 'ready' && L.phase !== 'guard' && L.phase !== 'brace') || st?.exhausted || (st && st.cur < SHOVE_RULES.stamina.bash + 16)) return false;
  press('guard', angle, true); press('press', angle); press('release', angle); press('guard', angle, false);
  return playerCombatLive(p)?.phase === 'shove';
}
// no other enemy close enough to punish the shove's recovery
const alone = (m: Mob) => !aliveFoes().some(o => o !== m && dist(o, p) < 70);
// a solid tile within a push of `m`, straight behind it as seen from the hero
function wallBehind(m: { x: number; y: number }): boolean {
  const a = ang(p, m);
  for (let d = 8; d <= SHOVE_RULES.pushPx.bash + 8; d += 8) { const x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d; if (isSolidTile(state.tiles[Math.floor(y / 32) * W + Math.floor(x / 32)])) return true; }
  return false;
}
function tryLight(angle: number) { const L = playerCombatLive(p); if (L?.phase === 'charge') return; press('press', angle); press('release', angle); }

const mash: Policy = ({ foes }) => {
  const m = nearest(foes);
  stepToward(m, 22);
  tryLight(ang(p, m));
};

const kite: Policy = ({ foes }) => {
  const m = nearest(foes), d = dist(m, p), L = playerCombatLive(p), a = ang(p, m);
  if (L?.phase === 'recovery' || (L?.phase === 'windup' && false)) { p.input = { dx: -Math.cos(a), dy: -Math.sin(a) }; return; }
  if (d > reachOf() * .8) { p.input = { dx: Math.cos(a), dy: Math.sin(a) }; if (d < reachOf() + 2) tryLight(a); return; }
  p.input = { dx: 0, dy: 0 }; tryLight(a);
};

// The skilled player reads DuelLive exactly as a human reads the on-screen telegraph (phase, ticks left, committed shape).
// Rules of thumb it follows: never start a swing that would still be in its recovery when a telegraph lands on it (a swing
// locks out the sidestep and the guard); sidestep (i-frames) a heavy blow, parry a light one when it holds a shield; walk out
// of a bolt's lane; punish a recovering or staggered enemy; charge a heavy blow into a raised guard and go round it.
const REACT_JITTER = 1; // +/- ticks of human timing error
const SWING_TICKS = 11; // light sword swing, windup + recovery (+1)
const skilled: Policy = ({ foes, rand, mem, now, tier }) => {
  const L = playerCombatLive(p);
  const duels = foes.map(m => ({ m, d: duelLive(m) as any })).filter(x => x.d);
  if (mem.guardUntil && now >= mem.guardUntil) { press('guard', 0, false); mem.guardUntil = 0; }
  // projectiles in flight: step out of the lane (walk), or sidestep when one is about to land
  let lane: { eta: number; ang: number; perp: number; w: number } | undefined;
  for (const x of duels) for (const sh of (x.d.shots ?? [])) {
    const dx = p.x - sh.x, dy = p.y - sh.y, along = dx * Math.cos(sh.angle) + dy * Math.sin(sh.angle), perp = -dx * Math.sin(sh.angle) + dy * Math.cos(sh.angle);
    if (along > -4 && Math.abs(perp) <= sh.width + 10 && along / sh.speed <= 9 && (!lane || along / sh.speed < lane.eta)) lane = { eta: along / sh.speed, ang: sh.angle, perp, w: sh.width };
  }
  const threats = duels.filter(x => x.d.phase === 'windup' && x.d.attack?.shape !== 'bolt' && duelThreatens(x.d, p, 10)).sort((a, b) => a.d.left - b.d.left);
  const imminent = threats[0];
  const busy = L?.phase === 'windup' || L?.phase === 'recovery';
  if (L?.phase === 'dodge') return;
  if (lane && !busy && L?.phase !== 'guard') {
    if (lane.eta <= 2.5 && (L?.dodgeCooldown ?? 0) <= 0 && !(playerStamina(p)?.cur! < 16)) { const a = lane.ang + Math.PI / 2 * Math.sign(lane.perp || 1); p.input = { dx: Math.cos(a), dy: Math.sin(a) }; press('cancel'); press('dodge', lane.ang); return; }
    if (!imminent) { const a = lane.ang + Math.PI / 2 * Math.sign(lane.perp || 1); p.input = { dx: Math.cos(a), dy: Math.sin(a) }; if (L?.phase === 'charge') press('cancel'); return; }
  }
  if (imminent && !busy) {
    const d = imminent.d, id = imminent.m.id, heavy = d.attack?.heavy, jit = ((mem.jit ??= {})[id + ':' + Math.floor(d.left + now - d.total)] ??= Math.round((rand() - .5) * 2 * REACT_JITTER));
    if (d.left <= 2 + jit) {
      const stam = playerStamina(p), canDodge = (L?.dodgeCooldown ?? 0) <= 0 && L?.phase !== 'guard' && (!stam || (!stam.exhausted && stam.cur >= 16));
      if (hasShield() && L?.phase !== 'guard' && (!heavy || !canDodge)) { press('cancel'); press('guard', ang(p, imminent.m), true); mem.guardUntil = now + 6; return; }
      if (canDodge) { const a = d.angle + Math.PI / 2 * (mem.side = -(mem.side ?? 1)); p.input = { dx: Math.cos(a), dy: Math.sin(a) }; press('cancel'); press('dodge', ang(p, imminent.m)); return; }
    } else if (!hasShield() && (!heavy || d.attack?.id === 'bash') && d.left >= SHOVE_RULES.windup + 1 + jit && dist(imminent.m, p) <= SHOVE_RULES.reach + 8 && alone(imminent.m) && tryShove(ang(p, imminent.m))) { // no shield to parry with: a light wind-up in kick reach is kicked first (interrupt; a bash: guard break)
      return;
    } else if (d.left <= SWING_TICKS + 1 && L?.phase !== 'guard') { // too late to start a swing: hold still and wait for the moment
      if (L?.phase === 'charge') press('cancel');
      p.input = { dx: 0, dy: 0 }; return;
    }
  }
  if (mem.guardUntil) return; // holding the parry
  // bait: do not start a swing while a melee enemy that can strike me is about to commit its wind-up (the swing would lock out
  // the sidestep); wait for its telegraph, sidestep it, then punish the recovery
  // after a swing, give ground (the sword outreaches most melee enemies)
  if (L?.phase === 'recovery') { const n = foes.filter(m => m.melee).sort((x, y) => dist(x, p) - dist(y, p))[0]; if (n && dist(n, p) < 60) { const away = ang(n, p); p.input = { dx: Math.cos(away), dy: Math.sin(away) }; return; } }
  // choose a victim: callers, then archers, then the nearest
  const prio = (m: Mob) => (m.kind === 'darkShaman' ? 0 : !m.melee ? 1 : 2) * 1000 + dist(m, p) + (m.hp / m.maxHp) * 10;
  const near = foes.filter(m => dist(m, p) < 150), pool = near.length ? near : [nearest(foes)];
  const tgt = pool.slice().sort((a, b) => prio(a) - prio(b))[0], d = dist(tgt, p), a = ang(p, tgt), td = duelLive(tgt) as any, reach = reachOf();
  const ranged = !tgt.melee;
  const shoveReach = SHOVE_RULES.reach + 8;
  // shove a raised guard that faces me (guard break), or a light enemy into the wall right behind it (slam)
  if (!busy && d <= shoveReach && L?.phase !== 'charge') {
    const facingMe = td?.phase === 'guard' && Math.cos(td.angle - ang(tgt, p)) > Math.cos(1.1);
    const armoured = td?.phase === 'windup' && td.attack?.heavy && td.attack.id !== 'bash'; // super-armour: the shove would bounce
    if (!armoured && (facingMe || (ENEMY_WEIGHT[tgt.kind] === 'light' && !td?.broken && alone(tgt) && wallBehind(tgt))) && tryShove(a)) return;
  }
  if (td?.phase === 'guard') { // go round the raised guard, hit it heavy while it turns
    const side = Math.atan2(Math.sin(a - td.angle), Math.cos(a - td.angle)) > 0 ? 1 : -1, ta = a + Math.PI / 2 * side;
    p.input = d > reach * .75 ? { dx: Math.cos(a + .5 * side), dy: Math.sin(a + .5 * side) } : { dx: Math.cos(ta), dy: Math.sin(ta) };
    if (L?.phase === 'charge') { if (L.progress >= 1) press('release', a); return; }
    if (d < reach + 8 && !busy) press('press', a);
    return;
  }
  if (L?.phase === 'charge') { if (L.progress >= 1 || d > reach + 24) press('release', a); p.input = { dx: 0, dy: 0 }; return; }
  // approach: obliquely toward an archer / caster (not down its firing line), head on otherwise
  if (d > reach * .8) { const off = ranged ? .7 * (mem.obl ??= (rand() < .5 ? 1 : -1)) : 0; p.input = { dx: Math.cos(a + off), dy: Math.sin(a + off) }; if (d > reach + 2) return; }
  else p.input = { dx: 0, dy: 0 };
  // stamina discipline: keep a sidestep in reserve; when winded give ground and let it come back (swing anyway into a staggered foe)
  const stam = playerStamina(p), winded = !!stam && (stam.exhausted || stam.cur < 26);
  if (winded && td?.phase !== 'stagger') { const n = foes.sort((x, y) => dist(x, p) - dist(y, p))[0], away = ang(n, p); p.input = dist(n, p) < 90 ? { dx: Math.cos(away), dy: Math.sin(away) } : { dx: 0, dy: 0 }; return; }
  const stagger = td?.phase === 'stagger' && td.left >= 8 && L?.phase === 'ready' && !winded;
  if (stagger) { press('press', a); return; } // heavy into a staggered enemy
  tryLight(a);
};

// A staff hero also throws its first slotted spell (fire bolt) whenever it is off cooldown and the hero has the breath for it.
const withSpells = (pol: Policy): Policy => (ctx) => {
  if (WEAPON === 'staff' && !(ctx.mem.noSpell > ctx.now)) {
    const tgt = nearest(ctx.foes);
    if (dist(tgt, p) < 250) {
      const L = playerCombatLive(p);
      if (L?.phase !== 'windup' && L?.phase !== 'recovery' && L?.phase !== 'dodge') {
        const mark = messages.length; handleCastSpell(p, { slot: 0, targetId: tgt.id });
        if (messages.length > mark) ctx.mem.noSpell = ctx.now + 3; // refused (cooldown / breath): retry shortly
      }
    }
  }
  pol(ctx);
};
const noShove = (pol: Policy): Policy => (ctx) => { SHOVES = false; try { pol(ctx); } finally { SHOVES = true; } };
const POLICIES: Record<string, Policy> = { mash: withSpells(mash), kite: withSpells(kite), skilled: withSpells(skilled), classic: withSpells(noShove(skilled)) };

// ---------- driver ----------
export interface Cell { weapon: string; enc: string; policy: string; tier: number; n: number; winPct: number; ttk: number; hpLost: number; deaths: number; timeouts: number }
function runCell(enc: string, pol: string, tier: number, runs: number): Cell {
  const weapon = WEAPON;
  let won = 0, deaths = 0, timeouts = 0, ttkSum = 0, hpSum = 0;
  for (let r = 0; r < runs; r++) {
    const seedPol = pol === 'classic' ? 'skilled' : pol; // classic fights the very same fights as skilled
    const res = runFight(enc, POLICIES[pol], tier, hashStr(`${enc}|${seedPol}|${tier}|${r}${WEAPON === 'sword' ? '' : '|' + WEAPON}`) ^ r);
    hpSum += res.hpLostPct; if (res.won) { won++; ttkSum += res.ticks / 20; } if (res.died) deaths++; if (res.timeout) timeouts++;
  }
  return { weapon, enc, policy: pol, tier, n: runs, winPct: won / runs * 100, ttk: won ? ttkSum / won : NaN, hpLost: hpSum / runs, deaths, timeouts };
}

export function table(cells: Cell[], tiers: number[], policies: string[], encs: string[], weapons: string[] = ['sword']): string {
  const f = (c: Cell) => `${c.winPct.toFixed(0)}% / ${c.hpLost.toFixed(0)}%`;
  let out = `Each cell: fights won % / mean player HP lost % (a death counts as 100%). n=${cells[0]?.n} fights per cell.\n\n`;
  for (const w of weapons) {
    const find = (e: string, pol: string, t: number) => cells.find(x => x.weapon === w && x.enc === e && x.policy === pol && x.tier === t)!;
    out += `### Weapon: ${w}\n\n| encounter | policy | ${tiers.map(t => `tier ${t}`).join(' | ')} |\n|---|---|${tiers.map(() => '---').join('|')}|\n`;
    for (const e of encs) for (const pol of policies) out += `| ${e} | ${pol} | ${tiers.map(t => f(find(e, pol, t))).join(' | ')} |\n`;
    out += `\n`;
  }
  out += `Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):\n\n| weapon | encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const w of weapons) for (const e of encs) for (const pol of policies) for (const t of tiers) {
    const c = cells.find(x => x.weapon === w && x.enc === e && x.policy === pol && x.tier === t)!;
    out += `| ${w} | ${e} | ${pol} | ${t} | ${c.winPct.toFixed(0)} | ${Number.isNaN(c.ttk) ? '-' : c.ttk.toFixed(1)} | ${c.hpLost.toFixed(0)} | ${c.deaths} | ${c.timeouts} |\n`;
  }
  return out;
}

const arg = (k: string, d?: string) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
if (process.argv[1]?.endsWith('combat-sim.mts') && arg('trace')) {
  const [e, pol, t, r, w] = arg('trace')!.split(','); WEAPON = w ?? 'sword'; const res = runFight(e, POLICIES[pol], Number(t), hashStr(`${e}|${pol}|${t}|${r}${WEAPON === 'sword' ? '' : '|' + WEAPON}`) ^ Number(r)); console.log(res); process.exit(0);
}
if (process.argv[1]?.endsWith('combat-sim.mts')) {
  const runs = Number(arg('runs', '12')), tiers = (arg('tiers', '0,1,2,3')!).split(',').map(Number);
  const policies = (arg('policy', 'mash,kite,skilled')!).split(','), encs = arg('only') ? arg('only')!.split(',') : Object.keys(ENCOUNTERS);
  const weapons = (arg('weapons', 'sword')!).split(',');
  const cells: Cell[] = [], t0 = Date.now();
  for (const w of weapons) for (const e of encs) for (const pol of policies) for (const t of tiers) {
    WEAPON = w; const c = runCell(e, pol, t, runs); cells.push(c);
    if (!process.argv.includes('--quiet')) process.stderr.write(`${w} ${e} ${pol} T${t}: win ${c.winPct.toFixed(0)}% hp-lost ${c.hpLost.toFixed(0)}% ttk ${Number.isNaN(c.ttk) ? '-' : c.ttk.toFixed(1)}s\n`);
  }
  const md = table(cells, tiers, policies, encs, weapons);
  const outFile = arg('md');
  if (outFile) writeFileSync(outFile, md); else console.log(md);
  process.stderr.write(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  process.exit(0);
}
