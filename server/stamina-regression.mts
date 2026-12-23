import {MEAL} from '@colony/shared/cooking';
// Combat depth Phase B (COMBAT-DEPTH-2026-11-27.md): stamina, exhaustion, miss recovery, weapon identity tables, the kite counter (rush)
// and the death cost. In-process, like combat-depth-regression.mts.
import assert from 'node:assert/strict';
import { TileType as T, HungerMark, type MobKind } from '@colony/shared/protocol';
import { COMBAT_STAMINA, WEAPON_RULES, attackSpec, combatStaminaCost, type CombatWeapon } from '@colony/shared/combatRules';
import { KITE_RULES, RUSH, ENEMY_ROLE } from '@colony/shared/enemyCombat';
import { state, players, mobs, wildlife, gates, colonists } from './src/state.js';
import { markTileRegistryStale } from './src/chunks.js';
import { heroProfileOf, recomputeHeroProfile } from './src/heroes.js';
import { createRaidMob } from './src/raids.js';
import { handleCombatInput, stepPlayerCombat, playerCombatLive, defendPlayer, resetPlayerCombat, playerStamina, spendPlayerStamina, queuePlayerAttack, WOUNDED_TICKS } from './src/playerCombat.js';
import { stepDuel, duelLive, resetDuels, enemyGuardMultiplier } from './src/duelCombat.js';
import { onHeroDeath, DEATH_PACK_LOSS } from './src/people.js';
import { lifeOf } from './src/herolife.js';
import type { Player, Mob } from './src/types.js';
const W = 64;
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: W, worldWidth: W * 32, worldHeight: W * 32, tiles: new Uint8Array(W * W), biomes: new Uint8Array(W * W), siteGrounds: new Uint8Array(W * W), isPaused: false, spellTick: 1000, cycleTick: 1200, legacyHeroRespawn: false });
markTileRegistryStale();
const p = { id: 'fighter', profileKey: 'fighter', clan: 0, x: 512, y: 512, hp: 100, dead: false, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0, socket: { OPEN: 1, readyState: 1, send: () => {} } } as unknown as Player;
players.clear(); players.set(p.id, p); colonists.clear();
const prof = heroProfileOf(p);
let checked = 0;
function reset(weapon = 'sword', shield = false) {
  resetPlayerCombat(); resetDuels(); mobs.clear(); wildlife.clear(); gates.clear(); state.tiles.fill(T.Empty); markTileRegistryStale();
  state.spellTick += 400; state.cycleTick += 400;
  Object.assign(p, { x: 512, y: 512, hp: 100, dead: false, attackCooldownTicks: 0, input: { dx: 0, dy: 0 }, interior: undefined, woundedUntil: undefined });
  prof.equipment = { weapon: { id: 'sb-' + weapon, slot: 'weapon', kind: weapon, name: weapon, tier: 1, stats: {} } } as any;
  if (shield) (prof.equipment as any).offhand = { id: 'shield', slot: 'offhand', kind: 'shield', name: 'shield', tier: 1, stats: {} };
  recomputeHeroProfile(prof);
}
const tick = (n = 1) => { for (let k = 0; k < n; k++) { state.spellTick++; state.cycleTick++; if (p.attackCooldownTicks > 0) p.attackCooldownTicks--; stepPlayerCombat(p); } };
const input = (action: any, angle = 0, on?: boolean) => handleCombatInput(p, { type: 'combat', action, angle, on } as any);
const stam = () => playerStamina(p)?.cur ?? COMBAT_STAMINA.max;
function mob(kind: MobKind, x: number, y: number, id: string): Mob {
  const m = createRaidMob(kind, { x: Math.floor(x / 32), y: Math.floor(y / 32) }, '', false);
  mobs.delete(m.id); m.id = id; Object.assign(m, { x, y, hp: 500, maxHp: 500, groupId: null, mark: HungerMark.None, targetType: 'player', targetId: p.id, gear: null }); mobs.set(id, m); return m; // Q3b.4: no worn kit (its random condition would shift the damage figures)
}
const swing = () => { queuePlayerAttack(p, false, 0); tick(14); };

// ---------- 1. spending, regeneration pause, exhaustion ----------
reset();
tick(1); assert.equal(playerStamina(p), undefined, 'a rested hero reports full stamina by omission');
assert(queuePlayerAttack(p, false, 0)); assert.equal(stam(), COMBAT_STAMINA.max - WEAPON_RULES.sword.light, 'a light sword swing spends its weapon cost');
const after = stam(); tick(COMBAT_STAMINA.regenDelay - 2); assert.equal(stam(), after, 'regeneration pauses after spending');
tick(12); assert(stam() > after, 'then it resumes (slowly)'); assert(COMBAT_STAMINA.regenPerTick * 20 < WEAPON_RULES.sword.light * 2.5, 'regen per second is below two swings\' cost');
reset(); let swings = 0; while (!playerStamina(p)?.exhausted && swings < 40) { queuePlayerAttack(p, false, 0); tick(16); swings++; }
assert(playerStamina(p)?.exhausted, 'mashing runs the pool dry'); assert(swings <= 14, 'within ~14 uninterrupted swings (' + swings + ')');
// exhausted: no heavy, no sidestep, no spell, no guard; weak lights
input('dodge', 0); assert.notEqual(playerCombatLive(p)?.phase, 'dodge', 'no sidestep while exhausted');
tick(20); input('press'); tick(10); input('release'); assert(!playerCombatLive(p)?.heavy, 'a charged blow degrades to a light one when exhausted');
const spec = attackSpec('sword'); const lightRecovery = spec.recovery;
reset(); (stepPlayerCombat(p)); for (let k = 0; k < 14; k++) { queuePlayerAttack(p, false, 0); tick(16); }
tick(16); const m1 = mob('banditClubman', 540, 512, 'tired'); const hpBefore = m1.hp; assert(queuePlayerAttack(p, false, 0)); tick(3);
assert(playerStamina(p)?.exhausted); assert(hpBefore - m1.hp > 0 && hpBefore - m1.hp <= 15 * COMBAT_STAMINA.exhaustedDamageMult + 1e-6, 'an exhausted hit does half damage (' + (hpBefore - m1.hp) + ')');
void lightRecovery;
// recovery from exhaustion needs rest and time
reset(); for (let k = 0; k < 14; k++) { queuePlayerAttack(p, false, 0); tick(16); } assert(playerStamina(p)?.exhausted);
tick(COMBAT_STAMINA.regenDelay + 20 / (COMBAT_STAMINA.regenPerTick * COMBAT_STAMINA.exhaustedRegenMult) + 15); assert(!playerStamina(p)?.exhausted, 'exhaustion ends after a rest');
checked++;

// ---------- 2. sidestep and guard cost ----------
reset('sword', true);
{
  const before = stam(); input('dodge', 0); assert.equal(playerCombatLive(p)?.phase, 'dodge'); assert.equal(stam(), before - COMBAT_STAMINA.dodge);
  reset('sword', true); input('guard', 0, true); tick(10); assert(stam() < COMBAT_STAMINA.max - 2, 'holding a guard drains stamina'); const held = stam();
  tick(3); assert(stam() < held);
  defendPlayer(p, 10, { x: 540, y: 512 }); assert(stam() < held - COMBAT_STAMINA.blockCost + 1, 'a blocked blow costs stamina');
  reset('sword', true); input('guard', 0, true); tick(2); const s0 = stam(); defendPlayer(p, 10, { x: 540, y: 512, parry: () => {} }); assert(stam() >= s0 - 1, 'a timed parry is free');
}
checked++;

// ---------- 3. miss recovery ----------
reset();
{
  reset(); const t = mob('banditClubman', 540, 512, 'hit'); queuePlayerAttack(p, false, 0); tick(10); assert(t.hp < 500); assert.notEqual(playerCombatLive(p)?.phase, 'recovery');
  reset(); queuePlayerAttack(p, false, 0); tick(10); assert.equal(playerCombatLive(p)?.phase, 'recovery', 'a swing that hits nothing is still recovering after 10 ticks');
  tick(WEAPON_RULES.sword.miss - 1); assert.equal(playerCombatLive(p)?.phase, 'recovery'); tick(2); assert.notEqual(playerCombatLive(p)?.phase, 'recovery', 'and recovers after the weapon\'s miss penalty');
  for (const w of ['axe', 'spear', 'bow'] as const) assert(WEAPON_RULES[w].miss >= WEAPON_RULES.sword.miss - 1, w + ' miss penalty is not lighter than the sword\'s by much');
  assert(WEAPON_RULES.axe.miss > WEAPON_RULES.sword.miss, 'the axe punishes a miss harder');
}
checked++;

// ---------- 4. weapon identity tables ----------
{
  const s = attackSpec('sword'), a = attackSpec('axe'), sp = attackSpec('spear'), b = attackSpec('bow'), st = attackSpec('staff');
  assert(sp.reach > s.reach + 15 && sp.width < s.width + 8 && sp.arc < s.arc, 'spear: reach and a narrow thrust');
  assert(a.windup > s.windup && a.recovery > s.recovery && attackSpec('axe', true).guardBreak, 'axe: slow, guard-breaking heavy');
  assert(WEAPON_RULES.axe.light > WEAPON_RULES.sword.light && WEAPON_RULES.axe.heavy > WEAPON_RULES.sword.heavy, 'axe: big stamina');
  assert(b.reach > 120 && b.windup >= s.windup + 1 && WEAPON_RULES.bow.closeMult! < 1, 'bow: range, slower draw, weak up close');
  assert(st.damageMult < .7 && WEAPON_RULES.staff.spellMult > 1, 'staff: weak melee, stronger spells');
  assert.equal(combatStaminaCost('light', 'axe'), WEAPON_RULES.axe.light);
  // axe light cuts through a guard better than the sword; close-range penalties apply
  reset('axe'); const orc = mob('armoredOrc', 530, 512, 'g1'); const r = { id: p.id, target: p, range: orc.range, ranged: false, ready: false, scale: 1, clear: () => true, hit: () => {}, cooldown: () => {} };
  stepDuel(orc as any, r as any); assert.equal(duelLive(orc as any)!.phase, 'guard');
  assert.equal(enemyGuardMultiplier(orc as any, p, attackSpec('axe')), WEAPON_RULES.axe.guardLight); assert(WEAPON_RULES.axe.guardLight > WEAPON_RULES.sword.guardLight);
  reset('spear'); const near = mob('banditClubman', 524, 512, 'sp1'), far = mob('banditClubman', 560, 540, 'sp2'); void far;
  queuePlayerAttack(p, false, 0); tick(5); assert(Math.abs((500 - near.hp) - 15 * WEAPON_RULES.spear.closeMult! * 1) < 1e-6 || 500 - near.hp < 15, 'a spear tip jammed against the target hits for less (' + (500 - near.hp) + ')');
  reset('spear'); const tip = mob('banditClubman', 556, 512, 'sp3'); queuePlayerAttack(p, false, 0); tick(5); assert(Math.abs(500 - tip.hp - 15) < 1e-6, 'at the tip the spear hits in full');
  reset('bow'); const close = mob('banditClubman', 550, 512, 'b1'); queuePlayerAttack(p, false, 0); tick(8); assert(500 - close.hp < 15, 'a bow shot at point blank is weak');
  reset('bow'); const dist = mob('banditClubman', 640, 512, 'b2'); queuePlayerAttack(p, false, 0); tick(16); assert(Math.abs(500 - dist.hp - 15) < 1e-6, 'at range it is full ' + (500 - dist.hp));
  // staff raises spell power
  reset('staff'); assert(prof.stats.spellPowerMult >= 1.3 - 1e-9); reset('sword'); assert(prof.stats.spellPowerMult < 1.3);
}
checked++;

// ---------- 5. kite counter: a hero held at the end of reach is rushed; closing in is not ----------
reset();
{
  const m = mob('banditClubman', 556, 512, 'k1'), tgt = { x: 512, y: 512 }; // 44 px away: inside the sword's reach, outside the club's 25 px
  let moved: { x: number; y: number; k?: number }[] = [], ready = true;
  const h = () => ({ id: p.id, target: tgt, range: m.range, ranged: false, ready, scale: 1, clear: () => true, hit: () => { ready = false; }, cooldown: () => { ready = false; }, moveTo: (x: number, y: number, k?: number) => { moved.push({ x, y, k }); } });
  for (let k = 0; k < KITE_RULES.bandTicks - 1; k++) { state.spellTick++; stepDuel(m as any, h() as any); }
  assert.equal(duelLive(m as any), undefined, 'not yet: a kiter must hold the gap for bandTicks');
  state.spellTick++; stepDuel(m as any, h() as any); const live = duelLive(m as any)!;
  assert.equal(live.attack!.id, 'rush'); assert.equal(live.total, RUSH.windup); assert(live.reach > 44, 'the rush covers the gap'); assert.equal(live.attack!.shape, 'line');
  for (let k = 0; k < RUSH.windup; k++) { state.spellTick++; stepDuel(m as any, h() as any); }
  assert(moved.length >= KITE_RULES.burstTicks && moved.every(x => x.k === KITE_RULES.burstSpeedMult), 'the enemy bursts forward in the last ticks of the wind-up');
  assert.equal(duelLive(m as any)!.phase, 'recovery');
  // a hero that walks in (the gap shrinks each tick) never triggers it
  reset(); const m2 = mob('banditClubman', 600, 512, 'k2'); let x = 600; const tg2 = { x: 512, y: 512 }; ready = true;
  const h2 = () => ({ id: p.id, target: tg2, range: m2.range, ranged: false, ready: true, scale: 1, clear: () => true, hit: () => {}, cooldown: () => {}, moveTo: () => {} });
  for (let k = 0; k < 30; k++) { m2.x = x; x -= 2; state.spellTick++; stepDuel(m2 as any, h2() as any); if (duelLive(m2 as any)) break; }
  assert.equal(duelLive(m2 as any)?.attack?.id === 'rush', false, 'an enemy that is closing the gap does not rush');
  assert(KITE_RULES.roles.includes(ENEMY_ROLE.banditClubman) && !KITE_RULES.roles.includes(ENEMY_ROLE.armoredOrc), 'grunts and brutes rush; shielded and ranged roles do not');
}
checked++;

// ---------- 6. death cost ----------
reset();
{
  const life = lifeOf(p); life.pack = { rock: 10, iron: 5 } as any; prof.equipment = { ...prof.equipment }; const gear = JSON.stringify(prof.equipment); const xp = prof.xp;
  onHeroDeath(p);
  assert.equal(life.pack.rock, Math.floor(10 * (1 - DEATH_PACK_LOSS))); assert.equal(life.pack.iron, Math.floor(5 * (1 - DEATH_PACK_LOSS)), 'half of the carried goods are lost');
  assert.equal(JSON.stringify(prof.equipment), gear, 'equipped gear is never touched'); assert.equal(prof.xp, xp, 'xp is not touched by the fall itself (the heir / Church rules apply on rising)');
  assert(p.dead);
  p.dead = false; p.woundedUntil = state.cycleTick + WOUNDED_TICKS; p.hp = 60; resetPlayerCombat(); tick(1);
  assert.equal(playerStamina(p)?.max, Math.round(COMBAT_STAMINA.max * COMBAT_STAMINA.woundedMaxMult), 'a battle-worn hero has a smaller stamina pool'); assert(playerStamina(p)?.wounded);
  state.cycleTick += WOUNDED_TICKS + 1; tick(200); assert.equal(playerStamina(p), undefined, 'the debuff wears off');
}
checked++;

// ---------- 7. healing is not free mid-fight ----------
{
  const { HEAL_IN_COMBAT_MULT } = await import('./src/spells.js'); assert(HEAL_IN_COMBAT_MULT < 1);
  reset(); defendPlayer(p, 5, { x: 540, y: 512 }); const { playerInCombat } = await import('./src/playerCombat.js'); assert(playerInCombat(p), 'struck hero is in combat'); tick(120); assert(!playerInCombat(p), 'and out of it a few seconds later');
}
checked++;
// A Good meal increases combat breath and its regeneration, never tool energy.
reset();const mealLife=lifeOf(p);mealLife.energy=37;mealLife.meals=[{kind:'stamina',grade:2,left:60}];
tick(1);assert.equal(playerStamina(p)?.max,COMBAT_STAMINA.max+MEAL.staminaMax[1]);
assert(spendPlayerStamina(p,60));const spent=stam();tick(COMBAT_STAMINA.regenDelay+20);
const expected=spent+(COMBAT_STAMINA.regenPerTick+MEAL.staminaRegen[1]/20)*21;
assert(Math.abs(stam()-expected)<.11,'meal regeneration is applied to combat stamina');assert.equal(mealLife.energy,37);
mealLife.meals[0].left=0;tick(1);assert.equal(playerStamina(p)?.max??COMBAT_STAMINA.max,COMBAT_STAMINA.max);delete mealLife.meals;checked++;
console.log(`PASS ${checked} stamina / weapon / kite-counter / death-cost scenarios`);
