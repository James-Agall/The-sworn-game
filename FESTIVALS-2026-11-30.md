# Festivals and market days (2026-11-30)

Branch `festivals` (off `play-build` 7fcb350 + 085231e, SPRITES.md #117). James's village idea 4: festivals called
from the Hall, costing food / goods, at most one a season: a harvest feast (autumn), a midwinter fire (winter), market
day (any season: traders come, better prices), and archery / strength / sparring contests run as quick resolved
events on the CURRENT combat system (not the unmerged combat-depth branch). The hero and villagers can enter; the
outcome comes from stats and skills with some luck. Rewards: colony happiness, villager opinion, a chance of new
settlers, better prices on market day. Announced by the town crier and the Chronicle. Festival props stand around the
Hall while it runs and are cleaned up after.

## Design (written before the code, from what the code has)

### What exists and is reused
- The Hall: the Town Center (and its Castle levels) and the Keep. Their building panel already carries a Town Center
  row (the levy's Call to arms, `BuildingInfo.levy`); festivals get a row of their own there (`BuildingInfo.festival`).
- Calendar: `shared/src/calendar.ts` (4 seasons of 7 days; `calendarOf`, `SEASON_LABEL`), the server clock
  `calendar.ts calendarDayNow`. "One a season" is keyed by year and season.
- Town crier: `crierAnnounce(clan, kind, text, { key, at })`; every call is also a Chronicle line (`chronicle("crier")`).
  A new crier kind `festival` (called at once, rate-limited like `ruling`).
- Villager opinion: `village.ts addOpinion` on every named villager (`namedVillagers`), traits (greedy / devout /
  brave / gossip).
- Happiness: `colonists.ts colonyHappinessParts` (a new `festival` term, like the court's `court` term).
- Settlers: `people.ts` dawn immigrants (needs a free bed in a settlement); the immigrant spawn is now one exported
  function `welcomeImmigrant(stats, why)` used by both.
- Combat numbers for contests: `units.ts unitStats` / `guardStats` (HP, damage per kind and castle level),
  `heroes.ts weaponDamageMult` / `armourDamageTakenMult` (gear tiers), the hero profile (`level`, `stats.maxHp`,
  `damageMult`, `damageTakenMult`, equipped weapon kind incl. bows, class), hero skills (`hunting`, `woodcutting`,
  `mining` by XP), worker levels (`progression.ts workerLevel`).
- Trade: settlements' `tradeWithSite` and the client's Trade panel (`BuildingInfo.trade`). Market day reuses both: the
  Hall's panel gets a `trade` block marked `market`, and `tradeWithSite` aimed at the own Hall goes to the market.
- Props: nothing on the map changes. The props are a per-player snapshot field (`festival`), drawn by the client in
  the depth-sorted world layer (like livestock and town pets) from existing art, with optional painted files.

### Data
- `server/src/festivals.ts` module state, saved as `festivals`: per clan the season of its last festival, festival
  moods (points until a game day), the last outcomes; the running festivals (one per clan at most): kind, the hall's
  anchor, start / end tick, props, contestants, the market's sales and purse.
- Tuning, kinds, costs and text: `shared/src/festivals.ts` (`FESTIVALS`, `FESTIVAL`, export `@colony/shared/festivals`).

### Flow
1. Click your own Town Center / Castle / Keep: the Festivals row shows the season ("Autumn: one festival a season
   (not yet held)"), one button per kind with its cost (greyed with the reason when it can't be called), a "Hero
   enters contests" toggle and the last outcomes.
2. Calling (`callFestival`): refused while one runs, once this season's festival was held, out of season (harvest
   feast: autumn; midwinter fire: winter), during a raid on the clan (`nightlyRaidActive`), when the stores are short,
   and for a contest with fewer than 2 contestants. Otherwise the cost is paid, props are placed, contestants are
   picked, the mood starts, the crier calls "By the lord's leave, ...", the clan gets a toast.
3. While it runs (90 s to 5 min): the props stand; on market day the Hall's Trade button opens the traders' stalls.
4. At the end (`updateFestivals`, once a second): contests are resolved, every named villager's opinion moves, a
   settler may arrive, the outcome is kept, the crier calls it, the props go. A festival whose hall is lost ends at once.

## What was built

As designed. Files:
- `shared/src/festivals.ts` (new): kinds, `FESTIVALS` (label, blurb, season, cost, duration, mood, opinion, settler
  chance, props, crier lines), `FESTIVAL` tuning, `festivalCostText`, `FestivalPanelInfo`, `FestivalSnapshot`,
  `marketUnitPrice`.
- `server/src/festivals.ts` (new): calling and its rules, costs (food from the fullest of grain / meat / fruit),
  prop placement, contest scoring and resolution, the ending (opinion, settler, crier), the market (panel and trades),
  the Hall panel row, the snapshot field, save / load, a test hook for the luck (`setFestivalRoll`).
- Hooks: `sim.ts` (`updateFestivals` once a second, `festivalsDawn`), `saves.ts` (`festivals` field, reset, restore),
  `colonists.ts` (happiness term `festival`), `construction.ts` (`BuildingInfo.festival`; `trade` on market day),
  `index.ts` (`callFestival` message, a tile action: own buildings only; `tradeWithSite` at the own Hall goes to the
  market; the `festival` snapshot field), `people.ts` (`welcomeImmigrant` exported, the dawn immigrant uses it),
  `zones.ts` (`tileInZone`: no props on fields / pens / stockpiles).
- Shared types: `BuildingInfo.festival`, `BuildingInfo.trade.market`, the `callFestival` client message, the snapshot's
  `festival`, crier kind `festival`.
- Client: `client/src/festivals.ts` (new): the props layer (stand-in art, optional painted files, the bonfire's
  flicker); `client/src/main.ts` wires it to the snapshot; `client/src/game/buildingPanel.ts` + `client/index.html`:
  the Festivals row (season, running festival with a countdown and contestants, one button per kind with icon and
  cost, the hero toggle remembered per browser, recent outcomes) and the Trade panel's market wording. Guide:
  villagers topic, new section "Festivals and market days". No new controls (`bindings.ts` unchanged).

## Kinds (`shared/src/festivals.ts` FESTIVALS)

| Kind | Season | Cost | Runs | Mood (days) | Opinion | Settler chance | Props |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Harvest feast | autumn | 40 food | 3 min | +8 (3) | +4 | 60% | 2 feast tables, maypole, 2 bunting, 2 lanterns, crates |
| Midwinter fire | winter | 30 wood, 20 food | 3 min | +8 (3) | +4 (devout +2) | 40% | bonfire, 3 lanterns, 2 bunting, feast table |
| Market day | any | 20 food, 10 gold | 5 min | +4 (2) | +2 (greedy +2) | 40% | 4 stalls, 2 crates, 2 bunting |
| Archery contest | any | 15 food, 20 gold purse | 90 s | +5 (2) | +2 (brave +2) | 25% | 3 targets, 2 bunting, maypole |
| Contest of strength | any | 15 food, 20 gold purse | 90 s | +5 (2) | +2 (brave +2) | 25% | 2 stones, crates, 2 bunting, maypole |
| Sparring tourney | any | 15 food, 20 gold purse | 90 s | +5 (2) | +2 (brave +2) | 25% | ring, 2 bunting, 2 lanterns |

- One festival per clan per calendar season, any kind. "Food" is grain + meat + fruit, taken one unit at a time from
  the fullest (keeps the variety that happiness counts).
- Mood: colony happiness points from the call for `moodDays` game days (the `festival` term).
- Opinion: every named villager of the clan, when it ends (no gossip spread: everyone was there). Reason "the harvest
  feast at the hall".
- Settler: one immigrant (the dawn immigrant's rules: the least crowded settlement with a free bed), "drawn by word of
  the harvest feast"; it is village news for the crier's dusk digest.

## Contests (quick resolved, current combat)

Contestants: the hero first when "Hero enters contests" is on, then the colony's best by the contest's skill, up to 8:
grown people (named villagers, workers) and soldiers of the clan (not children, wagons, siege engines, levies,
summons). Skill (before luck):

| Contest | Hero (player or recruited hero) | Colonist |
| --- | --- | --- |
| Archery | 4 + 1.5 x level + 2.5 x Hunting level + 6 with a bow + 4 for a marksman | archer 8 + 2 x (castle level - 1) + weapon tier; hunter 6 + 2 x worker level; soldiers 3; others 2 |
| Strength | 4 + 1.5 x level + max HP / 25 + 1.5 x (Woodcutting + Mining levels) | max HP / 25 + 4 for lumberjacks, miners, builders, knights, pikemen, cavalry + 1.5 x worker level + soldier damage / 6 |
| Sparring | sqrt(max HP / damage-taken mult x base damage x damage mult) | soldiers sqrt(unit max HP / armour mult x unit damage x weapon mult) (castle level, gear tiers, revive penalty); civilians fight with fists (half a militiaman's damage) |

Luck: each round a contestant scores skill x (1 +- 0.35, uniform). Archery: three ends, summed (a podium of points).
Strength: two lifts, summed (lbs). Sparring: knockout bouts, best seed against worst; P(a beats b) = a^1.5 / (a^1.5 +
b^1.5); an odd one out goes through. No one is hurt (blunted weapons).

Results: a villager champion gets +6 opinion ("you crowned them champion of the archery contest") and the purse; if
the hero wins, the purse goes back to the stores and every villager gets +2 more ("the archery contest, which you won
yourself"). The crier calls the winner and the podium / the last bout.

## Market day

Visiting traders at the Hall for 5 minutes. The Hall's Trade button opens their stalls (the usual trade panel, titled
"Market day: visiting traders"): all nine trade goods, prices 30% better than neutral (buy at base x 1.4 x 0.7, sell at
base x 0.6 x 1.3; each unit moves the price 1%), 30 of each good to buy, they buy up to 30 of each, purse 300 gold
(grows with what you buy). Buy stays above sell, and no settlement tier can be played against it (vassal buy 0.91 x
base > market sell 0.78 x base; market buy 0.98 x base > vassal sell 0.81 x base). The outcome line says how much you
bought and sold.

## Props (client)

Placed by the server on free ground round the hall: Empty tiles, not site grounds, not in a zone, 2-8 tiles from the
hall's footprint, at least 2 apart, spread round the compass (each prop takes the nearest free spot in the next eighth).
The client draws them bottom-centre on their tile in the depth-sorted world layer. Art: the wanted files under
`/sprites/festival/` (SPRITES.md #117 lists every name), stand-ins now:

| Prop | Stand-in |
| --- | --- |
| bunting | `structure/extra/banner_red.png` / `banner_blue.png` |
| maypole | `structure/extra/banner_post_blue.png` |
| feast table | `structure/extra/table_long.png` |
| bonfire (flickers) | `campfire0-3.png` |
| lantern | `structure/extra/lantern.png` |
| market stall | `structure/extra/stall_market_red.png` / `stall_market_blue.png` |
| goods | `structure/extra/market_crates_small.png` |
| archery target | `archeryRange.png` (scaled down) |
| strength stone | `fx-boulder0.png` |
| sparring ring | `structure/extra/armor_stand.png` |

Panel icons: `/sprites/festival/icon_<kind>.png`, stand-in `icons/festival.png`.

## Tests (actual results, 2026-11-30)

- `npm test -- festivals`: **PASS, 88 checks** (`server/festivals-regression.mts` via `server/festivals-test.mjs`,
  in-process, no server): A the Hall row (own Town Center only, through `buildingInfoFor`); B seasons (harvest feast
  autumn only, midwinter fire winter only, one a season, the next season opens), not during a raid, one at a time;
  C exact costs (food from the fullest first), refusal with the reason and nothing taken; D props on free ground (not
  on a house, the hall or a field zone), 2 apart, round the compass, the snapshot sent once and cleared at the end;
  E happiness +8 while the feast runs, crier call, toast, countdown; F the end: every villager +4 (greedy +2 more at
  market), crier, outcome kept, the mood gone after its days, a settler with roll 0 and none with 0.99; G contests:
  the right people enter, the hero when entered, a T3-geared knight beats a bare knight ~70% of 300 bouts, an archer
  beats a farmer 100%, the hero with a bow wins 100% vs 55% without, sparring knockout rounds, the champion's +6 and
  purse, the hero's win returns the purse and lifts everyone; H market: Trade at the hall, better than neutral prices,
  buy / sell, stock, cap and purse, prices move, after the market the hall trades no more; I two clans; S save / load
  (a running market and a contest field come back and end after the load; an older or malformed save loads clean).
  Passed on 25 more seeds in a row (`FESTIVAL_SEED=101..125`).
- Live wire check (scratch server on a private port, scratch save dir; not committed): `buildingInfo` on the Town
  Center carries the row; `callFestival` marketDay gives the toast, the snapshot's `festival` with 8 props, the
  market Trade block; `tradeWithSite` at the hall sold 5 tools to the traders; a second call is refused to the
  sender; fast-forward to the end: the snapshot clears, the end toast and both crier calls arrive.
- `server` and `client` `npx tsc --noEmit -p .`: clean.
- Neighbours on this branch: court, crier, village-people, romance, guide, difficulty, smoke, save-load, clans,
  followers, happiness-militia-tavern, named-roles, threat, trade, render-depth: **PASS**. crier-regression's count
  of crier kinds was updated 9 -> 10 (the new `festival` kind).
- ground-items: FAIL ("despawn: still there 60 ticks short of 33720"); **the same line fails on the base 085231e**
  (checked in a temporary worktree): pre-existing, not touched.

## Assumptions

- "The Hall" = your own Town Center, its Castle levels, or a Keep (the buildings whose interior is the hall). The
  Knight Post (also a hall interior) is a barracks in the panel and has no Festivals row.
- One festival per clan per calendar season, any kind (a harvest feast uses up autumn's festival).
- Contests are resolved when they end (90 s), not bout by bout on the map; the contestants keep working meanwhile.
- The hero entering is a panel toggle (remembered per browser) rather than a question per call.
- "Traders come" = their stalls (props) and the market trade at the Hall; no trader units walk in.
- A festival needs no hero near the Hall; the market can be used from the Hall panel anywhere.
- No old-save migration: a save without `festivals` loads with none held (James starts new games).

## Manual checklist for James (about 10 minutes)

Run this branch on private ports with a scratch save dir (never touches :8080 or your saves):

```bash
cd ~/projects/the-sworn-game-village
SAVE=$(mktemp -d); echo "saves in $SAVE"
(cd server && PORT=32110 COLONY_SAVE_DIR=$SAVE npx tsx src/index.ts) &
(cd client && VITE_SERVER_URL=ws://localhost:32110 npx vite --port 32111 --strictPort)
```
Open **http://localhost:32111/**, start a new game (a Creative game lets you jump seasons: Creative panel > Season).
Stop with Ctrl+C, then `kill %1` for the server.

1. Click your Town Center: a "Festivals" row under the levy row: the season line, six buttons with costs. In spring
   or summer the Harvest feast and Midwinter fire are greyed (hover: "Only in Autumn" / "Only in Winter").
2. Click **Market day**: a toast "Market day at the hall: it runs for 5 minutes", within seconds the crier calls
   "By the lord's leave, market day at the hall!". Look around the Town Center: market stalls, crates and banners
   on the grass (not on buildings or fields).
3. The panel now shows "Market day under way (4:5x left)" and a **Trade** button: it opens "Market day: visiting
   traders" with prices; sell 10 of something, buy 1 of something: the toast says "Market day: sold ...".
4. Every other festival button is greyed ("Market day is under way"). Wait 5 minutes (or fast-forward): the props
   vanish, toast "The market day is over: the traders packed up their stalls; you bought ...", the crier calls it,
   the panel lists it under the buttons, and every button says "One festival a season: the next in ...".
5. Click a villager: "+2 the market day at the hall" in their card (greedy ones +4).
6. Next season (Creative: Season button, or play on): switch **Hero enters contests: yes**, call the **Archery
   contest**: three targets by the hall; the panel lists the contestants (you first). After 90 s: "X won the archery
   contest ..." with a podium of points. Try **Sparring tourney** in another season: the outcome names the bouts.
7. Autumn: **Harvest feast** (feast tables, maypole); Winter: **Midwinter fire** (a flickering bonfire). Afterwards,
   sometimes "... arrives from afar, drawn by word of the harvest feast, and settles in ...".
8. Save while a festival runs, load it: the props are back and it still ends on time.

Things to judge by eye: are the stand-in props readable (the archery target is the whole Archery Range scaled down),
is the Festivals row too tall in the building panel, do the props crowd paths around the Town Center.

## Open issues
- Villagers do not walk to the Hall or dance / cheer (no poses yet: SPRITES.md #117); the festival is props, toasts,
  the crier and the effects.
- Props do not block movement and are not saved as tiles: someone may build on a prop's tile during a festival (the
  prop stays drawn there until the festival ends).
