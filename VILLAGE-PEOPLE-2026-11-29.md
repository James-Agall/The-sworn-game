# Village people: villagers who remember you + villager requests (2026-11-29)

Branch `village-people` (off `play-build`). QUEUE.md "QUEUED 2026-11-28 village interactivity", items 1 + 2.

## Design (written before the code, from what the code has)

### What exists and is reused
- People are `Colonist.person` (server/src/types.ts `Person`), saved with the colonists. The id survives job changes
  (`transplantPerson`), so state kept on `person` follows the villager from job to job and dies with them.
- Talking: `E` on one of your own people opens the `folk` dialogue (herolife.ts `talkTargets` / `renderTalk` /
  `handleDialogueChoice`). New choices are added there: gifts, requests, the cold shoulder.
- Kills: `combat.ts damageMob` (attacker key `p:<playerId>` for the hero). Deaths: `combat.ts damageColonist`.
  Buildings lost: `combat.ts damageBuilding` (destroyed branch). Church finished: `construction.ts completeConstruction`.
- Leaving: there is no emigration rule for your own people. `queueRespawn` + `colonists.delete` is what death and the
  "no Town Center left" rule do (a worker's post becomes a vacancy). Leaving uses the same steps, plus its gear back.
- Join a fight: the Town Center levy (`people.ts`, `Colonist.callUp`) turns a civilian into militia until
  `callUp.untilTick`; `updateVillageLevy` already stands them down. A brave villager joins the same way (one person),
  with its rally point (`orders.ts rallyUnit`) at the hero.
- Journal: `story.ts journalSnapshot` entries (status, objective, progress, reward, marker, choices); choices come
  back as `adventureJournal` `act`. Tracking an entry shows its marker on the map / minimap (existing).
- "!" marks and the hero snapshot: `HeroLifeSnapshot` (`questMarks` pattern).
- Person card: client/src/work.ts, rows from server/src/work.ts `workTabFor` (`WorkTabRow`).
- Chronicle: server/src/chronicle.ts (new kind `village`).

Not in the code, so left out: taxes / rations for your own colony (only vassal tribute exists), escort / rescue
requests (no clean escort mechanic for your own people; mine "fetch someone" has no person-in-mine state).

### Data
- `Person.village` (saved with the colonist): `trait`, `opinion` (-100..100), `reasons` (last 3: delta, text, day),
  `lowDays` (dawns spent at or below the leave line), cooldown days (gift, rescue, brave-kill credit, joined fight,
  last request), `mourning` (until day), `thanks` (a pending thank-you greeting).
- Module state per clan (server/src/village.ts, saved as `village`): `requests` (offered / active), `done`
  (last 8 finished: completed / failed / declined / ignored), `nextId`.

### Named villagers
Up to `NAMED_MAX = 8` adults per clan (people with a `person`, not children, heroes, wagons or levies), filled in
order of arrival (start people first). Checked every few seconds and at dawn. Trait: the least used of the four
among the clan's named villagers, ties broken by a hash of the id (stable, varied).

Traits (each has an effect in code):
- **brave**: hero kills near them count (+2, cap +6 a day), rescues x1.5, failed hunts x1.5; at Devoted (60+) they
  join the hero's fight.
- **greedy**: gold gifts x2, goods gifts x0.5; failed / ignored fetches x1.5.
- **devout**: a Church of yours finished +10, destroyed -12; gold gifts x0.5.
- **gossip**: any deed that changes their opinion by 4+ is passed on at 40% to the 3 nearest named villagers
  (by home), "heard from <name>: ...". Gossip never re-spreads.

### Opinion triggers (base, before trait)
| Deed | Delta |
| --- | --- |
| Gift 10 gold (one gift per villager per day) | +6 |
| Gift goods (3 of a pack good) | +5 |
| Hero kills a hostile that was attacking them / within 4 tiles of them (once a day each) | +12 |
| Hero kills a hostile within 8 tiles (brave only) | +2 (cap +6/day) |
| Their house destroyed | -10 (halved if a hero was within 15 tiles) |
| Their workplace destroyed | -6 (halved likewise) |
| A family member (parent, child, partner, spouse) killed | -8 (-3 if a hero was within 15 tiles) + mourning 1 day |
| A Church finished / destroyed (devout only) | +10 / -12 |
| Request completed | +20 (+5 brave on a hunt / camp) |
| Request failed (deadline) or given up | -15 / -12 |
| Request declined politely | -3 |
| Request ignored (offer left for 2 days) | -6 |
| Daily drift toward 0 | 1 per dawn |

Words: Devoted 60+, Friendly 20+, Neutral above -20, Wary above -60, Resentful -60 and below.

### Visible effects
- Greeting bubble over the villager when a hero passes within 3 tiles (once per 60 s each): warm / neutral / cold,
  "thank you" after a rescue, mourning after a death in the family. Text in the hero snapshot (`villageBubbles`),
  drawn with Pixi Text + Graphics (no art).
- Avoid: opinion -40 or below, a free villager standing idle within 3 tiles of the hero walks ~4 tiles away; talking
  gets a refusal line (gifts still allowed: the way back).
- Join: brave + 60+, within 10 tiles of a hero who has an active hostile within 6 tiles: becomes militia for 45 s
  (callUp), rallied on the hero; once a day. Chronicle line.
- Leave: opinion -75 or below at 3 dawns in a row: leaves the colony at dawn (post becomes a vacancy, gear back to
  stock). Chronicle line and event.
- Mourning greeting after a family death; thanks after a rescue. Chronicle: rescue (first of the day), mourning,
  leaving, joining a fight, request completed / failed.

### Requests
At dawn, per clan with a hero, if fewer than `REQUEST_MAX = 3` open: chance 0.6 to post one from a named villager
with no open request, opinion above -40, not asked in the last 3 days. Kinds (only feasible ones are drawn):
- **fetch**: 10 wood / 8 grain / 5 meat / 6 fruit / 2 cloth / 3 bread, from the hero's pack first, then the stores;
  handed over by talking to them. 3 days.
- **hunt**: kill 3 raiders or beasts within 30 tiles of the Town Center (counted from `damageMob`). 3 days.
- **clearCamp**: a camp hearth within 45 tiles of the Town Center falls. 5 days. Marker on the camp.
- **repair**: their home is a damaged house: it is back to full HP (Repair in its building panel). 3 days. Marker
  on the house; if the house is lost the request is dropped with no penalty (the house loss already counted).

Offer: a gold "!" over the villager and a "New lead" in the journal. Accept / decline by talking to them or from the
journal. Unanswered for 2 days = ignored. Accepted: deadline in game days; progress and marker in the journal
(track it for the map / minimap marker); "Give up" in the journal.

Rewards (one per request, picked from the request id hash): gold (fetch 15, hunt 25, camp 40, repair 10), or a
gift of goods to the stores (6 fruit / 6 meat / 8 grain), or (1 in 4) a lesson: +25 XP in a hero skill tied to the
villager's job (speech when none). Always + opinion.

Tuning numbers: shared/src/village.ts `VILLAGE` (one block).
