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

## What was built

Both features, as designed above. Differences from the plan, found while building:
- **Named villagers are civilians** (the people the person card shows): soldiers are never newly named. A named
  villager keeps its memory if it later trains as a soldier or is levied.
- **The notice board is the journal.** Offered requests appear under Journal (J) > Stories > New leads with
  "Accept this favour" / "Decline politely"; the asker also shows a gold "!" and offers the request when you talk to
  them (E). No new Town Center panel was added: the colony has no notice-board tile of its own (the `TownQuestBoard`
  tile belongs to NPC towns), and the journal already does the job with progress, tracking and the map marker.
- **Left out** (not in the code, so not faked): taxes / rations (your colony has neither lever; only vassal tribute
  exists) and rescue / escort requests (no clean escort mechanic for your own people; nobody can be "in the mine").
- The "!" stays visible above a greeting bubble.

### Numbers (shared/src/village.ts `VILLAGE`)
As in the design table. Words: Devoted 60+, Friendly 20+, Neutral above -20, Wary above -60, Resentful -60 and below.
Avoid -40, join 60 (brave, 45 s, once a day), leave -75 at 3 dawns in a row. Requests: max 3 open, 60% chance a
dawn, 3-day cooldown per asker, 2 days to answer; fetch / hunt / repair 3 days, camp 5. Rewards: fetch 15 gold,
hunt 25, camp 40, repair 10, or goods (6 fruit / 6 meat / 8 grain), or +25 XP in a hero skill tied to their job.

### Files
- `shared/src/village.ts` (new; export `@colony/shared/village`): traits, words, views, the tuning block.
- `server/src/village.ts` (new): naming, opinion + gossip, deed hooks, greetings / avoid / join / leave, requests,
  talk / journal / snapshot views, save / load.
- Hooks: `server/src/combat.ts` (kills, deaths, buildings destroyed), `construction.ts` (Church finished),
  `sim.ts` (once a second + dawn), `saves.ts` (`village` save field + reset), `herolife.ts` (folk talk: greeting,
  gifts, requests; `villageMarks` / `villageBubbles` in the hero snapshot), `work.ts` (`WorkTabRow.village`),
  `story.ts` (journal entries + actions), `testhooks.ts` (`village` hook), `types.ts` (`Person.village`).
- Shared types: `shared/src/herolife.ts` (snapshot fields), `shared/src/work.ts` (`village` row field),
  `shared/src/protocol.ts` (chronicle kind `village`).
- Client: `client/src/game/villageMarks.ts` (new: "!" + bubbles, Pixi Text / Graphics), `client/src/work.ts` +
  `client/index.html` (person card section), `client/src/main.ts` (three hook lines).
- Tests: `server/village-people-regression.mts` + `server/village-people-test.mjs`; `client/village-smoke.mjs`.

## Tests (actual results, 2026-11-29)

- `npm test -- village-people`: **PASS, 97 checks** (A naming, B gifts, C rescue / brave, D losses / Church /
  family, E gossip, F drift / avoid / join / leave, G requests: generation, cap, deadline, hunt, fetch from pack +
  stores, bread from the stores, repair, clearCamp, decline / fail / ignore / give up with trait weights, journal,
  marks, H talk + the real `damageMob` hook, I save / load round trip and saves without the new fields).
- `server tsc --noEmit` and `client tsc --noEmit`: clean.
- Headless browser smoke `node client/village-smoke.mjs --out <scratch> --port 32460`: **14/14 PASS**, no page errors
  (`docs/village/smoke-result.json`).
- Related suites (`npm test -- villager named save-load quests interactions smoke heir happiness settlement-pop
  town-center work-priorities building-damage upgrades-church village adventure-experience`): see the baseline
  comparison below.

## Screenshots (docs/village/)
- `1-world-greeting-and-request-mark.png`: "Well met." over a friendly villager, a gold "!" over one with a request.
- `2-person-card.png` (+ `2b-person-card-full.png`): trait (Brave, hover: what it means), opinion bar, "Friendly (+23)", last 3 reasons.
- `3-journal-new-lead.png`: the request under New leads with Accept / Decline and its reward.
- `4-journal-active.png`: accepted: "In progress · 0/3 killed; 3 days left", Give up, Track, Show on map.
- `5-tracked-request.png`: the tracked request in the objective tracker with the distance to its marker.

### Related suites: branch vs. the base commit (81ea751, play-build)
| Suite | This branch | Base 81ea751 |
| --- | --- | --- |
| village-people (new) | PASS (97) | - |
| adventure-experience, building-damage, happiness-militia-tavern, heir-epitaph, interactions, interior-interactions-wire, named-roles, smoke, work-priorities | PASS | not re-run |
| save-load | 1st run FAIL ("construction site pending before save (0)"), re-run PASS | PASS |
| quests | FAIL 4 of 5 runs, PASS 1 | FAIL 1 of 4 runs, PASS 3 |
| settlement-pop | FAIL (Keep checks) | FAIL (Keep check) |
| town-center | FAIL ((e) friendly fire) | FAIL ((e) friendly fire) |
| upgrades-church | FAIL ((a) wood +3, (e) friendly fire / bishop) | FAIL ((houses), (a) wood +3, (e) friendly fire) |
| villager-talk | FAIL (hub option "about yourself" missing) | FAIL (same line) |

The quests failures on both sides are the same random-stamping lines ("stamped tile N at x,y is in the way",
"C posted: no camp within 60 tiles"): the test stamps forts at random spots and sometimes they overlap. The village
code does not touch quests.ts, stamping or camps. settlement-pop, town-center, upgrades-church and villager-talk fail
on the base commit too (same checks), so they are pre-existing.

## Manual checklist for James (about 10 minutes)

Run this branch on private ports with a scratch save dir (never touches :8080 or your saves):

```bash
cd ~/projects/the-sworn-game-village
SAVE=$(mktemp -d); echo "saves in $SAVE"
(cd server && PORT=32100 COLONY_SAVE_DIR=$SAVE npx tsx src/index.ts) &
(cd client && VITE_SERVER_URL=ws://localhost:32100 npx vite --port 32101 --strictPort)
```
Open **http://localhost:32101/** and start a new game (found your camp / Town Center first if the start has none: villagers are named from your own people). Stop with Ctrl+C, then `kill %1` for the server.

1. Walk past your villagers: short greeting bubbles ("Good day to you!", "Morning.") over some of them, at most
   once a minute each.
2. Click a villager (not a soldier): the person card has a new block: trait (hover it for what it means), an opinion
   bar with a word (Neutral at first) and "Nothing you have done has stuck with them yet."
3. Press E next to them: the greeting names their trait and mood; "Give a gift..." gives 10 gold or 3 of a pack good
   (greedy villagers love gold, devout ones barely care). The card shows "+6 you gave them 10 gold" (+12 if greedy).
4. After a dawn or two, a gold "!" over someone: talk to them ("What's troubling you?"), or open Journal (J) >
   Stories > New leads. Accept one: it moves to Active with progress, days left and "Track objective" (map marker).
5. Hunt request: kill 3 raiders / beasts near the Town Center: a toast thanks you, gold or goods arrive, their card
   shows "+20 you did what they asked". Decline one: a small "-3".
6. In a night raid, kill a raider that is attacking a villager: "+12 you saved them..." and a "Thank you" bubble next
   time you pass; the Chronicle lists it.
7. Optional, slower: let a request run out (fail, -15) or leave an offer unanswered for 2 days (ignored, -6).

Things to judge by eye: are the bubbles too chatty / too small, is the "!" readable, is the card block clear.

## Open issues
- Joining fights (brave + Devoted) and leaving the colony (-75 for 3 dawns) are covered by the regression test but
  take long play to reach by hand.
- Opinion is of the clan's hero(es) together (one hero in solo play). With several heroes in one clan, they share it.
- The greeting cooldown and bubble length (60 s / 4 s) are first guesses.

---

# Update (same day, James's scope change): every villager + relationships

### Every villager remembers
- Every person of the clan (adults, children, soldiers; not heroes, wagons, vassal levies, summons) gets a trait and
  an opinion of the hero. `NAMED_MAX` is gone. Traits are handed out least-used-first per clan. Requests come from
  any adult (still at most 3 open).
- The person card works for anyone: the client sends `workTab { card: id }` and the server answers with
  `WorkTabSnapshot.card` (trait, opinion, reasons, request, family, friends, rivals). The row field `village` is gone.

### Relationships (`Person.village.bonds`: `[colonist id, -100..100]`, at most 8)
- Friends: bonds at 40+ (best 3). Rivals: at -30 or below (worst 2). Family is not stored again: it comes from the
  existing `parents` / `partner` / `spouse` links (family.ts / people.ts) and is shown as family.
- How bonds form:
  - The slow pass: each person once per 23 s (about a game hour), spread across the seconds with a fractional
    budget (people / 23 a second). Per pass: shared home +1, same workplace +1, within 4 tiles +0.5, times the
    traits' pair factor (same trait 1.5, greedy + greedy -0.5 (they compete: rivals), devout + gossip or
    devout + greedy 0.3, else 1). In practice two brave woodcutters at one post become friends in about 9 game
    hours, and two greedy workers at one post become rivals in about 20.
  - Events: a colonist's kill bonds it with the fighters within 5 tiles (+12, "fought side by side"); a job taken
    by hand-assignment makes the two rivals (-20).
  - Each dawn every bond fades by 1 and bonds to the dead are pruned. When all 8 slots are full, the weakest bond
    gives way.
- Effects:
  - A deed of 4+ reaches the person's friends at 25% ("heard from their friend X: ...") and its rivals inverted at
    15% ("their rival X likes you"). A gossip tells its friends and its 3 nearest neighbours at 40%. Nothing is
    passed on a second time.
  - Grief: a dead friend means mourning and -4 (-1 if the hero was near). Family deaths work as before.
  - A request names a friend of the asker where it fits ("...; Edda saw one by the well").
  - Colony happiness gets a new term, `friends`: up to +4 times the share of people with a friend within 12 tiles
    at their last pass.
- Person card: "Family: X (child), ...", "Friends: ...", "Rivals: ...". Each name opens that person's card.

### Performance (measured in the regression, section P)
- 200 villagers over 48 game hours (1104 village seconds): the village second costs **0.08 ms** on average, 0.30 ms
  at the 95th percentile and 2.5 ms at worst. It runs once a second, never per tick or per pair per tick.
- All 200 ended up with friends, at most 7 bonds each.
- About 320 bytes of saved village data per villager.

### Tests
- `npm test -- village-people`: PASS, 115 checks. New sections: A rewritten (everyone), E rewritten (friends /
  rivals / gossip), R (relationships: forming, caps, events, happiness, grief, fade and prune, card, request,
  saved) and P (performance).
- server + client `tsc`: clean.
- Browser smoke: 16/16. New checks: friends / rivals on the card, and clicking a friend opens their card (which
  lists the first person back). Screenshots `2-person-card.png`, `2c-friend-card.png`.
- adventure-experience, building-damage, happiness-militia-tavern, heir-epitaph, interactions,
  interior-interactions-wire, named-roles, smoke and work-priorities: PASS. save-load failed once with the known
  flaky line, then passed 4 of 4.

---

# Romance and weddings (James's addition)

Built on the existing family links; there is no parallel system. `Person.spouse` / `partner` / `parents` and
family.ts courtship are reused. New code: `server/src/romance.ts`. Tuning: shared/src/village.ts `VILLAGE`
(ROMANCE_* / WEDDING_* / COURT_* / SPOUSE_*).

### Villager romance (checked once a dawn: `romanceDawn`)
- **Sweethearts.** Best friends who are unwed adults, not kin, with a bond of 50+, may become sweethearts. The
  chance is 0.35 × trait compatibility × colony mood. Compatibility comes from `pairFactor` clamped to 0..1, so two
  greedy villagers never fall for each other. Mood is happiness / 100, at least 0.3. A "♥" appears over both and
  the chronicle records it.
- **Time together.** Sweethearts and spouses gain +1 bond on each slow pass. At dusk a free villager walks to a
  tile beside its sweetheart or spouse (hooked into `updateVillager`'s existing dusk behaviour), and a couple
  standing together shows a "♥" now and then.
- **Rivals in love.** If someone's best friend is already spoken for, they and that person's sweetheart or spouse
  become rivals (-35), with a chronicle line.
- **Marriage.** Sweethearts for 2+ days, with a bond of 70+ and colony happiness of 30+, get a wedding (below). At
  the ceremony they are married both ways (`Person.spouse`) and become each other's `partner`. Any old birth
  partners are let go. They share a home: one moves into the other's house if it has room (House 1, Big house 3,
  Level-2 house 5); otherwise each keeps their own.
- **Children: the existing birth path, no new population rule.** people.ts `settlementCouples` now keeps villager
  spouses as a couple (it used to skip anyone with `spouse`, which meant only the hero's spouse) and pairs
  sweethearts with each other before the old arbitrary pairing of singles. Births, chances, cooldowns and food
  rules are unchanged.
- **Breakups (rare).** Sweethearts part if their bond falls under 25. Spouses at -20 or worse for 3 dawns in a row
  separate (spouse and partner links cleared).
- **Widowing.** When a spouse or sweetheart dies, the survivor's links are cleared and the existing mourning
  applies (family death opinion; a sweetheart counts as family for grief). The chronicle says "X is widowed".

### Weddings
- **Where.** The colony's nearest Church (`ChurchPost`, which has the "church" interior). With no Church, the
  Town Center, which has the "hall" interior. Both have interiors, so the "gather at the door" fallback only
  applies to a building without one. Only the colony's own Church counts; Saint Wren's Abbey does not.
- **Who.** The couple, their family and their friends, at most 10. They walk to the building's door through the
  real `updateColonist`, via a hook before any job AI. Once there they are inside: hidden in the world (drawn as
  sheltered) and bound as NPCs in the interior. The couple stands by the altar and the guests take the seats. The
  hero can walk in and watch.
- **Order of events.**
  1. The clan gets a toast ("X and Y are to be married at the Church of Ashford: you are invited (walk in to
     watch)"). The hero is invited if kin or either of the couple is Friendly or better.
  2. The ceremony starts when everyone has arrived, or after 60 s.
  3. The marriage is applied, and the chronicle and a toast name the place ("are wed at the Church of Ashford,
     with 3 family and friends"). Hearts appear over the couple.
  4. After 30 s everyone is released and their own job AI resumes. If the hero attended (inside, or within 4 tiles
     of the door), the couple gives +5.
- **Saving.** A wedding under way is saved in `village.weddings` and resumes after a load.

### Hero romance (family.ts courtship of one of your own people)
- Courting needs the person to be Friendly (20+), and a proposal needs 40+. The disabled choices say why
  ("Leof is not fond enough of you (Neutral; needs 20+)"), and the server checks again.
- Spending time gives +1 courtship (+2 when Devoted) and +2 opinion. A gift counts by trait:
  - greedy: +3 courtship, +6 opinion
  - devout: +1 courtship, +2 opinion
  - other traits: +2 courtship, +4 opinion
- Marrying (the existing priest ceremony): the spouse +15, their family +5. Their family and friends gather at
  the Church (or the hall) for a celebration that is recorded in the chronicle.
- A spouse not spoken to for 2 days loses 4 opinion each dawn ("you have neglected them"); any talk resets the
  clock. Parting ways: the spouse -40, their family -10. Deeds also spread to the spouse's friends (and inverted
  to rivals) through the normal opinion spread.
- The person card shows "Sweetheart: X" (a link) and "♥ Married to you".

### Tests (actual results)
- `npm test -- romance`: **PASS, 57 checks**:
  - S: forming, greedy pairs and siblings never, the dice, rival suitors
  - W: a Church wedding through real `updateColonist` steps. Guests walk to the door and are inside; the hero
    enters the church interior and sees the couple and guests; married both ways with partners; shared home;
    chronicle and toast name the Church; guests stay put during the ceremony; afterwards nobody is inside, the
    interior is cleared, and the woodcutter goes back to its trees
  - T: no Church, so the Town Center hall (guests inside the hall interior)
  - B: breakup, separation, widowing, a child born to a married couple through the existing birth path,
    sweethearts paired by the couples rule, dusk walk to the spouse, hearts
  - H: courtship gated by opinion, trait gifts, the proposal threshold, marriage reactions, the hero's wedding
    gathering, spouse neglect and reset, parting ways
  - I: a wedding under way and sweethearts both survive save / load
  - P: `romanceDawn` over 200 villagers takes 0.67 ms and forms 100 couples (it runs once a day)
- `npm test -- village-people`: PASS, 115 checks. server and client `tsc`: clean. Browser smoke: 17/17, adding the
  sweetheart on the card.
- Related suites, all PASS (16/16): adventure-experience, happiness-militia-tavern, heir-epitaph, hero-test,
  interactions, interior-drops, interior-interactions-wire, interior-refresh, interiors, named-roles, romance,
  save-load, settlement-pop, smoke, village-people, work-priorities.

### Manual check for James (add to the checklist above)
- Romance takes in-game days. To see a wedding quickly in your private test game: build a Church, then wait for
  two villagers who work together to become friends and then sweethearts ("♥" plus a chronicle line). A
  wedding follows a couple of days later: watch for the toast, walk into the Church and see them inside.
- Court one of your own people: the "Spend time" choice stays disabled until they are Friendly toward you, so
  give gifts or do them favours first.
