# Combat depth, Phase A + Phase B (2026-11-27, branch `combat-depth`)

Goal: player combat was too easy and needed no strategy. Phase A adds the measurement tool, telegraphed heavy enemy attacks, sidestep i-frames, enemy
roles and role-mixed encounters. Phase B (stamina / miss recovery, weapon identity, healing and death costs, final tuning) is deliberately not here; the
hooks for it are listed at the end. Before / after numbers: `COMBAT-BASELINE-2026-11-27.md`.

## Where things live

| What | File |
|---|---|
| Enemy roles, attack tables, role rules (ALL tuning numbers for enemies) | `shared/src/enemyCombat.ts` |
| Player combat rules, i-frame constant, `DuelLive` wire type, `duelThreatens` | `shared/src/combatRules.ts` |
| Enemy duel state machine (wind-up, recovery, stagger, guard, shots, orbit) | `server/src/duelCombat.ts` |
| Player combat (press/release/guard/dodge, `defendPlayer` with i-frames and parry) | `server/src/playerCombat.ts` |
| World mob hooks (move / facing / backstab / buff), shaman summon | `server/src/mobs.ts` |
| Interior (mine / cave / ruin / camp) hooks and stats for the heavier kinds | `server/src/mines.ts` |
| Role mix of camp / cave / ruin interiors | `shared/src/encounters.ts` |
| Ground telegraph drawing (Pixi Graphics only, no art) | `client/src/playerCombat.ts` `drawDuelCue` |
| Simulator | `server/combat-sim.mts` |
| Regression | `server/combat-depth-regression.mts` (+ `combat-depth-test.mjs`) |

## Attack model

An enemy in a duel with a hero repeats: *approach -> windup (geometry committed, telegraphed) -> blow resolves -> recovery (punishable) -> cooldown*.
`DuelLive` (broadcast on every mob snapshot, `mob.duel`) carries `phase`, `left` / `total` ticks, the committed `x y angle reach`, the `attack` (id, shape, heavy,
arc / width / radius / offset), the `role`, and any `shots` in flight. The server resolves the blow against the hero's position AT IMPACT but against the geometry
committed at the START of the wind-up: a hero who has left the shape is not hit.

`EnemyAttack` (shared/src/enemyCombat.ts):

| field | meaning |
|---|---|
| `shape` | `cone` (fan, `arc`), `line` (thrust, `width`), `circle` (ground slam, `radius` at `offset` px ahead), `bolt` (projectile, `speed` px/tick, `width`) |
| `windup`, `recovery` | ticks (20 per second) |
| `reachMult` | cone/line/bolt range as a multiple of the mob's engagement range (circle uses `offset + radius`) |
| `damageMult` | on the mob's damage |
| `heavy` | guard-break: a raised shield is smashed (80% through) unless the block was a timed parry |
| `interrupt` | `'heavy'`: a heavy player hit during the wind-up cancels it |
| `interruptStagger`, `parryStagger` | stagger ticks after an interrupt / a parry |

Light attacks keep the pre-existing numbers (reckless 8/8, defender 12/13, keeper 10/8, archer 12/10, plus a quicker flanker lunge 6/6 and a slower shaman orb 16/12).
Heavy attacks (every `heavyEvery`-th attack of that enemy, never its first; the phase is hashed from the mob id so a pack does not swing in unison):

| kind (role) | heavy | shape | windup / recovery | damage x | every |
|---|---|---|---|---|---|
| banditClubman (grunt) | smash | cone 1.1 rad, reach x1.35 | 14 / 14 | 1.6 | 2 |
| townGuard (grunt) | skewer | line, reach x1.75 | 16 / 14 | 1.6 | 4 |
| orc, banditElite (brute) | cleave | cone 2.0 rad, reach x1.5 | 16 / 16 | 1.7 | 2 |
| troll (brute) | sweep | cone 1.9 rad, reach x1.6 | 18 / 18 | 1.8 | 2 |
| ogre (brute) | slam | circle r 58, 34 px ahead | 22 / 20 | 2.0 | 2 |
| skeleton (shielded) | skewer | line, reach x1.75 | 16 / 14 | 1.6 | 4 |
| armoredOrc, townKnight (shielded) | crush | cone 1.4 rad, reach x1.3 | 18 / 18 | 1.8 | 2 |
| archers (banditArcher, goblinCrossbow, townArcher) | power shot | bolt, speed 16 | 20 / 14 | 1.7 | 4 |

All heavies except the power shot are interruptible by a heavy player hit. Flankers, goblin, halfLatch, caveSpider/Bat have no heavy.

### Counter-play (all in code, all tested)

* **Sidestep i-frames** (`COMBAT_DODGE_IFRAME_TICKS = 5`, shared): for 5 ticks from the key press nothing from an enemy source (blow, slam, bolt, even `unblockable`) hurts; the hero shows a blue
  ring (`feedback: 'dodge'`). Sources with no position (poison) are not dodged. The sidestep also moves the hero 4 ticks at 2.5x speed, so an early press still helps by leaving the shape.
  The sidestep cannot start while the hero is mid-swing (existing rule), which is what makes a mash player eat telegraphs.
* **Parry** (guard raised <= 4 ticks (+1 with the `steady` trait) before impact): now also beats HEAVY blows (previously a heavy always broke the guard). The attacker staggers for `parryStagger` ticks
  (16-22 for heavies) and the hero gets the existing counter bonus. A guard held too long is broken by a heavy blow (80% damage, guard dropped).
* **Interrupt:** a heavy player hit (charged attack) during a heavy wind-up staggers the enemy (`interruptStagger`, 14-16) and cancels the blow.
* **Punish windows:** damage taken x1.3 while an enemy recovers from a heavy attack (`HEAVY_PUNISH_MULT`), x1.25 while staggered (`STAGGER_PUNISH_MULT`). The client draws a pale shrinking ring during the recovery.
* **Walk out:** the shape is committed at wind-up start, so walking out of a cone / line / circle also beats it.

## Roles

| role | kinds | behaviour (code) |
|---|---|---|
| grunt | goblin, banditClubman, halfLatch, townGuard, town workers | quick swing, occasional slow overhead (clubman) |
| brute | orc, troll, ogre, banditElite (+ ram) | heavy cone / disc, long wind-up AND long recovery; super-armour against light hits |
| archer | banditArcher, goblinCrossbow, townArcher | keeps range; backs away when the hero is within `fleeFraction` (0.5) of its range, also during recovery; fires a **projectile** (12 px/tick, power shot 16) on the committed line that can be sidestepped or blocked; the arrow is published in `DuelLive.shots` |
| flanker | wolf, giantSpider, goblinRider, caveSpider, caveBat | orbits the hero toward its back (within 4 tiles, at most `orbitMaxTicks` = 50, then attacks anyway so a hero who keeps turning is still lunged at); quick lunge (6/6); a hit from the hero's rear arc does x1.25 and ignores the shield |
| shielded | armoredOrc, skeleton, townKnight | frontal guard that turns at most `GUARD_TURN_PER_TICK` (0.09 rad = 1.8 rad/s): light blows x0.4 (unchanged), heavy sword/spear/etc. x0.8 and staggers (6 ticks), axe guard-break x1.15 and staggers (10); a flank or a fast circle gets behind it for full damage |
| caller | darkShaman | slow orb (16/12, 8 px/tick); allies within 192 px hit x1.25 while it lives; every 160 ticks (first after 60, only against a hero in 288 px) it calls a goblin, at most 2 alive; its goblins vanish when it dies; client draws a faint purple ring at the buff radius; it flees like an archer |

### Encounter composition

World raids / camps are unchanged in counts and factions (`RAID_FACTIONS`, `CAMP_GUARD_WEIGHTS_BY_TIER` already mix grunt + archer + brute / shielded / caller / flanker by day and tier; this work only gave those
kinds their roles). Interior rosters (`shared/src/encounters.ts`, counts unchanged: camp 6, cave 12, ruin 12):

| interior | before | now |
|---|---|---|
| camp | 4 clubman, 2 archer | 3 clubman, 2 archer, **1 banditElite** (brute) |
| cave | 6 caveSpider, 5 caveBat, 1 giantSpider (flankers only) | 6 caveSpider, 3 caveBat, 1 giantSpider, **2 skeletons** (shielded) |
| ruin | 9 skeleton, 1 giantSpider, 2 caveSpider | 7 skeleton, giantSpider, 2 caveSpider, **1 armoredOrc** (shielded), **1 troll** (brute) |

Interior stats for the heavier kinds (`INTERIOR_EXTRA_STATS` in `mines.ts`): banditElite 70 hp / 12 dmg, armoredOrc 80 / 12, troll 120 / 14 (x the layer multiplier). Named "special characters" still take over the last roster slots.
Existing saves keep the rosters they already spawned (no migration, as requested); only newly created encounters use the new rosters.

## Hooks for Phase B (stubs only)

* `COMBAT_STAMINA_COST` / `combatStaminaCost()` in `combatRules.ts`: all zero; `playerCombat.ts` calls it for the sidestep. Wire light / heavy / guard-hold / miss recovery there.
* `EnemyAttack.interrupt`, `parryStagger`, `HEAVY_PUNISH_MULT`, `GUARD_*` are single constants, so weapon identity (e.g. who guard-breaks, who interrupts) is a change in `enemyGuardMultiplier` plus `attackSpec`.
* The mobs' base damage / HP and the player's gear scaling are untouched: that is the Phase B tuning surface.

## Simulator: how to run and tune

```
COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=$(mktemp -d) node --import tsx server/combat-sim.mts --runs 24                     # everything, markdown to stdout
... --only raid,ogre --policy mash,skilled --tiers 0,2 --md out.md --quiet                                              # a slice
... --trace raid,skilled,1,3                                                                                           # one fight, SIM_TRACE=1 prints each hit the hero takes, SIM_TRACE=2 every tick
```

Fights are fully deterministic from (encounter, policy, tier, run). Encounters and policies are plain tables at the top / middle of the file; add a row to compare a new composition. Tier gear and levels are in `gear()` and `LEVEL_OF_TIER`.
How to tune: change numbers in `shared/src/enemyCombat.ts` only (windup / recovery / damageMult / heavyEvery / ROLE_RULES), run the regression (`npm test -- combat-depth player-combat`) and the simulator, and read
the `mash` vs `skilled` rows of the group fights at tiers 0-2. The goal is a growing gap between them, not mash losing everything. Caveats: the `skilled` policy is a script with +-1 tick reaction jitter, not a human;
it dodges at exactly 2 ticks before impact. Anything that needs a 150 ms window is generous compared to real latency. Interior movement is not simulated.

## Changed existing behaviour (all intentional)

* `defendPlayer`: i-frames come first (also vs `unblockable`); a parry now works on heavy sources (previously a heavy always guard-broke). Existing assertions (`player-combat`) still hold unchanged.
* `enemyGuardMultiplier` (exported name kept) now also handles interrupts and punish windows, and the shield bash / defender attack is data (`bash`, same 12/13, same guard-break flag).
* The archer / crossbow / bandit archer arrow is now a projectile with flight time instead of an instant hit at the end of the wind-up (existing tests drive `stepDuel` with melee mobs; none relied on archer instant hits).
* A shielded enemy's guard now turns at a limited rate instead of snapping to the hero every tick.
* Mob `pendingEffects` for duel attacks start at the attack's origin (the arrow's position for bolts).
* Nothing else in raids, camps, day / difficulty scaling or HP / damage numbers was changed.

## Tests

* `server/combat-depth-regression.mts` (`npm test -- combat-depth`): 11 scenarios. Tables (every kind has a role, heavy attacks wind up and recover longer, first attack never heavy), light then heavy timing tick by tick, slam disc
  and walking out of it, i-frame window (first tick, last tick, expired, early / late presses), interrupt and punish multipliers, parry beats heavy and late guard is broken, archer arrow flight / sidestep / flee, flanker orbit /
  cap / backstab / rear blow bypasses shield, shielded guard turn rate / heavy pierce / axe guard-break / flank, caller buff / summon cap / dispel, encounter role mix and real interior rosters.
* Kept passing unchanged: `player-combat`, `mob-kinds`, `combat-line`, `interiors`, `interior-*`, `mines`, `adventure*`, `hostile-scatter`, `raid-*`, `difficulty`, `cavalry-siege`, `fight-notifier` and client `fight-arrows`.


# Phase B: stamina, weapons, kite counter, healing and death, tuning

## Stamina (server-authoritative, `PlayerSnapshot.stamina`, shared/src/combatRules.ts `COMBAT_STAMINA`)

| constant | value | meaning |
|---|---|---|
| `max` | 100 | pool (x `woundedMaxMult` .6 while battle-worn) |
| `regenPerTick` | .5 | 10 per second; paused for `regenDelay` = 24 ticks after any spend; x`exhaustedRegenMult` .7 while exhausted; no regen while a guard is held |
| light / heavy swing | per weapon (`WEAPON_RULES`) | sword 8 / 22, axe 12 / 32, spear 9 / 24, bow 10 / 24, staff 6 / 15 |
| `dodge` | 16 | refused when exhausted or short |
| `guardHoldPerTick` | .35 | holding a guard; `blockCost` 10 per blocked hit; `guardBrokenCost` 25; a timed parry is free |
| `spell` | 15 | spent after a successful cast (a refused cast costs nothing) |
| `exhaustedRecover` | 20 | stamina reached 0: EXHAUSTED until it climbs back above 20 |

Exhausted: a charged blow degrades to a light one, no sidestep, no spell, no guard; light swings do `exhaustedDamageMult` .5 damage with `exhaustedExtraRecovery` +4 ticks. Mashing is therefore self-limiting: ~12 uninterrupted sword swings empty the pool
and swinging keeps pushing the regen pause, so a mashing hero stays exhausted until it stops. The pool is carried across interior / world transitions. HUD: a yellow stamina meter in the hero bar (red when exhausted, grey when battle-worn) and a small bar under the own hero
in the world while it is not full.

**Miss recovery:** a swing that connects with nothing (world strike or mine strike) adds the weapon's `miss` ticks to its recovery and to the attack cooldown (sword 6, axe 10, spear 9, bow 6, staff 5).

## Weapon identity (data: `WEAPON_RULES`, `attackSpec` in combatRules.ts)

| weapon | strength | weakness (code) |
|---|---|---|
| sword | balanced reach 44, arc, quick (3 / 7); shield partner | nothing special; light vs a guard x.4 |
| axe | guard-break heavy; light blows into a guard x.6 (sword .4); 2-3 targets; +25% damage | slow (5 / 10 light, heavy 10 / 16), stamina 12 / 32, miss recovery 10 |
| spear | reach 64 / 82, narrow thrust, pierces 2 on the heavy | weak up close (x.65 damage inside 22 px), narrow, stamina 9 / 24, miss 9 |
| bow | range 160 / 224 | draw slower than the sword (5 vs 3 windup), weak up close (x.6 inside 70 px), stamina 10 / 24; cannot be worn with a shield (existing rule) |
| staff | spell power x1.3 (`spellMult`, in `computeHeroStats`) | melee x.55 damage, short reach 40, slow arc |

`combatWeapon()` now recognises `staff` (before, a staff fought as unarmed).

## Kite counter (shared/src/enemyCombat.ts `KITE_RULES`, `RUSH`)

A grunt or brute whose target stays within 1.15-7x its range for `bandTicks` = 8 ticks WITHOUT the gap closing commits a **rush**: a narrow line telegraph (windup 10, recovery 14, damage x1.15, width 12, reach = the gap + 26 px) and covers the gap in the last 8 ticks of the wind-up
at 4.5x speed. It is dodgeable (i-frames), walk-out-able, interruptible by a heavy hit and parry-able. Cooldown 60 ticks. A hero walking up to the enemy never triggers it (the closing-gap test). Shielded, archer, flanker and caller roles do not rush (they have their own movement).
Enemy blows on a hero in a duel are also x1.35 (`ENEMY_DUEL_DAMAGE_MULT`), world and interior: the single biggest tuning lever used here.

## Healing and death (modest; nothing touches equipment or relics)

* Natural regeneration was already out-of-combat only (fed, rested, unhurt for 8 s: herolife.ts). New: the **heal spell is halved if the target was struck in the last 5 s** (`HEAL_IN_COMBAT_MULT` .5, `COMBAT_IN_COMBAT_TICKS` 100) and every cast costs 15 stamina and is refused while exhausted, so it is a recovery tool, not a free refill.
* **Death cost**, on top of the existing heir / Church rules (heir keeps `HEIR_SKILL_SHARE` of XP and `HEIR_GOLD_SHARE` of gold; the Church takes gold and skill % and the instant respawn only exists under `legacyHeroRespawn`):
  a fallen hero **loses half of the goods it was carrying** (`life.pack`, `DEATH_PACK_LOSS` .5; equipment, relics, the profile and the stockpile are untouched), and rises (heir, Church or legacy respawn) **battle-worn**:
  `woundedUntil` for `WOUNDED_TICKS` = 1800 ticks (90 s): stamina pool x.6; heir / Church rise at `DEATH_RISE_HP_FRAC` = 60% of max HP.

## Tuning notes and the knobs

The first Phase B pass (stamina alone) left mash winning raids at tiers 2-3 with 12-35% lost, because a mashing hero kills each 25-70 HP enemy in 1-2 s, before the pool empties and before most enemies reach their second attack.
The levers that moved the result, in order of effect: `ENEMY_DUEL_DAMAGE_MULT` 1.35; the 12-swing pool; heavy cadence from Phase A; rush (kite counter); progression-scaled encounters (not a number, a measurement choice). Not changed: enemy HP, player damage (many existing
tests assert exact damage numbers), gear tables, raid sizes and factions. If mash at tier 3 on fixed groups must also cost more, the cheap knobs are `COMBAT_STAMINA.max` / `regenPerTick`, `WEAPON_RULES.*.light` and `ENEMY_DUEL_DAMAGE_MULT`; the simulator prints the effect in about 20 s.

## Tests and tools added in Phase B

* `server/stamina-regression.mts` (`npm test -- stamina`): 7 scenarios: spend / regen pause / exhaustion and recovery, sidestep + guard + parry cost, miss recovery per weapon, weapon tables (reach, windup, close-range penalties, axe guard split, bow / staff), kite counter (rush after the gap is held, not for a closing hero, role gating), death cost and the wounded pool, heal-in-combat rule.
* `server/difficulty-test.mjs`: one expected value updated (premise kept): a goblin's first duel hit is difficulty x size x `ENEMY_DUEL_DAMAGE_MULT`; the multiplier is read from the source file.
* `client/combat-hud-smoke.mjs`: headless browser check (private ports 31990 / 31991): swings drain the HUD stamina meter, no page errors, screenshots (`docs/combat-depth-hud.png` shows an ogre slam telegraph, red, next to the hero).
* Simulator: `--weapons sword,axe,spear,bow,staff`, stamina-aware policies, tier-scaled encounters (`raidX`, `orcRaidX`, `darkHostX`), `ruinPack`.
