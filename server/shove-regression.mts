// Shove and guard break (SHOVE-GUARDBREAK-2026-11-28.md): guard / brace + Space shoves; push by weight class; collision stops the slide;
// slams into walls and into other enemies; light wind-ups interrupted, heavies not; guard break (duration, damage, no bash, delayed attack,
// axe bonus); the enemy shove against a turtling hero; stamina, cooldown, kick vs bash, mounted refusal; the same in a hostile interior.
// In-process, like combat-depth-regression.mts and stamina-regression.mts.
import assert from 'node:assert/strict';
import { TileType as T, HungerMark, TILE_SIZE, type MobKind } from '@colony/shared/protocol';
import { attackSpec, COMBAT_STAMINA } from '@colony/shared/combatRules';
import { SHOVE_RULES, ENEMY_SHOVE, ENEMY_SHOVE_RULES, ENEMY_WEIGHT, ENEMY_ROLE, enemyPhase } from '@colony/shared/enemyCombat';
import { state, players, mobs, wildlife, gates, colonists } from './src/state.js';
import { markTileRegistryStale, setTile } from './src/chunks.js';
import { heroProfileOf, recomputeHeroProfile } from './src/heroes.js';
import { createRaidMob } from './src/raids.js';
import { handleCombatInput, stepPlayerCombat, playerCombatLive, resetPlayerCombat, playerStamina, combatMotion, playerTurtling, shovePlayerGuard, queuePlayerAttack } from './src/playerCombat.js';
import { stepDuel, duelLive, resetDuels, enemyGuardMultiplier } from './src/duelCombat.js';
import { stepPush, resetPushes } from './src/shove.js';
import { ensureEnteredEncounter, mineInteriorMap, resetMines } from './src/mines.js';
import { restoreLivestock, handleAnimalAction, isMounted, dismountHero } from './src/animals.js';
import type { Player, Mob } from './src/types.js';
const W = 64;
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: W, worldWidth: W * 32, worldHeight: W * 32, tiles: new Uint8Array(W * W), biomes: new Uint8Array(W * W), siteGrounds: new Uint8Array(W * W), isPaused: false, spellTick: 1000, cycleTick: 1200, legacyHeroRespawn: false });
markTileRegistryStale();
const p = { id: 'shover', profileKey: 'shover', clan: 0, x: 512, y: 512, hp: 100, dead: false, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0, socket: { OPEN: 1, readyState: 1, send: () => {} } } as unknown as Player;
players.clear(); players.set(p.id, p); colonists.clear();
const prof = heroProfileOf(p);
let checked = 0;
function reset(weapon = 'sword', shield = true) {
  resetPlayerCombat(); resetDuels(); resetPushes(); resetMines(); mobs.clear(); wildlife.clear(); gates.clear(); state.tiles.fill(T.Empty); markTileRegistryStale();
  state.spellTick += 400; state.cycleTick += 400;
  Object.assign(p, { x: 512, y: 512, hp: 100, dead: false, attackCooldownTicks: 0, input: { dx: 0, dy: 0 }, interior: undefined });
  prof.equipment = { weapon: { id: 'sh-' + weapon, slot: 'weapon', kind: weapon, name: weapon, tier: 1, stats: {} } } as any;
  if (shield) (prof.equipment as any).offhand = { id: 'shield', slot: 'offhand', kind: 'shield', name: 'shield', tier: 1, stats: {} };
  recomputeHeroProfile(prof);
}
// One tick: the hero's combat, then every pushed mob's slide (what updateMob / the interior loop do first).
const tick = (n = 1, bodies: { x: number; y: number; hp: number; kind: MobKind; path: unknown[] }[] = [...mobs.values()]) => {
  for (let k = 0; k < n; k++) { state.spellTick++; state.cycleTick++; if (p.attackCooldownTicks > 0) p.attackCooldownTicks--; stepPlayerCombat(p); for (const b of bodies) stepPush(b); }
};
const input = (action: any, angle = 0, on?: boolean) => handleCombatInput(p, { type: 'combat', action, angle, on } as any);
const stam = () => playerStamina(p)?.cur ?? COMBAT_STAMINA.max;
function mob(kind: MobKind, x: number, y: number, id: string): Mob {
  const m = createRaidMob(kind, { x: Math.floor(x / 32), y: Math.floor(y / 32) }, '', false);
  // Q3b.4: no worn kit (its random condition would shift the damage figures).
  mobs.delete(m.id); m.id = id; Object.assign(m, { x, y, hp: 500, maxHp: 500, groupId: null, mark: HungerMark.None, targetType: 'player', targetId: p.id, gear: null }); mobs.set(id, m); return m;
}
// guard (shield) or brace (none) + Space, then let the shove land; returns the reported outcome
function shove(angle = 0): string | undefined {
  input('guard', angle, true); input('press', angle); input('release', angle);
  tick(SHOVE_RULES.windup);
  return playerCombatLive(p)?.shoveFx?.result;
}
// a duel rig against the hero (ready toggles off after each attack, as the mob cooldown does)
function rig(m: Mob, opts: { turtling?: () => boolean; shove?: boolean } = {}) {
  const st = { ready: true, hits: 0 };
  const h = () => ({ id: p.id, target: p, range: m.range, ranged: false, ready: st.ready, scale: 1, clear: () => true,
    hit: () => { st.hits++; st.ready = false; }, cooldown: () => { st.ready = false; }, facing: 0,
    turtling: opts.turtling?.(), shove: opts.shove ? (src: any) => { shovePlayerGuard(p, src); } : undefined });
  return { st, step: () => stepDuel(m as any, h() as any) };
}

// ---------- 1. push distance by weight class; bash vs kick ----------
assert.equal(ENEMY_WEIGHT.goblin, 'light'); assert.equal(ENEMY_WEIGHT.orc, 'medium'); assert.equal(ENEMY_WEIGHT.ogre, 'heavy');
for (const k of Object.keys(ENEMY_ROLE)) assert(ENEMY_WEIGHT[k as MobKind], k + ' has a weight class');
{
  reset(); const light = mob('banditClubman', 536, 512, 'l1');
  assert.equal(shove(), 'push', 'a light enemy is pushed');
  tick(SHOVE_RULES.pushTicks + 2); assert(Math.abs(light.x - 536 - SHOVE_RULES.pushPx.bash) < 1e-6, 'bash: a light enemy slides 1.5 tiles (' + (light.x - 536) + ')');
  assert.equal(light.y, 512, 'straight back from the hero');
  reset(); const med = mob('orc', 536, 512, 'm1'); assert.equal(shove(), 'push');
  tick(SHOVE_RULES.pushTicks + 2); assert(Math.abs(med.x - 536 - SHOVE_RULES.pushPx.bash / 2) < 1e-6, 'a medium enemy slides half as far (' + (med.x - 536) + ')');
  reset(); const heavy = mob('troll', 536, 512, 'h1'); assert.equal(shove(), 'bounce', 'a heavy enemy is not pushed: the hero bounces off');
  const m0 = combatMotion(p); assert(m0.dx < -.99 && m0.mult > 0, 'the hero skids back');
  tick(SHOVE_RULES.pushTicks + 2); assert.equal(heavy.x, 536, 'the troll does not move');
  // the bounce costs time: still in the shove after its normal length
  tick(SHOVE_RULES.recovery - SHOVE_RULES.pushTicks - 2 + 1); assert.equal(playerCombatLive(p)?.phase, 'shove', 'the bounce adds recovery ticks');
  tick(SHOVE_RULES.bounceLoss); assert.notEqual(playerCombatLive(p)?.phase, 'shove');
  // kick: no shield, brace (right mouse) + Space; shorter push, cheaper
  reset('sword', false); const kicked = mob('goblin', 536, 512, 'k1'); const s0 = stam();
  input('guard', 0, true); assert.equal(playerCombatLive(p)?.phase, 'brace', 'right mouse without a shield is a brace');
  assert.equal(shove(), 'push'); assert.equal(playerCombatLive(p)?.shoveFx?.kind, 'kick');
  assert.equal(s0 - stam(), SHOVE_RULES.stamina.kick, 'a kick costs its stamina');
  tick(SHOVE_RULES.pushTicks + 2); assert(Math.abs(kicked.x - 536 - SHOVE_RULES.pushPx.kick) < 1e-6, 'a kick pushes a light enemy 1 tile (' + (kicked.x - 536) + ')');
  // the brace gives no protection
  reset('sword', false); input('guard', 0, true); const { defendPlayer } = await import('./src/playerCombat.js'); assert.equal(defendPlayer(p, 10, { x: 540, y: 512 }), 10, 'a brace blocks nothing');
}
checked++;

// ---------- 2. collision stops the slide: slam into a wall; bowling into another enemy ----------
{
  reset(); const m = mob('banditClubman', 536, 512, 'w1'); setTile(16 * W + 18, T.Wall); markTileRegistryStale(); // wall tile x 576..608
  assert.equal(shove(), 'push'); tick(SHOVE_RULES.pushTicks + 2);
  assert(m.x < 576 - 4 && m.x > 536, 'the slide stops at the wall (' + m.x + ')');
  assert.equal(m.hp, 500 - SHOVE_RULES.slamDamage, 'a slam deals its damage');
  assert.equal(playerCombatLive(p)?.shoveFx?.result, 'slam', 'and is reported to the hero');
  const live = duelLive(m as any)!; assert.equal(live.phase, 'stagger'); assert.equal(live.total, SHOVE_RULES.slamStagger, 'a wall slam staggers 20');
  assert.equal(live.x, m.x, 'the stagger cue follows the body');
  reset(); const a = mob('banditClubman', 536, 512, 'b1'), b = mob('goblin', 556, 512, 'b2');
  shove(); tick(SHOVE_RULES.pushTicks + 2);
  assert(a.x < 556, 'the pushed enemy stops at the other one'); assert.equal(a.hp, 500 - SHOVE_RULES.slamDamage, 'bowling is a slam');
  assert.equal(duelLive(a as any)!.total, SHOVE_RULES.bowlStagger); assert.equal(duelLive(b as any)!.phase, 'stagger'); assert.equal(duelLive(b as any)!.total, SHOVE_RULES.bowlStagger, 'both stagger 12');
  assert.equal(b.hp, 500, 'the bowled enemy takes no damage');
}
checked++;

// ---------- 3. interrupts: a light wind-up yes, a heavy one never ----------
{
  reset(); const m = mob('banditClubman', 536, 512, 'i1'), r = rig(m); r.step(); assert.equal(duelLive(m as any)!.phase, 'windup'); assert(!duelLive(m as any)!.attack!.heavy);
  assert.equal(shove(), 'interrupt', 'a light wind-up is interrupted');
  let live = duelLive(m as any)!; assert.equal(live.phase, 'stagger'); assert.equal(live.total, SHOVE_RULES.interruptStagger);
  for (let k = 0; k < 20; k++) { state.spellTick++; r.step(); } assert.equal(r.st.hits, 0, 'the interrupted blow never lands');
  // an orc's cleave (heavy, super-armour): no interrupt, no push, the hero bounces
  reset(); const id = (() => { for (let n = 0; n < 200; n++) if (enemyPhase('o' + n, 2) === 1) return 'o' + n; throw 0; })();
  const o = mob('orc', 536, 512, id), ro = rig(o);
  ro.step(); for (let k = 0; k < 40 && ro.st.hits < 1; k++) { state.spellTick++; ro.step(); } // first (light) attack lands
  ro.st.ready = true; for (let k = 0; k < 20; k++) { state.spellTick++; ro.step(); if (duelLive(o as any)?.phase === 'windup') break; }
  live = duelLive(o as any)!; assert.equal(live.phase, 'windup'); assert(live.attack!.heavy, 'the orc winds up its cleave');
  assert.equal(shove(), 'bounce', 'a heavy wind-up shrugs the shove off');
  assert.equal(duelLive(o as any)!.phase, 'windup', 'and keeps winding up'); tick(SHOVE_RULES.pushTicks); assert.equal(o.x, 536, 'without moving');
}
checked++;

// ---------- 4. guard break ----------
{
  reset(); const m = mob('armoredOrc', 536, 512, 'g1'), r = rig(m); r.st.ready = false; r.step();
  assert.equal(duelLive(m as any)!.phase, 'guard'); assert.equal(enemyGuardMultiplier(m as any, p, attackSpec('sword')), .4, 'a raised guard: a light sword blow does .4');
  assert.equal(shove(), 'break', 'a shove into the raised guard breaks it');
  let live = duelLive(m as any)!; assert.equal(live.broken?.left, SHOVE_RULES.guardBreakTicks, 'broken for 40 ticks'); assert.equal(live.broken?.total, SHOVE_RULES.guardBreakTicks);
  resetPushes(); m.x = 536; // (the half push of a medium enemy is covered above; keep it in reach for the timing checks)
  state.spellTick++; r.step(); assert.notEqual(duelLive(m as any)!.phase, 'guard', 'no guard while broken');
  assert.equal(enemyGuardMultiplier(m as any, p, attackSpec('sword')), 1, 'full damage from the front');
  assert.equal(enemyGuardMultiplier(m as any, p, attackSpec('axe')), SHOVE_RULES.axeBrokenMult, 'axe light into a broken guard x1.15');
  // its next attack waits brokenAttackDelay ticks from the break, and is not a bash
  r.st.ready = true; state.spellTick++; r.step(); assert.notEqual(duelLive(m as any)!.phase, 'windup', 'the next attack is delayed');
  let started = -1; for (let k = 0; k < SHOVE_RULES.brokenAttackDelay + 2; k++) { state.spellTick++; r.step(); if (duelLive(m as any)?.phase === 'windup') { started = k; break; } }
  assert(started >= 0, 'then it attacks'); assert.notEqual(duelLive(m as any)!.attack!.id, 'bash', 'a broken guard cannot bash');
  // the break wears off: the guard comes back
  for (let k = 0; k < SHOVE_RULES.guardBreakTicks; k++) { state.spellTick++; r.step(); }
  r.st.ready = false; state.spellTick++; r.step(); live = duelLive(m as any)!; assert(!live.broken, 'the break wears off'); assert.equal(live.phase, 'guard', 'and the guard is back');
  // a defender's bash wind-up is a raised shield too: shoved, it is interrupted and broken
  reset(); const d = mob('armoredOrc', 536, 512, 'g2'), rd = rig(d); rd.step(); assert.equal(duelLive(d as any)!.attack!.id, 'bash');
  assert.equal(shove(), 'break'); assert.equal(duelLive(d as any)!.phase, 'stagger'); assert(duelLive(d as any)!.broken);
  // a shove from behind does not break the guard (it just pushes)
  reset(); const g = mob('skeleton', 536, 512, 'g3'), rg = rig(g); rg.st.ready = false; rg.step();
  for (let k = 0; k < 60; k++) { state.spellTick++; Object.assign(p, { x: 560, y: 512 }); rg.step(); } // hero east: guard turns east
  Object.assign(p, { x: 512, y: 512 }); // now shove from the west, behind the guard (the guard turns slowly)
  assert.equal(shove(), 'push', 'a shove into the back of the guard is a push');
}
checked++;

// ---------- 5. the enemy shove: only against a hero turtling behind a shield ----------
{
  reset(); const m = mob('armoredOrc', 536, 512, 'e1'), r = rig(m, { turtling: () => playerTurtling(p), shove: true });
  input('guard', 0, true); tick(10); assert(!playerTurtling(p)); r.step(); assert.notEqual(duelLive(m as any)!.attack!.id, 'shove', 'a short guard is not shoved');
  reset(); const m2 = mob('armoredOrc', 536, 512, 'e2'), r2 = rig(m2, { turtling: () => playerTurtling(p), shove: true });
  input('guard', 0, true); tick(ENEMY_SHOVE_RULES.turtleTicks + 2); assert(playerTurtling(p), 'a guard held 1.5 s is turtling');
  r2.step(); let live = duelLive(m2 as any)!; assert.equal(live.attack!.id, 'shove'); assert.equal(live.total, ENEMY_SHOVE.windup, '8-tick telegraph'); assert(!live.attack!.heavy);
  const hp = p.hp; for (let k = 0; k < ENEMY_SHOVE.windup; k++) { state.spellTick++; state.cycleTick++; stepPlayerCombat(p); r2.step(); }
  assert.equal(playerCombatLive(p)?.feedback, 'guardBreak', 'the shove knocks the guard aside'); assert.notEqual(playerCombatLive(p)?.phase, 'guard'); assert.equal(p.hp, hp, 'no damage');
  input('guard', 0, true); assert.notEqual(playerCombatLive(p)?.phase, 'guard', 'the guard cannot go straight back up');
  // a sidestep beats it
  reset(); const m3 = mob('armoredOrc', 536, 512, 'e3'), r3 = rig(m3, { turtling: () => playerTurtling(p), shove: true });
  input('guard', 0, true); tick(ENEMY_SHOVE_RULES.turtleTicks + 2); r3.step(); assert.equal(duelLive(m3 as any)!.attack!.id, 'shove');
  for (let k = 0; k < ENEMY_SHOVE.windup; k++) { if (k === ENEMY_SHOVE.windup - 2) input('dodge', 0); state.spellTick++; state.cycleTick++; stepPlayerCombat(p); r3.step(); }
  assert.notEqual(playerCombatLive(p)?.feedback, 'guardBreak', 'a sidestep beats the enemy shove');
  // a strike during its wind-up interrupts it
  reset(); const m4 = mob('armoredOrc', 536, 512, 'e4'), r4 = rig(m4, { turtling: () => playerTurtling(p), shove: true });
  input('guard', 0, true); tick(ENEMY_SHOVE_RULES.turtleTicks + 2); r4.step(); assert.equal(duelLive(m4 as any)!.attack!.id, 'shove');
  assert.equal(enemyGuardMultiplier(m4 as any, p, attackSpec('sword')), 1); assert.equal(duelLive(m4 as any)!.phase, 'stagger', 'striking first beats it');
  // light roles never shove
  reset(); const m5 = mob('banditClubman', 536, 512, 'e5'), r5 = rig(m5, { turtling: () => true, shove: true }); r5.step(); assert.notEqual(duelLive(m5 as any)!.attack!.id, 'shove', 'grunts do not shove');
  assert(ENEMY_SHOVE_RULES.roles.includes(ENEMY_ROLE.troll) && ENEMY_SHOVE_RULES.roles.includes(ENEMY_ROLE.skeleton), 'brutes and shielded enemies shove');
}
checked++;

// ---------- 6. stamina, cooldown, plain Space unchanged, mounted refusal ----------
{
  reset(); const before = stam(); assert.equal(shove(), 'miss', 'nothing in reach: a miss'); assert.equal(before - stam(), SHOVE_RULES.stamina.bash, 'a bash costs 14');
  tick(SHOVE_RULES.recovery + 1); input('press'); assert.notEqual(playerCombatLive(p)?.phase, 'shove', 'the shove has a cooldown');
  tick(SHOVE_RULES.cooldown); input('press'); assert.equal(playerCombatLive(p)?.phase, 'shove', 'and is ready again after it');
  // exhausted: refused
  reset(); for (let k = 0; k < 14; k++) { queuePlayerAttack(p, false, 0); tick(16); } assert(playerStamina(p)?.exhausted);
  input('guard', 0, true); input('press'); assert.notEqual(playerCombatLive(p)?.phase, 'shove', 'no shove while exhausted');
  // plain Space without guard is unchanged: a charge / strike
  reset(); input('press'); assert.equal(playerCombatLive(p)?.phase, 'charge', 'Space alone still charges a strike'); input('release'); assert.equal(playerCombatLive(p)?.phase, 'windup');
  // after a shove with right mouse still held the shield comes back up
  reset(); shove(); tick(SHOVE_RULES.recovery + 1); assert.equal(playerCombatLive(p)?.phase, 'guard', 'the guard returns after the shove');
  // mounted: no shove
  reset(); setTile(14 * W + 16, T.Stables); restoreLivestock({ nextId: 2, lastDay: 0, houses: [], animals: [{ id: 1, species: 'horse', male: true, born: -100, house: '16,14', fed: 1, watered: 1, happiness: 100, health: 100, productDays: 0, productFrac: 0 }] } as any);
  assert.match(handleAnimalAction(p, { tileX: 16, tileY: 14, op: 'ride', id: 1 } as any), /mount/); assert(isMounted(p));
  const t = mob('banditClubman', 536, 512, 'r1'); input('guard', 0, true); input('press'); assert.notEqual(playerCombatLive(p)?.phase, 'shove', 'a mounted hero cannot shove'); tick(10); assert.equal(t.x, 536);
  dismountHero(p, true);
}
checked++;

// ---------- 7. hostile interiors (cave / ruin / camp): push, wall slam ----------
for (const tile of [T.CaveEntrance, T.RuinEntrance, T.CampEntrance]) {
  reset(); setTile(10 * W + 10, tile); const rec = ensureEnteredEncounter(10, 10)!; const grid = mineInteriorMap(10, 10, 1, rec.variant ?? 0), w = grid.map.w;
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < grid.map.h && !grid.solid[y * w + x];
  let run: { x: number; y: number } | undefined, wall: { x: number; y: number } | undefined;
  for (let y = 2; y < grid.map.h - 2; y++) for (let x = 2; x < w - 6; x++) {
    if (!run && [0, 1, 2, 3, 4].every(d => open(x + d, y))) run = { x, y };
    if (!wall && open(x, y) && open(x + 1, y) && !open(x + 2, y)) wall = { x, y };
  }
  assert(run && wall, 'the interior has room to shove in');
  const L = rec.layers[0]; L.mobs.forEach(m => { m.hp = 500; m.maxHp = 500; m.specialId = undefined; m.awake = true; });
  const enter = (at: { x: number; y: number }) => { p.interior = { key: '10,10', tx: 10, ty: 10, tile, templateId: 'mine', level: 1, variant: rec.variant ?? 0, storey: 0, x: (at.x + .5) * TILE_SIZE, y: (at.y + .5) * TILE_SIZE } as any; };
  const target = L.mobs[0]; target.kind = 'banditClubman'; L.mobs = [target];
  Object.assign(target, { x: run!.x + 1, y: run!.y }); enter(run!);
  assert.equal(shove(), 'push', tile + ': interior push'); tick(SHOVE_RULES.pushTicks + 2, L.mobs);
  assert(Math.abs(target.x - (run!.x + 1) - SHOVE_RULES.pushPx.bash / TILE_SIZE) < 1e-6, tile + ': the monster slides 1.5 tiles (' + (target.x - run!.x - 1) + ')');
  tick(SHOVE_RULES.cooldown);
  Object.assign(target, { x: wall!.x + 1, y: wall!.y, hp: 500 }); enter(wall!);
  assert.equal(shove(), 'push'); tick(SHOVE_RULES.pushTicks + 2, L.mobs);
  assert(target.x < wall!.x + 1.75, tile + ': stopped by the rock (' + target.x + ')'); assert.equal(target.hp, 500 - SHOVE_RULES.slamDamage, tile + ': slammed into the wall');
  assert.equal(playerCombatLive(p)?.shoveFx?.result, 'slam');
}
checked++;
console.log(`PASS ${checked} shove / guard-break scenarios: push by weight, bash vs kick, brace, wall and mob slams, light interrupt vs heavy super-armour, guard break (duration, damage, delay, no bash, axe), enemy shove vs turtling, stamina / cooldown / mounted, hostile interiors`);
