# Combat baseline, 2026-11-27 (before any combat-depth change)

Produced by `server/combat-sim.mts` (final version, commit `080ea75`) run in a clean worktree of commit `fed00c9` = branch `play-build` plus ONLY the additive
`DuelLive.left/total` and `duelThreatens` the simulator reads: no combat number, rule or table had changed yet. (The simulator had two bugs in
its first commits, mobs registered twice and slot claims leaking between fights; git history holds two earlier, invalid baseline tables. This one
is the valid BASELINE.)
Re-run: `COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=$(mktemp -d) node --import tsx server/combat-sim.mts --runs 24`.

## What is measured

A headless, deterministic (seeded `Math.random`, fixed spawn jitter, no wall clock) fight in an empty 64x64 arena. The REAL code runs:
`playerCombat.ts` (press/release/guard/dodge/heavy), `duelCombat.ts` (enemy windup/recovery/stagger/guard), `mobs.ts updateMob`
(targeting, slots, movement), `combat.ts damagePlayer/damageMob`, `worldPlayerStrike.ts`. Player movement is the same formula as
`sim.ts` without collision. Enemies start 6-10 tiles away and are already hunting the player. A fight times out after 75 s.

* Policies. `mash`: attack whenever the weapon is free, walk at the nearest enemy, never dodge/guard. `kite`: attack, step back during
  the recovery. `skilled`: reads each enemy's published telegraph (phase, ticks left, committed shape), dodges or parries the blow
  about to land, punishes recoveries, goes round a raised guard, kills shamans / archers first (human timing jitter +-1 tick). At BASELINE the enemies publish no attack
  shape and there are no i-frames, so `skilled` can only dodge by moving out of the committed cone / line and can only parry (never beat a heavy blow).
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
| wolf | mash | 100% / 6% | 100% / 5% | 100% / 0% | 100% / 0% |
| wolf | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinCrossbow | mash | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 2% |
| goblinCrossbow | kite | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 2% |
| goblinCrossbow | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | mash | 100% / 10% | 100% / 8% | 100% / 4% | 100% / 3% |
| orc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| skeleton | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| skeleton | kite | 100% / 1% | 100% / 0% | 100% / 1% | 100% / 0% |
| skeleton | skilled | 100% / 1% | 100% / 1% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 25% | 100% / 14% | 100% / 8% | 100% / 5% |
| armoredOrc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 8% | 100% / 8% | 100% / 3% |
| darkShaman | mash | 100% / 12% | 100% / 9% | 100% / 6% | 100% / 4% |
| darkShaman | kite | 100% / 12% | 100% / 9% | 100% / 6% | 100% / 4% |
| darkShaman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | mash | 100% / 7% | 100% / 5% | 100% / 3% | 100% / 2% |
| giantSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | mash | 100% / 45% | 100% / 33% | 100% / 17% | 100% / 9% |
| troll | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | skilled | 100% / 1% | 100% / 4% | 100% / 1% | 100% / 1% |
| ogre | mash | 0% / 100% | 100% / 85% | 100% / 45% | 100% / 25% |
| ogre | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ogre | skilled | 100% / 0% | 100% / 51% | 100% / 24% | 100% / 8% |
| banditClubman | mash | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 0% |
| banditClubman | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditArcher | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| banditArcher | kite | 100% / 15% | 100% / 10% | 100% / 4% | 100% / 3% |
| banditArcher | skilled | 100% / 0% | 100% / 1% | 100% / 0% | 100% / 0% |
| banditElite | mash | 100% / 20% | 100% / 15% | 100% / 8% | 100% / 5% |
| banditElite | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | mash | 100% / 7% | 100% / 5% | 100% / 3% | 100% / 0% |
| goblinRider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | mash | 100% / 4% | 100% / 2% | 100% / 0% | 100% / 0% |
| caveSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | mash | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| 3bandits | mash | 100% / 22% | 100% / 18% | 100% / 11% | 100% / 2% |
| 3bandits | kite | 100% / 14% | 100% / 12% | 100% / 3% | 100% / 3% |
| 3bandits | skilled | 100% / 8% | 100% / 10% | 100% / 5% | 100% / 2% |
| camp | mash | 100% / 48% | 100% / 36% | 100% / 24% | 100% / 4% |
| camp | kite | 100% / 28% | 100% / 25% | 100% / 9% | 100% / 5% |
| camp | skilled | 96% / 35% | 83% / 51% | 96% / 23% | 96% / 10% |
| raid | mash | 100% / 71% | 100% / 53% | 100% / 29% | 100% / 10% |
| raid | kite | 100% / 32% | 100% / 31% | 100% / 8% | 100% / 7% |
| raid | skilled | 96% / 32% | 71% / 62% | 92% / 40% | 100% / 14% |
| orcRaid | mash | 100% / 53% | 100% / 38% | 100% / 22% | 100% / 14% |
| orcRaid | kite | 100% / 9% | 100% / 8% | 100% / 4% | 100% / 3% |
| orcRaid | skilled | 100% / 17% | 92% / 39% | 92% / 37% | 96% / 25% |
| darkHost | mash | 46% / 93% | 88% / 74% | 100% / 43% | 100% / 22% |
| darkHost | kite | 100% / 41% | 100% / 32% | 100% / 13% | 100% / 9% |
| darkHost | skilled | 100% / 51% | 67% / 51% | 92% / 28% | 100% / 20% |
| cavePack | mash | 100% / 16% | 100% / 13% | 100% / 4% | 100% / 3% |
| cavePack | kite | 100% / 2% | 100% / 1% | 100% / 0% | 100% / 0% |
| cavePack | skilled | 100% / 2% | 100% / 2% | 100% / 1% | 100% / 1% |

Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):

| encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |
|---|---|---|---|---|---|---|---|
| goblin | mash | 0 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | mash | 1 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | mash | 2 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | kite | 0 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 1 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 2 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 0 | 100 | 0.8 | 0 | 0 | 0 |
| goblin | skilled | 1 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 2 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| wolf | mash | 0 | 100 | 1.6 | 6 | 0 | 0 |
| wolf | mash | 1 | 100 | 1.7 | 5 | 0 | 0 |
| wolf | mash | 2 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| wolf | kite | 0 | 100 | 1.5 | 0 | 0 | 0 |
| wolf | kite | 1 | 100 | 1.5 | 0 | 0 | 0 |
| wolf | kite | 2 | 100 | 0.8 | 0 | 0 | 0 |
| wolf | kite | 3 | 100 | 0.8 | 0 | 0 | 0 |
| wolf | skilled | 0 | 100 | 1.4 | 0 | 0 | 0 |
| wolf | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| wolf | skilled | 2 | 100 | 0.8 | 0 | 0 | 0 |
| wolf | skilled | 3 | 100 | 0.8 | 0 | 0 | 0 |
| goblinCrossbow | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| goblinCrossbow | mash | 1 | 100 | 1.7 | 5 | 0 | 0 |
| goblinCrossbow | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| goblinCrossbow | mash | 3 | 100 | 1.7 | 2 | 0 | 0 |
| goblinCrossbow | kite | 0 | 100 | 1.2 | 6 | 0 | 0 |
| goblinCrossbow | kite | 1 | 100 | 1.2 | 5 | 0 | 0 |
| goblinCrossbow | kite | 2 | 100 | 1.2 | 3 | 0 | 0 |
| goblinCrossbow | kite | 3 | 100 | 1.2 | 2 | 0 | 0 |
| goblinCrossbow | skilled | 0 | 100 | 3.4 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 1 | 100 | 3.2 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 2 | 100 | 3.2 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 3 | 100 | 3.2 | 0 | 0 | 0 |
| orc | mash | 0 | 100 | 2.3 | 10 | 0 | 0 |
| orc | mash | 1 | 100 | 2.3 | 8 | 0 | 0 |
| orc | mash | 2 | 100 | 1.7 | 4 | 0 | 0 |
| orc | mash | 3 | 100 | 1.8 | 3 | 0 | 0 |
| orc | kite | 0 | 100 | 2.1 | 0 | 0 | 0 |
| orc | kite | 1 | 100 | 2.1 | 0 | 0 | 0 |
| orc | kite | 2 | 100 | 1.6 | 0 | 0 | 0 |
| orc | kite | 3 | 100 | 1.5 | 0 | 0 | 0 |
| orc | skilled | 0 | 100 | 2.0 | 0 | 0 | 0 |
| orc | skilled | 1 | 100 | 2.0 | 0 | 0 | 0 |
| orc | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| orc | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| skeleton | mash | 0 | 100 | 2.3 | 8 | 0 | 0 |
| skeleton | mash | 1 | 100 | 2.4 | 6 | 0 | 0 |
| skeleton | mash | 2 | 100 | 1.8 | 4 | 0 | 0 |
| skeleton | mash | 3 | 100 | 1.9 | 3 | 0 | 0 |
| skeleton | kite | 0 | 100 | 2.2 | 1 | 0 | 0 |
| skeleton | kite | 1 | 100 | 2.2 | 0 | 0 | 0 |
| skeleton | kite | 2 | 100 | 1.7 | 1 | 0 | 0 |
| skeleton | kite | 3 | 100 | 1.7 | 0 | 0 | 0 |
| skeleton | skilled | 0 | 100 | 3.1 | 1 | 0 | 0 |
| skeleton | skilled | 1 | 100 | 3.0 | 1 | 0 | 0 |
| skeleton | skilled | 2 | 100 | 2.1 | 0 | 0 | 0 |
| skeleton | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| armoredOrc | mash | 0 | 100 | 3.5 | 25 | 0 | 0 |
| armoredOrc | mash | 1 | 100 | 3.3 | 14 | 0 | 0 |
| armoredOrc | mash | 2 | 100 | 2.8 | 8 | 0 | 0 |
| armoredOrc | mash | 3 | 100 | 2.3 | 5 | 0 | 0 |
| armoredOrc | kite | 0 | 100 | 4.1 | 0 | 0 | 0 |
| armoredOrc | kite | 1 | 100 | 3.5 | 0 | 0 | 0 |
| armoredOrc | kite | 2 | 100 | 2.9 | 0 | 0 | 0 |
| armoredOrc | kite | 3 | 100 | 2.2 | 0 | 0 | 0 |
| armoredOrc | skilled | 0 | 100 | 4.5 | 0 | 0 | 0 |
| armoredOrc | skilled | 1 | 100 | 4.2 | 8 | 0 | 0 |
| armoredOrc | skilled | 2 | 100 | 3.8 | 8 | 0 | 0 |
| armoredOrc | skilled | 3 | 100 | 2.7 | 3 | 0 | 0 |
| darkShaman | mash | 0 | 100 | 2.2 | 12 | 0 | 0 |
| darkShaman | mash | 1 | 100 | 2.2 | 9 | 0 | 0 |
| darkShaman | mash | 2 | 100 | 1.7 | 6 | 0 | 0 |
| darkShaman | mash | 3 | 100 | 1.7 | 4 | 0 | 0 |
| darkShaman | kite | 0 | 100 | 2.2 | 12 | 0 | 0 |
| darkShaman | kite | 1 | 100 | 2.2 | 9 | 0 | 0 |
| darkShaman | kite | 2 | 100 | 1.2 | 6 | 0 | 0 |
| darkShaman | kite | 3 | 100 | 1.2 | 4 | 0 | 0 |
| darkShaman | skilled | 0 | 100 | 3.9 | 0 | 0 | 0 |
| darkShaman | skilled | 1 | 100 | 3.7 | 0 | 0 | 0 |
| darkShaman | skilled | 2 | 100 | 3.2 | 0 | 0 | 0 |
| darkShaman | skilled | 3 | 100 | 3.2 | 0 | 0 | 0 |
| giantSpider | mash | 0 | 100 | 1.5 | 7 | 0 | 0 |
| giantSpider | mash | 1 | 100 | 1.5 | 5 | 0 | 0 |
| giantSpider | mash | 2 | 100 | 1.6 | 3 | 0 | 0 |
| giantSpider | mash | 3 | 100 | 1.5 | 2 | 0 | 0 |
| giantSpider | kite | 0 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | kite | 1 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | kite | 2 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | kite | 3 | 100 | 1.5 | 0 | 0 | 0 |
| giantSpider | skilled | 0 | 100 | 1.4 | 0 | 0 | 0 |
| giantSpider | skilled | 1 | 100 | 1.4 | 0 | 0 | 0 |
| giantSpider | skilled | 2 | 100 | 1.4 | 0 | 0 | 0 |
| giantSpider | skilled | 3 | 100 | 1.4 | 0 | 0 | 0 |
| troll | mash | 0 | 100 | 4.3 | 45 | 0 | 0 |
| troll | mash | 1 | 100 | 4.3 | 33 | 0 | 0 |
| troll | mash | 2 | 100 | 3.4 | 17 | 0 | 0 |
| troll | mash | 3 | 100 | 2.8 | 9 | 0 | 0 |
| troll | kite | 0 | 100 | 4.7 | 0 | 0 | 0 |
| troll | kite | 1 | 100 | 4.7 | 0 | 0 | 0 |
| troll | kite | 2 | 100 | 3.4 | 0 | 0 | 0 |
| troll | kite | 3 | 100 | 2.7 | 0 | 0 | 0 |
| troll | skilled | 0 | 100 | 4.5 | 1 | 0 | 0 |
| troll | skilled | 1 | 100 | 4.7 | 4 | 0 | 0 |
| troll | skilled | 2 | 100 | 3.3 | 1 | 0 | 0 |
| troll | skilled | 3 | 100 | 2.7 | 1 | 0 | 0 |
| ogre | mash | 0 | 0 | - | 100 | 24 | 0 |
| ogre | mash | 1 | 100 | 6.8 | 85 | 0 | 0 |
| ogre | mash | 2 | 100 | 5.3 | 45 | 0 | 0 |
| ogre | mash | 3 | 100 | 4.3 | 25 | 0 | 0 |
| ogre | kite | 0 | 100 | 8.3 | 0 | 0 | 0 |
| ogre | kite | 1 | 100 | 7.7 | 0 | 0 | 0 |
| ogre | kite | 2 | 100 | 5.8 | 0 | 0 | 0 |
| ogre | kite | 3 | 100 | 4.7 | 0 | 0 | 0 |
| ogre | skilled | 0 | 100 | 9.9 | 0 | 0 | 0 |
| ogre | skilled | 1 | 100 | 9.3 | 51 | 0 | 0 |
| ogre | skilled | 2 | 100 | 6.9 | 24 | 0 | 0 |
| ogre | skilled | 3 | 100 | 5.1 | 8 | 0 | 0 |
| banditClubman | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| banditClubman | mash | 1 | 100 | 1.6 | 5 | 0 | 0 |
| banditClubman | mash | 2 | 100 | 1.8 | 3 | 0 | 0 |
| banditClubman | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| banditClubman | kite | 0 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | kite | 1 | 100 | 1.6 | 0 | 0 | 0 |
| banditClubman | kite | 2 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| banditClubman | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 2 | 100 | 1.4 | 0 | 0 | 0 |
| banditClubman | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| banditArcher | mash | 0 | 100 | 2.2 | 8 | 0 | 0 |
| banditArcher | mash | 1 | 100 | 2.2 | 6 | 0 | 0 |
| banditArcher | mash | 2 | 100 | 1.7 | 4 | 0 | 0 |
| banditArcher | mash | 3 | 100 | 1.7 | 3 | 0 | 0 |
| banditArcher | kite | 0 | 100 | 2.8 | 15 | 0 | 0 |
| banditArcher | kite | 1 | 100 | 2.6 | 10 | 0 | 0 |
| banditArcher | kite | 2 | 100 | 1.2 | 4 | 0 | 0 |
| banditArcher | kite | 3 | 100 | 1.2 | 3 | 0 | 0 |
| banditArcher | skilled | 0 | 100 | 4.0 | 0 | 0 | 0 |
| banditArcher | skilled | 1 | 100 | 3.6 | 1 | 0 | 0 |
| banditArcher | skilled | 2 | 100 | 3.1 | 0 | 0 | 0 |
| banditArcher | skilled | 3 | 100 | 3.2 | 0 | 0 | 0 |
| banditElite | mash | 0 | 100 | 3.1 | 20 | 0 | 0 |
| banditElite | mash | 1 | 100 | 3.2 | 15 | 0 | 0 |
| banditElite | mash | 2 | 100 | 2.5 | 8 | 0 | 0 |
| banditElite | mash | 3 | 100 | 2.4 | 5 | 0 | 0 |
| banditElite | kite | 0 | 100 | 3.3 | 0 | 0 | 0 |
| banditElite | kite | 1 | 100 | 3.2 | 0 | 0 | 0 |
| banditElite | kite | 2 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | kite | 3 | 100 | 2.2 | 0 | 0 | 0 |
| banditElite | skilled | 0 | 100 | 2.7 | 0 | 0 | 0 |
| banditElite | skilled | 1 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | skilled | 2 | 100 | 2.1 | 0 | 0 | 0 |
| banditElite | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| goblinRider | mash | 0 | 100 | 1.7 | 7 | 0 | 0 |
| goblinRider | mash | 1 | 100 | 1.5 | 5 | 0 | 0 |
| goblinRider | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| goblinRider | mash | 3 | 100 | 1.0 | 0 | 0 | 0 |
| goblinRider | kite | 0 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | kite | 1 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | kite | 2 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | kite | 3 | 100 | 0.8 | 0 | 0 | 0 |
| goblinRider | skilled | 0 | 100 | 1.4 | 0 | 0 | 0 |
| goblinRider | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| goblinRider | skilled | 2 | 100 | 1.4 | 0 | 0 | 0 |
| goblinRider | skilled | 3 | 100 | 0.8 | 0 | 0 | 0 |
| caveSpider | mash | 0 | 100 | 1.7 | 4 | 0 | 0 |
| caveSpider | mash | 1 | 100 | 1.7 | 2 | 0 | 0 |
| caveSpider | mash | 2 | 100 | 1.2 | 0 | 0 | 0 |
| caveSpider | mash | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | kite | 0 | 100 | 1.6 | 0 | 0 | 0 |
| caveSpider | kite | 1 | 100 | 1.6 | 0 | 0 | 0 |
| caveSpider | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| caveSpider | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| caveSpider | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| caveSpider | skilled | 1 | 100 | 1.4 | 0 | 0 | 0 |
| caveSpider | skilled | 2 | 100 | 0.9 | 0 | 0 | 0 |
| caveSpider | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | mash | 0 | 100 | 1.2 | 0 | 0 | 0 |
| caveBat | mash | 1 | 100 | 1.2 | 0 | 0 | 0 |
| caveBat | mash | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| caveBat | kite | 0 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | kite | 1 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | kite | 2 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | skilled | 0 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | skilled | 1 | 100 | 0.9 | 0 | 0 | 0 |
| caveBat | skilled | 2 | 100 | 0.8 | 0 | 0 | 0 |
| caveBat | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| 3bandits | mash | 0 | 100 | 3.5 | 22 | 0 | 0 |
| 3bandits | mash | 1 | 100 | 3.5 | 18 | 0 | 0 |
| 3bandits | mash | 2 | 100 | 3.0 | 11 | 0 | 0 |
| 3bandits | mash | 3 | 100 | 2.2 | 2 | 0 | 0 |
| 3bandits | kite | 0 | 100 | 5.2 | 14 | 0 | 0 |
| 3bandits | kite | 1 | 100 | 5.4 | 12 | 0 | 0 |
| 3bandits | kite | 2 | 100 | 4.0 | 3 | 0 | 0 |
| 3bandits | kite | 3 | 100 | 2.9 | 3 | 0 | 0 |
| 3bandits | skilled | 0 | 100 | 7.1 | 8 | 0 | 0 |
| 3bandits | skilled | 1 | 100 | 8.2 | 10 | 0 | 0 |
| 3bandits | skilled | 2 | 100 | 7.0 | 5 | 0 | 0 |
| 3bandits | skilled | 3 | 100 | 4.8 | 2 | 0 | 0 |
| camp | mash | 0 | 100 | 5.9 | 48 | 0 | 0 |
| camp | mash | 1 | 100 | 5.9 | 36 | 0 | 0 |
| camp | mash | 2 | 100 | 5.0 | 24 | 0 | 0 |
| camp | mash | 3 | 100 | 3.8 | 4 | 0 | 0 |
| camp | kite | 0 | 100 | 9.3 | 28 | 0 | 0 |
| camp | kite | 1 | 100 | 9.0 | 25 | 0 | 0 |
| camp | kite | 2 | 100 | 7.2 | 9 | 0 | 0 |
| camp | kite | 3 | 100 | 5.5 | 5 | 0 | 0 |
| camp | skilled | 0 | 96 | 13.5 | 35 | 1 | 0 |
| camp | skilled | 1 | 83 | 15.1 | 51 | 4 | 0 |
| camp | skilled | 2 | 96 | 11.9 | 23 | 1 | 0 |
| camp | skilled | 3 | 96 | 8.8 | 10 | 1 | 0 |
| raid | mash | 0 | 100 | 7.3 | 71 | 0 | 0 |
| raid | mash | 1 | 100 | 6.9 | 53 | 0 | 0 |
| raid | mash | 2 | 100 | 5.4 | 29 | 0 | 0 |
| raid | mash | 3 | 100 | 4.9 | 10 | 0 | 0 |
| raid | kite | 0 | 100 | 10.7 | 32 | 0 | 0 |
| raid | kite | 1 | 100 | 10.7 | 31 | 0 | 0 |
| raid | kite | 2 | 100 | 7.9 | 8 | 0 | 0 |
| raid | kite | 3 | 100 | 6.6 | 7 | 0 | 0 |
| raid | skilled | 0 | 96 | 14.9 | 32 | 1 | 0 |
| raid | skilled | 1 | 71 | 16.8 | 62 | 7 | 0 |
| raid | skilled | 2 | 92 | 13.6 | 40 | 2 | 0 |
| raid | skilled | 3 | 100 | 11.1 | 14 | 0 | 0 |
| orcRaid | mash | 0 | 100 | 7.5 | 53 | 0 | 0 |
| orcRaid | mash | 1 | 100 | 7.0 | 38 | 0 | 0 |
| orcRaid | mash | 2 | 100 | 5.7 | 22 | 0 | 0 |
| orcRaid | mash | 3 | 100 | 5.3 | 14 | 0 | 0 |
| orcRaid | kite | 0 | 100 | 10.9 | 9 | 0 | 0 |
| orcRaid | kite | 1 | 100 | 10.9 | 8 | 0 | 0 |
| orcRaid | kite | 2 | 100 | 8.1 | 4 | 0 | 0 |
| orcRaid | kite | 3 | 100 | 8.0 | 3 | 0 | 0 |
| orcRaid | skilled | 0 | 100 | 12.7 | 17 | 0 | 0 |
| orcRaid | skilled | 1 | 92 | 14.3 | 39 | 2 | 0 |
| orcRaid | skilled | 2 | 92 | 13.4 | 37 | 2 | 0 |
| orcRaid | skilled | 3 | 96 | 13.2 | 25 | 1 | 0 |
| darkHost | mash | 0 | 46 | 9.3 | 93 | 13 | 0 |
| darkHost | mash | 1 | 88 | 8.9 | 74 | 3 | 0 |
| darkHost | mash | 2 | 100 | 6.5 | 43 | 0 | 0 |
| darkHost | mash | 3 | 100 | 6.0 | 22 | 0 | 0 |
| darkHost | kite | 0 | 100 | 13.0 | 41 | 0 | 0 |
| darkHost | kite | 1 | 100 | 12.7 | 32 | 0 | 0 |
| darkHost | kite | 2 | 100 | 9.7 | 13 | 0 | 0 |
| darkHost | kite | 3 | 100 | 8.4 | 9 | 0 | 0 |
| darkHost | skilled | 0 | 100 | 17.9 | 51 | 0 | 0 |
| darkHost | skilled | 1 | 67 | 16.1 | 51 | 8 | 0 |
| darkHost | skilled | 2 | 92 | 12.9 | 28 | 2 | 0 |
| darkHost | skilled | 3 | 100 | 14.3 | 20 | 0 | 0 |
| cavePack | mash | 0 | 100 | 4.2 | 16 | 0 | 0 |
| cavePack | mash | 1 | 100 | 4.5 | 13 | 0 | 0 |
| cavePack | mash | 2 | 100 | 3.1 | 4 | 0 | 0 |
| cavePack | mash | 3 | 100 | 3.3 | 3 | 0 | 0 |
| cavePack | kite | 0 | 100 | 6.4 | 2 | 0 | 0 |
| cavePack | kite | 1 | 100 | 6.6 | 1 | 0 | 0 |
| cavePack | kite | 2 | 100 | 4.6 | 0 | 0 | 0 |
| cavePack | kite | 3 | 100 | 4.4 | 0 | 0 | 0 |
| cavePack | skilled | 0 | 100 | 6.3 | 2 | 0 | 0 |
| cavePack | skilled | 1 | 100 | 5.8 | 2 | 0 | 0 |
| cavePack | skilled | 2 | 100 | 4.0 | 1 | 0 | 0 |
| cavePack | skilled | 3 | 100 | 4.1 | 1 | 0 | 0 |


## AFTER (combat depth: telegraphed heavy attacks, roles, i-frames; commit of this document)

Same simulator, same seeds, same policies, same gear tiers, n = 24 per cell. Source of truth for the code: branch `combat-depth`.

Each cell: fights won % / mean player HP lost % (a death counts as 100%). n=24 fights per cell.

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| goblin | mash | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblin | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblin | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | mash | 100% / 5% | 100% / 4% | 100% / 0% | 100% / 0% |
| wolf | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinCrossbow | mash | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 2% |
| goblinCrossbow | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinCrossbow | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | mash | 100% / 10% | 100% / 8% | 100% / 4% | 100% / 3% |
| orc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| skeleton | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| skeleton | kite | 100% / 1% | 100% / 0% | 100% / 1% | 100% / 0% |
| skeleton | skilled | 100% / 4% | 100% / 1% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 18% | 100% / 11% | 100% / 8% | 100% / 5% |
| armoredOrc | kite | 100% / 3% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| darkShaman | mash | 100% / 12% | 100% / 9% | 100% / 6% | 100% / 4% |
| darkShaman | kite | 100% / 12% | 100% / 9% | 100% / 0% | 100% / 0% |
| darkShaman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | mash | 100% / 6% | 100% / 4% | 100% / 3% | 100% / 2% |
| giantSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | mash | 100% / 45% | 100% / 34% | 100% / 16% | 100% / 6% |
| troll | kite | 100% / 11% | 100% / 9% | 100% / 6% | 100% / 0% |
| troll | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ogre | mash | 0% / 100% | 100% / 85% | 100% / 60% | 100% / 30% |
| ogre | kite | 0% / 100% | 100% / 85% | 100% / 30% | 100% / 20% |
| ogre | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | mash | 100% / 6% | 100% / 5% | 100% / 3% | 100% / 0% |
| banditClubman | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditArcher | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| banditArcher | kite | 100% / 8% | 100% / 6% | 100% / 0% | 100% / 0% |
| banditArcher | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | mash | 100% / 14% | 100% / 11% | 100% / 8% | 100% / 5% |
| banditElite | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | mash | 100% / 6% | 100% / 4% | 100% / 3% | 100% / 0% |
| goblinRider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | mash | 100% / 2% | 100% / 1% | 100% / 0% | 100% / 0% |
| caveSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | mash | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| 3bandits | mash | 100% / 21% | 100% / 17% | 100% / 10% | 100% / 2% |
| 3bandits | kite | 100% / 16% | 100% / 12% | 100% / 3% | 100% / 2% |
| 3bandits | skilled | 100% / 3% | 100% / 2% | 100% / 0% | 100% / 0% |
| camp | mash | 100% / 49% | 100% / 36% | 100% / 23% | 100% / 4% |
| camp | kite | 100% / 36% | 100% / 25% | 100% / 7% | 100% / 4% |
| camp | skilled | 100% / 12% | 100% / 15% | 100% / 5% | 100% / 2% |
| raid | mash | 92% / 71% | 100% / 51% | 100% / 28% | 100% / 9% |
| raid | kite | 100% / 39% | 100% / 33% | 100% / 5% | 100% / 5% |
| raid | skilled | 96% / 14% | 100% / 13% | 100% / 8% | 100% / 2% |
| orcRaid | mash | 100% / 52% | 100% / 36% | 100% / 21% | 100% / 14% |
| orcRaid | kite | 100% / 7% | 100% / 4% | 100% / 4% | 100% / 2% |
| orcRaid | skilled | 100% / 6% | 92% / 14% | 100% / 15% | 100% / 4% |
| darkHost | mash | 8% / 98% | 46% / 92% | 100% / 53% | 100% / 25% |
| darkHost | kite | 75% / 75% | 92% / 65% | 100% / 32% | 100% / 12% |
| darkHost | skilled | 92% / 32% | 96% / 24% | 92% / 21% | 100% / 9% |
| cavePack | mash | 100% / 20% | 100% / 14% | 100% / 5% | 100% / 3% |
| cavePack | kite | 100% / 5% | 100% / 5% | 100% / 2% | 100% / 1% |
| cavePack | skilled | 100% / 2% | 100% / 1% | 100% / 0% | 100% / 0% |

Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):

| encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |
|---|---|---|---|---|---|---|---|
| goblin | mash | 0 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | mash | 1 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | mash | 2 | 100 | 1.0 | 0 | 0 | 0 |
| goblin | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| goblin | kite | 0 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 1 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 2 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 0 | 100 | 0.8 | 0 | 0 | 0 |
| goblin | skilled | 1 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 2 | 100 | 0.9 | 0 | 0 | 0 |
| goblin | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| wolf | mash | 0 | 100 | 1.8 | 5 | 0 | 0 |
| wolf | mash | 1 | 100 | 1.8 | 4 | 0 | 0 |
| wolf | mash | 2 | 100 | 1.2 | 0 | 0 | 0 |
| wolf | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| wolf | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| wolf | kite | 1 | 100 | 1.6 | 0 | 0 | 0 |
| wolf | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| wolf | skilled | 1 | 100 | 1.6 | 0 | 0 | 0 |
| wolf | skilled | 2 | 100 | 1.0 | 0 | 0 | 0 |
| wolf | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| goblinCrossbow | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| goblinCrossbow | mash | 1 | 100 | 1.7 | 5 | 0 | 0 |
| goblinCrossbow | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| goblinCrossbow | mash | 3 | 100 | 1.7 | 2 | 0 | 0 |
| goblinCrossbow | kite | 0 | 100 | 1.2 | 0 | 0 | 0 |
| goblinCrossbow | kite | 1 | 100 | 1.2 | 0 | 0 | 0 |
| goblinCrossbow | kite | 2 | 100 | 1.2 | 0 | 0 | 0 |
| goblinCrossbow | kite | 3 | 100 | 1.2 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 0 | 100 | 1.7 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 1 | 100 | 1.6 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 2 | 100 | 1.8 | 0 | 0 | 0 |
| goblinCrossbow | skilled | 3 | 100 | 1.8 | 0 | 0 | 0 |
| orc | mash | 0 | 100 | 2.3 | 10 | 0 | 0 |
| orc | mash | 1 | 100 | 2.3 | 8 | 0 | 0 |
| orc | mash | 2 | 100 | 1.7 | 4 | 0 | 0 |
| orc | mash | 3 | 100 | 1.8 | 3 | 0 | 0 |
| orc | kite | 0 | 100 | 2.1 | 0 | 0 | 0 |
| orc | kite | 1 | 100 | 2.1 | 0 | 0 | 0 |
| orc | kite | 2 | 100 | 1.6 | 0 | 0 | 0 |
| orc | kite | 3 | 100 | 1.5 | 0 | 0 | 0 |
| orc | skilled | 0 | 100 | 2.0 | 0 | 0 | 0 |
| orc | skilled | 1 | 100 | 2.0 | 0 | 0 | 0 |
| orc | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| orc | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| skeleton | mash | 0 | 100 | 2.8 | 8 | 0 | 0 |
| skeleton | mash | 1 | 100 | 2.9 | 6 | 0 | 0 |
| skeleton | mash | 2 | 100 | 1.8 | 4 | 0 | 0 |
| skeleton | mash | 3 | 100 | 1.9 | 3 | 0 | 0 |
| skeleton | kite | 0 | 100 | 2.9 | 1 | 0 | 0 |
| skeleton | kite | 1 | 100 | 2.9 | 0 | 0 | 0 |
| skeleton | kite | 2 | 100 | 1.7 | 1 | 0 | 0 |
| skeleton | kite | 3 | 100 | 1.7 | 0 | 0 | 0 |
| skeleton | skilled | 0 | 100 | 5.3 | 4 | 0 | 0 |
| skeleton | skilled | 1 | 100 | 3.5 | 1 | 0 | 0 |
| skeleton | skilled | 2 | 100 | 3.4 | 0 | 0 | 0 |
| skeleton | skilled | 3 | 100 | 1.8 | 0 | 0 | 0 |
| armoredOrc | mash | 0 | 100 | 3.5 | 18 | 0 | 0 |
| armoredOrc | mash | 1 | 100 | 3.3 | 11 | 0 | 0 |
| armoredOrc | mash | 2 | 100 | 2.8 | 8 | 0 | 0 |
| armoredOrc | mash | 3 | 100 | 2.3 | 5 | 0 | 0 |
| armoredOrc | kite | 0 | 100 | 4.1 | 3 | 0 | 0 |
| armoredOrc | kite | 1 | 100 | 3.5 | 0 | 0 | 0 |
| armoredOrc | kite | 2 | 100 | 2.9 | 0 | 0 | 0 |
| armoredOrc | kite | 3 | 100 | 2.2 | 0 | 0 | 0 |
| armoredOrc | skilled | 0 | 100 | 4.0 | 0 | 0 | 0 |
| armoredOrc | skilled | 1 | 100 | 3.8 | 0 | 0 | 0 |
| armoredOrc | skilled | 2 | 100 | 3.3 | 0 | 0 | 0 |
| armoredOrc | skilled | 3 | 100 | 2.4 | 0 | 0 | 0 |
| darkShaman | mash | 0 | 100 | 2.3 | 12 | 0 | 0 |
| darkShaman | mash | 1 | 100 | 2.3 | 9 | 0 | 0 |
| darkShaman | mash | 2 | 100 | 1.7 | 6 | 0 | 0 |
| darkShaman | mash | 3 | 100 | 1.8 | 4 | 0 | 0 |
| darkShaman | kite | 0 | 100 | 2.3 | 12 | 0 | 0 |
| darkShaman | kite | 1 | 100 | 2.2 | 9 | 0 | 0 |
| darkShaman | kite | 2 | 100 | 1.2 | 0 | 0 | 0 |
| darkShaman | kite | 3 | 100 | 1.2 | 0 | 0 | 0 |
| darkShaman | skilled | 0 | 100 | 2.2 | 0 | 0 | 0 |
| darkShaman | skilled | 1 | 100 | 2.2 | 0 | 0 | 0 |
| darkShaman | skilled | 2 | 100 | 1.7 | 0 | 0 | 0 |
| darkShaman | skilled | 3 | 100 | 1.6 | 0 | 0 | 0 |
| giantSpider | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| giantSpider | mash | 1 | 100 | 1.7 | 4 | 0 | 0 |
| giantSpider | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| giantSpider | mash | 3 | 100 | 1.7 | 2 | 0 | 0 |
| giantSpider | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 2 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | kite | 3 | 100 | 1.7 | 0 | 0 | 0 |
| giantSpider | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| giantSpider | skilled | 1 | 100 | 1.6 | 0 | 0 | 0 |
| giantSpider | skilled | 2 | 100 | 1.6 | 0 | 0 | 0 |
| giantSpider | skilled | 3 | 100 | 1.6 | 0 | 0 | 0 |
| troll | mash | 0 | 100 | 4.3 | 45 | 0 | 0 |
| troll | mash | 1 | 100 | 3.8 | 34 | 0 | 0 |
| troll | mash | 2 | 100 | 3.4 | 16 | 0 | 0 |
| troll | mash | 3 | 100 | 2.8 | 6 | 0 | 0 |
| troll | kite | 0 | 100 | 4.9 | 11 | 0 | 0 |
| troll | kite | 1 | 100 | 4.3 | 9 | 0 | 0 |
| troll | kite | 2 | 100 | 3.5 | 6 | 0 | 0 |
| troll | kite | 3 | 100 | 2.7 | 0 | 0 | 0 |
| troll | skilled | 0 | 100 | 4.9 | 0 | 0 | 0 |
| troll | skilled | 1 | 100 | 4.3 | 0 | 0 | 0 |
| troll | skilled | 2 | 100 | 3.7 | 0 | 0 | 0 |
| troll | skilled | 3 | 100 | 2.6 | 0 | 0 | 0 |
| ogre | mash | 0 | 0 | - | 100 | 24 | 0 |
| ogre | mash | 1 | 100 | 6.3 | 85 | 0 | 0 |
| ogre | mash | 2 | 100 | 5.3 | 60 | 0 | 0 |
| ogre | mash | 3 | 100 | 4.3 | 30 | 0 | 0 |
| ogre | kite | 0 | 0 | - | 100 | 24 | 0 |
| ogre | kite | 1 | 100 | 8.2 | 85 | 0 | 0 |
| ogre | kite | 2 | 100 | 6.2 | 30 | 0 | 0 |
| ogre | kite | 3 | 100 | 4.9 | 20 | 0 | 0 |
| ogre | skilled | 0 | 100 | 9.1 | 0 | 0 | 0 |
| ogre | skilled | 1 | 100 | 8.6 | 0 | 0 | 0 |
| ogre | skilled | 2 | 100 | 6.4 | 0 | 0 | 0 |
| ogre | skilled | 3 | 100 | 5.3 | 0 | 0 | 0 |
| banditClubman | mash | 0 | 100 | 1.7 | 6 | 0 | 0 |
| banditClubman | mash | 1 | 100 | 1.6 | 5 | 0 | 0 |
| banditClubman | mash | 2 | 100 | 1.8 | 3 | 0 | 0 |
| banditClubman | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| banditClubman | kite | 0 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | kite | 1 | 100 | 1.6 | 0 | 0 | 0 |
| banditClubman | kite | 2 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| banditClubman | skilled | 0 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 1 | 100 | 1.5 | 0 | 0 | 0 |
| banditClubman | skilled | 2 | 100 | 1.4 | 0 | 0 | 0 |
| banditClubman | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| banditArcher | mash | 0 | 100 | 2.2 | 8 | 0 | 0 |
| banditArcher | mash | 1 | 100 | 2.2 | 6 | 0 | 0 |
| banditArcher | mash | 2 | 100 | 1.7 | 4 | 0 | 0 |
| banditArcher | mash | 3 | 100 | 1.7 | 3 | 0 | 0 |
| banditArcher | kite | 0 | 100 | 2.6 | 8 | 0 | 0 |
| banditArcher | kite | 1 | 100 | 2.5 | 6 | 0 | 0 |
| banditArcher | kite | 2 | 100 | 1.2 | 0 | 0 | 0 |
| banditArcher | kite | 3 | 100 | 1.2 | 0 | 0 | 0 |
| banditArcher | skilled | 0 | 100 | 2.0 | 0 | 0 | 0 |
| banditArcher | skilled | 1 | 100 | 2.0 | 0 | 0 | 0 |
| banditArcher | skilled | 2 | 100 | 1.5 | 0 | 0 | 0 |
| banditArcher | skilled | 3 | 100 | 1.5 | 0 | 0 | 0 |
| banditElite | mash | 0 | 100 | 3.1 | 14 | 0 | 0 |
| banditElite | mash | 1 | 100 | 3.2 | 11 | 0 | 0 |
| banditElite | mash | 2 | 100 | 2.5 | 8 | 0 | 0 |
| banditElite | mash | 3 | 100 | 2.4 | 5 | 0 | 0 |
| banditElite | kite | 0 | 100 | 3.3 | 0 | 0 | 0 |
| banditElite | kite | 1 | 100 | 3.2 | 0 | 0 | 0 |
| banditElite | kite | 2 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | kite | 3 | 100 | 2.2 | 0 | 0 | 0 |
| banditElite | skilled | 0 | 100 | 2.7 | 0 | 0 | 0 |
| banditElite | skilled | 1 | 100 | 2.6 | 0 | 0 | 0 |
| banditElite | skilled | 2 | 100 | 2.1 | 0 | 0 | 0 |
| banditElite | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| goblinRider | mash | 0 | 100 | 1.8 | 6 | 0 | 0 |
| goblinRider | mash | 1 | 100 | 1.7 | 4 | 0 | 0 |
| goblinRider | mash | 2 | 100 | 1.7 | 3 | 0 | 0 |
| goblinRider | mash | 3 | 100 | 1.2 | 0 | 0 | 0 |
| goblinRider | kite | 0 | 100 | 1.7 | 0 | 0 | 0 |
| goblinRider | kite | 1 | 100 | 1.6 | 0 | 0 | 0 |
| goblinRider | kite | 2 | 100 | 1.7 | 0 | 0 | 0 |
| goblinRider | kite | 3 | 100 | 1.0 | 0 | 0 | 0 |
| goblinRider | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| goblinRider | skilled | 1 | 100 | 1.6 | 0 | 0 | 0 |
| goblinRider | skilled | 2 | 100 | 1.6 | 0 | 0 | 0 |
| goblinRider | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| caveSpider | mash | 0 | 100 | 1.9 | 2 | 0 | 0 |
| caveSpider | mash | 1 | 100 | 1.8 | 1 | 0 | 0 |
| caveSpider | mash | 2 | 100 | 1.4 | 0 | 0 | 0 |
| caveSpider | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| caveSpider | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| caveSpider | kite | 1 | 100 | 1.8 | 0 | 0 | 0 |
| caveSpider | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | skilled | 0 | 100 | 1.7 | 0 | 0 | 0 |
| caveSpider | skilled | 1 | 100 | 1.7 | 0 | 0 | 0 |
| caveSpider | skilled | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveSpider | skilled | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | mash | 0 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | mash | 1 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | mash | 2 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | mash | 3 | 100 | 1.3 | 0 | 0 | 0 |
| caveBat | kite | 0 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | kite | 1 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | skilled | 0 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 1 | 100 | 1.1 | 0 | 0 | 0 |
| caveBat | skilled | 2 | 100 | 1.0 | 0 | 0 | 0 |
| caveBat | skilled | 3 | 100 | 1.1 | 0 | 0 | 0 |
| 3bandits | mash | 0 | 100 | 3.5 | 21 | 0 | 0 |
| 3bandits | mash | 1 | 100 | 3.5 | 17 | 0 | 0 |
| 3bandits | mash | 2 | 100 | 3.0 | 10 | 0 | 0 |
| 3bandits | mash | 3 | 100 | 2.3 | 2 | 0 | 0 |
| 3bandits | kite | 0 | 100 | 5.9 | 16 | 0 | 0 |
| 3bandits | kite | 1 | 100 | 5.9 | 12 | 0 | 0 |
| 3bandits | kite | 2 | 100 | 4.1 | 3 | 0 | 0 |
| 3bandits | kite | 3 | 100 | 3.1 | 2 | 0 | 0 |
| 3bandits | skilled | 0 | 100 | 5.2 | 3 | 0 | 0 |
| 3bandits | skilled | 1 | 100 | 6.2 | 2 | 0 | 0 |
| 3bandits | skilled | 2 | 100 | 4.9 | 0 | 0 | 0 |
| 3bandits | skilled | 3 | 100 | 3.3 | 0 | 0 | 0 |
| camp | mash | 0 | 100 | 6.0 | 49 | 0 | 0 |
| camp | mash | 1 | 100 | 6.1 | 36 | 0 | 0 |
| camp | mash | 2 | 100 | 5.1 | 23 | 0 | 0 |
| camp | mash | 3 | 100 | 4.0 | 4 | 0 | 0 |
| camp | kite | 0 | 100 | 10.5 | 36 | 0 | 0 |
| camp | kite | 1 | 100 | 9.9 | 25 | 0 | 0 |
| camp | kite | 2 | 100 | 7.5 | 7 | 0 | 0 |
| camp | kite | 3 | 100 | 5.7 | 4 | 0 | 0 |
| camp | skilled | 0 | 100 | 11.0 | 12 | 0 | 0 |
| camp | skilled | 1 | 100 | 12.7 | 15 | 0 | 0 |
| camp | skilled | 2 | 100 | 10.0 | 5 | 0 | 0 |
| camp | skilled | 3 | 100 | 6.6 | 2 | 0 | 0 |
| raid | mash | 0 | 92 | 7.5 | 71 | 2 | 0 |
| raid | mash | 1 | 100 | 7.1 | 51 | 0 | 0 |
| raid | mash | 2 | 100 | 5.5 | 28 | 0 | 0 |
| raid | mash | 3 | 100 | 5.0 | 9 | 0 | 0 |
| raid | kite | 0 | 100 | 11.2 | 39 | 0 | 0 |
| raid | kite | 1 | 100 | 11.7 | 33 | 0 | 0 |
| raid | kite | 2 | 100 | 8.1 | 5 | 0 | 0 |
| raid | kite | 3 | 100 | 6.7 | 5 | 0 | 0 |
| raid | skilled | 0 | 96 | 12.0 | 14 | 1 | 0 |
| raid | skilled | 1 | 100 | 13.5 | 13 | 0 | 0 |
| raid | skilled | 2 | 100 | 11.0 | 8 | 0 | 0 |
| raid | skilled | 3 | 100 | 8.3 | 2 | 0 | 0 |
| orcRaid | mash | 0 | 100 | 7.6 | 52 | 0 | 0 |
| orcRaid | mash | 1 | 100 | 7.1 | 36 | 0 | 0 |
| orcRaid | mash | 2 | 100 | 5.8 | 21 | 0 | 0 |
| orcRaid | mash | 3 | 100 | 5.5 | 14 | 0 | 0 |
| orcRaid | kite | 0 | 100 | 11.0 | 7 | 0 | 0 |
| orcRaid | kite | 1 | 100 | 10.9 | 4 | 0 | 0 |
| orcRaid | kite | 2 | 100 | 8.4 | 4 | 0 | 0 |
| orcRaid | kite | 3 | 100 | 8.2 | 2 | 0 | 0 |
| orcRaid | skilled | 0 | 100 | 11.1 | 6 | 0 | 0 |
| orcRaid | skilled | 1 | 92 | 11.9 | 14 | 2 | 0 |
| orcRaid | skilled | 2 | 100 | 11.7 | 15 | 0 | 0 |
| orcRaid | skilled | 3 | 100 | 9.7 | 4 | 0 | 0 |
| darkHost | mash | 0 | 8 | 11.2 | 98 | 22 | 0 |
| darkHost | mash | 1 | 46 | 10.1 | 92 | 13 | 0 |
| darkHost | mash | 2 | 100 | 7.3 | 53 | 0 | 0 |
| darkHost | mash | 3 | 100 | 6.9 | 25 | 0 | 0 |
| darkHost | kite | 0 | 75 | 15.0 | 75 | 6 | 0 |
| darkHost | kite | 1 | 92 | 13.7 | 65 | 2 | 0 |
| darkHost | kite | 2 | 100 | 11.0 | 32 | 0 | 0 |
| darkHost | kite | 3 | 100 | 9.3 | 12 | 0 | 0 |
| darkHost | skilled | 0 | 92 | 18.5 | 32 | 2 | 0 |
| darkHost | skilled | 1 | 96 | 17.8 | 24 | 1 | 0 |
| darkHost | skilled | 2 | 92 | 15.0 | 21 | 2 | 0 |
| darkHost | skilled | 3 | 100 | 10.9 | 9 | 0 | 0 |
| cavePack | mash | 0 | 100 | 5.6 | 20 | 0 | 0 |
| cavePack | mash | 1 | 100 | 5.0 | 14 | 0 | 0 |
| cavePack | mash | 2 | 100 | 3.5 | 5 | 0 | 0 |
| cavePack | mash | 3 | 100 | 3.7 | 3 | 0 | 0 |
| cavePack | kite | 0 | 100 | 6.3 | 5 | 0 | 0 |
| cavePack | kite | 1 | 100 | 6.6 | 5 | 0 | 0 |
| cavePack | kite | 2 | 100 | 4.9 | 2 | 0 | 0 |
| cavePack | kite | 3 | 100 | 4.7 | 1 | 0 | 0 |
| cavePack | skilled | 0 | 100 | 8.0 | 2 | 0 | 0 |
| cavePack | skilled | 1 | 100 | 6.7 | 1 | 0 | 0 |
| cavePack | skilled | 2 | 100 | 5.5 | 0 | 0 | 0 |
| cavePack | skilled | 3 | 100 | 4.6 | 0 | 0 | 0 |


## What the numbers say (honest reading)

Mash = attack whenever possible; skilled = reads telegraphs. Cell = win % / mean HP lost %.

* **Skill now separates outcomes in group fights.** `skilled` raid wave: tier 1 62% -> 13% HP lost (was 71% win), tier 2 40% -> 8%; orc raid tier 1 39% -> 14%;
  dark host tier 0 51% -> 32%; ogre tier 1 51% -> 0%. At BASELINE a skilled player could not beat a heavy blow at all (no i-frames, no parry of heavies, no
  telegraph shape), so the gap between mash and skilled was small and noisy; now it is 5-10 times in HP lost at tiers 0-2.
* **Mash did NOT get meaningfully harder against ordinary groups.** raid / camp / 3 bandits / orc raid / cave pack: within 1-4 points of baseline at every tier
  (raid tier 0 win 100% -> 92% is the only visible change). A mashing hero kills each 25-70 HP enemy in 1-2 s, before most of them reach their second
  attack, so the new heavy attacks (which start from the second attack) are rarely seen. The enemy side of the damage race is unchanged; fixing that is
  player-side / numbers work for Phase B (stamina and miss recovery, weapon identity, healing costs, final tuning).
* **Where mash does lose: dark host** (shaman buff +25% damage and two summoned goblins, troll, spiders, skeletons): tier 0 win 46% -> 8% (93 -> 98% HP lost), tier 1 88% -> 46%.
  Mash still beats the dark host at tier 2-3 because gear scales faster than enemy damage (tier 3 = +70% damage, x0.55 damage taken, 160+ HP).
* **Ogre (single brute):** mash tier 2 45% -> 60% HP lost; skilled 0% at every tier (slam is a 22-tick visible circle, dodged by i-frames or by walking out).
* **Kite is still the strongest cheap policy** (orc raid 7% HP lost at tier 0). Stepping back after each swing exploits the sword's 44 px reach against a 26 px
  melee range. Roles that punish a kiter (archers, flankers, bolts) help, but the numbers show the exploit stays. A candidate for Phase B (enemy gap-closers, stamina on swings, reach rules).
* **Flanker / archer singles are still trivial** for every policy (< 6% HP lost): their danger is in combination with other roles (see dark host and raid rows), not alone.
* **Tier 3 trivialises everything for mash** (raid 9%, camp 4%): gear scaling is a Phase B tuning item, not changed here.
* **Kite against brutes got worse, on purpose:** the ogre's slam disc (58 px radius, 34 px ahead) and 1.35-1.6x reach heavies cover the kiter's spacing: kite vs ogre 100% win / 0% HP lost
  at every tier at BASELINE -> tier 0 0% win, tier 1 85% HP lost, tier 2 30%; kite vs troll 0% -> 11% HP lost at tier 0. Only a sidestep or leaving the shape works, which is the point.
* Tier 0 `ogre` is unwinnable for mash (both tables) and now also for kite.

Not simulated: mine / cave / ruin interior movement (their enemies run the same `stepDuel` with the same tables, covered by the in-process regression), mounted combat, bows / axes / spears / staff as the player weapon, multiple players.


# AFTER-B (Phase B: stamina, miss recovery, weapon identity, kite counter, death cost, tuning)

Simulator commit of this document; n = 24 per cell for the sword tables, n = 12 for the other weapons. New encounters in this table: `raidX`, `orcRaidX`, `darkHostX`
(the raid / orc raid / dark host scaled by tier: x1, x1, x1.5, x2 enemies, because raids grow with the game day, so a stronger hero does not keep meeting the tier-0 fight) and `ruinPack`
(3 skeleton + armoured orc + troll, the heavy end of the new ruin interior roster, fought in the open arena as the closest the simulator gets to the interior).
The simulator's `skilled` policy now plays stamina (keeps a sidestep in reserve, gives ground when winded) and reads the rush telegraph.

## AFTER-B, sword + shield (all encounters)

Each cell: fights won % / mean player HP lost % (a death counts as 100%). n=24 fights per cell.



| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| goblin | mash | 100% / 0% | 100% / 2% | 100% / 1% | 100% / 1% |
| goblin | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblin | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | mash | 100% / 4% | 100% / 3% | 100% / 2% | 100% / 1% |
| wolf | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| wolf | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinCrossbow | mash | 100% / 8% | 100% / 6% | 100% / 4% | 100% / 3% |
| goblinCrossbow | kite | 100% / 6% | 100% / 4% | 100% / 3% | 100% / 2% |
| goblinCrossbow | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | mash | 100% / 14% | 100% / 10% | 100% / 7% | 100% / 5% |
| orc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| orc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| skeleton | mash | 100% / 11% | 100% / 8% | 100% / 6% | 100% / 4% |
| skeleton | kite | 100% / 24% | 100% / 17% | 100% / 3% | 100% / 2% |
| skeleton | skilled | 100% / 3% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 42% | 100% / 20% | 100% / 10% | 100% / 7% |
| armoredOrc | kite | 100% / 7% | 100% / 2% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 9% | 100% / 7% | 100% / 4% | 100% / 4% |
| darkShaman | mash | 100% / 16% | 100% / 12% | 100% / 9% | 100% / 6% |
| darkShaman | kite | 100% / 16% | 100% / 12% | 100% / 5% | 100% / 3% |
| darkShaman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | mash | 100% / 5% | 100% / 4% | 100% / 3% | 100% / 2% |
| giantSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| giantSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| troll | mash | 100% / 60% | 100% / 46% | 100% / 24% | 100% / 8% |
| troll | kite | 100% / 31% | 100% / 22% | 100% / 17% | 100% / 0% |
| troll | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ogre | mash | 0% / 100% | 0% / 100% | 100% / 81% | 100% / 41% |
| ogre | kite | 0% / 100% | 0% / 100% | 100% / 41% | 100% / 27% |
| ogre | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | mash | 100% / 9% | 100% / 7% | 100% / 5% | 100% / 1% |
| banditClubman | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditClubman | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditArcher | mash | 100% / 11% | 100% / 8% | 100% / 6% | 100% / 4% |
| banditArcher | kite | 100% / 11% | 100% / 8% | 100% / 4% | 100% / 3% |
| banditArcher | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | mash | 100% / 26% | 100% / 17% | 100% / 10% | 100% / 7% |
| banditElite | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditElite | skilled | 100% / 6% | 100% / 4% | 100% / 3% | 100% / 2% |
| goblinRider | mash | 100% / 7% | 100% / 2% | 100% / 4% | 100% / 1% |
| goblinRider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| goblinRider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | mash | 100% / 5% | 100% / 4% | 100% / 2% | 100% / 1% |
| caveSpider | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveSpider | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | mash | 100% / 2% | 100% / 2% | 100% / 1% | 100% / 1% |
| caveBat | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| caveBat | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| 3bandits | mash | 100% / 35% | 100% / 26% | 100% / 18% | 100% / 4% |
| 3bandits | kite | 100% / 20% | 100% / 16% | 100% / 7% | 100% / 5% |
| 3bandits | skilled | 100% / 6% | 92% / 15% | 100% / 2% | 100% / 1% |
| camp | mash | 83% / 85% | 100% / 66% | 100% / 40% | 100% / 9% |
| camp | kite | 100% / 44% | 100% / 41% | 100% / 17% | 100% / 9% |
| camp | skilled | 58% / 61% | 42% / 60% | 71% / 45% | 92% / 10% |
| raid | mash | 8% / 98% | 42% / 92% | 100% / 51% | 100% / 20% |
| raid | kite | 88% / 69% | 100% / 42% | 100% / 20% | 100% / 12% |
| raid | skilled | 29% / 81% | 13% / 89% | 63% / 43% | 75% / 28% |
| orcRaid | mash | 38% / 91% | 88% / 76% | 100% / 38% | 100% / 23% |
| orcRaid | kite | 96% / 40% | 100% / 25% | 100% / 16% | 100% / 11% |
| orcRaid | skilled | 75% / 47% | 83% / 34% | 71% / 42% | 75% / 33% |
| darkHost | mash | 0% / 100% | 0% / 100% | 71% / 82% | 100% / 44% |
| darkHost | kite | 4% / 99% | 25% / 93% | 88% / 67% | 100% / 39% |
| darkHost | skilled | 0% / 99% | 0% / 100% | 25% / 90% | 54% / 60% |
| cavePack | mash | 100% / 21% | 100% / 17% | 100% / 8% | 100% / 5% |
| cavePack | kite | 100% / 23% | 100% / 15% | 100% / 4% | 100% / 3% |
| cavePack | skilled | 96% / 28% | 100% / 3% | 100% / 1% | 100% / 1% |
| ruinPack | mash | 0% / 100% | 0% / 100% | 96% / 67% | 100% / 38% |
| ruinPack | kite | 33% / 90% | 75% / 80% | 100% / 42% | 100% / 21% |
| ruinPack | skilled | 0% / 97% | 17% / 87% | 63% / 56% | 96% / 19% |
| raidX | mash | 8% / 100% | 38% / 92% | 83% / 86% | 100% / 57% |
| raidX | kite | 96% / 57% | 100% / 41% | 100% / 27% | 100% / 34% |
| raidX | skilled | 46% / 71% | 25% / 84% | 13% / 94% | 13% / 91% |
| orcRaidX | mash | 25% / 95% | 54% / 85% | 100% / 64% | 96% / 71% |
| orcRaidX | kite | 100% / 33% | 100% / 26% | 100% / 27% | 100% / 25% |
| orcRaidX | skilled | 63% / 48% | 67% / 51% | 17% / 88% | 0% / 100% |
| darkHostX | mash | 0% / 100% | 0% / 100% | 0% / 100% | 8% / 99% |
| darkHostX | kite | 8% / 99% | 17% / 96% | 38% / 87% | 50% / 88% |
| darkHostX | skilled | 0% / 100% | 4% / 96% | 0% / 100% | 0% / 100% |

Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):

| weapon | encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |
|---|---|---|---|---|---|---|---|---|
| sword | goblin | mash | 0 | 100 | 1.0 | 0 | 0 | 0 |
| sword | goblin | mash | 1 | 100 | 1.4 | 2 | 0 | 0 |
| sword | goblin | mash | 2 | 100 | 1.2 | 1 | 0 | 0 |
| sword | goblin | mash | 3 | 100 | 1.4 | 1 | 0 | 0 |
| sword | goblin | kite | 0 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | kite | 1 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| sword | goblin | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | skilled | 0 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | skilled | 1 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | skilled | 2 | 100 | 0.9 | 0 | 0 | 0 |
| sword | goblin | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| sword | wolf | mash | 0 | 100 | 1.9 | 4 | 0 | 0 |
| sword | wolf | mash | 1 | 100 | 1.9 | 3 | 0 | 0 |
| sword | wolf | mash | 2 | 100 | 1.3 | 2 | 0 | 0 |
| sword | wolf | mash | 3 | 100 | 1.4 | 1 | 0 | 0 |
| sword | wolf | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| sword | wolf | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| sword | wolf | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| sword | wolf | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| sword | wolf | skilled | 0 | 100 | 1.7 | 0 | 0 | 0 |
| sword | wolf | skilled | 1 | 100 | 1.7 | 0 | 0 | 0 |
| sword | wolf | skilled | 2 | 100 | 1.1 | 0 | 0 | 0 |
| sword | wolf | skilled | 3 | 100 | 1.0 | 0 | 0 | 0 |
| sword | goblinCrossbow | mash | 0 | 100 | 1.8 | 8 | 0 | 0 |
| sword | goblinCrossbow | mash | 1 | 100 | 1.8 | 6 | 0 | 0 |
| sword | goblinCrossbow | mash | 2 | 100 | 1.8 | 4 | 0 | 0 |
| sword | goblinCrossbow | mash | 3 | 100 | 1.8 | 3 | 0 | 0 |
| sword | goblinCrossbow | kite | 0 | 100 | 1.2 | 6 | 0 | 0 |
| sword | goblinCrossbow | kite | 1 | 100 | 1.3 | 4 | 0 | 0 |
| sword | goblinCrossbow | kite | 2 | 100 | 1.2 | 3 | 0 | 0 |
| sword | goblinCrossbow | kite | 3 | 100 | 1.2 | 2 | 0 | 0 |
| sword | goblinCrossbow | skilled | 0 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinCrossbow | skilled | 1 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinCrossbow | skilled | 2 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinCrossbow | skilled | 3 | 100 | 1.8 | 0 | 0 | 0 |
| sword | orc | mash | 0 | 100 | 2.3 | 14 | 0 | 0 |
| sword | orc | mash | 1 | 100 | 2.3 | 10 | 0 | 0 |
| sword | orc | mash | 2 | 100 | 1.8 | 7 | 0 | 0 |
| sword | orc | mash | 3 | 100 | 1.8 | 5 | 0 | 0 |
| sword | orc | kite | 0 | 100 | 2.2 | 0 | 0 | 0 |
| sword | orc | kite | 1 | 100 | 2.2 | 0 | 0 | 0 |
| sword | orc | kite | 2 | 100 | 1.6 | 0 | 0 | 0 |
| sword | orc | kite | 3 | 100 | 1.6 | 0 | 0 | 0 |
| sword | orc | skilled | 0 | 100 | 2.2 | 0 | 0 | 0 |
| sword | orc | skilled | 1 | 100 | 2.1 | 0 | 0 | 0 |
| sword | orc | skilled | 2 | 100 | 1.6 | 0 | 0 | 0 |
| sword | orc | skilled | 3 | 100 | 1.6 | 0 | 0 | 0 |
| sword | skeleton | mash | 0 | 100 | 2.9 | 11 | 0 | 0 |
| sword | skeleton | mash | 1 | 100 | 3.0 | 8 | 0 | 0 |
| sword | skeleton | mash | 2 | 100 | 2.1 | 6 | 0 | 0 |
| sword | skeleton | mash | 3 | 100 | 2.1 | 4 | 0 | 0 |
| sword | skeleton | kite | 0 | 100 | 3.2 | 24 | 0 | 0 |
| sword | skeleton | kite | 1 | 100 | 3.2 | 17 | 0 | 0 |
| sword | skeleton | kite | 2 | 100 | 2.4 | 3 | 0 | 0 |
| sword | skeleton | kite | 3 | 100 | 2.4 | 2 | 0 | 0 |
| sword | skeleton | skilled | 0 | 100 | 6.1 | 3 | 0 | 0 |
| sword | skeleton | skilled | 1 | 100 | 4.4 | 0 | 0 | 0 |
| sword | skeleton | skilled | 2 | 100 | 4.4 | 0 | 0 | 0 |
| sword | skeleton | skilled | 3 | 100 | 3.1 | 0 | 0 | 0 |
| sword | armoredOrc | mash | 0 | 100 | 3.7 | 42 | 0 | 0 |
| sword | armoredOrc | mash | 1 | 100 | 3.4 | 20 | 0 | 0 |
| sword | armoredOrc | mash | 2 | 100 | 2.8 | 10 | 0 | 0 |
| sword | armoredOrc | mash | 3 | 100 | 2.3 | 7 | 0 | 0 |
| sword | armoredOrc | kite | 0 | 100 | 4.2 | 7 | 0 | 0 |
| sword | armoredOrc | kite | 1 | 100 | 3.7 | 2 | 0 | 0 |
| sword | armoredOrc | kite | 2 | 100 | 3.0 | 0 | 0 | 0 |
| sword | armoredOrc | kite | 3 | 100 | 2.4 | 0 | 0 | 0 |
| sword | armoredOrc | skilled | 0 | 100 | 4.3 | 9 | 0 | 0 |
| sword | armoredOrc | skilled | 1 | 100 | 4.2 | 7 | 0 | 0 |
| sword | armoredOrc | skilled | 2 | 100 | 2.9 | 4 | 0 | 0 |
| sword | armoredOrc | skilled | 3 | 100 | 2.3 | 4 | 0 | 0 |
| sword | darkShaman | mash | 0 | 100 | 2.3 | 16 | 0 | 0 |
| sword | darkShaman | mash | 1 | 100 | 2.3 | 12 | 0 | 0 |
| sword | darkShaman | mash | 2 | 100 | 1.8 | 9 | 0 | 0 |
| sword | darkShaman | mash | 3 | 100 | 1.8 | 6 | 0 | 0 |
| sword | darkShaman | kite | 0 | 100 | 2.4 | 16 | 0 | 0 |
| sword | darkShaman | kite | 1 | 100 | 2.4 | 12 | 0 | 0 |
| sword | darkShaman | kite | 2 | 100 | 1.3 | 5 | 0 | 0 |
| sword | darkShaman | kite | 3 | 100 | 1.3 | 3 | 0 | 0 |
| sword | darkShaman | skilled | 0 | 100 | 2.5 | 0 | 0 | 0 |
| sword | darkShaman | skilled | 1 | 100 | 2.5 | 0 | 0 | 0 |
| sword | darkShaman | skilled | 2 | 100 | 2.0 | 0 | 0 | 0 |
| sword | darkShaman | skilled | 3 | 100 | 1.9 | 0 | 0 | 0 |
| sword | giantSpider | mash | 0 | 100 | 1.9 | 5 | 0 | 0 |
| sword | giantSpider | mash | 1 | 100 | 1.9 | 4 | 0 | 0 |
| sword | giantSpider | mash | 2 | 100 | 2.0 | 3 | 0 | 0 |
| sword | giantSpider | mash | 3 | 100 | 1.9 | 2 | 0 | 0 |
| sword | giantSpider | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| sword | giantSpider | kite | 1 | 100 | 1.8 | 0 | 0 | 0 |
| sword | giantSpider | kite | 2 | 100 | 1.8 | 0 | 0 | 0 |
| sword | giantSpider | kite | 3 | 100 | 1.8 | 0 | 0 | 0 |
| sword | giantSpider | skilled | 0 | 100 | 1.7 | 0 | 0 | 0 |
| sword | giantSpider | skilled | 1 | 100 | 1.7 | 0 | 0 | 0 |
| sword | giantSpider | skilled | 2 | 100 | 1.7 | 0 | 0 | 0 |
| sword | giantSpider | skilled | 3 | 100 | 1.7 | 0 | 0 | 0 |
| sword | troll | mash | 0 | 100 | 4.3 | 60 | 0 | 0 |
| sword | troll | mash | 1 | 100 | 3.8 | 46 | 0 | 0 |
| sword | troll | mash | 2 | 100 | 3.5 | 24 | 0 | 0 |
| sword | troll | mash | 3 | 100 | 2.7 | 8 | 0 | 0 |
| sword | troll | kite | 0 | 100 | 5.2 | 31 | 0 | 0 |
| sword | troll | kite | 1 | 100 | 4.5 | 22 | 0 | 0 |
| sword | troll | kite | 2 | 100 | 3.8 | 17 | 0 | 0 |
| sword | troll | kite | 3 | 100 | 3.0 | 0 | 0 | 0 |
| sword | troll | skilled | 0 | 100 | 5.6 | 0 | 0 | 0 |
| sword | troll | skilled | 1 | 100 | 5.1 | 0 | 0 | 0 |
| sword | troll | skilled | 2 | 100 | 4.4 | 0 | 0 | 0 |
| sword | troll | skilled | 3 | 100 | 3.8 | 0 | 0 | 0 |
| sword | ogre | mash | 0 | 0 | - | 100 | 24 | 0 |
| sword | ogre | mash | 1 | 0 | - | 100 | 24 | 0 |
| sword | ogre | mash | 2 | 100 | 5.3 | 81 | 0 | 0 |
| sword | ogre | mash | 3 | 100 | 4.2 | 41 | 0 | 0 |
| sword | ogre | kite | 0 | 0 | - | 100 | 24 | 0 |
| sword | ogre | kite | 1 | 0 | - | 100 | 24 | 0 |
| sword | ogre | kite | 2 | 100 | 6.7 | 41 | 0 | 0 |
| sword | ogre | kite | 3 | 100 | 5.4 | 27 | 0 | 0 |
| sword | ogre | skilled | 0 | 100 | 19.9 | 0 | 0 | 0 |
| sword | ogre | skilled | 1 | 100 | 19.3 | 0 | 0 | 0 |
| sword | ogre | skilled | 2 | 100 | 10.1 | 0 | 0 | 0 |
| sword | ogre | skilled | 3 | 100 | 5.8 | 0 | 0 | 0 |
| sword | banditClubman | mash | 0 | 100 | 1.8 | 9 | 0 | 0 |
| sword | banditClubman | mash | 1 | 100 | 1.7 | 7 | 0 | 0 |
| sword | banditClubman | mash | 2 | 100 | 1.9 | 5 | 0 | 0 |
| sword | banditClubman | mash | 3 | 100 | 1.3 | 1 | 0 | 0 |
| sword | banditClubman | kite | 0 | 100 | 1.6 | 0 | 0 | 0 |
| sword | banditClubman | kite | 1 | 100 | 1.7 | 0 | 0 | 0 |
| sword | banditClubman | kite | 2 | 100 | 1.6 | 0 | 0 | 0 |
| sword | banditClubman | kite | 3 | 100 | 0.9 | 0 | 0 | 0 |
| sword | banditClubman | skilled | 0 | 100 | 1.6 | 0 | 0 | 0 |
| sword | banditClubman | skilled | 1 | 100 | 1.6 | 0 | 0 | 0 |
| sword | banditClubman | skilled | 2 | 100 | 1.6 | 0 | 0 | 0 |
| sword | banditClubman | skilled | 3 | 100 | 0.9 | 0 | 0 | 0 |
| sword | banditArcher | mash | 0 | 100 | 2.3 | 11 | 0 | 0 |
| sword | banditArcher | mash | 1 | 100 | 2.3 | 8 | 0 | 0 |
| sword | banditArcher | mash | 2 | 100 | 1.8 | 6 | 0 | 0 |
| sword | banditArcher | mash | 3 | 100 | 1.8 | 4 | 0 | 0 |
| sword | banditArcher | kite | 0 | 100 | 2.3 | 11 | 0 | 0 |
| sword | banditArcher | kite | 1 | 100 | 2.3 | 8 | 0 | 0 |
| sword | banditArcher | kite | 2 | 100 | 1.2 | 4 | 0 | 0 |
| sword | banditArcher | kite | 3 | 100 | 1.3 | 3 | 0 | 0 |
| sword | banditArcher | skilled | 0 | 100 | 2.3 | 0 | 0 | 0 |
| sword | banditArcher | skilled | 1 | 100 | 2.3 | 0 | 0 | 0 |
| sword | banditArcher | skilled | 2 | 100 | 1.8 | 0 | 0 | 0 |
| sword | banditArcher | skilled | 3 | 100 | 1.8 | 0 | 0 | 0 |
| sword | banditElite | mash | 0 | 100 | 3.0 | 26 | 0 | 0 |
| sword | banditElite | mash | 1 | 100 | 3.1 | 17 | 0 | 0 |
| sword | banditElite | mash | 2 | 100 | 2.5 | 10 | 0 | 0 |
| sword | banditElite | mash | 3 | 100 | 2.4 | 7 | 0 | 0 |
| sword | banditElite | kite | 0 | 100 | 3.8 | 0 | 0 | 0 |
| sword | banditElite | kite | 1 | 100 | 3.8 | 0 | 0 | 0 |
| sword | banditElite | kite | 2 | 100 | 3.0 | 0 | 0 | 0 |
| sword | banditElite | kite | 3 | 100 | 2.3 | 0 | 0 | 0 |
| sword | banditElite | skilled | 0 | 100 | 4.3 | 6 | 0 | 0 |
| sword | banditElite | skilled | 1 | 100 | 3.9 | 4 | 0 | 0 |
| sword | banditElite | skilled | 2 | 100 | 3.3 | 3 | 0 | 0 |
| sword | banditElite | skilled | 3 | 100 | 2.3 | 2 | 0 | 0 |
| sword | goblinRider | mash | 0 | 100 | 2.1 | 7 | 0 | 0 |
| sword | goblinRider | mash | 1 | 100 | 1.8 | 2 | 0 | 0 |
| sword | goblinRider | mash | 2 | 100 | 2.1 | 4 | 0 | 0 |
| sword | goblinRider | mash | 3 | 100 | 1.3 | 1 | 0 | 0 |
| sword | goblinRider | kite | 0 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinRider | kite | 1 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinRider | kite | 2 | 100 | 1.8 | 0 | 0 | 0 |
| sword | goblinRider | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| sword | goblinRider | skilled | 0 | 100 | 1.7 | 0 | 0 | 0 |
| sword | goblinRider | skilled | 1 | 100 | 1.7 | 0 | 0 | 0 |
| sword | goblinRider | skilled | 2 | 100 | 1.7 | 0 | 0 | 0 |
| sword | goblinRider | skilled | 3 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveSpider | mash | 0 | 100 | 2.3 | 5 | 0 | 0 |
| sword | caveSpider | mash | 1 | 100 | 2.3 | 4 | 0 | 0 |
| sword | caveSpider | mash | 2 | 100 | 1.8 | 2 | 0 | 0 |
| sword | caveSpider | mash | 3 | 100 | 1.8 | 1 | 0 | 0 |
| sword | caveSpider | kite | 0 | 100 | 1.9 | 0 | 0 | 0 |
| sword | caveSpider | kite | 1 | 100 | 1.9 | 0 | 0 | 0 |
| sword | caveSpider | kite | 2 | 100 | 1.2 | 0 | 0 | 0 |
| sword | caveSpider | kite | 3 | 100 | 1.2 | 0 | 0 | 0 |
| sword | caveSpider | skilled | 0 | 100 | 1.8 | 0 | 0 | 0 |
| sword | caveSpider | skilled | 1 | 100 | 1.8 | 0 | 0 | 0 |
| sword | caveSpider | skilled | 2 | 100 | 1.2 | 0 | 0 | 0 |
| sword | caveSpider | skilled | 3 | 100 | 1.2 | 0 | 0 | 0 |
| sword | caveBat | mash | 0 | 100 | 1.8 | 2 | 0 | 0 |
| sword | caveBat | mash | 1 | 100 | 1.8 | 2 | 0 | 0 |
| sword | caveBat | mash | 2 | 100 | 1.8 | 1 | 0 | 0 |
| sword | caveBat | mash | 3 | 100 | 1.8 | 1 | 0 | 0 |
| sword | caveBat | kite | 0 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | kite | 1 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | kite | 2 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | kite | 3 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | skilled | 0 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | skilled | 1 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | skilled | 2 | 100 | 1.1 | 0 | 0 | 0 |
| sword | caveBat | skilled | 3 | 100 | 1.1 | 0 | 0 | 0 |
| sword | 3bandits | mash | 0 | 100 | 3.7 | 35 | 0 | 0 |
| sword | 3bandits | mash | 1 | 100 | 3.6 | 26 | 0 | 0 |
| sword | 3bandits | mash | 2 | 100 | 3.2 | 18 | 0 | 0 |
| sword | 3bandits | mash | 3 | 100 | 2.7 | 4 | 0 | 0 |
| sword | 3bandits | kite | 0 | 100 | 4.7 | 20 | 0 | 0 |
| sword | 3bandits | kite | 1 | 100 | 4.8 | 16 | 0 | 0 |
| sword | 3bandits | kite | 2 | 100 | 3.5 | 7 | 0 | 0 |
| sword | 3bandits | kite | 3 | 100 | 3.1 | 5 | 0 | 0 |
| sword | 3bandits | skilled | 0 | 100 | 6.3 | 6 | 0 | 0 |
| sword | 3bandits | skilled | 1 | 92 | 8.0 | 15 | 2 | 0 |
| sword | 3bandits | skilled | 2 | 100 | 4.9 | 2 | 0 | 0 |
| sword | 3bandits | skilled | 3 | 100 | 3.4 | 1 | 0 | 0 |
| sword | camp | mash | 0 | 83 | 6.3 | 85 | 4 | 0 |
| sword | camp | mash | 1 | 100 | 6.2 | 66 | 0 | 0 |
| sword | camp | mash | 2 | 100 | 4.9 | 40 | 0 | 0 |
| sword | camp | mash | 3 | 100 | 4.3 | 9 | 0 | 0 |
| sword | camp | kite | 0 | 100 | 7.3 | 44 | 0 | 0 |
| sword | camp | kite | 1 | 100 | 7.3 | 41 | 0 | 0 |
| sword | camp | kite | 2 | 100 | 5.6 | 17 | 0 | 0 |
| sword | camp | kite | 3 | 100 | 5.0 | 9 | 0 | 0 |
| sword | camp | skilled | 0 | 58 | 27.2 | 61 | 10 | 0 |
| sword | camp | skilled | 1 | 42 | 11.4 | 60 | 12 | 2 |
| sword | camp | skilled | 2 | 71 | 15.0 | 45 | 7 | 0 |
| sword | camp | skilled | 3 | 92 | 6.8 | 10 | 2 | 0 |
| sword | raid | mash | 0 | 8 | 6.7 | 98 | 22 | 0 |
| sword | raid | mash | 1 | 42 | 7.1 | 92 | 14 | 0 |
| sword | raid | mash | 2 | 100 | 5.7 | 51 | 0 | 0 |
| sword | raid | mash | 3 | 100 | 5.2 | 20 | 0 | 0 |
| sword | raid | kite | 0 | 88 | 9.8 | 69 | 3 | 0 |
| sword | raid | kite | 1 | 100 | 9.0 | 42 | 0 | 0 |
| sword | raid | kite | 2 | 100 | 6.7 | 20 | 0 | 0 |
| sword | raid | kite | 3 | 100 | 5.8 | 12 | 0 | 0 |
| sword | raid | skilled | 0 | 29 | 24.8 | 81 | 17 | 0 |
| sword | raid | skilled | 1 | 13 | 17.9 | 89 | 20 | 1 |
| sword | raid | skilled | 2 | 63 | 17.1 | 43 | 8 | 1 |
| sword | raid | skilled | 3 | 75 | 12.8 | 28 | 6 | 0 |
| sword | orcRaid | mash | 0 | 38 | 6.7 | 91 | 15 | 0 |
| sword | orcRaid | mash | 1 | 88 | 7.4 | 76 | 3 | 0 |
| sword | orcRaid | mash | 2 | 100 | 6.0 | 38 | 0 | 0 |
| sword | orcRaid | mash | 3 | 100 | 5.5 | 23 | 0 | 0 |
| sword | orcRaid | kite | 0 | 96 | 9.4 | 40 | 1 | 0 |
| sword | orcRaid | kite | 1 | 100 | 9.1 | 25 | 0 | 0 |
| sword | orcRaid | kite | 2 | 100 | 7.2 | 16 | 0 | 0 |
| sword | orcRaid | kite | 3 | 100 | 6.7 | 11 | 0 | 0 |
| sword | orcRaid | skilled | 0 | 75 | 30.3 | 47 | 4 | 2 |
| sword | orcRaid | skilled | 1 | 83 | 24.0 | 34 | 4 | 0 |
| sword | orcRaid | skilled | 2 | 71 | 17.0 | 42 | 7 | 0 |
| sword | orcRaid | skilled | 3 | 75 | 15.5 | 33 | 6 | 0 |
| sword | darkHost | mash | 0 | 0 | - | 100 | 24 | 0 |
| sword | darkHost | mash | 1 | 0 | - | 100 | 24 | 0 |
| sword | darkHost | mash | 2 | 71 | 7.6 | 82 | 7 | 0 |
| sword | darkHost | mash | 3 | 100 | 7.5 | 44 | 0 | 0 |
| sword | darkHost | kite | 0 | 4 | 16.8 | 99 | 23 | 0 |
| sword | darkHost | kite | 1 | 25 | 13.7 | 93 | 18 | 0 |
| sword | darkHost | kite | 2 | 88 | 11.3 | 67 | 3 | 0 |
| sword | darkHost | kite | 3 | 100 | 9.5 | 39 | 0 | 0 |
| sword | darkHost | skilled | 0 | 0 | - | 99 | 22 | 2 |
| sword | darkHost | skilled | 1 | 0 | - | 100 | 24 | 0 |
| sword | darkHost | skilled | 2 | 25 | 32.4 | 90 | 17 | 1 |
| sword | darkHost | skilled | 3 | 54 | 28.9 | 60 | 9 | 2 |
| sword | cavePack | mash | 0 | 100 | 5.6 | 21 | 0 | 0 |
| sword | cavePack | mash | 1 | 100 | 5.3 | 17 | 0 | 0 |
| sword | cavePack | mash | 2 | 100 | 3.9 | 8 | 0 | 0 |
| sword | cavePack | mash | 3 | 100 | 4.1 | 5 | 0 | 0 |
| sword | cavePack | kite | 0 | 100 | 6.8 | 23 | 0 | 0 |
| sword | cavePack | kite | 1 | 100 | 6.6 | 15 | 0 | 0 |
| sword | cavePack | kite | 2 | 100 | 5.1 | 4 | 0 | 0 |
| sword | cavePack | kite | 3 | 100 | 5.1 | 3 | 0 | 0 |
| sword | cavePack | skilled | 0 | 96 | 11.9 | 28 | 1 | 0 |
| sword | cavePack | skilled | 1 | 100 | 7.2 | 3 | 0 | 0 |
| sword | cavePack | skilled | 2 | 100 | 6.2 | 1 | 0 | 0 |
| sword | cavePack | skilled | 3 | 100 | 5.4 | 1 | 0 | 0 |
| sword | ruinPack | mash | 0 | 0 | - | 100 | 24 | 0 |
| sword | ruinPack | mash | 1 | 0 | - | 100 | 24 | 0 |
| sword | ruinPack | mash | 2 | 96 | 7.5 | 67 | 1 | 0 |
| sword | ruinPack | mash | 3 | 100 | 6.8 | 38 | 0 | 0 |
| sword | ruinPack | kite | 0 | 33 | 20.0 | 90 | 16 | 0 |
| sword | ruinPack | kite | 1 | 75 | 17.3 | 80 | 6 | 0 |
| sword | ruinPack | kite | 2 | 100 | 12.1 | 42 | 0 | 0 |
| sword | ruinPack | kite | 3 | 100 | 10.3 | 21 | 0 | 0 |
| sword | ruinPack | skilled | 0 | 0 | - | 97 | 22 | 2 |
| sword | ruinPack | skilled | 1 | 17 | 39.8 | 87 | 17 | 3 |
| sword | ruinPack | skilled | 2 | 63 | 25.8 | 56 | 9 | 0 |
| sword | ruinPack | skilled | 3 | 96 | 20.3 | 19 | 1 | 0 |
| sword | raidX | mash | 0 | 8 | 6.9 | 100 | 22 | 0 |
| sword | raidX | mash | 1 | 38 | 6.8 | 92 | 15 | 0 |
| sword | raidX | mash | 2 | 83 | 6.2 | 86 | 4 | 0 |
| sword | raidX | mash | 3 | 100 | 7.8 | 57 | 0 | 0 |
| sword | raidX | kite | 0 | 96 | 9.2 | 57 | 1 | 0 |
| sword | raidX | kite | 1 | 100 | 9.4 | 41 | 0 | 0 |
| sword | raidX | kite | 2 | 100 | 7.9 | 27 | 0 | 0 |
| sword | raidX | kite | 3 | 100 | 10.5 | 34 | 0 | 0 |
| sword | raidX | skilled | 0 | 46 | 27.7 | 71 | 13 | 0 |
| sword | raidX | skilled | 1 | 25 | 22.8 | 84 | 18 | 0 |
| sword | raidX | skilled | 2 | 13 | 32.5 | 94 | 21 | 0 |
| sword | raidX | skilled | 3 | 13 | 34.8 | 91 | 21 | 0 |
| sword | orcRaidX | mash | 0 | 25 | 7.4 | 95 | 18 | 0 |
| sword | orcRaidX | mash | 1 | 54 | 7.9 | 85 | 11 | 0 |
| sword | orcRaidX | mash | 2 | 100 | 7.8 | 64 | 0 | 0 |
| sword | orcRaidX | mash | 3 | 96 | 9.9 | 71 | 1 | 0 |
| sword | orcRaidX | kite | 0 | 100 | 9.0 | 33 | 0 | 0 |
| sword | orcRaidX | kite | 1 | 100 | 8.5 | 26 | 0 | 0 |
| sword | orcRaidX | kite | 2 | 100 | 8.3 | 27 | 0 | 0 |
| sword | orcRaidX | kite | 3 | 100 | 12.4 | 25 | 0 | 0 |
| sword | orcRaidX | skilled | 0 | 63 | 25.6 | 48 | 7 | 2 |
| sword | orcRaidX | skilled | 1 | 67 | 25.9 | 51 | 8 | 0 |
| sword | orcRaidX | skilled | 2 | 17 | 31.8 | 88 | 20 | 0 |
| sword | orcRaidX | skilled | 3 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | mash | 0 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | mash | 1 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | mash | 2 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | mash | 3 | 8 | 10.4 | 99 | 22 | 0 |
| sword | darkHostX | kite | 0 | 8 | 21.5 | 99 | 22 | 0 |
| sword | darkHostX | kite | 1 | 17 | 12.1 | 96 | 20 | 0 |
| sword | darkHostX | kite | 2 | 38 | 22.0 | 87 | 15 | 0 |
| sword | darkHostX | kite | 3 | 50 | 23.7 | 88 | 12 | 0 |
| sword | darkHostX | skilled | 0 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | skilled | 1 | 4 | 46.0 | 96 | 22 | 1 |
| sword | darkHostX | skilled | 2 | 0 | - | 100 | 24 | 0 |
| sword | darkHostX | skilled | 3 | 0 | - | 100 | 24 | 0 |


## AFTER-B, other weapons (selected encounters; shield not worn with the bow)

Each cell: fights won % / mean player HP lost % (a death counts as 100%). n=12 fights per cell.

### Weapon: axe

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| 3bandits | mash | 100% / 44% | 100% / 37% | 100% / 16% | 100% / 11% |
| 3bandits | kite | 100% / 17% | 100% / 12% | 100% / 10% | 100% / 6% |
| 3bandits | skilled | 92% / 19% | 100% / 11% | 100% / 3% | 100% / 1% |
| camp | mash | 0% / 100% | 0% / 100% | 100% / 35% | 100% / 19% |
| camp | kite | 92% / 57% | 100% / 52% | 100% / 19% | 100% / 12% |
| camp | skilled | 17% / 93% | 0% / 92% | 83% / 26% | 83% / 20% |
| raid | mash | 0% / 100% | 8% / 98% | 100% / 62% | 100% / 37% |
| raid | kite | 58% / 87% | 100% / 56% | 100% / 28% | 100% / 15% |
| raid | skilled | 17% / 94% | 8% / 89% | 83% / 16% | 83% / 22% |
| raidX | mash | 0% / 100% | 0% / 100% | 42% / 94% | 17% / 98% |
| raidX | kite | 75% / 80% | 92% / 70% | 100% / 38% | 100% / 46% |
| raidX | skilled | 25% / 87% | 8% / 93% | 25% / 87% | 0% / 100% |
| orcRaid | mash | 0% / 100% | 25% / 98% | 83% / 76% | 100% / 44% |
| orcRaid | kite | 100% / 39% | 100% / 23% | 100% / 21% | 100% / 11% |
| orcRaid | skilled | 75% / 38% | 58% / 56% | 50% / 52% | 67% / 41% |
| darkHost | mash | 0% / 100% | 0% / 100% | 25% / 96% | 100% / 55% |
| darkHost | kite | 0% / 100% | 8% / 97% | 75% / 72% | 100% / 52% |
| darkHost | skilled | 0% / 100% | 0% / 100% | 8% / 87% | 33% / 75% |
| cavePack | mash | 100% / 32% | 100% / 19% | 100% / 11% | 100% / 7% |
| cavePack | kite | 100% / 25% | 100% / 19% | 100% / 8% | 100% / 5% |
| cavePack | skilled | 100% / 22% | 100% / 8% | 100% / 3% | 100% / 2% |
| ogre | mash | 0% / 100% | 0% / 100% | 100% / 81% | 100% / 41% |
| ogre | kite | 0% / 100% | 0% / 100% | 100% / 41% | 100% / 27% |
| ogre | skilled | 0% / 100% | 67% / 67% | 100% / 22% | 100% / 0% |
| troll | mash | 100% / 73% | 100% / 46% | 100% / 33% | 100% / 8% |
| troll | kite | 100% / 39% | 100% / 30% | 100% / 21% | 100% / 0% |
| troll | skilled | 25% / 78% | 100% / 5% | 100% / 5% | 100% / 0% |
| banditArcher | mash | 100% / 15% | 100% / 9% | 100% / 5% | 100% / 4% |
| banditArcher | kite | 100% / 11% | 100% / 8% | 100% / 6% | 100% / 4% |
| banditArcher | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 33% | 100% / 36% | 100% / 10% | 100% / 7% |
| armoredOrc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ruinPack | mash | 0% / 100% | 0% / 100% | 42% / 95% | 100% / 49% |
| ruinPack | kite | 17% / 97% | 67% / 84% | 100% / 42% | 100% / 30% |
| ruinPack | skilled | 0% / 100% | 25% / 84% | 67% / 62% | 100% / 24% |

### Weapon: spear

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| 3bandits | mash | 100% / 69% | 100% / 51% | 100% / 29% | 100% / 16% |
| 3bandits | kite | 100% / 19% | 100% / 12% | 100% / 2% | 100% / 3% |
| 3bandits | skilled | 100% / 18% | 92% / 17% | 100% / 3% | 100% / 0% |
| camp | mash | 0% / 100% | 0% / 100% | 92% / 84% | 100% / 58% |
| camp | kite | 92% / 55% | 100% / 46% | 100% / 18% | 100% / 10% |
| camp | skilled | 17% / 85% | 17% / 72% | 67% / 37% | 67% / 35% |
| raid | mash | 0% / 100% | 0% / 100% | 8% / 99% | 100% / 79% |
| raid | kite | 75% / 74% | 83% / 63% | 100% / 23% | 100% / 19% |
| raid | skilled | 17% / 95% | 0% / 100% | 33% / 68% | 50% / 53% |
| raidX | mash | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| raidX | kite | 50% / 84% | 92% / 67% | 100% / 56% | 100% / 68% |
| raidX | skilled | 25% / 83% | 42% / 68% | 8% / 100% | 0% / 100% |
| orcRaid | mash | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 59% |
| orcRaid | kite | 100% / 43% | 100% / 27% | 100% / 17% | 100% / 12% |
| orcRaid | skilled | 33% / 87% | 25% / 76% | 67% / 34% | 67% / 39% |
| darkHost | mash | 0% / 100% | 0% / 100% | 0% / 100% | 17% / 99% |
| darkHost | kite | 17% / 98% | 33% / 90% | 83% / 64% | 100% / 39% |
| darkHost | skilled | 8% / 100% | 8% / 94% | 25% / 70% | 50% / 57% |
| cavePack | mash | 100% / 51% | 100% / 37% | 100% / 16% | 100% / 6% |
| cavePack | kite | 100% / 19% | 100% / 12% | 100% / 3% | 100% / 2% |
| cavePack | skilled | 100% / 33% | 100% / 11% | 100% / 7% | 100% / 4% |
| ogre | mash | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 54% |
| ogre | kite | 8% / 98% | 8% / 96% | 100% / 34% | 100% / 24% |
| ogre | skilled | 67% / 81% | 100% / 57% | 100% / 41% | 100% / 27% |
| troll | mash | 33% / 94% | 100% / 80% | 100% / 41% | 100% / 22% |
| troll | kite | 100% / 16% | 100% / 10% | 100% / 3% | 100% / 0% |
| troll | skilled | 100% / 26% | 100% / 12% | 100% / 10% | 100% / 0% |
| banditArcher | mash | 100% / 11% | 100% / 8% | 100% / 0% | 100% / 0% |
| banditArcher | kite | 100% / 11% | 100% / 8% | 100% / 0% | 100% / 0% |
| banditArcher | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 53% | 100% / 40% | 100% / 24% | 100% / 12% |
| armoredOrc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ruinPack | mash | 0% / 100% | 0% / 100% | 0% / 100% | 8% / 97% |
| ruinPack | kite | 75% / 71% | 83% / 56% | 100% / 30% | 100% / 11% |
| ruinPack | skilled | 25% / 92% | 58% / 69% | 75% / 36% | 92% / 31% |

### Weapon: bow

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| 3bandits | mash | 100% / 68% | 100% / 41% | 100% / 17% | 100% / 10% |
| 3bandits | kite | 100% / 6% | 100% / 5% | 100% / 1% | 100% / 0% |
| 3bandits | skilled | 100% / 14% | 100% / 8% | 100% / 7% | 100% / 2% |
| camp | mash | 0% / 100% | 0% / 100% | 83% / 78% | 100% / 48% |
| camp | kite | 100% / 46% | 100% / 22% | 100% / 11% | 100% / 3% |
| camp | skilled | 100% / 34% | 100% / 30% | 100% / 10% | 100% / 4% |
| raid | mash | 0% / 100% | 0% / 100% | 0% / 100% | 75% / 74% |
| raid | kite | 83% / 83% | 100% / 43% | 100% / 19% | 100% / 11% |
| raid | skilled | 83% / 48% | 92% / 40% | 100% / 24% | 100% / 20% |
| raidX | mash | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| raidX | kite | 100% / 58% | 92% / 58% | 83% / 62% | 100% / 36% |
| raidX | skilled | 83% / 48% | 92% / 41% | 75% / 47% | 83% / 27% |
| orcRaid | mash | 0% / 100% | 0% / 100% | 0% / 100% | 67% / 84% |
| orcRaid | kite | 100% / 42% | 100% / 37% | 100% / 24% | 100% / 7% |
| orcRaid | skilled | 83% / 36% | 100% / 24% | 92% / 20% | 100% / 6% |
| darkHost | mash | 0% / 100% | 0% / 100% | 0% / 100% | 8% / 99% |
| darkHost | kite | 50% / 90% | 50% / 81% | 92% / 36% | 100% / 12% |
| darkHost | skilled | 0% / 83% | 0% / 78% | 8% / 53% | 75% / 28% |
| cavePack | mash | 100% / 48% | 100% / 42% | 100% / 16% | 100% / 10% |
| cavePack | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| cavePack | skilled | 100% / 5% | 100% / 2% | 100% / 0% | 100% / 1% |
| ogre | mash | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 74% |
| ogre | kite | 33% / 92% | 100% / 77% | 100% / 37% | 100% / 16% |
| ogre | skilled | 50% / 63% | 83% / 65% | 100% / 46% | 100% / 32% |
| troll | mash | 33% / 94% | 100% / 72% | 100% / 36% | 100% / 22% |
| troll | kite | 100% / 21% | 100% / 16% | 100% / 11% | 100% / 7% |
| troll | skilled | 25% / 21% | 50% / 26% | 100% / 8% | 100% / 5% |
| banditArcher | mash | 100% / 11% | 100% / 8% | 100% / 5% | 100% / 4% |
| banditArcher | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| banditArcher | skilled | 100% / 5% | 100% / 3% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 59% | 100% / 40% | 100% / 19% | 100% / 8% |
| armoredOrc | kite | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ruinPack | mash | 0% / 100% | 0% / 100% | 0% / 100% | 42% / 96% |
| ruinPack | kite | 100% / 58% | 100% / 41% | 100% / 20% | 100% / 8% |
| ruinPack | skilled | 0% / 56% | 0% / 27% | 50% / 20% | 75% / 11% |

### Weapon: staff

| encounter | policy | tier 0 | tier 1 | tier 2 | tier 3 |
|---|---|---|---|---|---|
| 3bandits | mash | 50% / 91% | 100% / 69% | 100% / 43% | 100% / 22% |
| 3bandits | kite | 100% / 47% | 100% / 27% | 100% / 14% | 100% / 8% |
| 3bandits | skilled | 42% / 73% | 33% / 82% | 58% / 50% | 67% / 39% |
| camp | mash | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 67% |
| camp | kite | 17% / 97% | 92% / 74% | 100% / 52% | 100% / 29% |
| camp | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 8% / 93% |
| raid | mash | 0% / 100% | 0% / 100% | 0% / 100% | 50% / 94% |
| raid | kite | 0% / 100% | 17% / 99% | 83% / 78% | 100% / 40% |
| raid | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| raidX | mash | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| raidX | kite | 0% / 100% | 8% / 100% | 0% / 100% | 0% / 100% |
| raidX | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| orcRaid | mash | 0% / 100% | 0% / 100% | 0% / 100% | 83% / 77% |
| orcRaid | kite | 33% / 94% | 58% / 81% | 100% / 47% | 100% / 31% |
| orcRaid | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 25% / 80% |
| darkHost | mash | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| darkHost | kite | 0% / 100% | 0% / 100% | 0% / 100% | 8% / 100% |
| darkHost | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |
| cavePack | mash | 67% / 76% | 100% / 41% | 100% / 28% | 100% / 14% |
| cavePack | kite | 92% / 56% | 100% / 44% | 100% / 20% | 100% / 11% |
| cavePack | skilled | 75% / 89% | 100% / 29% | 100% / 21% | 100% / 8% |
| ogre | mash | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 81% |
| ogre | kite | 0% / 100% | 0% / 100% | 0% / 100% | 100% / 54% |
| ogre | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 83% / 66% |
| troll | mash | 0% / 100% | 92% / 92% | 100% / 49% | 100% / 24% |
| troll | kite | 100% / 0% | 100% / 2% | 100% / 2% | 100% / 1% |
| troll | skilled | 0% / 100% | 17% / 93% | 67% / 47% | 100% / 0% |
| banditArcher | mash | 100% / 25% | 100% / 16% | 100% / 6% | 100% / 4% |
| banditArcher | kite | 100% / 29% | 100% / 22% | 100% / 6% | 100% / 4% |
| banditArcher | skilled | 100% / 8% | 100% / 3% | 100% / 0% | 100% / 0% |
| armoredOrc | mash | 100% / 72% | 100% / 53% | 100% / 28% | 100% / 18% |
| armoredOrc | kite | 100% / 68% | 100% / 52% | 100% / 18% | 100% / 12% |
| armoredOrc | skilled | 100% / 0% | 100% / 0% | 100% / 0% | 100% / 0% |
| ruinPack | mash | 0% / 100% | 0% / 100% | 0% / 100% | 17% / 98% |
| ruinPack | kite | 0% / 100% | 0% / 100% | 0% / 100% | 75% / 71% |
| ruinPack | skilled | 0% / 100% | 0% / 100% | 0% / 100% | 0% / 100% |

Detail (mean time-to-kill of the fights won, in seconds; deaths / timeouts out of n):

| weapon | encounter | policy | tier | win % | mean TTK s | mean HP lost % | deaths | timeouts |
|---|---|---|---|---|---|---|---|---|
| axe | 3bandits | mash | 0 | 100 | 4.7 | 44 | 0 | 0 |
| axe | 3bandits | mash | 1 | 100 | 4.6 | 37 | 0 | 0 |
| axe | 3bandits | mash | 2 | 100 | 3.5 | 16 | 0 | 0 |
| axe | 3bandits | mash | 3 | 100 | 3.4 | 11 | 0 | 0 |
| axe | 3bandits | kite | 0 | 100 | 5.8 | 17 | 0 | 0 |
| axe | 3bandits | kite | 1 | 100 | 5.7 | 12 | 0 | 0 |
| axe | 3bandits | kite | 2 | 100 | 3.5 | 10 | 0 | 0 |
| axe | 3bandits | kite | 3 | 100 | 3.3 | 6 | 0 | 0 |
| axe | 3bandits | skilled | 0 | 92 | 9.6 | 19 | 1 | 0 |
| axe | 3bandits | skilled | 1 | 100 | 11.7 | 11 | 0 | 0 |
| axe | 3bandits | skilled | 2 | 100 | 4.5 | 3 | 0 | 0 |
| axe | 3bandits | skilled | 3 | 100 | 4.3 | 1 | 0 | 0 |
| axe | camp | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | camp | mash | 1 | 0 | - | 100 | 12 | 0 |
| axe | camp | mash | 2 | 100 | 5.1 | 35 | 0 | 0 |
| axe | camp | mash | 3 | 100 | 4.9 | 19 | 0 | 0 |
| axe | camp | kite | 0 | 92 | 10.6 | 57 | 1 | 0 |
| axe | camp | kite | 1 | 100 | 10.3 | 52 | 0 | 0 |
| axe | camp | kite | 2 | 100 | 5.7 | 19 | 0 | 0 |
| axe | camp | kite | 3 | 100 | 5.5 | 12 | 0 | 0 |
| axe | camp | skilled | 0 | 17 | 25.5 | 93 | 10 | 0 |
| axe | camp | skilled | 1 | 0 | - | 92 | 11 | 1 |
| axe | camp | skilled | 2 | 83 | 13.0 | 26 | 2 | 0 |
| axe | camp | skilled | 3 | 83 | 12.5 | 20 | 2 | 0 |
| axe | raid | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | raid | mash | 1 | 8 | 8.1 | 98 | 11 | 0 |
| axe | raid | mash | 2 | 100 | 6.6 | 62 | 0 | 0 |
| axe | raid | mash | 3 | 100 | 6.8 | 37 | 0 | 0 |
| axe | raid | kite | 0 | 58 | 14.6 | 87 | 5 | 0 |
| axe | raid | kite | 1 | 100 | 11.8 | 56 | 0 | 0 |
| axe | raid | kite | 2 | 100 | 7.8 | 28 | 0 | 0 |
| axe | raid | kite | 3 | 100 | 7.0 | 15 | 0 | 0 |
| axe | raid | skilled | 0 | 17 | 44.7 | 94 | 10 | 0 |
| axe | raid | skilled | 1 | 8 | 31.4 | 89 | 10 | 1 |
| axe | raid | skilled | 2 | 83 | 14.6 | 16 | 1 | 1 |
| axe | raid | skilled | 3 | 83 | 11.7 | 22 | 2 | 0 |
| axe | raidX | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | raidX | mash | 1 | 0 | - | 100 | 12 | 0 |
| axe | raidX | mash | 2 | 42 | 9.1 | 94 | 7 | 0 |
| axe | raidX | mash | 3 | 17 | 11.8 | 98 | 10 | 0 |
| axe | raidX | kite | 0 | 75 | 13.9 | 80 | 3 | 0 |
| axe | raidX | kite | 1 | 92 | 12.3 | 70 | 1 | 0 |
| axe | raidX | kite | 2 | 100 | 9.0 | 38 | 0 | 0 |
| axe | raidX | kite | 3 | 100 | 13.5 | 46 | 0 | 0 |
| axe | raidX | skilled | 0 | 25 | 37.1 | 87 | 9 | 0 |
| axe | raidX | skilled | 1 | 8 | 18.0 | 93 | 11 | 0 |
| axe | raidX | skilled | 2 | 25 | 24.3 | 87 | 9 | 0 |
| axe | raidX | skilled | 3 | 0 | - | 100 | 12 | 0 |
| axe | orcRaid | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | orcRaid | mash | 1 | 25 | 9.5 | 98 | 9 | 0 |
| axe | orcRaid | mash | 2 | 83 | 8.8 | 76 | 2 | 0 |
| axe | orcRaid | mash | 3 | 100 | 7.5 | 44 | 0 | 0 |
| axe | orcRaid | kite | 0 | 100 | 11.1 | 39 | 0 | 0 |
| axe | orcRaid | kite | 1 | 100 | 10.9 | 23 | 0 | 0 |
| axe | orcRaid | kite | 2 | 100 | 9.4 | 21 | 0 | 0 |
| axe | orcRaid | kite | 3 | 100 | 9.1 | 11 | 0 | 0 |
| axe | orcRaid | skilled | 0 | 75 | 19.1 | 38 | 3 | 0 |
| axe | orcRaid | skilled | 1 | 58 | 26.6 | 56 | 5 | 0 |
| axe | orcRaid | skilled | 2 | 50 | 19.6 | 52 | 6 | 0 |
| axe | orcRaid | skilled | 3 | 67 | 20.5 | 41 | 4 | 0 |
| axe | darkHost | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | darkHost | mash | 1 | 0 | - | 100 | 12 | 0 |
| axe | darkHost | mash | 2 | 25 | 8.9 | 96 | 9 | 0 |
| axe | darkHost | mash | 3 | 100 | 8.8 | 55 | 0 | 0 |
| axe | darkHost | kite | 0 | 0 | - | 100 | 12 | 0 |
| axe | darkHost | kite | 1 | 8 | 18.6 | 97 | 11 | 0 |
| axe | darkHost | kite | 2 | 75 | 15.8 | 72 | 3 | 0 |
| axe | darkHost | kite | 3 | 100 | 11.6 | 52 | 0 | 0 |
| axe | darkHost | skilled | 0 | 0 | - | 100 | 12 | 0 |
| axe | darkHost | skilled | 1 | 0 | - | 100 | 12 | 0 |
| axe | darkHost | skilled | 2 | 8 | 31.3 | 87 | 9 | 2 |
| axe | darkHost | skilled | 3 | 33 | 23.0 | 75 | 6 | 2 |
| axe | cavePack | mash | 0 | 100 | 5.9 | 32 | 0 | 0 |
| axe | cavePack | mash | 1 | 100 | 5.8 | 19 | 0 | 0 |
| axe | cavePack | mash | 2 | 100 | 5.1 | 11 | 0 | 0 |
| axe | cavePack | mash | 3 | 100 | 5.2 | 7 | 0 | 0 |
| axe | cavePack | kite | 0 | 100 | 7.0 | 25 | 0 | 0 |
| axe | cavePack | kite | 1 | 100 | 6.9 | 19 | 0 | 0 |
| axe | cavePack | kite | 2 | 100 | 6.2 | 8 | 0 | 0 |
| axe | cavePack | kite | 3 | 100 | 5.7 | 5 | 0 | 0 |
| axe | cavePack | skilled | 0 | 100 | 11.3 | 22 | 0 | 0 |
| axe | cavePack | skilled | 1 | 100 | 7.6 | 8 | 0 | 0 |
| axe | cavePack | skilled | 2 | 100 | 6.3 | 3 | 0 | 0 |
| axe | cavePack | skilled | 3 | 100 | 6.0 | 2 | 0 | 0 |
| axe | ogre | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | ogre | mash | 1 | 0 | - | 100 | 12 | 0 |
| axe | ogre | mash | 2 | 100 | 6.0 | 81 | 0 | 0 |
| axe | ogre | mash | 3 | 100 | 4.5 | 41 | 0 | 0 |
| axe | ogre | kite | 0 | 0 | - | 100 | 12 | 0 |
| axe | ogre | kite | 1 | 0 | - | 100 | 12 | 0 |
| axe | ogre | kite | 2 | 100 | 7.1 | 41 | 0 | 0 |
| axe | ogre | kite | 3 | 100 | 5.2 | 27 | 0 | 0 |
| axe | ogre | skilled | 0 | 0 | - | 100 | 12 | 0 |
| axe | ogre | skilled | 1 | 67 | 16.2 | 67 | 4 | 0 |
| axe | ogre | skilled | 2 | 100 | 11.5 | 22 | 0 | 0 |
| axe | ogre | skilled | 3 | 100 | 5.3 | 0 | 0 | 0 |
| axe | troll | mash | 0 | 100 | 5.0 | 73 | 0 | 0 |
| axe | troll | mash | 1 | 100 | 4.5 | 46 | 0 | 0 |
| axe | troll | mash | 2 | 100 | 3.8 | 33 | 0 | 0 |
| axe | troll | mash | 3 | 100 | 3.1 | 8 | 0 | 0 |
| axe | troll | kite | 0 | 100 | 6.1 | 39 | 0 | 0 |
| axe | troll | kite | 1 | 100 | 5.3 | 30 | 0 | 0 |
| axe | troll | kite | 2 | 100 | 4.2 | 21 | 0 | 0 |
| axe | troll | kite | 3 | 100 | 3.1 | 0 | 0 | 0 |
| axe | troll | skilled | 0 | 25 | 5.5 | 78 | 7 | 2 |
| axe | troll | skilled | 1 | 100 | 5.4 | 5 | 0 | 0 |
| axe | troll | skilled | 2 | 100 | 4.5 | 5 | 0 | 0 |
| axe | troll | skilled | 3 | 100 | 3.8 | 0 | 0 | 0 |
| axe | banditArcher | mash | 0 | 100 | 2.6 | 15 | 0 | 0 |
| axe | banditArcher | mash | 1 | 100 | 2.4 | 9 | 0 | 0 |
| axe | banditArcher | mash | 2 | 100 | 1.8 | 5 | 0 | 0 |
| axe | banditArcher | mash | 3 | 100 | 1.6 | 4 | 0 | 0 |
| axe | banditArcher | kite | 0 | 100 | 2.6 | 11 | 0 | 0 |
| axe | banditArcher | kite | 1 | 100 | 2.6 | 8 | 0 | 0 |
| axe | banditArcher | kite | 2 | 100 | 1.4 | 6 | 0 | 0 |
| axe | banditArcher | kite | 3 | 100 | 1.4 | 4 | 0 | 0 |
| axe | banditArcher | skilled | 0 | 100 | 2.7 | 0 | 0 | 0 |
| axe | banditArcher | skilled | 1 | 100 | 2.7 | 0 | 0 | 0 |
| axe | banditArcher | skilled | 2 | 100 | 1.9 | 0 | 0 | 0 |
| axe | banditArcher | skilled | 3 | 100 | 2.0 | 0 | 0 | 0 |
| axe | armoredOrc | mash | 0 | 100 | 3.8 | 33 | 0 | 0 |
| axe | armoredOrc | mash | 1 | 100 | 3.8 | 36 | 0 | 0 |
| axe | armoredOrc | mash | 2 | 100 | 3.1 | 10 | 0 | 0 |
| axe | armoredOrc | mash | 3 | 100 | 2.4 | 7 | 0 | 0 |
| axe | armoredOrc | kite | 0 | 100 | 4.1 | 0 | 0 | 0 |
| axe | armoredOrc | kite | 1 | 100 | 4.1 | 0 | 0 | 0 |
| axe | armoredOrc | kite | 2 | 100 | 3.0 | 0 | 0 | 0 |
| axe | armoredOrc | kite | 3 | 100 | 2.2 | 0 | 0 | 0 |
| axe | armoredOrc | skilled | 0 | 100 | 4.4 | 0 | 0 | 0 |
| axe | armoredOrc | skilled | 1 | 100 | 4.4 | 0 | 0 | 0 |
| axe | armoredOrc | skilled | 2 | 100 | 3.0 | 0 | 0 | 0 |
| axe | armoredOrc | skilled | 3 | 100 | 2.1 | 0 | 0 | 0 |
| axe | ruinPack | mash | 0 | 0 | - | 100 | 12 | 0 |
| axe | ruinPack | mash | 1 | 0 | - | 100 | 12 | 0 |
| axe | ruinPack | mash | 2 | 42 | 11.8 | 95 | 7 | 0 |
| axe | ruinPack | mash | 3 | 100 | 8.1 | 49 | 0 | 0 |
| axe | ruinPack | kite | 0 | 17 | 27.2 | 97 | 10 | 0 |
| axe | ruinPack | kite | 1 | 67 | 25.4 | 84 | 4 | 0 |
| axe | ruinPack | kite | 2 | 100 | 13.9 | 42 | 0 | 0 |
| axe | ruinPack | kite | 3 | 100 | 11.6 | 30 | 0 | 0 |
| axe | ruinPack | skilled | 0 | 0 | - | 100 | 12 | 0 |
| axe | ruinPack | skilled | 1 | 25 | 42.2 | 84 | 8 | 1 |
| axe | ruinPack | skilled | 2 | 67 | 23.8 | 62 | 4 | 0 |
| axe | ruinPack | skilled | 3 | 100 | 20.9 | 24 | 0 | 0 |
| spear | 3bandits | mash | 0 | 100 | 5.8 | 69 | 0 | 0 |
| spear | 3bandits | mash | 1 | 100 | 5.7 | 51 | 0 | 0 |
| spear | 3bandits | mash | 2 | 100 | 4.0 | 29 | 0 | 0 |
| spear | 3bandits | mash | 3 | 100 | 3.8 | 16 | 0 | 0 |
| spear | 3bandits | kite | 0 | 100 | 5.3 | 19 | 0 | 0 |
| spear | 3bandits | kite | 1 | 100 | 5.2 | 12 | 0 | 0 |
| spear | 3bandits | kite | 2 | 100 | 4.2 | 2 | 0 | 0 |
| spear | 3bandits | kite | 3 | 100 | 3.3 | 3 | 0 | 0 |
| spear | 3bandits | skilled | 0 | 100 | 12.2 | 18 | 0 | 0 |
| spear | 3bandits | skilled | 1 | 92 | 7.6 | 17 | 1 | 0 |
| spear | 3bandits | skilled | 2 | 100 | 5.7 | 3 | 0 | 0 |
| spear | 3bandits | skilled | 3 | 100 | 4.7 | 0 | 0 | 0 |
| spear | camp | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | camp | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | camp | mash | 2 | 92 | 7.1 | 84 | 1 | 0 |
| spear | camp | mash | 3 | 100 | 7.0 | 58 | 0 | 0 |
| spear | camp | kite | 0 | 92 | 10.4 | 55 | 1 | 0 |
| spear | camp | kite | 1 | 100 | 10.6 | 46 | 0 | 0 |
| spear | camp | kite | 2 | 100 | 8.5 | 18 | 0 | 0 |
| spear | camp | kite | 3 | 100 | 5.7 | 10 | 0 | 0 |
| spear | camp | skilled | 0 | 17 | 19.8 | 85 | 9 | 1 |
| spear | camp | skilled | 1 | 17 | 16.4 | 72 | 8 | 2 |
| spear | camp | skilled | 2 | 67 | 28.4 | 37 | 2 | 2 |
| spear | camp | skilled | 3 | 67 | 9.0 | 35 | 4 | 0 |
| spear | raid | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | raid | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | raid | mash | 2 | 8 | 12.3 | 99 | 11 | 0 |
| spear | raid | mash | 3 | 100 | 8.9 | 79 | 0 | 0 |
| spear | raid | kite | 0 | 75 | 15.2 | 74 | 3 | 0 |
| spear | raid | kite | 1 | 83 | 13.3 | 63 | 2 | 0 |
| spear | raid | kite | 2 | 100 | 9.4 | 23 | 0 | 0 |
| spear | raid | kite | 3 | 100 | 7.5 | 19 | 0 | 0 |
| spear | raid | skilled | 0 | 17 | 45.9 | 95 | 10 | 0 |
| spear | raid | skilled | 1 | 0 | - | 100 | 12 | 0 |
| spear | raid | skilled | 2 | 33 | 21.4 | 68 | 8 | 0 |
| spear | raid | skilled | 3 | 50 | 26.4 | 53 | 6 | 0 |
| spear | raidX | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | raidX | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | raidX | mash | 2 | 0 | - | 100 | 12 | 0 |
| spear | raidX | mash | 3 | 0 | - | 100 | 12 | 0 |
| spear | raidX | kite | 0 | 50 | 13.8 | 84 | 6 | 0 |
| spear | raidX | kite | 1 | 92 | 13.6 | 67 | 1 | 0 |
| spear | raidX | kite | 2 | 100 | 20.0 | 56 | 0 | 0 |
| spear | raidX | kite | 3 | 100 | 22.2 | 68 | 0 | 0 |
| spear | raidX | skilled | 0 | 25 | 42.1 | 83 | 9 | 0 |
| spear | raidX | skilled | 1 | 42 | 35.9 | 68 | 7 | 0 |
| spear | raidX | skilled | 2 | 8 | 50.5 | 100 | 11 | 0 |
| spear | raidX | skilled | 3 | 0 | - | 100 | 12 | 0 |
| spear | orcRaid | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | orcRaid | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | orcRaid | mash | 2 | 0 | - | 100 | 12 | 0 |
| spear | orcRaid | mash | 3 | 100 | 8.5 | 59 | 0 | 0 |
| spear | orcRaid | kite | 0 | 100 | 17.7 | 43 | 0 | 0 |
| spear | orcRaid | kite | 1 | 100 | 16.4 | 27 | 0 | 0 |
| spear | orcRaid | kite | 2 | 100 | 11.8 | 17 | 0 | 0 |
| spear | orcRaid | kite | 3 | 100 | 9.2 | 12 | 0 | 0 |
| spear | orcRaid | skilled | 0 | 33 | 49.3 | 87 | 8 | 0 |
| spear | orcRaid | skilled | 1 | 25 | 32.3 | 76 | 9 | 0 |
| spear | orcRaid | skilled | 2 | 67 | 20.6 | 34 | 3 | 1 |
| spear | orcRaid | skilled | 3 | 67 | 22.0 | 39 | 4 | 0 |
| spear | darkHost | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | darkHost | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | darkHost | mash | 2 | 0 | - | 100 | 12 | 0 |
| spear | darkHost | mash | 3 | 17 | 15.3 | 99 | 10 | 0 |
| spear | darkHost | kite | 0 | 17 | 27.8 | 98 | 10 | 0 |
| spear | darkHost | kite | 1 | 33 | 32.3 | 90 | 8 | 0 |
| spear | darkHost | kite | 2 | 83 | 24.6 | 64 | 2 | 0 |
| spear | darkHost | kite | 3 | 100 | 13.8 | 39 | 0 | 0 |
| spear | darkHost | skilled | 0 | 8 | 71.0 | 100 | 11 | 0 |
| spear | darkHost | skilled | 1 | 8 | 39.0 | 94 | 11 | 0 |
| spear | darkHost | skilled | 2 | 25 | 23.8 | 70 | 7 | 2 |
| spear | darkHost | skilled | 3 | 50 | 18.2 | 57 | 6 | 0 |
| spear | cavePack | mash | 0 | 100 | 7.9 | 51 | 0 | 0 |
| spear | cavePack | mash | 1 | 100 | 7.4 | 37 | 0 | 0 |
| spear | cavePack | mash | 2 | 100 | 6.4 | 16 | 0 | 0 |
| spear | cavePack | mash | 3 | 100 | 4.8 | 6 | 0 | 0 |
| spear | cavePack | kite | 0 | 100 | 9.5 | 19 | 0 | 0 |
| spear | cavePack | kite | 1 | 100 | 8.5 | 12 | 0 | 0 |
| spear | cavePack | kite | 2 | 100 | 6.4 | 3 | 0 | 0 |
| spear | cavePack | kite | 3 | 100 | 6.9 | 2 | 0 | 0 |
| spear | cavePack | skilled | 0 | 100 | 15.6 | 33 | 0 | 0 |
| spear | cavePack | skilled | 1 | 100 | 10.0 | 11 | 0 | 0 |
| spear | cavePack | skilled | 2 | 100 | 5.6 | 7 | 0 | 0 |
| spear | cavePack | skilled | 3 | 100 | 5.7 | 4 | 0 | 0 |
| spear | ogre | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | ogre | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | ogre | mash | 2 | 0 | - | 100 | 12 | 0 |
| spear | ogre | mash | 3 | 100 | 6.5 | 54 | 0 | 0 |
| spear | ogre | kite | 0 | 8 | 8.9 | 98 | 11 | 0 |
| spear | ogre | kite | 1 | 8 | 8.9 | 96 | 11 | 0 |
| spear | ogre | kite | 2 | 100 | 7.0 | 34 | 0 | 0 |
| spear | ogre | kite | 3 | 100 | 5.5 | 24 | 0 | 0 |
| spear | ogre | skilled | 0 | 67 | 20.4 | 81 | 4 | 0 |
| spear | ogre | skilled | 1 | 100 | 12.6 | 57 | 0 | 0 |
| spear | ogre | skilled | 2 | 100 | 6.7 | 41 | 0 | 0 |
| spear | ogre | skilled | 3 | 100 | 4.9 | 27 | 0 | 0 |
| spear | troll | mash | 0 | 33 | 6.7 | 94 | 8 | 0 |
| spear | troll | mash | 1 | 100 | 6.5 | 80 | 0 | 0 |
| spear | troll | mash | 2 | 100 | 5.3 | 41 | 0 | 0 |
| spear | troll | mash | 3 | 100 | 4.2 | 22 | 0 | 0 |
| spear | troll | kite | 0 | 100 | 5.4 | 16 | 0 | 0 |
| spear | troll | kite | 1 | 100 | 4.7 | 10 | 0 | 0 |
| spear | troll | kite | 2 | 100 | 4.0 | 3 | 0 | 0 |
| spear | troll | kite | 3 | 100 | 3.1 | 0 | 0 | 0 |
| spear | troll | skilled | 0 | 100 | 5.0 | 26 | 0 | 0 |
| spear | troll | skilled | 1 | 100 | 4.4 | 12 | 0 | 0 |
| spear | troll | skilled | 2 | 100 | 3.7 | 10 | 0 | 0 |
| spear | troll | skilled | 3 | 100 | 3.1 | 0 | 0 | 0 |
| spear | banditArcher | mash | 0 | 100 | 1.9 | 11 | 0 | 0 |
| spear | banditArcher | mash | 1 | 100 | 2.0 | 8 | 0 | 0 |
| spear | banditArcher | mash | 2 | 100 | 1.4 | 0 | 0 | 0 |
| spear | banditArcher | mash | 3 | 100 | 1.4 | 0 | 0 | 0 |
| spear | banditArcher | kite | 0 | 100 | 2.2 | 11 | 0 | 0 |
| spear | banditArcher | kite | 1 | 100 | 2.1 | 8 | 0 | 0 |
| spear | banditArcher | kite | 2 | 100 | 1.2 | 0 | 0 | 0 |
| spear | banditArcher | kite | 3 | 100 | 1.2 | 0 | 0 | 0 |
| spear | banditArcher | skilled | 0 | 100 | 3.1 | 0 | 0 | 0 |
| spear | banditArcher | skilled | 1 | 100 | 3.1 | 0 | 0 | 0 |
| spear | banditArcher | skilled | 2 | 100 | 2.5 | 0 | 0 | 0 |
| spear | banditArcher | skilled | 3 | 100 | 2.5 | 0 | 0 | 0 |
| spear | armoredOrc | mash | 0 | 100 | 4.6 | 53 | 0 | 0 |
| spear | armoredOrc | mash | 1 | 100 | 4.8 | 40 | 0 | 0 |
| spear | armoredOrc | mash | 2 | 100 | 4.2 | 24 | 0 | 0 |
| spear | armoredOrc | mash | 3 | 100 | 3.4 | 12 | 0 | 0 |
| spear | armoredOrc | kite | 0 | 100 | 3.8 | 0 | 0 | 0 |
| spear | armoredOrc | kite | 1 | 100 | 3.8 | 0 | 0 | 0 |
| spear | armoredOrc | kite | 2 | 100 | 3.2 | 0 | 0 | 0 |
| spear | armoredOrc | kite | 3 | 100 | 2.4 | 0 | 0 | 0 |
| spear | armoredOrc | skilled | 0 | 100 | 3.5 | 0 | 0 | 0 |
| spear | armoredOrc | skilled | 1 | 100 | 3.5 | 0 | 0 | 0 |
| spear | armoredOrc | skilled | 2 | 100 | 2.9 | 0 | 0 | 0 |
| spear | armoredOrc | skilled | 3 | 100 | 2.3 | 0 | 0 | 0 |
| spear | ruinPack | mash | 0 | 0 | - | 100 | 12 | 0 |
| spear | ruinPack | mash | 1 | 0 | - | 100 | 12 | 0 |
| spear | ruinPack | mash | 2 | 0 | - | 100 | 12 | 0 |
| spear | ruinPack | mash | 3 | 8 | 16.7 | 97 | 11 | 0 |
| spear | ruinPack | kite | 0 | 75 | 32.4 | 71 | 3 | 0 |
| spear | ruinPack | kite | 1 | 83 | 31.0 | 56 | 2 | 0 |
| spear | ruinPack | kite | 2 | 100 | 21.2 | 30 | 0 | 0 |
| spear | ruinPack | kite | 3 | 100 | 14.1 | 11 | 0 | 0 |
| spear | ruinPack | skilled | 0 | 25 | 58.6 | 92 | 6 | 3 |
| spear | ruinPack | skilled | 1 | 58 | 43.0 | 69 | 5 | 0 |
| spear | ruinPack | skilled | 2 | 75 | 24.8 | 36 | 3 | 0 |
| spear | ruinPack | skilled | 3 | 92 | 19.8 | 31 | 1 | 0 |
| bow | 3bandits | mash | 0 | 100 | 5.9 | 68 | 0 | 0 |
| bow | 3bandits | mash | 1 | 100 | 5.5 | 41 | 0 | 0 |
| bow | 3bandits | mash | 2 | 100 | 3.8 | 17 | 0 | 0 |
| bow | 3bandits | mash | 3 | 100 | 3.4 | 10 | 0 | 0 |
| bow | 3bandits | kite | 0 | 100 | 6.1 | 6 | 0 | 0 |
| bow | 3bandits | kite | 1 | 100 | 5.9 | 5 | 0 | 0 |
| bow | 3bandits | kite | 2 | 100 | 4.4 | 1 | 0 | 0 |
| bow | 3bandits | kite | 3 | 100 | 3.3 | 0 | 0 | 0 |
| bow | 3bandits | skilled | 0 | 100 | 11.5 | 14 | 0 | 0 |
| bow | 3bandits | skilled | 1 | 100 | 5.2 | 8 | 0 | 0 |
| bow | 3bandits | skilled | 2 | 100 | 4.0 | 7 | 0 | 0 |
| bow | 3bandits | skilled | 3 | 100 | 3.2 | 2 | 0 | 0 |
| bow | camp | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | camp | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | camp | mash | 2 | 83 | 9.2 | 78 | 2 | 0 |
| bow | camp | mash | 3 | 100 | 8.0 | 48 | 0 | 0 |
| bow | camp | kite | 0 | 100 | 19.1 | 46 | 0 | 0 |
| bow | camp | kite | 1 | 100 | 15.5 | 22 | 0 | 0 |
| bow | camp | kite | 2 | 100 | 8.6 | 11 | 0 | 0 |
| bow | camp | kite | 3 | 100 | 7.2 | 3 | 0 | 0 |
| bow | camp | skilled | 0 | 100 | 43.5 | 34 | 0 | 0 |
| bow | camp | skilled | 1 | 100 | 38.7 | 30 | 0 | 0 |
| bow | camp | skilled | 2 | 100 | 23.0 | 10 | 0 | 0 |
| bow | camp | skilled | 3 | 100 | 9.9 | 4 | 0 | 0 |
| bow | raid | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | raid | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | raid | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | raid | mash | 3 | 75 | 9.6 | 74 | 3 | 0 |
| bow | raid | kite | 0 | 83 | 23.7 | 83 | 2 | 0 |
| bow | raid | kite | 1 | 100 | 19.7 | 43 | 0 | 0 |
| bow | raid | kite | 2 | 100 | 11.6 | 19 | 0 | 0 |
| bow | raid | kite | 3 | 100 | 10.0 | 11 | 0 | 0 |
| bow | raid | skilled | 0 | 83 | 53.8 | 48 | 2 | 0 |
| bow | raid | skilled | 1 | 92 | 43.6 | 40 | 0 | 1 |
| bow | raid | skilled | 2 | 100 | 34.5 | 24 | 0 | 0 |
| bow | raid | skilled | 3 | 100 | 27.2 | 20 | 0 | 0 |
| bow | raidX | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | raidX | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | raidX | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | raidX | mash | 3 | 0 | - | 100 | 12 | 0 |
| bow | raidX | kite | 0 | 100 | 22.9 | 58 | 0 | 0 |
| bow | raidX | kite | 1 | 92 | 20.5 | 58 | 1 | 0 |
| bow | raidX | kite | 2 | 83 | 26.3 | 62 | 2 | 0 |
| bow | raidX | kite | 3 | 100 | 31.5 | 36 | 0 | 0 |
| bow | raidX | skilled | 0 | 83 | 55.3 | 48 | 2 | 0 |
| bow | raidX | skilled | 1 | 92 | 47.0 | 41 | 1 | 0 |
| bow | raidX | skilled | 2 | 75 | 59.7 | 47 | 2 | 1 |
| bow | raidX | skilled | 3 | 83 | 61.3 | 27 | 1 | 1 |
| bow | orcRaid | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | orcRaid | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | orcRaid | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | orcRaid | mash | 3 | 67 | 12.9 | 84 | 4 | 0 |
| bow | orcRaid | kite | 0 | 100 | 24.3 | 42 | 0 | 0 |
| bow | orcRaid | kite | 1 | 100 | 24.7 | 37 | 0 | 0 |
| bow | orcRaid | kite | 2 | 100 | 19.9 | 24 | 0 | 0 |
| bow | orcRaid | kite | 3 | 100 | 12.0 | 7 | 0 | 0 |
| bow | orcRaid | skilled | 0 | 83 | 44.5 | 36 | 2 | 0 |
| bow | orcRaid | skilled | 1 | 100 | 44.5 | 24 | 0 | 0 |
| bow | orcRaid | skilled | 2 | 92 | 43.4 | 20 | 1 | 0 |
| bow | orcRaid | skilled | 3 | 100 | 25.5 | 6 | 0 | 0 |
| bow | darkHost | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | darkHost | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | darkHost | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | darkHost | mash | 3 | 8 | 18.7 | 99 | 11 | 0 |
| bow | darkHost | kite | 0 | 50 | 37.6 | 90 | 6 | 0 |
| bow | darkHost | kite | 1 | 50 | 31.7 | 81 | 6 | 0 |
| bow | darkHost | kite | 2 | 92 | 23.3 | 36 | 1 | 0 |
| bow | darkHost | kite | 3 | 100 | 15.5 | 12 | 0 | 0 |
| bow | darkHost | skilled | 0 | 0 | - | 83 | 6 | 6 |
| bow | darkHost | skilled | 1 | 0 | - | 78 | 4 | 8 |
| bow | darkHost | skilled | 2 | 8 | 48.1 | 53 | 4 | 7 |
| bow | darkHost | skilled | 3 | 75 | 50.7 | 28 | 0 | 3 |
| bow | cavePack | mash | 0 | 100 | 8.0 | 48 | 0 | 0 |
| bow | cavePack | mash | 1 | 100 | 8.3 | 42 | 0 | 0 |
| bow | cavePack | mash | 2 | 100 | 5.7 | 16 | 0 | 0 |
| bow | cavePack | mash | 3 | 100 | 5.0 | 10 | 0 | 0 |
| bow | cavePack | kite | 0 | 100 | 9.8 | 0 | 0 | 0 |
| bow | cavePack | kite | 1 | 100 | 10.0 | 0 | 0 | 0 |
| bow | cavePack | kite | 2 | 100 | 6.1 | 0 | 0 | 0 |
| bow | cavePack | kite | 3 | 100 | 7.1 | 0 | 0 | 0 |
| bow | cavePack | skilled | 0 | 100 | 15.0 | 5 | 0 | 0 |
| bow | cavePack | skilled | 1 | 100 | 13.8 | 2 | 0 | 0 |
| bow | cavePack | skilled | 2 | 100 | 8.6 | 0 | 0 | 0 |
| bow | cavePack | skilled | 3 | 100 | 9.3 | 1 | 0 | 0 |
| bow | ogre | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | ogre | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | ogre | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | ogre | mash | 3 | 100 | 7.6 | 74 | 0 | 0 |
| bow | ogre | kite | 0 | 33 | 13.2 | 92 | 8 | 0 |
| bow | ogre | kite | 1 | 100 | 10.1 | 77 | 0 | 0 |
| bow | ogre | kite | 2 | 100 | 6.7 | 37 | 0 | 0 |
| bow | ogre | kite | 3 | 100 | 5.0 | 16 | 0 | 0 |
| bow | ogre | skilled | 0 | 50 | 37.8 | 63 | 6 | 0 |
| bow | ogre | skilled | 1 | 83 | 30.5 | 65 | 2 | 0 |
| bow | ogre | skilled | 2 | 100 | 18.0 | 46 | 0 | 0 |
| bow | ogre | skilled | 3 | 100 | 8.2 | 32 | 0 | 0 |
| bow | troll | mash | 0 | 33 | 6.2 | 94 | 8 | 0 |
| bow | troll | mash | 1 | 100 | 6.7 | 72 | 0 | 0 |
| bow | troll | mash | 2 | 100 | 4.9 | 36 | 0 | 0 |
| bow | troll | mash | 3 | 100 | 3.8 | 22 | 0 | 0 |
| bow | troll | kite | 0 | 100 | 5.6 | 21 | 0 | 0 |
| bow | troll | kite | 1 | 100 | 5.4 | 16 | 0 | 0 |
| bow | troll | kite | 2 | 100 | 4.5 | 11 | 0 | 0 |
| bow | troll | kite | 3 | 100 | 3.0 | 7 | 0 | 0 |
| bow | troll | skilled | 0 | 25 | 9.2 | 21 | 0 | 9 |
| bow | troll | skilled | 1 | 50 | 8.1 | 26 | 0 | 6 |
| bow | troll | skilled | 2 | 100 | 4.6 | 8 | 0 | 0 |
| bow | troll | skilled | 3 | 100 | 3.7 | 5 | 0 | 0 |
| bow | banditArcher | mash | 0 | 100 | 2.5 | 11 | 0 | 0 |
| bow | banditArcher | mash | 1 | 100 | 2.3 | 8 | 0 | 0 |
| bow | banditArcher | mash | 2 | 100 | 1.8 | 5 | 0 | 0 |
| bow | banditArcher | mash | 3 | 100 | 1.9 | 4 | 0 | 0 |
| bow | banditArcher | kite | 0 | 100 | 1.4 | 0 | 0 | 0 |
| bow | banditArcher | kite | 1 | 100 | 1.5 | 0 | 0 | 0 |
| bow | banditArcher | kite | 2 | 100 | 1.0 | 0 | 0 | 0 |
| bow | banditArcher | kite | 3 | 100 | 0.7 | 0 | 0 | 0 |
| bow | banditArcher | skilled | 0 | 100 | 1.9 | 5 | 0 | 0 |
| bow | banditArcher | skilled | 1 | 100 | 1.7 | 3 | 0 | 0 |
| bow | banditArcher | skilled | 2 | 100 | 1.1 | 0 | 0 | 0 |
| bow | banditArcher | skilled | 3 | 100 | 1.3 | 0 | 0 | 0 |
| bow | armoredOrc | mash | 0 | 100 | 4.9 | 59 | 0 | 0 |
| bow | armoredOrc | mash | 1 | 100 | 4.4 | 40 | 0 | 0 |
| bow | armoredOrc | mash | 2 | 100 | 3.8 | 19 | 0 | 0 |
| bow | armoredOrc | mash | 3 | 100 | 2.8 | 8 | 0 | 0 |
| bow | armoredOrc | kite | 0 | 100 | 3.9 | 0 | 0 | 0 |
| bow | armoredOrc | kite | 1 | 100 | 3.8 | 0 | 0 | 0 |
| bow | armoredOrc | kite | 2 | 100 | 2.9 | 0 | 0 | 0 |
| bow | armoredOrc | kite | 3 | 100 | 2.1 | 0 | 0 | 0 |
| bow | armoredOrc | skilled | 0 | 100 | 3.4 | 0 | 0 | 0 |
| bow | armoredOrc | skilled | 1 | 100 | 3.7 | 0 | 0 | 0 |
| bow | armoredOrc | skilled | 2 | 100 | 2.8 | 0 | 0 | 0 |
| bow | armoredOrc | skilled | 3 | 100 | 2.3 | 0 | 0 | 0 |
| bow | ruinPack | mash | 0 | 0 | - | 100 | 12 | 0 |
| bow | ruinPack | mash | 1 | 0 | - | 100 | 12 | 0 |
| bow | ruinPack | mash | 2 | 0 | - | 100 | 12 | 0 |
| bow | ruinPack | mash | 3 | 42 | 20.2 | 96 | 7 | 0 |
| bow | ruinPack | kite | 0 | 100 | 34.9 | 58 | 0 | 0 |
| bow | ruinPack | kite | 1 | 100 | 32.8 | 41 | 0 | 0 |
| bow | ruinPack | kite | 2 | 100 | 20.6 | 20 | 0 | 0 |
| bow | ruinPack | kite | 3 | 100 | 15.2 | 8 | 0 | 0 |
| bow | ruinPack | skilled | 0 | 0 | - | 56 | 1 | 11 |
| bow | ruinPack | skilled | 1 | 0 | - | 27 | 0 | 12 |
| bow | ruinPack | skilled | 2 | 50 | 39.5 | 20 | 0 | 6 |
| bow | ruinPack | skilled | 3 | 75 | 30.2 | 11 | 0 | 3 |
| staff | 3bandits | mash | 0 | 50 | 7.8 | 91 | 6 | 0 |
| staff | 3bandits | mash | 1 | 100 | 7.4 | 69 | 0 | 0 |
| staff | 3bandits | mash | 2 | 100 | 6.4 | 43 | 0 | 0 |
| staff | 3bandits | mash | 3 | 100 | 5.3 | 22 | 0 | 0 |
| staff | 3bandits | kite | 0 | 100 | 10.2 | 47 | 0 | 0 |
| staff | 3bandits | kite | 1 | 100 | 8.9 | 27 | 0 | 0 |
| staff | 3bandits | kite | 2 | 100 | 7.6 | 14 | 0 | 0 |
| staff | 3bandits | kite | 3 | 100 | 6.2 | 8 | 0 | 0 |
| staff | 3bandits | skilled | 0 | 42 | 25.7 | 73 | 7 | 0 |
| staff | 3bandits | skilled | 1 | 33 | 19.4 | 82 | 8 | 0 |
| staff | 3bandits | skilled | 2 | 58 | 24.0 | 50 | 5 | 0 |
| staff | 3bandits | skilled | 3 | 67 | 14.1 | 39 | 3 | 1 |
| staff | camp | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | camp | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | camp | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | camp | mash | 3 | 100 | 9.3 | 67 | 0 | 0 |
| staff | camp | kite | 0 | 17 | 22.9 | 97 | 10 | 0 |
| staff | camp | kite | 1 | 92 | 17.1 | 74 | 1 | 0 |
| staff | camp | kite | 2 | 100 | 14.8 | 52 | 0 | 0 |
| staff | camp | kite | 3 | 100 | 11.4 | 29 | 0 | 0 |
| staff | camp | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | camp | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | camp | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | camp | skilled | 3 | 8 | 23.8 | 93 | 11 | 0 |
| staff | raid | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | raid | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | raid | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | raid | mash | 3 | 50 | 10.9 | 94 | 6 | 0 |
| staff | raid | kite | 0 | 0 | - | 100 | 12 | 0 |
| staff | raid | kite | 1 | 17 | 24.6 | 99 | 10 | 0 |
| staff | raid | kite | 2 | 83 | 18.6 | 78 | 2 | 0 |
| staff | raid | kite | 3 | 100 | 13.9 | 40 | 0 | 0 |
| staff | raid | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | raid | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | raid | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | raid | skilled | 3 | 0 | - | 100 | 12 | 0 |
| staff | raidX | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | raidX | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | raidX | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | raidX | mash | 3 | 0 | - | 100 | 12 | 0 |
| staff | raidX | kite | 0 | 0 | - | 100 | 12 | 0 |
| staff | raidX | kite | 1 | 8 | 24.6 | 100 | 11 | 0 |
| staff | raidX | kite | 2 | 0 | - | 100 | 12 | 0 |
| staff | raidX | kite | 3 | 0 | - | 100 | 12 | 0 |
| staff | raidX | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | raidX | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | raidX | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | raidX | skilled | 3 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | mash | 3 | 83 | 10.7 | 77 | 2 | 0 |
| staff | orcRaid | kite | 0 | 33 | 38.8 | 94 | 8 | 0 |
| staff | orcRaid | kite | 1 | 58 | 33.2 | 81 | 5 | 0 |
| staff | orcRaid | kite | 2 | 100 | 23.7 | 47 | 0 | 0 |
| staff | orcRaid | kite | 3 | 100 | 13.6 | 31 | 0 | 0 |
| staff | orcRaid | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | orcRaid | skilled | 3 | 25 | 42.2 | 80 | 9 | 0 |
| staff | darkHost | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | mash | 3 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | kite | 0 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | kite | 1 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | kite | 2 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | kite | 3 | 8 | 29.1 | 100 | 11 | 0 |
| staff | darkHost | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | darkHost | skilled | 3 | 0 | - | 100 | 12 | 0 |
| staff | cavePack | mash | 0 | 67 | 10.9 | 76 | 4 | 0 |
| staff | cavePack | mash | 1 | 100 | 8.3 | 41 | 0 | 0 |
| staff | cavePack | mash | 2 | 100 | 7.5 | 28 | 0 | 0 |
| staff | cavePack | mash | 3 | 100 | 6.7 | 14 | 0 | 0 |
| staff | cavePack | kite | 0 | 92 | 15.4 | 56 | 1 | 0 |
| staff | cavePack | kite | 1 | 100 | 10.8 | 44 | 0 | 0 |
| staff | cavePack | kite | 2 | 100 | 10.2 | 20 | 0 | 0 |
| staff | cavePack | kite | 3 | 100 | 9.5 | 11 | 0 | 0 |
| staff | cavePack | skilled | 0 | 75 | 28.5 | 89 | 3 | 0 |
| staff | cavePack | skilled | 1 | 100 | 16.7 | 29 | 0 | 0 |
| staff | cavePack | skilled | 2 | 100 | 16.7 | 21 | 0 | 0 |
| staff | cavePack | skilled | 3 | 100 | 12.7 | 8 | 0 | 0 |
| staff | ogre | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | ogre | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | ogre | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | ogre | mash | 3 | 100 | 8.0 | 81 | 0 | 0 |
| staff | ogre | kite | 0 | 0 | - | 100 | 12 | 0 |
| staff | ogre | kite | 1 | 0 | - | 100 | 12 | 0 |
| staff | ogre | kite | 2 | 0 | - | 100 | 12 | 0 |
| staff | ogre | kite | 3 | 100 | 10.1 | 54 | 0 | 0 |
| staff | ogre | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | ogre | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | ogre | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | ogre | skilled | 3 | 83 | 22.4 | 66 | 2 | 0 |
| staff | troll | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | troll | mash | 1 | 92 | 7.7 | 92 | 1 | 0 |
| staff | troll | mash | 2 | 100 | 6.6 | 49 | 0 | 0 |
| staff | troll | mash | 3 | 100 | 4.7 | 24 | 0 | 0 |
| staff | troll | kite | 0 | 100 | 10.7 | 0 | 0 | 0 |
| staff | troll | kite | 1 | 100 | 9.8 | 2 | 0 | 0 |
| staff | troll | kite | 2 | 100 | 8.1 | 2 | 0 | 0 |
| staff | troll | kite | 3 | 100 | 5.5 | 1 | 0 | 0 |
| staff | troll | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | troll | skilled | 1 | 17 | 20.2 | 93 | 10 | 0 |
| staff | troll | skilled | 2 | 67 | 24.1 | 47 | 4 | 0 |
| staff | troll | skilled | 3 | 100 | 5.5 | 0 | 0 | 0 |
| staff | banditArcher | mash | 0 | 100 | 3.4 | 25 | 0 | 0 |
| staff | banditArcher | mash | 1 | 100 | 3.4 | 16 | 0 | 0 |
| staff | banditArcher | mash | 2 | 100 | 2.7 | 6 | 0 | 0 |
| staff | banditArcher | mash | 3 | 100 | 2.7 | 4 | 0 | 0 |
| staff | banditArcher | kite | 0 | 100 | 3.6 | 29 | 0 | 0 |
| staff | banditArcher | kite | 1 | 100 | 3.6 | 22 | 0 | 0 |
| staff | banditArcher | kite | 2 | 100 | 2.5 | 6 | 0 | 0 |
| staff | banditArcher | kite | 3 | 100 | 2.5 | 4 | 0 | 0 |
| staff | banditArcher | skilled | 0 | 100 | 3.3 | 8 | 0 | 0 |
| staff | banditArcher | skilled | 1 | 100 | 3.3 | 3 | 0 | 0 |
| staff | banditArcher | skilled | 2 | 100 | 2.6 | 0 | 0 | 0 |
| staff | banditArcher | skilled | 3 | 100 | 2.6 | 0 | 0 | 0 |
| staff | armoredOrc | mash | 0 | 100 | 6.4 | 72 | 0 | 0 |
| staff | armoredOrc | mash | 1 | 100 | 5.8 | 53 | 0 | 0 |
| staff | armoredOrc | mash | 2 | 100 | 4.8 | 28 | 0 | 0 |
| staff | armoredOrc | mash | 3 | 100 | 3.8 | 18 | 0 | 0 |
| staff | armoredOrc | kite | 0 | 100 | 7.4 | 68 | 0 | 0 |
| staff | armoredOrc | kite | 1 | 100 | 7.4 | 52 | 0 | 0 |
| staff | armoredOrc | kite | 2 | 100 | 5.6 | 18 | 0 | 0 |
| staff | armoredOrc | kite | 3 | 100 | 3.7 | 12 | 0 | 0 |
| staff | armoredOrc | skilled | 0 | 100 | 7.9 | 0 | 0 | 0 |
| staff | armoredOrc | skilled | 1 | 100 | 7.8 | 0 | 0 | 0 |
| staff | armoredOrc | skilled | 2 | 100 | 5.6 | 0 | 0 | 0 |
| staff | armoredOrc | skilled | 3 | 100 | 4.1 | 0 | 0 | 0 |
| staff | ruinPack | mash | 0 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | mash | 1 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | mash | 2 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | mash | 3 | 17 | 20.1 | 98 | 10 | 0 |
| staff | ruinPack | kite | 0 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | kite | 1 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | kite | 2 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | kite | 3 | 75 | 26.9 | 71 | 3 | 0 |
| staff | ruinPack | skilled | 0 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | skilled | 1 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | skilled | 2 | 0 | - | 100 | 12 | 0 |
| staff | ruinPack | skilled | 3 | 0 | - | 100 | 12 | 0 |

## What the AFTER-B numbers say (honest reading)

Cell = win % / mean HP lost %, sword + shield, from the tables above.

* **Mash now loses or takes heavy losses in group fights at tiers 0-2, and still pays at tier 3.** Raid wave mash: tier 0 8% win / 98% lost, tier 1 42% / 92%, tier 2 100% / 51%, tier 3 100% / 20%
  (AFTER-A: 92% win / 71%, 100% / 51%, 28%, 9%). Camp: 83% / 85%, 100% / 66%, 40%, 9% (AFTER-A 49/36/23/4). Dark host: mash is beaten at tiers 0-1 (0% win) and takes 82% at tier 2, 44% at tier 3.
  Tier-scaled raid (`raidX`): mash 8% / 100%, 38% / 92%, 83% / 86%, and tier 3 100% / 57% (tier-3 gear against double the enemies). `orcRaidX` tier 3 mash 96% / 71%.
  Ruin pack (heavy end of the new interior roster, in the open): mash 0% win at tiers 0-1, 96% win but 67% lost at tier 2, 38% lost at tier 3: a troll + armoured orc is a real fight for a tier-0 hero, as intended; skilled / kite reach it at tier 1-2.
* **Tier 3 no longer trivialises mash** on scaled groups (41-71% lost) but still does on the FIXED small groups (3 bandits 4%, orc 5%, cave pack 5%). That is deliberate: a tier-3 hero should clear a 3-bandit patrol; what must not happen is
  clearing a raid by mashing. The remaining lever is group size / quality by progression (what `X` encounters show) rather than more per-hit numbers.
* **Mash runs dry:** about 12 uninterrupted light sword swings empty the pool (tested), after which it is exhausted (half damage, +4 recovery, no heavy / sidestep) until it rests; swings into air also cost 6 more ticks of recovery.
* **The scripted `skilled` player is NOT cleanly winning big groups.** Singles and small groups: 0-6% HP lost at every tier, every role, every weapon except bow/spear/staff vs the ogre (see below).
  Raid wave skilled: 29% / 81%, 13% / 89%, 63% / 43%, 75% / 28%; camp 58% / 61%, 42% / 60%, 71% / 45%, 92% / 10%. That is worse than the `kite` script (raid kite 88% / 69%, 100% / 42%, 20%, 12%) in large groups.
  This is a limitation of the script (it spends its small reserve on sidesteps and swings, and stalls when enemies queue), not a measurement that a good human would lose; the numbers should be read as "mash << kite <= skilled
  script on raids", and the skilled script needs another pass (or a human playtest) before the claim "skill wins cleanly in big fights" is made.
* **Kite is no longer free, but not solved.** Rush (a narrow, visible, dodgeable lunge, after 8 ticks of holding the gap, reach up to 7x the enemy's range) makes kiting a raid cost 69 / 42 / 20 / 12% (was 36 / 36 / 9 / 6 in AFTER-A) and the dark host
  99 / 93 / 67 / 39%. Bow kiting, free at first (camp 0% lost at every tier), now loses 46 / 22 / 11 / 3% on the camp and 83 / 43 / 19 / 11% on the raid. Single melee enemies still die in about 2 s before any rush can start (orc, clubman,
  wolf: 0% lost for kite), so the free-kite exploit survives against singles.
* **Weapons (n = 12, selected encounters):** axe has the highest cost (mash axe on the raid: 0% win at tier 0) and the best sustained effect against guards; spear mashing is harsh in groups (camp 0% win at tiers 0-1) because the tip is weak at close range and misses cost 9 ticks;
  the bow with stamina discipline is the strongest ranged option (skilled bow camp 100% win at all tiers, 2-34% lost) and bow mashing is the worst (0% win at tiers 0-1: weak up close); the staff is the weakest by far (melee x0.55, spells x1.3: skilled staff raid 17-25% win) because the simulator casts a single fire bolt, not a full spell kit.
  Mounted combat is not simulated.

Not modelled: interior movement (the ruin pack runs in the open arena), several players, healing items / the heal spell in the simulator, the death cost (tested in the regression, not in the fights).
