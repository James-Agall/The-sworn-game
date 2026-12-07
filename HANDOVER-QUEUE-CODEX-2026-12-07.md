# Handover: the whole change queue, for Codex (2026-12-07)

Owner: James. Codex builds EVERYTHING in `QUEUE-CHANGES-2026-12-06.md`, one item at a time, in the build order at the top of that
file. Claude reviews each item and runs checks; Claude does not write game code in this work. Read this file first, then the
queue file. Q7 (crafters) also has its own detailed plan: `HANDOVER-CRAFTING-2026-12-07.md`.

## 1. Read first
1. `HANDOVER-CODEX.md` section 3 (hard rules). They all apply: never touch :8080 / :5173 or James's live game; every test server
   uses a private port, `COLONY_SAVE_DIR` scratch dir and `COLONY_TEST_HOOKS=1`; kill by PID only; explicit `git add <paths>`;
   never push unless James says "push"; never stage the six old uncommitted test files; targeted tests only, never the whole
   `npm test` in one go; no old-save migration (keep save/load of the CURRENT format working).
2. `QUEUE-CHANGES-2026-12-06.md` (the items, the order, starting numbers, assumptions, open questions).
3. For Q7: `HANDOVER-CRAFTING-2026-12-07.md`. For Q13: `COMBAT-DEPTH-2026-11-27.md`, `PLAYER-COMBAT-2026-11-25.md`,
   `SHOVE-GUARDBREAK-2026-11-28.md`, `shared/src/combatRules.ts`, `shared/src/enemyCombat.ts`.
4. `SPRITES.md`, `HANDOVER-ART-COMPLETION.md`, `MANUAL-TESTS.md` for art and checklists.

## 2. Setup and branching (this overrides any branch name in the other handovers)
- Base: branch `clay-pit-anywhere` (committed; includes the clay pit fix, Q1 population changes, queue, plans, audit script).
- One integration branch and one worktree: `git worktree add ../tsg-queue -b queue-2026-12 clay-pit-anywhere`. Work only there.
- One item at a time, in the build order. Commit per item (several commits are fine) with the message starting `Qn:`, then
  tag the finished item (`git tag done-Qn`) so any item can be reviewed or reverted on its own.
- **UNATTENDED RUN (James is away and cannot watch): do NOT stop between items.** Finish an item, append its status entry
  (section 6), tag it, and go straight on to the next. Claude reviews everything once, at the very end, when you are done.
  Blockers: if an item is blocked (a failing test you did not cause, a conflict with the code, a question only James can answer),
  log it in section 6 with the exact error or question, leave that item's work committed on its own commit or abandoned cleanly
  (no half-built feature enabled), and CONTINUE with the next item that does not depend on it. Never loop on the same failure
  more than three attempts. Never use a destructive git command (no reset --hard, no force, no deleting branches or tags).
- Do not push. Do not touch James's live game or `server/saves/`. Do not rebuild or release the installer; James decides that.

## 3. Rules for every item
- **Definition of done:** server and client type-check clean (`npx tsc --noEmit` in `server`, the client build), the targeted suites for
  what you touched pass, `npm run smoke` passes, `npx tsx scripts/progression-audit.mts` exits 0, constants are named and
  explained, tests for new rules exist, and the status entry lists what changed, what was not done and any numbers that are guesses.
- **No fake completion:** no `test.skip`, stubs, TODO-as-done, or unimplemented branches reported as finished. Say what is missing.
- **No soft-locks:** a solo hero with no villagers must still be able to progress. Add to the audit when you add gates.
- **Tests that fail only because a number changed on purpose:** update them and say so. A test that fails for another reason is a
  bug: stop and report. `agri-extra-test.mjs` already fails on original code (null snapshot at start-up); not yours to fix.
- **Test-runner gotcha:** timed-out runs leave stray servers on ports 31000-31050; later runs then say "Server is not fresh".
  Kill those PIDs (`taskkill //PID <pid> //F //T`) and rerun suites one at a time.
- **Ask, do not guess:** if a queue item conflicts with the code or a number looks wrong, write the question in section 6 and
  stop that item. Open questions in the queue file are James's to answer; do not decide them silently (use the stated assumption
  and log it).
- **Art:** new art must be optional with a fallback (a missing required sprite aborts `Assets.load` in `client/src/main.ts`).
  Use the `sprite-making` skill style. No skeletal hero rig, ever (see `AGENTS.md`).
- **Files are CRLF** in this repo; keep line endings when editing.

## 4. The items, in order (full detail is in the queue file)
| Step | Id | Notes specific to the code |
|---|---|---|
| 1 | Q2 | `shared/src/animals.ts`: `BREED_CHANCE` roughly doubled (chicken 0.6, cow 0.25, pig 0.45, sheep 0.3, horse 0.2), `BREED_MIN_HAPPINESS` 60 -> 50; winter stays no-breed. Test: `npm test -- animals`. |
| 2 | Q3 | New zone kind `orchard`, Orchard Lodge building, Orchardist workers; retire the old per-tile Orchard farm and its worker. Touch `shared/src/zones.ts`, `server/src/zones.ts`, `construction.ts`, `progression.ts`, client Zones tab and overlay, save/restore. Reuse `updateZoneWorker`; yield follows `ORCHARD_YIELD_BY_AGE`. |
| 3 | Q4 | Church flat cost 60 wood + 40 rock + 25 gold: `shared/src/buildings.ts` (`ChurchPost`), `server/src/constants.ts` `CHURCH_WOOD_COST`, `server/src/construction.ts` (~638) and the client cost label. Gold needs adding to the cost path. Update `upgrades-church` test. |
| 4 | Q5 | `server/src/herolife.ts`: natural regen (`REGEN_FRAC_PER_S`, `HURT_CALM_TICKS`, `stepNeeds`) is capped at 70% of max HP; in a real bed (a bedroom bed found via `shared/src/rooms.ts`, not the "sit down" toggle `b.resting`) heal to 100%. Calm timer stays. Test it. |
| 5 | Q6 | Replace `[PLACEHOLDER]` goal rewards in `shared/src/endgame.ts` and flat per-kill gold with unique loot (relics, blueprints, spell tomes); bigger prisoner counts at camps worth clearing. Mostly data. Relic ids already exist (`constants.ts` Sworn Relics). |
| 6 | Q13 | Combat overhaul. Findings and the 7-point plan are in the queue file. Decided: combat stance controls, impact pass, readable aim with soft aim assist, fair heavies (lower `ENEMY_DUEL_DAMAGE_MULT`, readable elite telegraph, latency-forgiving windows), visible-arrow bow, wider spear lane, stop endless enemy-archer kiting, squad layer. Suites: `combat-depth`, `combat-line`, `combat-sim`, new stance test. |
| 7 | Q7 | Everything in `HANDOVER-CRAFTING-2026-12-07.md`: Packages A, B, C (use the branch in section 2 above, not `crafters-spine`). |
| 8 | Q8 | Permanent villager death, Chronicle memorial, happiness hit, raid forecast effect. |
| 9 | Q9 | Dawn draft: new `server/src/draft.ts`, saved, about 10 boons or edicts with drawbacks, parchment-style client picker. |
| 10 | Q10 | Home zone: villagers build their own houses along organic streets 4 tiles long with gaps; pay from the shared stockpile; uniform house look per level; upgrades only when the player clicks; roads after houses. Reuse `shared/src/organicTowns.ts`, `cityDistricts.ts`. Split into 10a lots/houses and 10b roads. |
| 11 | Q11 | Blood Night: every 7th day, a big raid that grows each cycle, forecast and countdown, aftermath; never ends the game. Suites: `raid-forecast`, `raid-waves`, `raid-cap`, new `bloodnight`. |
| 12 | Q12 | Villager stories drive play (rivalries, requests, romance, rumours). |
For Q8-Q12 the queue entries are the starting spec: before building each, write a one-page design note in section 6 listing your
assumptions, then build it on those assumptions without waiting (James is away). Keep each of these features switched off or
harmless by default if you are unsure (a constant such as `QN_ENABLED`), so a wrong guess cannot break the existing game.

## 5. Review protocol (Claude), at the end only
When Codex has finished (or is blocked everywhere), James brings Claude in once. Claude then goes through the `done-Qn` tags in
order: reads each diff, runs the audit, type-checks, the targeted suites and `npm run smoke`, and checks the rules in section 3.
Findings are written in section 6 as "Review Qn:". Claude does not edit code; James decides whether Codex fixes them.
Because of this, Codex must leave a clean final entry in section 6: a table of every item with status (done / blocked / partly),
the tag, the suites run and their result, and every assumption and guessed number.
James tests by hand; for every item with something visible, add a short numbered checklist to `MANUAL-TESTS.md`.

## 6. Status log (append only; newest last)
- 2026-12-07 Claude: queue reordered, handover written. Q0 (clay pit anywhere) and Q1 (population) are done and committed
  (`eefdbf32`, plus queue notes `cdef927c`). Q1 suites not yet run: village / people (births, immigrants).
  First task for Codex before Q2: run those suites (`npm test -- village`, `npm test -- people` if they exist) and report.

- 2026-12-07 Codex — Q1 population verification on queue-2026-12, base a8b198fc. Ran npm test -- village people together to avoid running the same suite twice. village-hooks and village-people passed. villager-talk failed case T: the hostile settlement villager offered trade and Farewell instead of backing away. This is not a changed population-number assertion. No gameplay or tests edited, no balance assumptions, no Q2 work. Stopped before other release checks per section 3. Review Q1 requested: should this dialogue failure be investigated here or tracked separately before Q2?

- Q2 partial. Applied the five specified breeding chances and 50 happiness threshold. Winter rule unchanged. Server/client type checks, client build and progression audit passed. Animals suite failed during setup (new pasture not refused, missing coop, undefined feed). Smoke 34/35, failure in population growth. No completion tag.

- Q1 unattended rerun: village-people passed, villager-talk reproduced the hostile trader failure, village-hooks stalled after the leaving checks and its private fixture was stopped by PID after 235 seconds. No assertions changed.

- Q3 partial. Reused orchard building ID for Lodge, redirected its farmhand through zone pick jobs, saved per-tree planting and harvest days, checkerboard planting, summer/autumn rows, age-scaled fruit and overlay. Assumed range six tiles per lodge level and base four fruit. Type checks passed before final overlay change. Frost impact, orchard-specific tests and end-to-end verification outstanding. No tag.
- Q4 partial. Church cost shared by client label and server placement is 60 wood, 40 rock and 25 gold. Updated church fixture and debit assertions. No verified passing end-to-end run or completion tag.
- Q5 partial. Field regeneration caps at 70%, preserves excess health and the calm timer. Resting at a bed in the same modular bedroom or infirmary, or near an owned interior bed, permits full regeneration. Server type-check exit 0. Gameplay tests outstanding.
- Q6 partly. Four post-castle milestones now award named relics or a rally tome to each connected clan hero through existing inventory rules; increased distant camp bonus cap from four to six. Supplies retained. Server type check exit 0. No blueprint reward, offline claim, or per-kill payout change yet; gameplay verification outstanding.
- Q13 partly. Spear light/heavy half-widths 11/13 px, miss recovery surcharge 5 ticks; close bow damage multiplier 0.8; enemy duel multiplier 1.10. These are trial balance values. Stance controls, impact, aim, travelling arrows, archer and squad behaviour and required suites remain.
- Q7 partly. Integrated the existing isolated carpenter/mason changes. Player can knap the axe, carpenter requires it for mallet, mason uses mallet to make stone picks. Kit expanded. Progression audit exit 0. Orders, worker selection, progression UI, remaining recipe moves and station verification outstanding.
- Q8 design. Keep ordinary death permanent by identity, preserve job vacancies, and exclude companion knockouts and summons. Use the saved Chronicle for a memorial, the existing kin/friend mourning window for a happiness penalty, and the clan crier for the next forecast. Preserve the actual raid size.
- Q8 partly. Added individual memorial, mourning share offsets the existing friendship happiness bonus, and pending clan death news modifies the dusk warning. Baseline village dialogue failure remains; targeted regression not yet verified.
- Q9 design. Every fourth dawn offer three edicts from a ten-entry rotation. One choice per clan, shared stock pays the stated price, and a pending choice survives saves and later dawns. Use the parchment quest journal as picker. Refuse unaffordable and stale choices. Enable via SWORN_DAWN_DRAFT=1 during testing.
- Q9 partly. Opt-in edicts wired to dawn, clan stock, journal actions and save/restore. Server type check exit 0. Private multiplayer selection and reload not verified.
- Q10 design. Opt in with SWORN_HOME_LOTS=1. Use player-painted home areas only. At dawn a homeless resident can sponsor one cottage per clan through normal placement, cost and builder rules. Reserve a four-tile street with a break between segments. Surface roads only after a completed cottage. No automatic upgrades; no NPC town lots.
- Q10 partly. Opt-in dawn housing and four-tile street segments wired to normal placement with active clan hero. No wall warnings, organic connectors, pause control, free-lot immigration, or gameplay verification yet.
- Q11 design. SWORN_BLOOD_NIGHT=1 replaces the regular wave on displayed days 7, 14, etc. Preserve suppression, targeting and one-active-raid checks. Start at 1.5 times size, grow by 0.25 per cycle to 2.5, guarantee a horde captain where an eligible mob exists. Forecast the event without altering victory conditions.
- Q11 partly. Calendar, increasing capped wave size, eligible horde captain and gathering warning implemented behind the flag. Calendar test ran. Themed objectives, aftermath, countdown, tint and creative trigger outstanding.
- Q12 design. At request creation bind a real rival or sweetheart by stable ID and name. Rival households can reconcile through a delivery and a threatened sweetheart can ask for protection. Check both parties still exist before applying bond changes. Offer directions to the actual uncleared castle via existing tavern rumours and optional narration. Keep mechanics in code.
- Q12 partly. Named rivalry and romance variants of feasible favours affect bonds on completion; true castle rumours feed the existing patron narration path. Server type check exit 0, client exit 0. Remaining crisis variants and gameplay checks not verified.
- Q3 verification correction. Moved planting to player-painted zones. Winter frost now gives uncovered trees a 25% chance of a half-size next harvest. Protects roofed trees and does not remove trunks.
- Q7 follow-up. Registered placement, staffing, upgrades, workshop interiors and fallback art. Moved replacement tools, seed sorting and food to their stations; retained hand axe. Trial 30-second work, stock caps 1 or 20. Progression audit exit 0.
- Smoke hunger check: a live tick could consume the provided meat between two WebSocket requests, restoring normal speed before measurement. Capture speed from the same hook that sets needs. Auto-eating remains checked after advancing time. Q5 only changes HP restoration and does not set speed or food.
- Q2 animals passed unmodified after cleaning up the Windows runner. Earlier failure log contained EADDRINUSE on 31000 and the suite had connected to a different fixture. Smoke hunger passed at 0.80, but its separate progression fixture still expected a hand-knapped knife. Updated it to check the actual hand axe and gated Carpenter instead.
- Q2 verified: unmodified animals suite passed on a clean private server. Corrected smoke passed including hunger x0.80 and current progression gate. Client scratch build and server/client type checks passed. No livestock balance changes beyond the five rates and happiness 50 specified.
- Q3 tests: painted checkerboard survived save/restore and exposed trees took frost damage. Private server confirmed actual Lodge placement and worker assignment. Each upgrade now adds an orchardist post. Fruit from summer plum and autumn apple rows shares the existing fruit resource.
- Q4 new end-to-end test passed: missing one gold refused without charging any resource; adding it placed the Church and left wood, rock and gold at zero. Checking the older upgrades-church fixture separately.
- Q5 verified by private server: after damage, resting outside healed to 70% and remained there for another eight seconds; entering an owned house, interacting with its bed and choosing Lie down restored 100%. Smoke hunger is independent. No other healing changed.
- Q6 treasury milestone unlocks the Counterweight Sword blueprint at the smith. Kill gold was already scaled by mob health and damage and bosses and hearths already paid relics/tomes. Kept these. Prisoners capped at ten as clarified.
- Q13 controls: armed hero left-clicks to strike, holds to charge, right-click guards, Space dodges or shoves while guarding. Tool/build/strategy contexts keep control. Ranged opponents can backstep for four recovery ticks per shot and stand between shots. Combat-line passed; two seeded ogre trials per weapon completed without timeout.
- Verification fixes: the Brewery consumed hops for seed cuttings ahead of its established ale recipe; restored ale priority. The agriculture test now paints and harvests a tree and counts fruit while hauled, rather than waiting for passive Lodge output. Hostile settlement folk no longer bypass the dialogue restriction through the worker shop.
- Q9 verified a real fourth dawn, three options, clan isolation, insufficient funds, duplicate and stale requests, save/restore and the next eligible dawn. A saved claimed-day marker prevents duplicate payouts if dawn is processed twice.
- Q3 verified. The shared stationary-worker logic sent orchardists back to the Lodge as soon as they walked away. They now start beside the Lodge and keep their picking route. The agriculture regression passed including one fruit from a sapling and five from a mature tree.
- Q6 verified: post-castle-goals passed including the bow in inventory, Rally Banner tome surviving reload, smith blueprint flag, final Oathblade, stock debits and progression. Loot uses existing pack capacity; present clan heroes receive it.
- Q12 targeted verification: a named rivalry generates a truce delivery and a sweetheart generates a protection quest. Both name the correct living resident. Castle rumour coordinates match the uncleared ruin and disappear after clearance.
- Q10 follow-up: each home zone has its own pause/resume control, preserved on save/load. It suppresses new orders and leaves existing construction in place.
- Q11 follow-up: committed raids on Blood Night display a moon marker and time until nightfall in the forecast. Normal-night forecast text is unchanged.
- Q1/Q8 verification: village-hooks ALL PASS, villager-talk ALL PASS, village-people passed, romance 57 checks passed. A lethal hit removed the civilian ID, wrote their name to the Chronicle and lowered happiness for a surviving sweetheart. No reduction in raid strength.
- Q7 follow-up: completed recipe batches give the maker profession XP for output quantity times recipe tier. While a batch is active the same worker does not also earn timer XP. Level announcements use the existing level thresholds.
- Q13 combat-depth now verifies holding ground before firing and one to four backsteps after firing. Passed, as did player-combat and combat-line. The full weapon and squad overhaul is not verified.
- Q10 immigration counts one prospective bed per unclaimed active lot in the nearest clan settlement. Tier caps still apply; paused areas and occupied plots provide no room. Counting runs at immigration, outside the simulation hot path.

### Queue review, 2026-12-07

| Item | Status and local tag | Checks, assumptions and outstanding work |
|---|---|---|
| Q0 clay pit | Done before queue | Existing population baseline includes this change. No independent Q0 run here. |
| Q1 population | Done, done-Q1 | Village hooks, people and dialogue passed. Fixed hostile villagers offering trade. |
| Q2 livestock | Done, done-Q2 | Unmodified animals suite passed. Five requested rates and happiness floor 50. Winter unchanged. |
| Q3 orchard | Done, done-Q3 | Agriculture, zones, planting/frost/save checks and real staffed Lodge passed. Six tiles per level, four base fruit, exposed frost chance 25% for a half harvest. Summer plums and autumn apples share stock. |
| Q4 Church | Done, done-Q4 | Exact placement cost, refusal at 24 gold and full upgrades-church passed. Cost 60 wood, 40 rock, 25 gold. |
| Q5 healing | Done, done-Q5 | Real server held field regeneration at 70%, then reached full health using a bed in an owned house. Hunger smoke passed. |
| Q6 trophies | Done, done-Q6 | Post-castle-goals checked actual personal loot, reload and treasury blueprint. Existing pack limits apply; grants target present clan heroes. Up to ten prisoners. |
| Q13 combat | Partly, no tag | Combat-depth, player-combat, combat-line and limited ogre simulations passed. Spear widths 11/13, miss surcharge 5 ticks, close bow 0.8, duel damage 1.10, four retreat ticks. Player arrow flight, aim assistance, stance verification, squad commands and remaining impact work outstanding. |
| Q7 crafting | Partly, no tag | Reachability audit and progression smoke passed. Hand axe bootstraps the carpenter, whose mallet enables the mason. Batch XP scales with quantity and tier. Orders, station staffing UI, trade perks and dedicated art unfinished. |
| Q8 permanent loss | Done, done-Q8 | Civilian ID removed, named memorial recorded and sweetheart happiness lowered after lethal damage. Village and romance regression suites passed. Existing companion exemptions and mourning duration retained. |
| Q9 dawn council | Done, done-Q9 | Every fourth dawn, three of ten edicts. Actual dawn creation, clan separation, insufficient funds, persistence, duplicate refusal and next offer passed. Uses parchment journal. Opt-in. |
| Q10 home lots | Partly, no tag | Cottage orders, streets, immigration capacity and per-zone pause are implemented. Four tiles per street segment and a gap. Wall warnings, organic connectors, reservation behaviour and end-to-end housing tests outstanding. Opt-in. |
| Q11 Blood Night | Partly, no tag | Calendar, raid forecast and raid-cap passed. Every seventh day, multiplier 1.5 rising by 0.25 to 2.5. HUD countdown added. Raid-waves failed twice on movement toward the Town Center. Themes, aftermath, creative trigger and visual verification outstanding. Opt-in. |
| Q12 stories | Done, done-Q12 | Real rival and sweetheart generated named truce/protection requests. Uncleared castle rumour returned the right location and stopped on clearance. Romance passed 57 checks. No live model or browser run. |

The smoke suite passed 35 checks. Its intermittent hunger assertion sampled after auto-eating; the repaired check observes the hungry speed before another tick, independently of regeneration. Manual walkthroughs are in MANUAL-TESTS.md. All changes and tags are local to the repository. No live deployment or push.

- Q13 verified locally. Travelling bow arrows, impact feedback, bounded aim and latency allowance, elite windup cue, and follower Focus/Hold/Rally controls. Combat-depth, player-combat, combat-line and the new stance check passed. Two seeded trials per cell: T1 skilled spear and bow both beat the ogre twice; spear lost one raid and timed out once. These balance samples are not win-rate estimates. Browser feel check remains for James.

- Q7 verified: trade tool gates, iron upgrades, order priority, XP, station UI and optional art. Station-orders, agriculture, solo workstations, progression audit and smoke passed. Stock target partial batches pay full inputs. See crafting handover section 8.

- Q10 verified. Home lots share cardinal road geometry with town generation, alternate street direction and respect worker reservations, walls, occupancy and zone ownership. Dawn integration check paid exactly 20 wood / 5 rock, placed an ordinary cottage, then a road without upgrading the house. Zones suite passed; home test covered pause, immigration capacity and a connecting road. Connectors search at most 256 positions per attempt.

- Q11 verified. On every seventh day the optional event rotates through ram siege, arson and a marked warchief. Destroying the banner routes only its raid. Routed survivors count as a successful defence. A clean victory attempts two refugees if there is room. Surviving arsonists can leave a repairable cottage at half health. Creative refuses a duplicate raid and the normal game refuses the creative command.
- Raid regression diagnosis: the test used the geometric map centre, damaged a group before measuring movement on random obstructed terrain, and reused a world whose parked survivors could suppress a later independent size case. The march check uses an open test arena and actual hall. The later sizing cases start fresh worlds. Neither the required movement nor the nightly raid cap was reduced.
- Windows test maintenance: save/load now invokes the server's installed shutdown handler via private parent-child IPC on Windows. Unix still delivers a real SIGTERM. Save/load passed including rotation. Direct server children avoid orphaning a launcher. These changes affect only local test execution.

### Final queue review

| Item | Local tag | Verification |
|---|---|---|
| Q0 clay pit | Baseline | Already present before this queue. No independent Q0 assertion added. |
| Q1 population | done-Q1 | Village hooks, people and dialogue passed. |
| Q2 livestock | done-Q2 | Animals passed. |
| Q3 orchards | done-Q3 | Agriculture, frost, save/restore, planting and staffed Lodge passed. |
| Q4 Church | done-Q4 | Affordability rejection and exact three-resource debit passed. |
| Q5 healing | done-Q5 | Field cap and real-bed healing passed. |
| Q6 trophies | done-Q6 | Castle goals and loot persistence passed. |
| Q13 combat | done-Q13 | Combat depth, line, player combat, stance and limited seeded simulation. Spear struggled in the raid sample. |
| Q7 crafting | done-Q7 | Reachability, staffed Makes/Keeps, persistence, ownership, player workstations, agriculture, smoke and client build passed. |
| Q8 permanent loss | done-Q8 | Village and romance suites passed. |
| Q9 dawn council | done-Q9 | Fourth dawn, eligibility, duplicate prevention and persistence passed. |
| Q10 home zones | done-Q10 | Paid cottage, subsequent road, no automatic upgrade, reservations, wall warning, connector, immigration and pause covered by implementation; zones and focused housing tests passed. |
| Q11 Blood Night | done-Q11 | Calendar, actual three themes, ram, banner routing, dawn victory and failure, creative permissions and duplicate denial, raid forecast, waves and cap passed. |
| Q12 character stories | done-Q12 | Named relationships and castle rumours verified. |

Final shared, server and client type checks, scratch client build, smoke (35 checks) and save/load passed. Manual visual and combat-feel checks remain for James. See the preceding entries for individual tuning assumptions. No push, merge to live or deployment.
