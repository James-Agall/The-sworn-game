# Difficulty scaling (2026-11-29)

Branch `difficulty` (off play-build e9553f5). James's request: "I want to scale the game's difficulty with the player
and the heroes so that it stays challenging, the game is also too easy at the start with too few enemies."

## 1. Design note (written before coding)

### What James chose
- Scale with ALL of: hero level + gear (weapon / armour tier, HP), number of heroes (Keep heroes, extra clan heroes)
  + party followers, army size + defences (soldiers, regiments, walls / towers), wealth (stockpiles, gold, buildings).
- Style: more enemies AND tougher ones (higher tiers, elites / captains as power grows), not pure swarms.
- Early game: more world enemies from day 1 (wolves, wandering bandits, road ambushes) and tougher early mobs.
  Early raid SIZE is left alone (no bigger early raids, no forced camp near the start).
- Menu difficulty easy / normal / hard stays a multiplier on top.

### The model
One place computes it: `shared/src/threat.ts` (every weight and curve, pure functions, shared with the client and the
sims) and `server/src/threat.ts` (gathers the inputs per clan, keeps the smoothed state, saves it).

**Power** (per clan, "power points"), the sum of five named components:

| component | what counts | weight |
|---|---|---|
| hero | the player heroes of the clan + every Keep / clan hero: 4 each, +3 per level above 1, +1.5 per gear tier point equipped (relic = 4), +1 per 20 max HP above 100 | dominant |
| heroes | (counted inside "hero": every extra hero adds its own 4+ points) + 1 per party follower | |
| army | soldiers by kind (militia 1, spearman / archer 1.5, pikeman 2, knight 2.5, cavalry 3, bishop 1, siege 2) | dominant |
| defences | 2 per tower tile, 0.5 per gate, 0.1 per wall tile (walls capped at 20) | medium |
| wealth | stock / 250 + gold / 100 + building tiles / 10, capped at 25 | lightest |

**Threat** follows power with a lag: once a second `threat += (power - threat) * (1 - e^(-dt / tau))`, tau = 1.5 game
days while rising, 0.35 days while falling (losses let it fall fast, so no death spiral). The threat used by spawns is
`min(threat, power + 5)`: it never overtakes the player by more than a whisker (unequipping before a raid gains nothing
worth having). An older save starts its threat at its current power.

**Excess** `E = max(0, threat - 10)` (10 = a fresh start: a level-1 hero with the starter sword and the starting stock
is about 8). **Threat level** from E: 0 Quiet (<12), 1 Watchful (12+), 2 Bold (30+), 3 Emboldened (60+), 4 Dread
(100+), each with a line ("Bandits grow bolder", ...).

### What scales with it
- **Night raid size**: x `1 + 0.008 E` (cap x2.0), on top of the existing day / population / camp formula and the
  difficulty spawnCount. At E = 0 nothing changes, so the early raid size is untouched.
- **Raid toughness**: every raider x `1 + 0.004 E` HP (cap +50%) and x `1 + 0.0025 E` damage (cap +30%).
- **Raid composition**: kinds unlock (and Hunger marks start) 2 days earlier per threat level; from level 2 each group
  of 3+ gets captains (8 / 12 / 16% of the group at levels 2 / 3 / 4, at least one): x1.6 HP, x1.3 damage, a bigger
  body, more gold.
- **Warbands / bandit camps**: a warband spawns with +1 member per 15 E (cap 9 -> 13) and the next one comes
  `floor(level / 2)` days sooner (min 1 day); camp raids grow with the raid size multiplier (cap grows with it); their
  mobs take the same toughness and captains.
- **World roaming enemies (new, from day 0)**: "prowler" packs (wolves; wandering bandits; from level 2 with an elite)
  live in a ring 18-45 tiles from the clan's Town Centers (or round the Solo hero), 2 packs + 1 per threat level (cap 6),
  2-3 members + 1 per 20 E (cap 6). They wander slowly, attack a hero / soldier / follower that comes within 7 tiles
  (or hits them), chase on a 12-tile leash, heal and settle when calm, and respawn out of sight once a pack is gone.
- **Road ambushes (new)**: a hero on a road 20+ tiles from the clan's Town Centers may be ambushed (chance per 5 s
  check 4% + 1% per level, then a 1.5-day cooldown per hero): 2-3 bandits + 1 per 25 E (cap 6) jump out 7-10 tiles
  away, awake. Survivors drift off and despawn once no hero is near.
- **Tougher early mobs**: the tier-1 kinds (goblin, wolf, goblin crossbowman, bandit clubman, bandit archer) get x1.3 HP
  and x1.2 damage wherever they spawn hostile (raids, warbands, camp raids, prowlers, ambushes).
- **Difficulty menu**: easy / normal / hard spawnCount, mobHp and mobDamage still multiply everything above.

### Visible
The snapshot carries `threat` (level, label, line, power, threat, the five components). The HUD gets a "Threat" row
(label; tooltip: the reason breakdown), and the dusk raid forecast adds the line ("... - Bandits grow bolder") from
level 1.

### Not touched
NPC-vs-NPC strife (strife.ts), the mines' monsters and the Castle Ruin / mini-bosses keep their own tuning. Camp
growth speed is unchanged.
