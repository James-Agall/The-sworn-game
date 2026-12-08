# Plan: one worker runs several stations, then specialises as the village grows (2026-12-08)

Status: PLAN, nothing built. Waiting on James's answers (section 6).

## 1. How it works today (read in the code)
- One person holds one post: a single tile (`postX`, `postY`). The profession comes from that tile.
- A crafter picks the first ready recipe at their own station (`server/src/progression.ts` `updateStationWork`), following
  that station's Auto / Make N / Keep N orders. With nothing ready they stand idle.
- Inputs come straight from the shared store, so there is no carrying step between stations.
- XP is kept per profession (collier, smelter, smith). Trade tools are needed per station.
- A new village starts with 10 people, so staffing Charcoal Burner + Bloomery + Blacksmith costs 3 of them, and each is
  often idle waiting for the one before.

## 2. Proposal
- **Fields.** Group stations that belong together. A worker belongs to a field and covers several of its stations.
- **Rounds.** The worker finishes a batch, then picks the next most needed job among their stations, walks there and
  works it. Walking is the natural cost of covering several stations.
- **Growth.** When there is more work than one person can do, the village asks for a second worker and the stations are
  split between them. When demand falls, one person takes the stations back.

### Fields (James, 2026-12-08)
| Field | Stations | Pairs and threes |
|---|---|---|
| Metal | Charcoal Burner, Stamp Mill, Bloomery, Blacksmith | 10 |
| Pottery and masonry | Clay Pit, Kiln, Mason's Yard | 4 |
| Wood | Lumberjack, Carpenter's Shop | 1 |
| Livestock (shepherd) | Chicken Coop, Livestock Barn, Pig Sty, Sheep Pen, Pasture, Pig Pasture, Wool Farm | 56 |
| Bread and drink | Mill, Bakery, Brewery | 4 |
| Preserving and dairy | Salt Works, Smokehouse, Dairy | 4 |
| Fine goods | Glassworks, Mint, Jeweler | 4 |

Tailor and Tavern stay one worker each. Mines, hunting, foraging, crops and building keep one post each.

### Choosing the next job
In order: (1) player's Make N orders, (2) Keep N orders below target, (3) an input another station in the round is waiting
for (no charcoal -> burn charcoal before smelting), (4) Auto recipes, longest-idle station first. A worker stays at a
station for at least one batch, and prefers to do a few in a row so they are not forever walking.

### Knowing when to add a worker
Measure per field over a day: share of time busy, and how long ready jobs waited. If busy over 85% with jobs waiting for
two days running, show "The smith cannot keep up" and (by choice, see Q3) take a free villager. Split by station, giving
the newcomer the end of the chain they will keep busiest.

### What the player sees
- Station panel: who covers this station, and the other stations on their round.
- Work tab: "Metalworker (Charcoal, Bloomery, Smithy)".
- Hand controls: pin a worker to one station, or add and remove stations from a round.

## 3. Build order (each step playable)
1. Data: field table, and a worker holding a list of stations (saved; old single posts load as a list of one).
2. Rounds in the work loop: job choice, walking, per-station XP and tools.
3. Auto-assign: a new station joins an existing worker's round before it asks for a new person.
4. Growth: workload measure, split and merge.
5. UI: station panel, work tab, pinning.
6. Balance pass with James playing.

## 4. Risks
- Code assumes one post per person in many places (staffing, vacancies, respawn, XP, building info, saves). Step 1 is the
  risky one.
- Covering three stations lowers output per station. Early metal may feel slower unless batch times are tuned.
- Walking time depends on layout: stations built far apart make a bad round.
- The 2026-12-07 crafting handover keeps the Kiln -> Bloomery -> Blacksmith chokepoints "exactly as they are". Rounds do
  not change recipes or routes, but one person running the whole chain does change how it feels.

## 5. Assumptions (change any that are wrong)
1. One worker covers stations in ONE field only.
2. XP and levels stay per profession; a metalworker levels collier, smelter and smith separately.
3. Trade tools and station orders stay as they are.
4. The worker physically walks between stations; no teleporting and no hauling step.
5. Rounds are limited to one settlement and to stations within about 30 tiles.
6. A worker covers at most 3 stations (more for Food if needed).
7. Level requirements use the worker's level in that station's profession.
8. This applies to your villagers only, not other towns.
9. Existing saves keep working.
10. The hero working a station himself is unchanged.

## 6. Questions for James
1. Which workers should cover several stations: crafting chains only (recommended), or also farming, mining and wood?
2. Are the fields above right, or should metalwork be arranged differently?
3. When the village needs more hands: add a second worker automatically, ask you first, or only you decide?
4. Should a jack-of-all-trades be slower or lower quality than a specialist?

## Decisions
Answered by James 2026-12-08:
- Scope: not chosen yet; asked to see every combination (section 7).
- Growth: the village asks James before adding a second worker.
- No speed or quality penalty; walking is the cost.
- Assumptions in section 5 accepted.
- Fields: Mason's Yard moves in with pottery; a livestock field so one shepherd looks after the animals; Lumberjack and
  Carpenter share a field.

## 7. Effect of those changes
- Lumberjack and the animal posts are not workshop jobs (they walk to trees and animals), so rounds must handle those
  kinds of work too, not only crafting stations. This makes build step 2 bigger.
- Open: the 3-station limit means seven livestock buildings need at least three shepherds.


## Build status (2026-12-08, branch recruit-2026-12)

Built:
- Fields and limits: `shared/src/fields.ts` (3 stations per worker, all within 30 tiles).
- Rounds: `server/src/rounds.ts`. Priority: Make N, then Keep N below target, then a station feeding another on the
  round, then ordinary work (longest-neglected first). At least 45 s at a station with work, a turn for others after 120 s.
- A new station joins an existing round before anyone new is taken on. Old saves load unchanged.
- Workload: after two days over 85% pressed, the journal offers "Give them a helper"; two quiet workers of a field
  can be merged. "Keep them to one station" ends a round.
- Station panel shows who covers it and where they are; the work tab shows e.g. "Metalworker (...)".

Not built:
- Hand-picking which stations are on a round (only: assign a worker from the building panel, or keep to one station).
- Balance of the timings and thresholds (needs play).

Limits: villagers already working separate stations are not merged until they have been quiet for two days. All seven
livestock buildings need at least three shepherds. `SWORN_ROUNDS=0` restores one worker per station.
