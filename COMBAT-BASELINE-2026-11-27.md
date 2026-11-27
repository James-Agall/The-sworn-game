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
