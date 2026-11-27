# Combat baseline, 2026-11-27 (before any combat-depth change)

Produced by `server/combat-sim.mts` against the code of commit `fed00c9` (branch `play-build` plus ONLY the additive `DuelLive.left/total` and
`duelThreatens` that the simulator's skilled policy reads): no combat number, rule or table had been changed yet. The simulator itself was fixed
after its first commit (it registered every mob twice, so every enemy acted twice per tick, and the first table in git history is invalid);
this table was regenerated with the fixed simulator in a clean worktree of `fed00c9`.
Re-run: `COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=$(mktemp -d) node --import tsx server/combat-sim.mts --runs 24`.

## What is measured

A headless, deterministic (seeded `Math.random`, fixed spawn jitter, no wall clock) fight in an empty 64x64 arena. The REAL code runs:
`playerCombat.ts` (press/release/guard/dodge/heavy), `duelCombat.ts` (enemy windup/recovery/stagger/guard), `mobs.ts updateMob`
(targeting, slots, movement), `combat.ts damagePlayer/damageMob`, `worldPlayerStrike.ts`. Player movement is the same formula as
`sim.ts` without collision. Enemies start 6-10 tiles away and are already hunting the player. A fight times out after 75 s.

* Policies. `mash`: attack whenever the weapon is free, walk at the nearest enemy, never dodge/guard. `kite`: attack, step back during
  the recovery. `skilled`: reads each enemy's published telegraph (phase, ticks left, committed shape), dodges or parries the blow
  about to land, punishes recoveries, goes round a raised guard, kills shamans / archers first (human timing jitter +-1 tick).
* Gear tiers. 0: starter sword, no armour, level 1. 1/2/3: tier-N sword + tier-N armour + shield, levels 3/6/10.
* Encounters: each single mob kind, plus `3bandits` (2 club + archer), `camp` (4 club + 2 archer), `raid` (bandit band: 3 club, 2 archer,
  1 elite), `orcRaid`, `darkHost`, `cavePack`. Groups are world mobs (the cave kinds use their MINE_MOB_STATS); interior (mine / cave / ruin)
  mobs run the same `stepDuel`, but their own movement code is not simulated here.
* Difficulty `normal`. n = 24 fights per cell.

## BASELINE

Each cell: fights won % / mean player HP lost % (a death counts as 100%). n=24 fights per cell.

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| goblin | mash | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblin | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblin | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | mash | 100% / 4% | 100% / 2% | 100% / 0% | 100% / 0% |
| wolf | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinCrossbow | mash | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 2% |
| goblinCrossbow | kite | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 2% |
| goblinCrossbow | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | mash | 100% / 10% | 100% / 8% | 100% / 3% | 100% / 1% |
| orc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| skeleton | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| skeleton | kite | 100% / 1% | 100% / 1% | 100% / 1% | 100% / 0% |
| skeleton | skilled | 100% / 1% | 100% / 2% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 22% | 100% / 11% | 100% / 8% | 100% / 5% |
| armoredOrc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| darkShaman | mash | 100% / 12% | 100% / 9% | 100% / 6% | 100% / 4% |
| darkShaman | kite | 100% / 12% | 100% / 9% | 100% / 6% | 100% / 4% |
| darkShaman | skilled | 100% / 0% | 100% / 6% | 100% / 2% | 100% / 1% |
| giantSpider | mash | 100% / 6% | 100% / 4% | 100% / 3% | 100% / 2% |
| giantSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | mash | 100% / 35% | 100% / 27% | 100% / 17% | 100% / 6% |
| troll | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ogre | mash | 0% / 100% | 100% / 85% | 100% / 45% | 100% / 22% |
| ogre | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ogre | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | mash | 100% / 4% | 100% / 2% | 100% / 3% | 100% / 0% |
| banditClubman | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditArcher | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| banditArcher | kite | 100% / 15% | 100% / 10% | 100% / 4% | 100% / 3% |
| banditArcher | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | mash | 100% / 14% | 100% / 11% | 100% / 8% | 100% / 5% |
| banditElite | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | mash | 100% / 3% | 100% / 3% | 100% / 2% | 100% / 0% |
| goblinRider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | mash | 100% / 2% | 100% / 2% | 100% / 0% | 100% / 0% |
| caveSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | mash | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| 3bandits | mash | 100% / 19% | 100% / 14% | 100% / 9% | 100% / 1% |
| 3bandits | kite | 100% / 12% | 100% / 10% | 100% / 4% | 100% / 2% |
| 3bandits | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| camp | mash | 100% / 43% | 100% / 31% | 100% / 19% | 100% / 3% |
| camp | kite | 100% / 35% | 100% / 23% | 100% / 10% | 100% / 4% |
| camp | skilled | 100% / 1% | 100% / 1% | 100% / 2% | 100% / 1% |
| raid | mash | 100% / 62% | 100% / 47% | 100% / 23% | 100% / 9% |
| raid | kite | 100% / 41% | 100% / 31% | 100% / 13% | 100% / 6% |
| raid | skilled | 100% / 2% | 100% / 2% | 100% / 0% | 100% / 0% |
| orcRaid | mash | 100% / 46% | 100% / 30% | 100% / 16% | 100% / 10% |
| orcRaid | kite | 100% / 16% | 100% / 12% | 100% / 6% | 100% / 4% |
| orcRaid | skilled | 100% / 3% | 100% / 1% | 100% / 1% | 100% / 0% |
| darkHost | mash | 29% / 97% | 92% / 77% | 100% / 43% | 100% / 22% |
| darkHost | kite | 96% / 62% | 100% / 39% | 100% / 20% | 100% / 8% |
| darkHost | skilled | 100% / 25% | 100% / 19% | 100% / 9% | 100% / 5% |
| cavePack | mash | 100% / 13% | 100% / 10% | 100% / 4% | 100% / 3% |
| cavePack | kite | 100% / 4% | 100% / 2% | 100% / 1% | 100% / 1% |
| cavePack | skilled | 100% / 3% | 100% / 2% | 100% / 1% | 100% / 0% |

Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):

| encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |
|---|---|---|---|---|---|---|---|
| goblin | mash | 0 | 100 | 1.2 | 0 | 0 | 0 |
| goblin | mash | 1 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | mash | 2 | 100 | 1.2 | 0 | 0 | 0 |
| goblin | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | kite | 0 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | kite | 1 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| goblin | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | skilled | 0 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | skilled | 1 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | skilled | 2 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | mash | 0 | 100 | 1.7 | 4 | 0 | 0 |
| wolf | mash | 1 | 100 | 1.7 | 2 | 0 | 0 |
| wolf | mash | 2 | 100 | 1.3 | 0 | 0 | 0 |
| wolf | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| wolf | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| wolf | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| wolf | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| wolf | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| wolf | skilled | 2 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| goblinCrossbow | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| goblinCrossbow | mash | 1 | 100 | 1.7 | 5 | 0 | 0 |
| goblinCrossbow | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| goblinCrossbow | mash | 3 | 100 | 1.7 | 2 | 0 | 0 |
| goblinCrossbow | kite | 0 | 100 | 1.2 | 6 | 0 | 0 |
| goblinCrossbow | kite | 1 | 100 | 1.2 | 5 | 0 | 0 |
| goblinCrossbow | kite | 2 | 100 | 1.2 | 3 | 0 | 0 |
| goblinCrossbow | kite | 3 | 100 | 1.2 | 2 | 0 | 0 |
| goblinCrossbow | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| orc | mash | 0 | 100 | 2.3 | 10 | 0 | 0 |
| orc | mash | 1 | 100 | 2.3 | 8 | 0 | 0 |
| orc | mash | 2 | 100 | 1.8 | 3 | 0 | 0 |
| orc | mash | 3 | 100 | 1.8 | 1 | 0 | 0 |
| orc | kite | 0 | 100 | 2.5 | 0 | 0 | 0 |
| orc | kite | 1 | 100 | 2.5 | 0 | 0 | 0 |
| orc | kite | 2 | 100 | 1.8 | 0 | 0 | 0 |
| orc | kite | 3 | 100 | 1.8 | 0 | 0 | 0 |
| orc | skilled | 0 | 100 | 2.1 | 0 | 0 | 0 |
| orc | skilled | 1 | 100 | 2.1 | 0 | 0 | 0 |
| orc | skilled | 2 | 100 | 1.6 | 0 | 0 | 0 |
| orc | skilled | 3 | 100 | 1.6 | 0 | 0 | 0 |
| skeleton | mash | 0 | 100 | 2.4 | 8 | 0 | 0 |
| skeleton | mash | 1 | 100 | 2.5 | 6 | 0 | 0 |
| skeleton | mash | 2 | 100 | 1.9 | 4 | 0 | 0 |
| skeleton | mash | 3 | 100 | 1.9 | 3 | 0 | 0 |
| skeleton | kite | 0 | 100 | 2.6 | 1 | 0 | 0 |
| skeleton | kite | 1 | 100 | 2.6 | 1 | 0 | 0 |
| skeleton | kite | 2 | 100 | 1.8 | 1 | 0 | 0 |
| skeleton | kite | 3 | 100 | 1.9 | 0 | 0 | 0 |
| skeleton | skilled | 0 | 100 | 3.4 | 1 | 0 | 0 |
| skeleton | skilled | 1 | 100 | 3.4 | 2 | 0 | 0 |
| skeleton | skilled | 2 | 100 | 2.4 | 0 | 0 | 0 |
| skeleton | skilled | 3 | 100 | 2.3 | 0 | 0 | 0 |
| armoredOrc | mash | 0 | 100 | 3.7 | 22 | 0 | 0 |
| armoredOrc | mash | 1 | 100 | 3.4 | 11 | 0 | 0 |
| armoredOrc | mash | 2 | 100 | 2.9 | 8 | 0 | 0 |
| armoredOrc | mash | 3 | 100 | 2.4 | 5 | 0 | 0 |
| armoredOrc | kite | 0 | 100 | 4.0 | 0 | 0 | 0 |
| armoredOrc | kite | 1 | 100 | 4.0 | 0 | 0 | 0 |
| armoredOrc | kite | 2 | 100 | 3.3 | 0 | 0 | 0 |
| armoredOrc | kite | 3 | 100 | 2.6 | 0 | 0 | 0 |
| armoredOrc | skilled | 0 | 100 | 3.1 | 0 | 0 | 0 |
| armoredOrc | skilled | 1 | 100 | 3.1 | 0 | 0 | 0 |
| armoredOrc | skilled | 2 | 100 | 2.6 | 0 | 0 | 0 |
| armoredOrc | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| darkShaman | mash | 0 | 100 | 2.2 | 12 | 0 | 0 |
| darkShaman | mash | 1 | 100 | 2.2 | 9 | 0 | 0 |
| darkShaman | mash | 2 | 100 | 1.7 | 6 | 0 | 0 |
| darkShaman | mash | 3 | 100 | 1.7 | 4 | 0 | 0 |
| darkShaman | kite | 0 | 100 | 2.2 | 12 | 0 | 0 |
| darkShaman | kite | 1 | 100 | 2.2 | 9 | 0 | 0 |
| darkShaman | kite | 2 | 100 | 1.2 | 6 | 0 | 0 |
| darkShaman | kite | 3 | 100 | 1.2 | 4 | 0 | 0 |
| darkShaman | skilled | 0 | 100 | 2.2 | 0 | 0 | 0 |
| darkShaman | skilled | 1 | 100 | 3.8 | 6 | 0 | 0 |
| darkShaman | skilled | 2 | 100 | 2.8 | 2 | 0 | 0 |
| darkShaman | skilled | 3 | 100 | 3.0 | 1 | 0 | 0 |
| giantSpider | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| giantSpider | mash | 1 | 100 | 1.7 | 4 | 0 | 0 |
| giantSpider | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| giantSpider | mash | 3 | 100 | 1.7 | 2 | 0 | 0 |
| giantSpider | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 2 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 3 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| troll | mash | 0 | 100 | 4.4 | 35 | 0 | 0 |
| troll | mash | 1 | 100 | 4.4 | 27 | 0 | 0 |
| troll | mash | 2 | 100 | 3.5 | 17 | 0 | 0 |
| troll | mash | 3 | 100 | 2.8 | 6 | 0 | 0 |
| troll | kite | 0 | 100 | 5.5 | 0 | 0 | 0 |
| troll | kite | 1 | 100 | 5.5 | 0 | 0 | 0 |
| troll | kite | 2 | 100 | 4.0 | 0 | 0 | 0 |
| troll | kite | 3 | 100 | 3.3 | 0 | 0 | 0 |
| troll | skilled | 0 | 100 | 4.1 | 0 | 0 | 0 |
| troll | skilled | 1 | 100 | 4.1 | 0 | 0 | 0 |
| troll | skilled | 2 | 100 | 3.1 | 0 | 0 | 0 |
| troll | skilled | 3 | 100 | 2.6 | 0 | 0 | 0 |
| ogre | mash | 0 | 0 | - | 100 | 24 | 0 |
| ogre | mash | 1 | 100 | 6.9 | 85 | 0 | 0 |
| ogre | mash | 2 | 100 | 5.4 | 45 | 0 | 0 |
| ogre | mash | 3 | 100 | 4.5 | 22 | 0 | 0 |
| ogre | kite | 0 | 100 | 9.9 | 0 | 0 | 0 |
| ogre | kite | 1 | 100 | 9.1 | 0 | 0 | 0 |
| ogre | kite | 2 | 100 | 7.0 | 0 | 0 | 0 |
| ogre | kite | 3 | 100 | 5.5 | 0 | 0 | 0 |
| ogre | skilled | 0 | 100 | 7.6 | 0 | 0 | 0 |
| ogre | skilled | 1 | 100 | 7.4 | 0 | 0 | 0 |
| ogre | skilled | 2 | 100 | 5.4 | 0 | 0 | 0 |
| ogre | skilled | 3 | 100 | 4.2 | 0 | 0 | 0 |
| banditClubman | mash | 0 | 100 | 1.8 | 4 | 0 | 0 |
| banditClubman | mash | 1 | 100 | 1.8 | 2 | 0 | 0 |
| banditClubman | mash | 2 | 100 | 1.9 | 3 | 0 | 0 |
| banditClubman | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| banditClubman | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| banditClubman | kite | 1 | 100 | 1.8 | 0 | 0 | 0 |
| banditClubman | kite | 2 | 100 | 1.8 | 0 | 0 | 0 |
| banditClubman | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| banditClubman | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| banditArcher | mash | 0 | 100 | 2.2 | 8 | 0 | 0 |
| banditArcher | mash | 1 | 100 | 2.2 | 6 | 0 | 0 |
| banditArcher | mash | 2 | 100 | 1.7 | 4 | 0 | 0 |
| banditArcher | mash | 3 | 100 | 1.7 | 3 | 0 | 0 |
| banditArcher | kite | 0 | 100 | 2.8 | 15 | 0 | 0 |
| banditArcher | kite | 1 | 100 | 2.6 | 10 | 0 | 0 |
| banditArcher | kite | 2 | 100 | 1.2 | 4 | 0 | 0 |
| banditArcher | kite | 3 | 100 | 1.2 | 3 | 0 | 0 |
| banditArcher | skilled | 0 | 100 | 2.1 | 0 | 0 | 0 |
| banditArcher | skilled | 1 | 100 | 2.0 | 0 | 0 | 0 |
| banditArcher | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| banditArcher | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| banditElite | mash | 0 | 100 | 3.1 | 14 | 0 | 0 |
| banditElite | mash | 1 | 100 | 3.2 | 11 | 0 | 0 |
| banditElite | mash | 2 | 100 | 2.4 | 8 | 0 | 0 |
| banditElite | mash | 3 | 100 | 2.4 | 5 | 0 | 0 |
| banditElite | kite | 0 | 100 | 3.2 | 0 | 0 | 0 |
| banditElite | kite | 1 | 100 | 3.3 | 0 | 0 | 0 |
| banditElite | kite | 2 | 100 | 2.5 | 0 | 0 | 0 |
| banditElite | kite | 3 | 100 | 2.5 | 0 | 0 | 0 |
| banditElite | skilled | 0 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | skilled | 1 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | skilled | 2 | 100 | 2.1 | 0 | 0 | 0 |
| banditElite | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| goblinRider | mash | 0 | 100 | 1.7 | 3 | 0 | 0 |
| goblinRider | mash | 1 | 100 | 1.7 | 3 | 0 | 0 |
| goblinRider | mash | 2 | 100 | 1.8 | 2 | 0 | 0 |
| goblinRider | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| goblinRider | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| goblinRider | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| goblinRider | kite | 2 | 100 | 1.7 | 0 | 0 | 0 |
| goblinRider | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| goblinRider | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| caveSpider | mash | 0 | 100 | 1.9 | 2 | 0 | 0 |
| caveSpider | mash | 1 | 100 | 1.8 | 2 | 0 | 0 |
| caveSpider | mash | 2 | 100 | 1.2 | 0 | 0 | 0 |
| caveSpider | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| caveSpider | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| caveSpider | kite | 1 | 100 | 1.8 | 0 | 0 | 0 |
| caveSpider | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| caveSpider | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| caveSpider | skilled | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | skilled | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | mash | 0 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | mash | 1 | 100 | 1.2 | 0 | 0 | 0 |
| caveBat | mash | 2 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| caveBat | kite | 0 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | kite | 1 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 0 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 1 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 2 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| 3bandits | mash | 0 | 100 | 3.6 | 19 | 0 | 0 |
| 3bandits | mash | 1 | 100 | 3.8 | 14 | 0 | 0 |
| 3bandits | mash | 2 | 100 | 3.5 | 9 | 0 | 0 |
| 3bandits | mash | 3 | 100 | 2.5 | 1 | 0 | 0 |
| 3bandits | kite | 0 | 100 | 5.4 | 12 | 0 | 0 |
| 3bandits | kite | 1 | 100 | 5.2 | 10 | 0 | 0 |
| 3bandits | kite | 2 | 100 | 4.0 | 4 | 0 | 0 |
| 3bandits | kite | 3 | 100 | 3.2 | 2 | 0 | 0 |
| 3bandits | skilled | 0 | 100 | 4.1 | 0 | 0 | 0 |
| 3bandits | skilled | 1 | 100 | 3.9 | 0 | 0 | 0 |
| 3bandits | skilled | 2 | 100 | 3.8 | 0 | 0 | 0 |
| 3bandits | skilled | 3 | 100 | 2.7 | 0 | 0 | 0 |
| camp | mash | 0 | 100 | 5.7 | 43 | 0 | 0 |
| camp | mash | 1 | 100 | 5.6 | 31 | 0 | 0 |
| camp | mash | 2 | 100 | 4.7 | 19 | 0 | 0 |
| camp | mash | 3 | 100 | 3.9 | 3 | 0 | 0 |
| camp | kite | 0 | 100 | 9.0 | 35 | 0 | 0 |
| camp | kite | 1 | 100 | 8.9 | 23 | 0 | 0 |
| camp | kite | 2 | 100 | 6.8 | 10 | 0 | 0 |
| camp | kite | 3 | 100 | 5.4 | 4 | 0 | 0 |
| camp | skilled | 0 | 100 | 6.2 | 1 | 0 | 0 |
| camp | skilled | 1 | 100 | 6.4 | 1 | 0 | 0 |
| camp | skilled | 2 | 100 | 5.1 | 2 | 0 | 0 |
| camp | skilled | 3 | 100 | 4.2 | 1 | 0 | 0 |
| raid | mash | 0 | 100 | 6.9 | 62 | 0 | 0 |
| raid | mash | 1 | 100 | 7.0 | 47 | 0 | 0 |
| raid | mash | 2 | 100 | 4.9 | 23 | 0 | 0 |
| raid | mash | 3 | 100 | 4.5 | 9 | 0 | 0 |
| raid | kite | 0 | 100 | 9.5 | 41 | 0 | 0 |
| raid | kite | 1 | 100 | 10.4 | 31 | 0 | 0 |
| raid | kite | 2 | 100 | 8.0 | 13 | 0 | 0 |
| raid | kite | 3 | 100 | 6.5 | 6 | 0 | 0 |
| raid | skilled | 0 | 100 | 7.3 | 2 | 0 | 0 |
| raid | skilled | 1 | 100 | 6.9 | 2 | 0 | 0 |
| raid | skilled | 2 | 100 | 5.9 | 0 | 0 | 0 |
| raid | skilled | 3 | 100 | 5.0 | 0 | 0 | 0 |
| orcRaid | mash | 0 | 100 | 7.2 | 46 | 0 | 0 |
| orcRaid | mash | 1 | 100 | 6.3 | 30 | 0 | 0 |
| orcRaid | mash | 2 | 100 | 5.5 | 16 | 0 | 0 |
| orcRaid | mash | 3 | 100 | 5.3 | 10 | 0 | 0 |
| orcRaid | kite | 0 | 100 | 10.1 | 16 | 0 | 0 |
| orcRaid | kite | 1 | 100 | 9.7 | 12 | 0 | 0 |
| orcRaid | kite | 2 | 100 | 8.1 | 6 | 0 | 0 |
| orcRaid | kite | 3 | 100 | 7.7 | 4 | 0 | 0 |
| orcRaid | skilled | 0 | 100 | 7.1 | 3 | 0 | 0 |
| orcRaid | skilled | 1 | 100 | 7.0 | 1 | 0 | 0 |
| orcRaid | skilled | 2 | 100 | 5.9 | 1 | 0 | 0 |
| orcRaid | skilled | 3 | 100 | 5.2 | 0 | 0 | 0 |
| darkHost | mash | 0 | 29 | 9.0 | 97 | 17 | 0 |
| darkHost | mash | 1 | 92 | 8.9 | 77 | 2 | 0 |
| darkHost | mash | 2 | 100 | 6.9 | 43 | 0 | 0 |
| darkHost | mash | 3 | 100 | 6.1 | 22 | 0 | 0 |
| darkHost | kite | 0 | 96 | 13.9 | 62 | 1 | 0 |
| darkHost | kite | 1 | 100 | 12.5 | 39 | 0 | 0 |
| darkHost | kite | 2 | 100 | 10.0 | 20 | 0 | 0 |
| darkHost | kite | 3 | 100 | 8.1 | 8 | 0 | 0 |
| darkHost | skilled | 0 | 100 | 10.6 | 25 | 0 | 0 |
| darkHost | skilled | 1 | 100 | 11.0 | 19 | 0 | 0 |
| darkHost | skilled | 2 | 100 | 8.7 | 9 | 0 | 0 |
| darkHost | skilled | 3 | 100 | 7.8 | 5 | 0 | 0 |
| cavePack | mash | 0 | 100 | 4.3 | 13 | 0 | 0 |
| cavePack | mash | 1 | 100 | 4.1 | 10 | 0 | 0 |
| cavePack | mash | 2 | 100 | 2.9 | 4 | 0 | 0 |
| cavePack | mash | 3 | 100 | 3.1 | 3 | 0 | 0 |
| cavePack | kite | 0 | 100 | 5.3 | 4 | 0 | 0 |
| cavePack | kite | 1 | 100 | 5.3 | 2 | 0 | 0 |
| cavePack | kite | 2 | 100 | 4.3 | 1 | 0 | 0 |
| cavePack | kite | 3 | 100 | 4.1 | 1 | 0 | 0 |
| cavePack | skilled | 0 | 100 | 5.2 | 3 | 0 | 0 |
| cavePack | skilled | 1 | 100 | 5.1 | 2 | 0 | 0 |
| cavePack | skilled | 2 | 100 | 3.5 | 1 | 0 | 0 |
| cavePack | skilled | 3 | 100 | 3.4 | 0 | 0 | 0 |
