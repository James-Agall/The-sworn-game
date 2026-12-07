// Combat depth (COMBAT-DEPTH-2026-11-27.md): enemy attack tables, telegraph timing, sidestep i-frames, interrupts / parries /
// punish windows, and the five enemy roles (brute, archer, flanker, shielded, caller). In-process, in the style of
// player-combat-regression.mts: the real playerCombat.ts / duelCombat.ts / mobs.ts run against a hand-driven clock.
import assert from 'node:assert/strict';
import { TileType as T, HungerMark, TILE_SIZE, type MobKind } from '@colony/shared/protocol';
import { attackSpec, duelThreatens, COMBAT_DODGE_IFRAME_TICKS } from '@colony/shared/combatRules';
import { ENEMY_ROLE, ROLE_RULES, GUARD_TURN_PER_TICK, HEAVY_PUNISH_MULT, enemyMoves, enemyPhase, pickEnemyAttack } from '@colony/shared/enemyCombat';
import { encounterEnemies } from '@colony/shared/encounters';
import { duelStyle } from '@colony/shared/combatRules';
import { state, players, mobs, wildlife, gates, colonists } from './src/state.js';
import { markTileRegistryStale } from './src/chunks.js';
import { heroProfileOf, recomputeHeroProfile } from './src/heroes.js';
import { createRaidMob } from './src/raids.js';
import { handleCombatInput, stepPlayerCombat, playerCombatLive, defendPlayer, resetPlayerCombat, queuePlayerAttack } from './src/playerCombat.js';
import { stepDuel, duelLive, enemyGuardMultiplier, resetDuels } from './src/duelCombat.js';
import { updateMob, callerBuffMult } from './src/mobs.js';
import { ensureEnteredEncounter, resetMines } from './src/mines.js';
import { setTile } from './src/chunks.js';
import type { Player, Mob } from './src/types.js';
const W = 64;
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: W, worldWidth: W * 32, worldHeight: W * 32, tiles: new Uint8Array(W * W), biomes: new Uint8Array(W * W), siteGrounds: new Uint8Array(W * W), isPaused: false, spellTick: 1000, cycleTick: 1200, legacyHeroRespawn: false });
markTileRegistryStale();
const p = { id: 'fighter', profileKey: 'fighter', clan: 0, x: 512, y: 512, hp: 100, dead: false, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0, socket: { OPEN: 1, readyState: 1, send: () => {} } } as unknown as Player;
players.clear(); players.set(p.id, p); colonists.clear();
const prof = heroProfileOf(p);
let checked = 0;
function reset(weapon = 'sword', shield = false) {
  resetPlayerCombat(); resetDuels(); resetMines(); mobs.clear(); wildlife.clear(); gates.clear(); state.tiles.fill(T.Empty); markTileRegistryStale();
  Object.assign(p, { x: 512, y: 512, hp: 100, dead: false, attackCooldownTicks: 0, input: { dx: 0, dy: 0 }, interior: undefined });
  prof.equipment = { weapon: { id: 'cd-' + weapon, slot: 'weapon', kind: weapon, name: weapon, tier: 1, stats: {} } } as any;
  if (shield) (prof.equipment as any).offhand = { id: 'shield', slot: 'offhand', kind: 'shield', name: 'shield', tier: 1, stats: {} };
  recomputeHeroProfile(prof);
}
const tick = (n = 1) => { for (let k = 0; k < n; k++) { state.spellTick++; state.cycleTick++; if (p.attackCooldownTicks > 0) p.attackCooldownTicks--; stepPlayerCombat(p); } };
const input = (action: any, angle = 0, on?: boolean) => handleCombatInput(p, { type: 'combat', action, angle, on } as any);
function mob(kind: MobKind, x: number, y: number, id?: string): Mob {
  const m = createRaidMob(kind, { x: Math.floor(x / 32), y: Math.floor(y / 32) }, '', false);
  mobs.delete(m.id); if (id) m.id = id;
  Object.assign(m, { x, y, groupId: null, mark: HungerMark.None, targetType: 'player', targetId: p.id }); mobs.set(m.id, m); return m;
}
// An id whose heavy phase is `want` (0 = the 2nd attack of a 2-cycle is heavy when count 1 -> (1+phase)%2==0 -> phase 1).
const idWithPhase = (every: number, want: number) => { for (let n = 0; n < 500; n++) if (enemyPhase('x' + n, every) === want) return 'x' + n; throw new Error('no id'); };
// A hand-driven duel rig: stepDuel against a fixed target; `damage` collects every hit the enemy lands.
interface Hit { x: number; y: number; heavy?: boolean; mult?: number; parry?: () => void }
function rig(m: Mob, target: { x: number; y: number }, opts: { range?: number; facing?: number; ranged?: boolean } = {}) {
  const hits: Hit[] = [], moves: { x: number; y: number }[] = [], state_ = { ready: true, retreated: 0 };
  const h = () => ({
    id: p.id, target, range: opts.range ?? m.range, ranged: opts.ranged ?? !m.melee, ready: state_.ready, scale: 1, clear: () => true,
    hit: (s: Hit) => { hits.push(s); state_.ready = false; }, cooldown: () => { state_.ready = false; },
    retreat: () => { state_.retreated++; }, moveTo: (x: number, y: number) => { moves.push({ x, y }); }, facing: opts.facing,
  });
  return { hits, moves, st: state_, step: () => stepDuel(m as any, h() as any), run: (n: number) => { for (let k = 0; k < n; k++) { state.spellTick++; state.cycleTick++; stepDuel(m as any, h() as any); } } };
}

// ---------- 1. the data tables ----------
for (const kind of Object.keys(ENEMY_ROLE) as MobKind[]) {
  const moves = enemyMoves(kind, duelStyle(kind, false));
  assert(ENEMY_ROLE[kind], kind + ' has a role');
  if (moves.heavy) {
    assert(moves.heavy.windup >= moves.light.windup + 4, kind + ': a heavy attack winds up visibly longer than its light one');
    assert(moves.heavy.recovery >= 14 && moves.heavy.recovery > moves.light.recovery, kind + ': a heavy attack leaves a real punish window');
    assert(moves.heavy.damageMult > 1 && moves.heavyEvery >= 2);
    assert.equal(pickEnemyAttack(moves, 0, 0).id, moves.light.id, kind + ': the first attack is never the heavy one');
    assert.equal(pickEnemyAttack(moves, moves.heavyEvery, 0).id, moves.heavy.id);
  }
}
const roles = new Set(Object.values(ENEMY_ROLE));
for (const r of ['grunt', 'brute', 'archer', 'flanker', 'shielded', 'caller'] as const) assert(roles.has(r), 'role in use: ' + r);
assert.equal(ENEMY_ROLE.ogre, 'brute'); assert.equal(ENEMY_ROLE.banditArcher, 'archer'); assert.equal(ENEMY_ROLE.wolf, 'flanker'); assert.equal(ENEMY_ROLE.armoredOrc, 'shielded'); assert.equal(ENEMY_ROLE.darkShaman, 'caller');
assert(COMBAT_DODGE_IFRAME_TICKS >= 4 && COMBAT_DODGE_IFRAME_TICKS <= 8, 'i-frames are defined in shared rules and short');
checked++;

// ---------- 2. telegraph timing: committed wind-up, visible phases, light then heavy ----------
reset();
{
  const m = mob('banditClubman', 530, 512, idWithPhase(2, 1)), r = rig(m, p);   // 2nd attack is the heavy smash
  r.step(); let live = duelLive(m as any)!;
  assert.equal(live.phase, 'windup'); assert.equal(live.total, 8, 'light swing winds up for 8 ticks'); assert.equal(live.attack!.id, 'swing'); assert.equal(live.role, 'grunt');
  r.run(7); assert.equal(r.hits.length, 0, 'nothing lands before the wind-up ends'); r.run(1);
  assert.equal(r.hits.length, 1, 'the light swing lands when the wind-up ends'); assert.equal(duelLive(m as any)!.phase, 'recovery'); assert.equal(duelLive(m as any)!.total, 8);
  r.run(8); r.run(1); r.st.ready = true;
  r.step(); live = duelLive(m as any)!;
  assert.equal(live.attack!.id, 'smash'); assert(live.attack!.heavy, 'the heavy attack is flagged for the red telegraph'); assert.equal(live.total, 14, 'smash winds up 14 ticks');
  assert(duelThreatens(live, p), 'the telegraph shape covers the hero standing in front of the enemy');
  assert(!duelThreatens(live, { x: 530 - 60, y: 512 }), 'and not the ground behind it');
  r.run(13); assert.equal(r.hits.length, 1); r.run(1); assert.equal(r.hits.length, 2, 'smash lands after exactly its wind-up'); assert(r.hits[1].mult! > 1.5 && r.hits[1].heavy);
  assert.equal(duelLive(m as any)!.total, 14, 'and recovers for 14 ticks');
}
checked++;

// ---------- 3. ground slam is a circle; a sidestep out of it beats it ----------
reset();
{
  const m = mob('ogre', 530, 512, idWithPhase(2, 1)), tgt = { x: 512, y: 512 }, r = rig(m, tgt);
  r.step(); r.run(8); r.st.ready = true; r.run(14); r.st.ready = true;   // light swing, its recovery, then ready again
  r.step(); const live = duelLive(m as any)!;
  assert.equal(live.attack!.id, 'slam'); assert.equal(live.attack!.shape, 'circle'); assert.equal(live.total, 22);
  assert(duelThreatens(live, { x: m.x - 34, y: m.y }), 'the disc is centred in front of the ogre');
  assert(!duelThreatens(live, { x: m.x + 80, y: m.y }));
  tgt.x = m.x - 34 - 90; tgt.y = 512 + 70;   // the hero walks out of the committed disc during the wind-up
  r.run(22); assert.equal(r.hits.length, 1, 'only the opening light swing connected'); assert.equal(duelLive(m as any)!.phase, 'recovery', 'the slam still resolves (and misses)');
}
checked++;

// ---------- 4. sidestep i-frames ----------
reset();
{
  const src = { x: 540, y: 512, heavy: true };
  tick(); input('dodge', 0);
  assert.equal(defendPlayer(p, 30, src), 0, 'i-frames swallow a heavy blow on the first tick of the sidestep');
  assert.equal(playerCombatLive(p)?.feedback, 'dodge');
  assert.equal(defendPlayer(p, 30, { x: 540, y: 512, unblockable: true }), 0, 'and an unblockable one');
  assert.equal(defendPlayer(p, 30), 30, 'poison / environmental damage has no source and is not dodged');
  tick(COMBAT_DODGE_IFRAME_TICKS - 1); assert.equal(defendPlayer(p, 30, src), 0, 'still invulnerable on the last i-frame tick');
  tick(); assert.equal(defendPlayer(p, 30, src), 30, 'a sidestep that is too early leaves the hero exposed again');
  // pressed early (10 ticks before an impact) it does not protect the impact; pressed 2 ticks before it does
  reset(); tick(); input('dodge', 0); tick(10); assert.equal(defendPlayer(p, 25, { x: 540, y: 512 }), 25, 'an early dodge does not cover a late impact');
  reset(); tick(8); input('dodge', 0); tick(2); assert.equal(defendPlayer(p, 25, { x: 540, y: 512 }), 0, 'a dodge pressed 2 ticks before impact does');
}
checked++;

// ---------- 5. interrupts and punish windows ----------
reset();
{
  const m = mob('troll', 530, 512, idWithPhase(2, 1)), r = rig(m, p);
  r.step(); r.run(8); r.st.ready = true; r.run(8); r.st.ready = true; r.step();    // light, recover, heavy winds up
  assert.equal(duelLive(m as any)!.attack!.id, 'sweep');
  const light = attackSpec('sword', false), heavy = attackSpec('sword', true);
  assert.equal(enemyGuardMultiplier(m as any, p, light), 1); assert.equal(duelLive(m as any)!.phase, 'windup', 'a light hit does not interrupt a heavy wind-up');
  assert.equal(enemyGuardMultiplier(m as any, p, heavy), 1); assert.equal(duelLive(m as any)!.phase, 'stagger', 'a heavy hit interrupts it');
  r.run(2); assert.equal(r.hits.length, 1, 'the interrupted sweep never lands (only the first light swing did)');
  assert.equal(enemyGuardMultiplier(m as any, p, light), 1.25, 'a staggered enemy takes extra damage');
  r.run(20); r.st.ready = true;
  // the recovery after a heavy blow that did land is punishable
  reset(); const m2 = mob('troll', 530, 512, idWithPhase(2, 1)), r2 = rig(m2, p);
  r2.step(); r2.run(8); r2.run(9); r2.st.ready = true; r2.step(); r2.run(18);
  assert.equal(r2.hits.length, 2, 'light then heavy both landed'); assert.equal(duelLive(m2 as any)!.phase, 'recovery'); assert.equal(duelLive(m2 as any)!.attack!.id, 'sweep');
  assert.equal(enemyGuardMultiplier(m2 as any, p, light), HEAVY_PUNISH_MULT, 'recovering from a heavy blow = punish window');
}
checked++;

// ---------- 6. parry beats even a heavy blow; a late guard is smashed ----------
reset('sword', true);
{
  const m = mob('ogre', 530, 512, idWithPhase(2, 1)), r = rig(m, p);
  r.step(); r.run(8); r.st.ready = true; r.run(14); r.st.ready = true; r.step();
  assert.equal(duelLive(m as any)!.attack!.id, 'slam');
  const before = r.hits.length; r.run(19); input('guard', 0, true); r.run(3);     // guard raised 3 ticks before the impact: inside the parry window
  assert.equal(r.hits.length, before + 1);
  const hit = r.hits[r.hits.length - 1]; const staggered = defendPlayer(p, 50, { ...hit, x: 540, y: 512 });
  assert.equal(staggered, 0, 'a well-timed guard parries the slam'); assert.equal(duelLive(m as any)!.phase, 'stagger'); assert(duelLive(m as any)!.total >= 16, 'a parried heavy blow leaves a long stagger');
}
reset('sword', true);
input('guard', 0, true); tick(8); assert.equal(defendPlayer(p, 50, { x: 540, y: 512, heavy: true }), 40, 'a guard held too long is broken by a heavy blow (80% through)');
checked++;

// ---------- 7. archer: projectile flight, sidestep, flee ----------
reset();
{
  const m = mob('banditArcher', 640, 512), tgt = { x: 512, y: 512 }, r = rig(m, tgt, { range: 128 });
  r.step(); const w = duelLive(m as any)!; assert.equal(w.attack!.shape, 'bolt'); assert.equal(w.total, 12);
  r.run(12); assert.equal(r.hits.length, 0, 'the arrow is released, not teleported');
  let live = duelLive(m as any)!; assert.equal(live.shots?.length, 1, 'a shot is in flight and published'); assert.equal(live.shots![0].angle, Math.PI);
  r.run(2); assert.equal(r.hits.length, 0); r.run(10);
  assert.equal(r.hits.length, 1, 'it lands after a flight time'); assert(r.hits[0].x < 640, 'the hit source is the arrow, not the archer');
}
reset();
{
  const m = mob('banditArcher', 640, 512), tgt = { x: 512, y: 512 }, r = rig(m, tgt, { range: 128 });
  r.step(); r.run(12); tgt.y = 512 + 40;   // sidestep out of the lane while it flies
  r.run(20); assert.equal(r.hits.length, 0, 'a hero who leaves the lane is not hit'); assert.equal(duelLive(m as any)?.shots?.length ?? 0, 0, 'the arrow expires');
}
reset();
{
  const m = mob('banditArcher', 520, 512), tgt = { x: 512, y: 512 }, r = rig(m, tgt, { range: 128 });
  r.st.ready = false; r.run(8); assert.equal(r.st.retreated,0,'archer holds its ground before shooting');
  r.st.ready=true; r.step(); r.st.ready=false; r.run(48); assert(r.st.retreated>0 && r.st.retreated<=4,'one short backstep after the shot');
}
checked++;

// ---------- 8. flanker: circles to the back, capped, backstab ----------
reset();
{
  const m = mob('wolf', 640, 512, 'w1'), tgt = { x: 512, y: 512 }, r = rig(m, tgt, { range: 26, facing: 0 });   // hero faces east, wolf is east (in front)
  r.st.ready = false; r.run(1); assert(r.moves.length === 1, 'a flanker orbits instead of charging straight in');
  const a0 = Math.atan2(512 - 512, 640 - 512), aim = r.moves[0], a1 = Math.atan2(aim.y - 512, aim.x - 512);
  assert(Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) > .2, 'the orbit point is round the hero, not along the line to it');
  const r2 = rig(mob('wolf', 384, 512, 'w2'), tgt, { range: 26, facing: 0 }); r2.run(1); assert.equal(r2.moves.length, 0, 'already behind the hero: it closes in and attacks');
  const m3 = mob('wolf', 640, 512, 'w3'), r3 = rig(m3, tgt, { range: 26, facing: 0 }); r3.run(ROLE_RULES.flanker.orbitMaxTicks + 5);
  assert.equal(r3.moves.length, ROLE_RULES.flanker.orbitMaxTicks, 'the orbit is capped so a hero who keeps turning is still lunged at');
  // a lunge from behind hits harder than one from the front
  const back = mob('wolf', 500, 512, 'w4'), rb = rig(back, { x: 512, y: 512 }, { range: 26, facing: 0 }); rb.step(); rb.run(6);
  assert.equal(rb.hits.length, 1); assert.equal(rb.hits[0].mult, ROLE_RULES.flanker.backstabMult, 'backstab');
  const front = mob('wolf', 530, 512, 'w5'), rf = rig(front, { x: 512, y: 512 }, { range: 26, facing: 0 }); rf.step(); rf.run(6);
  assert.equal(rf.hits[0].mult, 1, 'a frontal lunge is a normal hit');
  assert.equal(duelLive(back as any)!.total, 6, 'the lunge is quicker than a plain swing');
  // the shield cannot stop a rear blow
  reset('sword', true); input('guard', 0, true); tick(8); assert.equal(defendPlayer(p, 20, { x: 480, y: 512 }), 20);
}
checked++;

// ---------- 9. shielded: slow-turning frontal guard; light bounces, heavy pierces, flank is open ----------
reset();
{
  const m = mob('armoredOrc', 530, 512, 'a1'), tgt = { x: 512, y: 512 }, r = rig(m, tgt); r.st.ready = false; r.run(1);
  assert.equal(duelLive(m as any)!.phase, 'guard'); assert.equal(duelLive(m as any)!.role, 'shielded');
  assert.equal(enemyGuardMultiplier(m as any, p, attackSpec('sword')), .4, 'a light blow into the guard is mostly absorbed');
  const sword = enemyGuardMultiplier(m as any, p, attackSpec('sword', true));
  assert.equal(sword, .8, 'a heavy sword blow pierces it'); assert.equal(duelLive(m as any)!.phase, 'stagger', 'and staggers the guard');
  assert.equal(enemyGuardMultiplier(m as any, p, attackSpec('sword')), 1.25, 'the staggered guard is open to a follow-up');
  resetDuels(); const m3 = mob('armoredOrc', 530, 512, 'a3'), r3 = rig(m3, tgt); r3.st.ready = false; r3.run(1);
  assert.equal(enemyGuardMultiplier(m3 as any, p, attackSpec('axe', true)), 1.15, 'the axe heavy guard-breaks');
  reset(); const m2 = mob('armoredOrc', 530, 512, 'a2'), tg2 = { x: 512, y: 512 }, r2 = rig(m2, tg2); r2.st.ready = false; r2.run(1);
  const a0 = duelLive(m2 as any)!.angle; tg2.x = 530; tg2.y = 490; r2.run(1);   // the hero jumps to its flank (north)
  const a1 = duelLive(m2 as any)!.angle; assert(Math.abs(a1 - a0) <= GUARD_TURN_PER_TICK + 1e-9, 'the guard turns at a limited rate'); assert(Math.abs(a1 - a0) > 0, 'but it does turn');
  tg2.x = 548; tg2.y = 512; for (let k = 0; k < 4; k++) r2.run(1);   // hero runs round behind it
  assert.equal(enemyGuardMultiplier(m2 as any, { x: 548, y: 512 }, attackSpec('sword')), 1, 'a strike from behind meets no guard');
}
checked++;

// ---------- 10. caller: buffs allies, summons at most two, dispelled with it ----------
reset();
{
  const sh = mob('darkShaman', 640, 512, 's1'), club = mob('banditClubman', 660, 512, 'c1'), far = mob('banditClubman', 640 + ROLE_RULES.caller.buffRangePx + 80, 512, 'c2');
  assert.equal(callerBuffMult(club), ROLE_RULES.caller.buffMult, 'allies near a shaman hit harder'); assert.equal(callerBuffMult(far), 1); assert.equal(callerBuffMult(sh), 1);
  for (const mm of mobs.values()) { mm.speed = 0; mm.hp = mm.maxHp = 500; }
  const summoned = () => [...mobs.values()].filter(m => m.summonedBy === 's1' && m.hp > 0);
  p.x = 640 - 150; p.y = 512;
  for (let k = 0; k < ROLE_RULES.caller.summonFirstTicks - 2; k++) { state.spellTick++; state.cycleTick++; updateMob(sh, .05); }
  assert.equal(summoned().length, 0, 'no summon before its first cooldown');
  for (let k = 0; k < 6; k++) { state.spellTick++; state.cycleTick++; updateMob(sh, .05); }
  assert.equal(summoned().length, 1, 'the shaman calls a goblin'); assert.equal(summoned()[0].kind, 'goblin');
  for (let k = 0; k < ROLE_RULES.caller.summonEveryTicks * 4; k++) { state.spellTick++; state.cycleTick++; updateMob(sh, .05); }
  assert.equal(summoned().length, ROLE_RULES.caller.summonMax, 'never more than summonMax at once');
  const call = summoned()[0]; mobs.delete(sh.id); updateMob(call, .05);
  assert(!mobs.has(call.id), 'killing the shaman dispels what it called'); assert.equal(callerBuffMult(club), 1, 'and ends the buff');
}
checked++;

// ---------- 11. encounter composition mixes roles ----------
{
  const rolesOf = (k: 'camp' | 'cave' | 'ruin') => new Set(encounterEnemies(k).map(x => ENEMY_ROLE[x]));
  assert.equal(encounterEnemies('camp').length, 10); assert.equal(encounterEnemies('cave').length, 12); assert.equal(encounterEnemies('ruin').length, 12);
  for (const r of ['grunt', 'archer', 'brute']) assert(rolesOf('camp').has(r as any), 'camp has ' + r);
  for (const r of ['flanker', 'shielded']) assert(rolesOf('cave').has(r as any), 'cave has ' + r);
  for (const r of ['shielded', 'flanker', 'brute']) assert(rolesOf('ruin').has(r as any), 'ruin has ' + r);
  // the interior spawner knows the heavier kinds (a ruin's troll and armoured orc really appear)
  for (const [tile, kind] of [[T.RuinEntrance, 'ruin'], [T.CampEntrance, 'camp'], [T.CaveEntrance, 'cave']] as const) {
    reset(); setTile(10 * W + 10, tile); const rec = ensureEnteredEncounter(10, 10)!;
    // named special characters (applySpecialMob) take over the LAST roster slots; everything before them is the table
    const plain = rec.layers[0].mobs.filter(m => !m.specialId).map(m => m.kind);
    assert.equal(rec.layers[0].mobs.length, encounterEnemies(kind).length, kind + ' spawns its full roster');
    assert.deepEqual(plain, encounterEnemies(kind).slice(0, plain.length), kind + ' interior roster matches the table');
  }
}
checked++;
console.log(`PASS ${checked} combat-depth scenarios: attack tables, telegraph timing, ground shapes, sidestep i-frames, interrupts / parries / punish windows, archer projectiles, flanker orbit and backstab, shielded guard turn rate, caller buff and summons, role-mixed encounters`);
