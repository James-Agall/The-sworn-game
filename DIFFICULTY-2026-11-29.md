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
| hero | the strongest hero: 4, +3 per level above 1, +1.5 per gear tier point equipped (relic = 4), +1 per 20 max HP above 100 | dominant |
| heroes | every other hero (player heroes of the clan, Keep / clan heroes) by the same formula, + 1 per party follower | dominant |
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

## 2. What was built

| file | what |
|---|---|
| `shared/src/threat.ts` | every weight / curve as named constants; pure power, smoothing, level, multipliers, snapshot + tooltip text |
| `server/src/threat.ts` | per-clan inputs (online player heroes, else the last seen; hero colonists incl. followers inside; soldiers; own tower / gate / wall tiles; stock, gold, building tiles), smoothed threat once a second, `threatInfo`, `applyThreatToMob`, save / restore |
| `server/src/prowlers.ts` | prowler packs (spawn in the ring, wander in short hops round the settlement, wake, leash, respawn, stray cleanup) and road ambushes; save / restore |
| `server/src/raids.ts` | raid size x threat; kinds / marks on the shifted day; captains; toughness; forecast line |
| `server/src/warbands.ts` | warband size / cap + threat, sooner next warband, tougher bodies + captains; camp raid size / cap x threat, shifted kinds, toughness + captains (also for abstract camp raids, via `musterRaidGroup`) |
| `server/src/sim.ts` | `updateThreat()` once a second, `updateProwlers(dt)` with the mobs |
| `server/src/saves.ts` | optional `threat` and `prowlers` in the save; reset on a new world |
| `server/src/net.ts` | fight notifier labels: "Wolf pack", "Bandit prowlers", "Road ambush" |
| `server/src/testhooks.ts` | `setProwlers` (spawning is off under COLONY_TEST_HOOKS unless set, like warbands), `threat`; `raidState` mobs carry `captain` |
| client | economy panel row "Threat: <label>" (amber at Bold, red from Emboldened), tooltip = the reason breakdown; the forecast line appends the threat line |

Changes against the design note: none in behaviour. Two clarifications: "hero" is the strongest hero and "heroes" every
other hero (so a second hero counts fully); prowler wander goals are short hops kept inside the ring so a pack drifts
round the settlement instead of walking through it.

## 3. Numbers

**Power examples** (from the regression): a fresh hero 5.5 (+ about 2 for starting stock / Town Center); level 6 with T3
sword + T3 chest (190 max HP) 32.5; a level-3 Keep hero + 1 follower 11; 1 knight + 9 militia + 1 cavalry 14.5;
3 tower tiles + 40 wall tiles 10; 1500 stock + 300 gold 9 (wealth caps at 25).

**Lag** (20 knights bought at once, power 5.5 -> 55.5): threat 19.7 after half a day, 37.1 after 1.5 days, 55.2 after a
week (never above power). Losing 15 of them (power 18): acted-on threat drops at once to 23 (power + 5), real threat
falls to 20.1 within a day.

**Raids** (real `spawnRaid`, 20 villagers, day 4): 7 raiders at a fresh start; 19 with 40 knights at threat level 4
(excess 101), 2 captains, HP x1.40 over the unscaled raiders. Day-1 raids: kinds of day 6+ never appear at low power;
25 of them over 10 raids at level 4 (unlock +8 days). Early raid sizes of a fresh start are unchanged (days 0-3: 1, 2,
2, 2 for an empty village).

**Early game**: 2 prowler packs (6 prowlers) round the Town Center from day 0, 18-45 tiles out; wolves 29 HP / 7.2
damage (was 22 / 6); at Dread 6 packs / 36 prowlers. Road ambush: 2-3 awake bandits 7-10 tiles away (more with threat).

**Difficulty on top** (same threat, day 10): easy 20 / normal 27 / hard 37 raiders; a hard wolf at excess 50: 45 HP.

**Balance sims** (pure functions, `threat-regression.mts` section B; raid = (3 + day) x pop factor 1 x threat size;
P power, T acted-on threat, L level, capt = captains in the horde):

| day | weak start (P 8) | strong hero (level +1 / 2 days, T3 by day 12) | big army (+3 knights / day from day 3) |
|---|---|---|---|
| 0 | T8 L0 raid 3 | T8 L0 raid 3 | T10 L0 raid 3 |
| 4 | T8 L0 raid 7 | P19 T16 L0 raid 7 (x1.05) | P25 T19 L0 raid 8 (x1.07) |
| 8 | T8 L0 raid 11 | P30 T27 L1 raid 12 (x1.13, HP x1.07), 3 packs | P55 T47 L2 raid 14 (x1.30, HP x1.15), 1 captain, 4 packs |
| 12 | T8 L0 raid 15 | P40 T37 L1 raid 18 (x1.22) | P85 T77 L3 raid 23 (x1.54, HP x1.27), 5 packs |
| 16 | T8 L0 raid 19 | P46 T44 L2 raid 24 (x1.27), 1 captain, 4 packs | P115 T107 L3 raid 34 (x1.78, HP x1.39), 2 captains |
| 20 | T8 L0 raid 23 | P49 T48 L2 raid 30 (x1.30, HP x1.15) | P145 T137 L4 raid 46 (x2.00, HP x1.50), 4 captains, 6 packs |

The weak start gets only the existing day / population growth plus the day-0 world enemies and tougher tier-1 mobs; a
strong hero meets a moderately bolder world; a big army meets the largest and toughest raids (but its enemy "mass" -
raid x HP x damage - stays at about 0.3-0.6 of its power, so investing still pays). A growing player always stays ahead
of the threat (checked).

## 4. Tests

- New: `server/threat-test.mjs` (in-process `server/threat-regression.mts`, 53 checks: power components, smoothing / lag,
  fall after losses, raid size / composition / captains / toughness at low vs high power, unchanged early raids, the
  forecast line, prowlers from day 0 (count, ring, wander round the settlement, wake + toast, respawn, more at Dread, off
  in tests), road ambushes (spawn, distance, toast, cooldown, leave, none near home), early toughness, captains,
  difficulty multipliers, save / load and older saves, the balance sims). Stable over 7 consecutive runs.
- Updated (deliberate rebalance, expectations now include the early toughness / threat): `difficulty-test.mjs`,
  `hunger-roads-test.mjs`, `mob-kinds-test.mjs` (reads the threat per night: the hero's kills raise its power),
  `warbands-test.mjs` (camp raid size x the threat multiplier, read from the new `threat` hook).
- Results on the branch: threat, raid-cap, raid-forecast, raid-march, raid-morale, raid-timing, raid-waves, difficulty,
  mob-kinds, hunger-roads, followers, save-load, smoke, village-people, autosave-rotation, battle-discipline,
  combat-line, player-combat, army-damage, cavalry-siege, clans, fortifications, gates-walls, moats, post-castle-goals,
  creative, fight-notifier, hero, interior-drops, snapshot-delta, solo-opening: PASS.
- Failing identically on base e9553f5 (pre-existing): camp-hearth, camp-templates (4), goals-castle (Castle Ruin
  layout), streaming-abstract (2), streaming-world (3), warbands W / M / S (timing; flaky on base too).
  hunger-roads "knights stand" and formation (C) failed once each on the branch and passed on rerun (map-dependent
  placement / the nearest settlement guard as the target; no threat code runs there).
- `npx tsc --noEmit -p .`: server and client clean.

## 5. Assumptions (kept from the lead, stated to James)

1. Threat tracks power with a lag (rise tau 1.5 days) and never acts above power + 5.
2. Wealth is the lightest component and capped at 25; heroes and army dominate.
3. Losses let threat fall fast (tau 0.35 days, and the + 5 cap at once): no death spiral.
4. Visible threat level with a reason breakdown: economy-panel row + tooltip, and the forecast line from level 1.
5. Balance shown with the in-process sims above (no browser on this machine; James checks in the browser).
Also: early raid size untouched (threat is 0 at a fresh start); NPC strife, mines, Castle Ruin and mini-bosses keep their
own tuning; scripted tests (COLONY_TEST_HOOKS) get no prowlers / ambushes unless `setProwlers`.

## 6. Manual checklist for James (browser)

1. New game (Normal). Economy panel: a "Threat: Quiet" row under Food. Hover it: "The wilds are quiet. Your power ...
   (hero 5.5, ...)".
2. Day 0: ride 20-40 tiles out from the Town Center. Within a minute or two you meet a wolf pack or bandit prowlers
   (2-3); within ~7 tiles they attack with a toast "A wolf pack closes in" / "Bandits on the prowl attack".
3. Fight them: wolves should feel noticeably tougher than before (29 HP instead of 22). Walk away: they give up after
   ~14 tiles, walk back, heal and wander on.
4. Kill a whole pack; a few minutes later a new one roams somewhere out of sight (2 packs at Quiet).
5. Build a road out 25+ tiles (or use a world road far from home) and walk it: now and then "Ambush! Bandits spring
   from cover on the road" with 2-3 bandits close by. A second ambush on the same hero waits ~1.5 days.
6. Night 1-3 raids: same size as before for a small village (forecast "Tonight: a small raid ...").
7. Recruit / train ~15-20 soldiers or level the hero with gear. The Threat row rises over a day or two (tooltip:
   "rising to meet your strength"); at Watchful the forecast ends "- Eyes watch your walls", at Bold "- Bandits grow
   bolder" and the row turns amber.
8. At Bold or above, check a raid: bigger, a few larger "captain" raiders (bigger body, much more HP), higher kinds
   earlier than usual (orcs / skeletons on early days).
9. Lose most of the army in a fight: within the next day the Threat row drops back ("falling after your losses") and
   the next raid is smaller.
10. Save, reload: the Threat row shows the same level; prowlers are where they were. Load an older save: it starts at
    its current power (no jump to Dread). Switch Easy / Hard in the menu: raids and prowler packs shrink / grow on top.
