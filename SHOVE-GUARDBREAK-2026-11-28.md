# Shove and guard break (phase 1 of the combat plan, 2026-11-28, branch `shove-guardbreak`)

Spec: `~/docs/colony2d/PLAN-combat-shove-squads-feints-terrain.md` sections 0 and 1. Built on `combat-depth` (see `COMBAT-DEPTH-2026-11-27.md`).
Only phase 1: no squads, feints, terrain hazards (beyond the wall / mob slam), fervour or oaths.

## Controls

| input | with a shield | without a shield |
|---|---|---|
| hold right mouse | guard (unchanged) | **brace**: no damage reduction, no stamina drain, lets you kick (control strip: "Bracing · Space: kick") |
| right mouse held + tap Space | **shield bash** | **kick** (shorter push, cheaper) |
| Space alone | unchanged (strike, hold for heavy) | unchanged |

Protocol: no new message. The server treats a `press` that arrives while right mouse is held (`guardWanted`) as a shove instead of a charge.
That is what the client already sends (`guard on`, `press`, `release`, `guard off`), so the client predicts the shove from its own `guarding` flag.
A refused shove (cooldown, short of breath, exhausted, mid-swing, mid-sidestep) does nothing: right mouse + Space never starts a strike.
Mounted heroes cannot shove: the press is handled as before.
When the shove ends and right mouse is still held, the shield comes back up (without a parry window: that still needs a fresh raise).

## Numbers (`shared/src/enemyCombat.ts`: `SHOVE_RULES`, `ENEMY_WEIGHT`, `ENEMY_SHOVE`, `ENEMY_SHOVE_RULES`)

| what | value |
|---|---|
| cone | reach 30 px (+ body radius), arc 1.4 rad, nearest single target in sight |
| timing | windup 4, recovery 10 ticks; cooldown 24 ticks (1.2 s); the hero moves at x0.4 during it |
| stamina | bash 14, kick 10; refused when short or exhausted |
| push (light) | bash 48 px (1.5 tiles), kick 32 px (1 tile), over 6 ticks, straight away from the hero |
| weight class | light x1 (goblin, wolf, crossbow, shaman, spiders, bat, bandit club / archer, half-latch, town archer and workers); medium x0.5 (orc, skeleton, armoured orc, bandit elite, town guard / knight, goblin rider); heavy x0 (troll, ogre, ram, catapult, every interior boss) |
| bounce | heavy, or ANY enemy in a heavy wind-up (super-armour; the defender bash counts as light): no push, no interrupt; the hero skids back 4 ticks at x0.6 speed and the shove recovers 6 ticks longer |
| interrupt | a light wind-up is cancelled: stagger 10 |
| guard break | a raised guard facing the hero (shielded role or defender style: armoured orc, skeleton, town knight, bandit elite) or a bash wind-up: broken 40 ticks; no guard, no bash (it swings instead), full damage from the front, next attack delayed 10 ticks; axe LIGHT blows x1.15 while broken. A bash wind-up shoved is also staggered 10 |
| slam | the slide is stopped by a wall / solid tile / building / closed gate (world: the body's leading edge, `canStepPixel` + the corner rule; interior: the collision grid + line of sight): +8 damage, stagger 20 |
| bowling | the slide runs into another enemy: the pushed one +8 and stagger 12, the other stagger 12 (no damage) |
| enemy shove | shielded and brute roles, against a hero who has held a raised SHIELD for > 30 ticks (1.5 s): an 8-tick pale wedge telegraph (cone, arc 1.0, its normal reach), recovery 10, cooldown 80, no damage. Landing on a raised guard that faces it: guard knocked aside (feedback `guardBreak`, 25 stamina, no new guard for 16 ticks, 6 ticks before the next swing). A sidestep's i-frames beat it, walking out of the wedge beats it, and ANY hit during its wind-up interrupts it (stagger 8). It does not count toward the heavy-attack cadence |

## Where things live

| what | file |
|---|---|
| Tuning data (all numbers above) | `shared/src/enemyCombat.ts` |
| Wire types: `CombatLive.phase` 'shove' / 'brace', `shove`, `shoveCooldown`, `shoveFx {id,result,kind,x,y}`; `DuelLive.broken {left,total}`; `ShoveResult` | `shared/src/combatRules.ts` |
| Hero side: input, `startShove`, `resolveShove`, skid, guard restore, `playerTurtling`, `shovePlayerGuard` | `server/src/playerCombat.ts` |
| Outcome (bounce / break / interrupt / push), `forceStagger`, broken guard in `stepDuel` / `enemyGuardMultiplier` / `duelLive`, enemy shove | `server/src/duelCombat.ts` |
| Target search (world) and the slide (`stepPush`, both contexts), slams | `server/src/shove.ts` (new) |
| Interior target search and collision (`mineShove`); slide step at the top of the monster loop; enemy shove hooks | `server/src/mines.ts` |
| World slide step at the top of `updateMob`; enemy shove hooks | `server/src/mobs.ts` |
| Client: prediction, hit-stop, camera nudge, bursts, shatter, broken outline, enemy shove wedge, hints, words | `client/src/playerCombat.ts` (+ small hooks in `main.ts`, `interior.ts`) |
| Regression | `server/shove-regression.mts` + `server/shove-test.mjs` (`npm test -- shove`) |
| Simulator | `server/combat-sim.mts` |

## Client feel (Pixi Graphics only, no art)

* Press (right mouse held + Space): the shove is drawn at once, before the server answers: a white arc at 30 px and the shield face (bash) or a kick line thrusting out. The server's `shove` phase takes over when it arrives (other players see that one).
* Connect (push / interrupt / break): 3-frame hit-stop (the world interpolation glide, or the interior easing, holds for 3 frames), a 2 px camera nudge toward the target, dust puffs at its feet and two push streaks.
* Guard break: the enemy's guard arc shatters into 3 red shards; a red pulsing ring around it while broken, fading over the last 0.5 s. "Guard broken!" the first time.
* Slam: 4-frame hit-stop, 4 px nudge, stone chips; "Slammed!" the first time.
* Bounce: 2-frame hit-stop, the camera nudges back, a dull grey ring and skid marks under the hero.
* Your own guard knocked aside (enemy shove or a heavy blow): the same 3 shards fly off your shield arc.
* Enemy shove telegraph: a short pale wedge with two chevrons pointing back at the enemy (amber = light blow, red = heavy, pale = shove).
* Control strip: "Shield up + Space: shove" (or "Hold right mouse + Space: kick" without a shield) until 3 successful shoves (localStorage `sworn.shoveUses`, wrapped in try/catch); "Shield bash!" / "Kick!" / "Bracing · Space: kick" as the action text. First-use words use `sworn.word.break` / `sworn.word.slam`.
* Not done: a real "shield tilts down" sprite frame (no new art; the red ring and shards carry the message).

## Changed existing behaviour (all intentional)

* Right mouse + Space no longer drops the guard and charges a strike; it shoves (or does nothing when the shove is refused). Plain Space is unchanged.
* Right mouse without a shield used to do nothing on the server; now it is a brace (phase 'brace': no protection, no slowdown, no stamina).
* `DuelLive.x / y` follow the enemy's body in every phase except a wind-up (a committed wind-up keeps its origin). Before, recovery / stagger cues stayed where the enemy stood when the attack started; a shoved enemy now slides with its cue.
* `EnemyAttack.interrupt` gains `'any'` (used only by the enemy shove).
* No existing test changed. The simulator's `classic` policy (skilled without the shove) reproduces the pre-change `skilled` rows exactly, and every `mash` row is identical before and after, which shows nothing else moved.

## Simulator (24 fights per cell; cells: won % / mean HP lost %)

New rows: `shielded3` (armoured orc + 2 skeletons) and `yard` (4 clubmen + archer inside a stone ring 5 tiles out; the hero is penned in it).
New policy `classic` = `skilled` without the shove; same seeds as `skilled`, so the two rows are the same fights and the difference is the shove alone.
The skilled policy now: shoves a raised guard that faces it (guard break); shoves a light enemy that has a wall within a push behind it, when no other enemy is within 70 px;
and, only when it has no shield to parry with, kicks a light (or bash) wind-up in reach first (interrupt), again only when nothing else is near.

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| shielded3 | skilled (before) | 58% / 77% | 96% / 24% | 100% / 6% | 100% / 3% |
| shielded3 | classic (after, no shove) | 58% / 77% | 96% / 24% | 100% / 6% | 100% / 3% |
| shielded3 | skilled (after, shove) | 58% / 78% | 88% / 30% | 100% / 7% | 100% / 3% |
| shielded3 | mash | 100% / 67% | 100% / 44% | 100% / 23% | 100% / 16% |
| yard | skilled (before) | 42% / 79% | 42% / 71% | 54% / 59% | 67% / 45% |
| yard | skilled (after, shove) | 42% / 77% | 42% / 71% | 54% / 59% | 67% / 45% |
| yard | mash | 92% / 62% | 100% / 45% | 100% / 27% | 100% / 7% |
| raid | skilled (before = after) | 29% / 81% | 13% / 89% | 63% / 43% | 75% / 28% |
| orcRaid | skilled (before) | 75% / 47% | 83% / 34% | 71% / 42% | 75% / 33% |
| orcRaid | skilled (after, shove) | 75% / 44% | 83% / 34% | 71% / 42% | 75% / 33% |
| ruinPack | skilled (before) | 0% / 97% | 17% / 87% | 63% / 56% | 96% / 19% |
| ruinPack | skilled (after, shove) | 0% / 100% | 13% / 83% | 63% / 64% | 92% / 23% |
| darkHost | skilled (before) | 0% / 99% | 0% / 100% | 25% / 90% | 54% / 60% |
| darkHost | skilled (after, shove) | 0% / 99% | 0% / 100% | 25% / 90% | 54% / 61% |
| cavePack | skilled (before) | 96% / 28% | 100% / 3% | 100% / 1% | 100% / 1% |
| cavePack | skilled (after, shove) | 96% / 29% | 100% / 3% | 100% / 1% | 100% / 1% |
| armoredOrc, skeleton, troll, ogre, goblin, clubman | skilled | unchanged within 1 HP % | | | |

48 fights per cell, classic vs skilled (sword): shielded3 52/79, 98/19, 100/5, 100/3 vs 54/81, 94/23, 100/6, 100/3; yard, raid, orcRaid, armoredOrc identical or within 2 HP %; ruinPack T2 65/56 vs 58/63; darkHost within 3.
Axe and bow (24 fights): shielded3 axe classic 33/91, 88/51 vs skilled 38/91, 92/50 at tiers 0-1; bow and the rest identical or within 6 HP %.

**Reading:** for the scripted skilled player the shove is about neutral. Its parries (free, with a counter bonus) and sidesteps already beat light attacks and shields,
and a shove spends 14 stamina and 14 ticks for no damage unless it slams. Earlier versions of the policy that shoved every light wind-up or every enemy near a wall in a crowd
did clearly worse (yard tier 0 46% -> 17%): the 14-tick commitment in a pack is punished. That is the intended trade-off (a tool, not a free win), and it is where a human
gains most: a player without perfect parry timing gets a reliable answer to a raised shield (a 2 s full-damage window) and to a light wind-up, and turtling behind a shield is
no longer safe against shielded enemies and brutes (no sim policy turtles, so that effect is not in these tables). Mash rows are identical before and after (mash never guards, so it never shoves).

## Tests

* `server/shove-regression.mts` (`npm test -- shove`): 7 scenarios. Push per weight class (light 48, medium 24, heavy 0 + bounce, skid and +6 recovery); kick vs bash (distance and stamina); brace blocks nothing;
  wall slam (stop before the wall, +8, stagger 20, reported, cue follows the body); bowling (both stagger 12, only the pushed one hurt); light wind-up interrupted (stagger 10, blow never lands);
  heavy cleave not interrupted (bounce, keeps winding up, does not move); guard break (40 ticks, x1 instead of .4, axe x1.15, next attack delayed, no bash, guard back after it, bash wind-up broken + staggered,
  a shove into the back of a guard is a plain push); enemy shove (not on a short guard; on a 1.5 s guard: 8-tick telegraph, guard knocked aside, no damage, no instant re-raise; sidestep beats it;
  a strike during its wind-up interrupts it; grunts never shove); stamina 14, cooldown, exhausted refusal, plain Space unchanged, guard restored after the shove, mounted refusal;
  hostile interiors (cave, ruin, camp): push 1.5 tiles on the interior grid, slam into rock.
* `client/combat-hud-smoke.mjs` (headless, private ports 31990 / 31991, scratch save dir): now also teleports the hero to open ground, spawns a clubman next to it, holds the real right mouse button,
  presses Space, and checks the control-strip hint, the `guard:true, press` messages and a server shove result (`push:kick`), with screenshots `shove-press.png` / `shove-hit.png`. 6/6 passed.
* Suites: `npm test -- shove player-combat combat-depth stamina mob-kinds combat-line interiors interior mines adventure difficulty hostile-scatter raid- cavalry-siege fight-notifier fight-arrows`
  -> 23/23 passed (5.0 min). After the last `enemyGuardMultiplier` tidy: shove, combat-depth, stamina, player-combat, difficulty 5/5 passed; server and client `tsc --noEmit` clean.

## Manual browser checklist (James)

1. With a sword and shield, walk up to a bandit clubman. Hold right mouse, tap Space: the shield bash shows at once (white arc, shield face thrust), the bandit slides back about 1.5 tiles with dust, a tiny freeze and camera nudge.
2. Shove a bandit with a wall or building right behind it: it stops at the wall, "Slammed!" (first time), stone chips, it loses a chunk of HP and stays staggered (the cream stagger mark) for a second.
3. Shove a bandit into another bandit: both stagger.
4. Shove an armoured orc or skeleton while its shield arc is up and facing you: the grey arc shatters into red shards, a red ring pulses around it for 2 s and fades at the end, "Guard broken!" (first time). Your light hits now land in full.
5. Shove a troll or ogre: you bounce back with a grey ring, nothing happens to it. Shove an orc mid-cleave (red cone growing): same bounce, the cleave still lands unless you get out.
6. Shove a bandit while its amber swing is growing: the swing is cancelled.
7. Hold the shield up against an armoured orc for 2 s without attacking: it shows a short pale wedge with chevrons, then knocks your shield aside (red shards off your shield, "Guard broken" in the strip). Next time, sidestep or hit it during the wedge.
8. Unequip the shield: hold right mouse ("Bracing · Space: kick"), tap Space: a kick, shorter push. The hint "Hold right mouse + Space: kick" shows until 3 good shoves.
9. Mounted: right mouse + Space does not shove.
10. Inside a camp / cave / ruin: shove a monster, into a rock wall too; same feel.
11. Space alone still strikes / charges as before; right mouse + Space never starts a sword swing.

## Open points

* The scripted simulator shows the shove as neutral for an already-skilled player; its value is for humans and against turtling. If it should be stronger for everyone, the cheap knobs are `SHOVE_RULES.stamina`, `recovery` and `slamDamage`.
* `combat-line` ("marching followers on their heading-relative slots", 21/31 in slot) failed once in an early run and passed on both later runs; it is a formation-march timing test with no shove involvement (flaky).
* The shield-tilt sprite frame for a broken guard is not drawn (no new art).
