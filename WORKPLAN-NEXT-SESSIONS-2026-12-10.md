# Work plan for the next sessions (written 2026-12-10)

James: use as much as is sensible of ~50% of the weekly usage on 2026-12-10: ~9 hours, at most 2 more 5-hour sessions.
All paths under C:\Users\maxim\projects. Specs: PLAN-CRAFTING-2026-12-10.md, PLAN-NPC-STATS-2026-12-10.md (both agreed).

## State
- Live game: running ba858111 (snapshot in ~/colony2d-live). Do NOT fast-forward `the-sworn-game` until James approves a
  deploy: `live.ps1 start` re-snapshots from it.
- `tsg-integrate` (branch integrate-2026-12-10): plans + crafting step 2 (window, trade orders) merged. Step 2 has had
  NO review and no on-screen check with a working crafter.
- `tsg-craft1` (craft-step1-2026-12): step 1 agent was finishing its tests. Check `git status` / `git log`; if its work is
  uncommitted, test and commit it. (A shared `git stash` mix-up happened there: look at the tree before trusting it.)
- `tsg-stats` (stats-core-2026-12): empty worktree, installed, ready.

## Session B (first 5 hours): finish crafting, start stats
1. Check step 1, merge into integrate, smoke + tsc. (small)
2. Then up to 3 builders at once, each its own worktree/branch from integrate, one commit per item:
   a. Step 3 gear tiers + carpenter spear + tailor leather armour (opus; save conversion needs care).
   b. Step 4 furniture house upgrades (sonnet/opus).
   c. Stats core in tsg-stats: data model, rolling, 50 traits, passions, save/load, average stays 5 (opus).
3. One review agent over steps 1+2 while they build; fix what it finds.
4. Merge, smoke, on-screen check with screenshots to James, ask about deploying crafting steps 1-4.

## Session C (second 5 hours): finish stats, prove it all works
1. Step 5 craft at the blocks inside workshops.
2. Stats effects (XP, quality, health, damage, labour, nerve, leadership, influence); then UI (person card, best-suited
   first); then growth by practice and hero stats. Two builders at most: these overlap.
3. Review of steps 3-5 and stats; fix findings.
4. Play-through agent: private server, headless Chrome, build workshops WITH crafters, orders, train weapon-only
   militia, upgrade a house, a raid with the new tactics; screenshots; list what looks wrong.
5. Full test suite once (~1 hour, run in background early in the session's last third); compare with the 29 old failures.
6. Frame rate / tick check (scripts/perf-fps.mjs, scripts/bench-ticks.mjs).
7. Update MANUAL-TESTS.md and QUEUE-ALL; ask James before deploying.

## If usage is left over, in this order
Fix the old failing suites; villager talk quality (dry fallbacks); queue items G/T/O in QUEUE-ALL-2026-12-08.md.

## Saving usage
Fresh agents with precise file pointers (do not resume agents over ~200k context). Reviews read-only and short. Run
only related tests until the end-of-session full run. Commit per item so a cut-off loses little.

## Rules
No push. Explicit paths. Never touch ports 8080/5173, ~/colony2d-live, ~/sworn-saves (except an approved deploy: back up
saves first, ff `the-sworn-game`, `live.ps1 update`, record deployed-revision).

## Update
- Step 1 merged into integrate; tsc + smoke pass; trade-orders, militia-gear, stone-axe pass. farm-crew is flaky ("the Barn's farmer works the zone too": failed once, passed on rerun): make it reliable in session B. Session B starts at item 2.
- CHECK BEFORE DEPLOY (session B): builders-farmers fails now and then since step 1 (about 3 runs in 24; 0 in 4 without it): in the plot scenario the new Barn never gets its farmer all day ("visited", 0 grain, no farmer found). Possibly a real vacancy-filling bug with 1 farmer per Barn. Log peopleState vacancies on a failing run.
- 2026-12-10 later: unstaffed-Barn failure NOT reproduced in 14 more runs. Path to check: construction.ts topUpBarnFarmers -> staffPost (vacancy queue) -> work.ts chooseWorkerFor; with one slot, a vacancy nobody takes leaves the Barn idle (two slots hid this).
- 2026-12-10 session B: James said "try finish the queue test and deploy" (deploy approved once this work is built, reviewed and tested). Running: step 3 (tsg-gear), step 4 (tsg-furn), NPC stats all stages (tsg-stats), review of steps 1+2 + Barn bug (tsg-craft1). Then: merge, step 5, review, full tests, deploy.
- 2026-12-10 21:55: agents running: stats (tsg-stats), step 5 (tsg-gear), test fixes (tsg-tests), play-test + review fixes (tsg-play), talk (tsg-talk2). Merge, test and deploy by ~23:30. Perf check after agents finish.
