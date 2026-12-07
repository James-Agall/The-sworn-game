# Change queue (2026-12-06)

Everything James has asked for in the "make it less boring" session, in build order. Rule: population and farming first,
then cheapest first. Each item is its own branch off `clay-pit-anywhere`, tested with the matching `npm test -- <filter>`
and `npm run smoke` before it is called done. Numbers are starting points, untested in play.

Effort: XS under an hour, S a few hours, M about a day, L two or three days.

## Build order (updated 2026-12-07; ids stay fixed, only the order changes)
Rule: population and farming first, then cheapest first, then the big systems. Combat moved up because it is felt in every fight.
All of it is built by Codex, one item at a time, on its own branch; Claude reviews each (see `HANDOVER-QUEUE-CODEX-2026-12-07.md`).

| Step | Id | Change | Size |
|---|---|---|---|
| 1 | Q2 | Livestock breed faster | XS |
| 2 | Q3 | Orchard zone + Orchard Lodge | M-L |
| 3 | Q4 | Church costs more | XS |
| 4 | Q5 | Hero heals to 70%, fully in a bed | S |
| 5 | Q6 | Real rewards (goals, mini-bosses, ruins, camps) | S-M |
| 6 | Q13 | Combat overhaul | L |
| 7 | Q7 | Crafter spine, trade tools, work orders | M-L |
| 8 | Q8 | Permanent villager death | M |
| 9 | Q9 | Dawn draft | M |
| 10 | Q10 | Home zone: self-built houses and streets | L |
| 11 | Q11 | Blood Night | L |
| 12 | Q12 | Villager stories | L |

## Done

| # | Change | Notes |
|---|---|---|
| 0 | Clay Pit can be placed anywhere; water within 3 tiles makes it faster (20 s vs 35 s a batch) | Branch `clay-pit-anywhere`, uncommitted. Type-check clean; `pottery` and `industry-extra` pass. `agri-extra` fails the same way on the original code (null snapshot at start-up), unrelated. Fixes the Bloomery soft-lock (Bloomery -> 8 bricks -> Kiln -> clay -> Clay Pit). |

## Queue

### Q1. Population: bigger caps, easier growth (S) - DONE 2026-12-06, committed (eefdbf32)
Mostly constants in `server/src/constants.ts`. Starting values:
- Town Center base population 12 -> 16 (`TOWN_CENTER_BASE_POPULATION`).
- Settlement tier caps 20/30/40 -> 30/50/80 (`SETTLEMENT_POP_CAP_BY_TIER`); Keep +10 -> +15 per level.
- House upgrade costs (`HOUSE_UPGRADE_COSTS`, `canAffordHouseUpgrade` in `construction.ts`): drop the grain / meat / fruit /
  clothes / tools / luxury goods. Cottage -> Big House about 25 wood + 10 rock; Big House -> Level 2 about 40 wood + 20 rock + 2 clothes.
  (The upgrade-in-place already exists; its goods cost was the real bottleneck.)
- Immigrants 3 -> 5 a week (`IMMIGRANTS_PER_WEEK`), minimum happiness 25 -> 15.
- Births 30% -> 45% per couple, cooldown 5 -> 3 days, children mature in 4 days instead of 6.
- Prisoners per camp [2,4] -> [3,6], distance bonus max +3 -> +4.
- Refugee overflow: freed prisoners with no free bed join anyway, up to +6 over the cap for 2 days, then need a real bed
  (`people.ts admitPrisoners`; a saved field and a toast).
- Tests updated and passing: `settlement-pop`, `economy-goods`, `houses-barns-castles`, `upgrades-church`; `npm run smoke` 35/35;
  server type-check clean. NOT yet run: the village / people suites (births, immigrants), full `npm test`.
- Refugee overflow shipped simplified: freed prisoners may exceed the cap by up to `REFUGEE_OVERFLOW` (6) people; nobody is
  evicted later (no 2-day expiry). Say if you want the expiry added.
- Note: the Level 2 House still needs 4 roof tiles (a Kiln product) from the progression tree, on top of the new raw-material cost.
- Test runner gotcha: killed or timed-out runs can leave servers on ports 31000-31050; a later run then talks to the stale server
  and reports "Server is not fresh". Kill those PIDs and rerun.

### Q2. Farming: livestock breed faster (XS)
- `shared/src/animals.ts`: `BREED_CHANCE` about doubled (chicken 0.6, cow 0.25, pig 0.45, sheep 0.3, horse 0.2),
  `BREED_MIN_HAPPINESS` 60 -> 50. Winter stays a no-breed season.
- Test: `npm test -- animals`.

### Q3. Farming: Orchard zone + Orchard Lodge (M-L)
- New zone kind `orchard` (painted like a growing zone). Trees on a checkerboard so painted tiles stay walkable; each tree
  has a planting day, so yield follows the existing age curve (`ORCHARD_YIELD_BY_AGE`).
- New building **Orchard Lodge**: staffed by **Orchardists**, who pick ripe trees in every orchard zone within its
  radius (like Farm Plots linking to a Barn). Levels add keepers and radius. Reuses `updateZoneWorker` with a new "pick" job.
- Several fruit kinds, each ripe in its own season; frost can hit blossom (`frostCrops` already exists).
- No migration of old saves (James: not needed). The old per-tile Orchard farm is retired.
- Touches: `shared/src/zones.ts`, `server/src/zones.ts`, `construction.ts`, `progression.ts` (worker role), client Zones tab and
  overlay, save/restore.
- Tests: a new orchard zone test; `agri` and zone suites.

### Q4. Church costs more (XS)
- Flat cost: 15 wood -> 60 wood + 40 rock + 25 gold (`shared/src/buildings.ts`, `construction.ts:638` `CHURCH_WOOD_COST`).
  Needs gold in the cost path and the client cost label.

### Q5. Hero heals passively: to 70%, fully in a real bed (S)
- Natural regen already exists (`herolife.ts stepNeeds`): 0.5% of max HP a second, only when fed, rested and unhurt for 8 s.
- Change: cap normal regen at 70% of max HP; in a real bed (a bedroom bed, not the "sit down" toggle) heal to 100%.
  The calm timer stays. Open check: find the bed / bedroom test in the modular building code (`rooms.ts`).
- Church, spells, infirmary and food still matter above 70%.

### Q6. Real rewards for goals, mini-bosses, ruins and camps (S-M)
- Replace the `[PLACEHOLDER]` goal rewards in `shared/src/endgame.ts` and the flat gold per kill with unique loot: relics,
  blueprints, spell tomes, plus a bigger prisoner count at camps worth clearing.
- Mostly data in the goal and mini-boss tables.

### Q7. Crafter spine: every item made by a crafter (M-L)
Idea from the Stonehearth comparison: each station's key tool is made by the previous crafter, so the chain is visible and
nobody hand-crafts. Nothing is built yet; numbers are starting guesses.

FULL PLAN AND PARALLEL WORK SPLIT: see `HANDOVER-CRAFTING-2026-12-07.md` (Package A crafter data, B work orders and crafter
growth, C client UI and art for Codex, D checks). Soft-lock audit: `npx tsx scripts/progression-audit.mts` (passes today).
Chokepoints (Kiln, Bloomery, Blacksmith) stay as they are. Starter kit becomes axe, pick, knife, shovel, plow, hoe, can, 8 seeds.

Decided (James, 2026-12-07):
- Two new crafter buildings: **Carpenter's Shop** (wood tools and fittings) and **Mason's Yard** (stone tools and fittings).
- Food and seeds move to crafters too. No hero hand-crafting remains.

Plan:
1. New artisan stations `CarpentersShop` (profession `carpenter`) and `MasonsYard` (profession `mason`) in `shared/src/progression.ts`
   (`buildings`, `stations`, `PROFESSION_LABEL`, `PROGRESSION_BUILDING_LABEL`), `construction.ts` placement, build menu in
   `client/src/tools.ts`, sprites (reuse an existing workshop look at first). Recipes work like the Kiln's (`stationRecipes`).
2. Move every `station: "hand"` recipe to a crafter:
   - Carpenter: wooden shovel, wooden plow, carpenter's tools, hoe, watering can, milk pail, timber props, bellows, air vent, bucket pump, miner's lamps.
   - Mason: stone axe, stone pick, stone knife, scythe, shears, millstone.
   - Kiln: clay oven. Mill: gruel and wheat/hemp seed sorting. Forager's Hut: dried herbs. Brewery: hop cuttings.
3. Loop back: the Blacksmith forges an iron axe, iron pick and iron shovel (kept in store like `bronzeTools`; about +35% to
   woodcutters, miners and diggers; combined with bronze tools capped near +45%). A worker level 3 perk gives a Fine-grade chance.
4. Progression panel: each building and item shows "Made by" and "Next opens" (client label from `requires` and `recipes`).
5. Chain after the change: Lumberjack -> Carpenter -> Clay Pit -> Kiln -> Bloomery -> Blacksmith (iron tools back to the start);
   Quarry -> Mason -> Mill / Stamp Mill.
6. Tidy: fix the stale water comment at `progression.ts:407`; add a test that every `requires` item has a crafter recipe
   reachable from the start state (no soft-locks).
7. Tests: `pottery`, `industry-extra`, `progression`, `economy-goods`, plus a new `crafter-spine` test; `npm run smoke`.

Assumptions (check these):
- A1. Both new buildings are open from the start (need only the stone axe / stone pick already in the kit), so day 1 is not blocked.
- A2. Each costs about 20 wood (+10 rock for the Mason), one worker at level 1, upgradeable like other stations.
- A3. Crafters work from the shared stockpile, like the Kiln: no hauling by hand.
- A4. Worker speed (level 1 slow, +25% a tier) applies, so early tools take about 30-60 s each.
- A5. Stations with a `cap` of 1 (plow, shovel, oven) stop once one is in store, so they don't flood the stockpile.
- A6. The hero's own personal-craft menu loses these recipes; it keeps cooking and the garden dishes (not in this scope).
- A7. Old saves are not migrated (as agreed for Q3).
- A8. Existing tests that call a hand recipe will need updating to build the crafter first.
- A9. Iron tool numbers (+35%) and the +45% cap are untested guesses.

Open questions:
- Q7a. Day-1 tools: keep the starter kit (axe, pick, knife, hoe, can, seeds) and let the first crafter make replacements
  (recommended), a bootstrap crafter at the Town Center, or keep stone tools hand-knapped. NOT yet answered.
- Q7b. How do you build a Carpenter's Shop? (asked by James) It does not exist yet. Plan: it appears in the build menu like the
  Kiln, gated by the stone axe only; you place it, pay wood from the stockpile, then assign or auto-assign a worker.
- Q7c. Should a worker keep their profession XP if moved from the Kiln to the Carpenter, or restart? (default: separate XP per profession, as now)

### Q8. Stakes: permanent villager death (M)
- Named villagers can die for good; a memorial line in the Chronicle; happiness hit; feeds the next raid forecast.
- Tests: village / people regression.

### Q9. Dawn draft (M)
- At dawn after a Blood Night (or every 3-4 days) pick 1 of 3 boons or edicts, most with a drawback. About 10 to start.
  New `server/src/draft.ts`, saved, client picker panel in the parchment style.

### Q10. Home zone: villagers build their own houses (L)
- Painted home zone is divided into lots along **organic streets 4 tiles long with gaps between them**.
- A villager with no bed claims a lot and builds a house, paying wood and rock from the **shared stockpile**; builders help.
  Roads connecting the streets to the road network are laid by builders after the houses.
- **One uniform house look per level** (Cottage / Big House / Level 2). Self-built houses never use the hobbit hole or other
  styles; those stay as the player's own-home choices.
- Upgrades happen **only when you click** (never automatic).
- Free lots count as room for immigrants. Never build over walls or gates; warn about lots outside the wall;
  reserved tiles stay empty; pause toggle for building.
- Reuse the layout code in `shared/src/organicTowns.ts` and `cityDistricts.ts`. Split into 10a lots and houses, 10b roads.

### Q11. Blood Night: the big raid (L)
- Every 7th day, not ending the game. Size is a multiple of normal raids and grows each cycle, with an elite captain.
- Themes: ram siege, arson, warchief's banner (kill the banner and the raid breaks). More later.
- Forecast and countdown (`raidForecast.ts`, `raidWarning.ts`, crier, Chronicle), HUD marker and red-moon tint.
- Aftermath: relic or blueprint drop, a refugee wave if no villager died, burnt buildings on failure but no reset.
- Creative-mode hook to trigger it on demand. Tests: `raid-forecast`, `raid-waves`, `raid-cap` plus a new `bloodnight` test.

### Q12. Villager stories drive play (L)
- Rivalries, requests and romance trigger crises and quests; LLM talk gives rumours pointing at the next ruin or boss.

### Q13. Combat overhaul: readable, fair, impactful (L) - planned 2026-12-07, nothing built
James: combat is "shit and unintuitive". Wants deliberate / skill-based AND squad-based. Complaints: controls; no impact or
feedback; heavy elites "mog" him while everything else is easy to dodge; the player's bow "plays like a spear" (cannot hit
anything); enemy archers are stupid and "worked better before"; spears are finicky. Controls decision: **combat stance**.
Findings (from `shared/src/combatRules.ts`, `shared/src/enemyCombat.ts`, `server/src/duelCombat.ts`, `client/src/playerCombat.ts`):
- Every enemy blow on a hero is multiplied by `ENEMY_DUEL_DAMAGE_MULT` 1.35 (Phase B), and the elite's heavy cleave is a ~115 degree
  cone, 0.8 s wind-up, 1.7x damage, every 2nd attack, not blockable (a parry window of 0.2 s or a 0.25 s i-frame sidestep that
  costs 16 stamina). Light attacks are narrow and easy to walk out of: a difficulty cliff, not a curve.
- Bow is an instant hit-scan line (arc .12, nearest target on the line), no visible projectile: it plays like a spear.
  Spear lane is a thin line (half width 7 px), a miss adds 9 recovery ticks, and the sprite only faces left or right.
- Enemy archers flee when the hero is inside 50% of their range and retreat under 55%: they kite forever. Introduced by the
  combat-depth commits a6fd5b36 and 23fb4e1a (after e77830a7 where James says they worked better).
- Hit-stop exists only for shove results; no hit stop, sparks, knockback or damage numbers found for normal weapon hits (client
  `playerCombat.ts`; other client files not fully searched). Right mouse is also the RTS order button.
Plan:
1. Combat stance: wield a weapon -> left click attacks (hold = heavy), right click guards, Space / Shift dodge; weapon away ->
   build and order controls return. On-screen strip shows the keys. No right-click clash.
2. Impact pass: hit stop and sparks on every hit, small knockback, enemy hit flash, damage numbers, weapon sounds, light shake.
3. Readable aim: aim arc / line on the hero, soft aim assist toward the nearest enemy in a cone.
4. Fair heavies: stronger, coloured elite telegraph with a sound cue; lower ENEMY_DUEL_DAMAGE_MULT; shorter dodge cooldown or cost;
   widen parry and sidestep windows by the connection's round trip (latency forgiveness).
5. Bow: a visible arrow with travel time and a drawn aim line; fewer penalties up close. Spear: wider lane, smaller miss penalty.
6. Enemy archers: stop endless kiting (flee only briefly, then plant and shoot; telegraphed shot), restore the pre-combat-depth feel.
7. Squad layer: the hero staggers or breaks an elite's guard, soldiers finish it; hotbar commands (focus, hold, rally); ties to Blood Night (Q11).
Tests: `combat-depth`, `combat-line`, `combat-sim` suites, a new stance test, `npm run smoke`.

## Open item
- "Where are the prisoners in this camp" (interior camp): not yet answered for James's actual game. The code puts two
  cages on the east side of the standard bandit interior (about x=26 and 29, y=6) and they only open once nearby guards are
  dead. Needs a look at the running game (Chrome extension was not connected) or a screenshot.
