# Combat depth, Phase A (2026-11-27, branch `combat-depth`)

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
