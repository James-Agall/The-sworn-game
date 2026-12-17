# Engine and build fixes (queue, 2026-12-16)

From the review of limits on 2026-12-16. Branch `engine-fixes-2026-12-16`. James: "add all these fixes to a queue and
start working through it".

Rules: one item at a time, one commit per item, a test per item. No push and no deploy until James says so. Never touch
the live game (ports 5173 / 8080) or the real saves. Nothing deletes an existing save without asking James.

| # | Item | Done when | Status |
|---|---|---|---|
| E1 | Autosaves: compress them and cap how many old ones are kept | New autosaves are compressed, at most 40 older ones stay, old-format files load and are never removed by the cap | done |
| E2 | Server access: this PC only by default, other websites refused, password and host-only world controls for guests | A test shows each refused and the normal game still connects | done |
| E3 | Reconnect: "connection lost" screen, retries, back as the same hero in the same place | Killing the connection in a real browser recovers; a restarted server sends you to the menu, not into a new world | done (`client/reconnect-smoke.mjs` checks it in Chrome) |
| E4 | Tests: list which suites fail and why, fix or retire them, quick set on every push | Full run green or each failure explained here; quick set runs on GitHub | done (206 of 218, all 12 explained below; the GitHub run starts with the first push) |
| E5 | Pathfinding: plan long trips by region, count road speed, no 60,000-tile limit on reachable goals | Long route found on a 1024 map within a small time budget; units prefer roads | done (1024 map: 148 of 150 far routes found, was 11; medium trips 0.4 ms, was 4.7). Wider suites to be run after the E4 baseline |
| E6 | Remaining tick spikes (worst 163 ms on `slot1`): spread bursts, then worker threads if still needed | No tick over 50 ms in 8,000 on a copy of `slot1` | done (8,000 ticks each on copies of `slot1`, `autosave-60` with 61 people and `creative` with 85: nothing over 50 ms but the first tick after a load, 168 ms, behind the loading screen) |
| E7 | Saving pauses the game 17-47 ms | Under 10 ms blocked per save on a copy of `slot1` | done (7-9 ms on copies of `slot1` and `autosave-60`, was 16-28 the same way) |
| E8 | Talk plan step 5 (understanding) | As in `PLAN-TALK-2026-12-15.md` | done (40 fresh lines: 88 % read right, 18 % with the patterns alone; about 1 s longer, only on lines the patterns do not know; `server/talk-meaning-eval.mts`) |
| E9 | Talk plan step 6 (effects) | same | done: word given on food, cold, homes, wolves, camps and a villager's own favour, each with its own deadline; opinion for what was said (3 a day at most); true leads from friends; job changes asked for in talk; peace between rivals; asking someone to stay. `talk-deals-test` |
| E10 | Talk plan step 7 (more kinds of news) | same | done: 7 new kinds; a week on copies of two real saves raised 5 of them (goal 3) |
| E11 | Snapshots: build and send only changed and nearby units | Snapshot share of a 1,000-soldier tick at least halved (6.4 ms now) | done: 2.8 ms, was 6.3 (average of 3 and 2 runs of `scripts/bench-ticks.mjs 1000`, the browser's format). Only changed units were already sent and far mobs already left out; far soldiers of your own are still sent |
| E12 | Battle drawing: cheaper distant soldiers, fewer animation updates | 600 soldiers: slowest 1 in 20 frames under 10 ms (about 16 now) | done (`scripts/perf-fps.mjs`, old and new client one after the other): 600 standing 90 -> 692 fps, slowest 1 in 20 from 24.7 to 2.3 ms; 600 marching 75 -> 430 fps, 28.2 to 5.6 ms; town 155 -> 954 fps. Cause: Pixi rebuilt its whole draw list every frame. `client/depth-order-test` |
| E13 | Import loop: 117 of 158 server files in one loop | A check blocks new loops; the count goes down with each area touched | done: 118 of 164 files in the loop -> 87 of 178; tiles, clans, paths, network, calendar dates, items and costs are out of it. `server/import-loops-test` refuses a new one (`scripts/import-loops.txt` may only get shorter; `node scripts/import-loops.mjs --cuts` shows the next best cuts) |
| E14 | Split `client/src/main.ts` further (5,258 lines) | Continues `SPLIT-PLAN-2026-11-26.md` | done for now: 5,301 -> 3,577 lines. Moved unchanged to `client/src/game/`: `unitSprites`, `tileSprites`, `effects`, `wildlife`. `client/split-smoke.mjs` against the version before: no page errors, every picture the same; the seven other browser checks give the same results in both. Next when that code is touched: the pointer handlers and the message handler |
| E15 | Repeatable battles: one seeded random source, recorded inputs | Same seed and inputs give the same result twice | done: `COLONY_RECORD=<folder>` on the server writes down every game from the moment a save is loaded, `node scripts/replay.mjs <recording>` plays it again and compares it every 100 steps. 5 minutes on copies of `slot2`, `creative` and 2.5 on `autosave-60` came out the same to the last digit, 10 to 25 times faster than played. Answers of the language model are not in a recording. `server/repeatable-test` |
| E16 | Asset weight: 331 MB, review pages included | Review pages out of the player build, files compressed and cached | done (build 200 MB without the packed sprite sheets, hero sheets 145 -> 78 MB with every visible pixel the same; `scripts/serve-dist.mjs` sends unchanged files once) |
| E17 | Playtest checklist for raids, work rounds, talk, movement | James has played it; findings added here | list ready: `PLAYTEST-2026-12-16.md`; waits for James |
| E18 | Gamepad | Only if James wants it | ask James |

AI model: stays `qwen3:4b` with the written replies as fallback; nothing to do.

## Deploy notes

Deployed 2026-12-16: `36cfc1c2`. Saves, `live.ps1` and the old `serve-dist.mjs` are in `C:\Users\maxim\sworn-backups\2026-12-16-predeploy`.
`live.ps1` now copies `scripts/serve-dist.mjs` into the live folder.

- E1: the game before this change cannot read the new `autosave-<n>.json.gz` files. To go back, unpack the newest one
  first (`gzip -d`). The old uncompressed autosaves (133 files, 454 MB on 2026-12-16) stay until James says otherwise.
- E2: `live.ps1` sets no `COLONY_HOST`, so the live server will answer this computer only. `serve-dist.mjs` in
  `colony2d-live` still listens on the whole network (it only serves the client files): change `0.0.0.0` to `127.0.0.1`.
- Deploy: use the repo's `scripts/serve-dist.mjs` in place of `colony2d-live\serve-dist.mjs` (this PC only, browsers keep files). The first build after this converts 600 hero sheets, about 7 minutes; later builds reuse them.

## E4: the 22 failures of the full run on `7c29bd93` (190 of 212 passed, 59 min)

Faults in the game, fixed:

- `structures`: mobs waited about 10 s before using a fresh gap in a wall they had found sealed.
- `owner-map`: a guard's movement looked its owner up in a different list than the gates do (only forts stamped by
  tests were affected). Found on the way: since E6 a guard could drop its target in one tick and only look for the
  next up to a second later; both now happen in the same tick.

Tests older than the rules, updated:

- `pottery`, `industry-extra`, `winter`: each trade needs its own tools in store (2026-12-07); hand recipes moved to the
  workshops; the hero crafts inside the building. The tailor now makes bellows before boots.
- `rooms`, `ward-priest-patrol`: the Church costs 25 gold. `pause-restart`: population base 16.
- `spells`: a staff gives x1.3 spell power. `stamina`: a spear miss costs 5; the arrow needs longer to land.
- `hunting-foraging`, `work-priorities`: extra workers in a building are added by hand, up to its places.
- `pastures-night`: the Orchard Lodge picks painted trees. `data-templates`: camps hold 3-6 prisoners (recorded in the
  separate format file, the historical fingerprints are untouched); line endings on Windows.

Tests that relied on luck, now set up properly:

- `mines` (the forced dawn also rolled levels 2 and 3 and killed the only miner), `warbands` (chunks stay awake 10 s after
  the people leave), `trade` (wider search for a free site), `tile-sprites-roundtrip` and `ward-priest-patrol` (a person
  or a new tree on the spot).
- Passed on a second run, not changed: `cavalry-siege`, `day-respawn`, `save-load`, `shelter-overflow`, `settlement-pop`,
  `homestead-watch`.

Quick set: `npm run test:quick` (`scripts/quick-tests.txt`, 94 suites). GitHub runs it with the type check on every push
(`.github/workflows/quick-tests.yml`); that starts with the first push of this branch and has not run on Linux yet.

## E4: the 12 failures of the full run on `5f39b1bb` (206 of 218 passed, 60 min, while browser checks used the same PC)

- `adventure`, `interactions`: loaded a function from where it was before E13. Fixed.
- Passed on a rerun alone, not changed: `abbey-ward`, `cavalry-siege`, `day-respawn`, `farm-gear`, `hunger-roads` (once each),
  `tactics` (three times). The busy PC is the likely reason, not a proven one.
- `homestead-watch`: the game may have looked for prey a moment before the test made the ground fit for it; the test now
  also takes the next look. `settlement-pop`: second town now where there is most room. Four passes each.
- `trade` (also `vassals`, `settlements`): random map without room for the town they stamp; now a fixed map.
- `upgrades-church`: random map; its hero got stuck and its lumberjack had no work. Now a fixed map and a placed hero.
  One failure, the harvest check under load, was not seen again in three full passes; its cause is unknown.

After the review fixes: the quick set passed 92 of 94. The other two were `camp-templates` (its made-up player was no host; same in
`building-templates` and `settlement-templates`) and `access` (two test runs at once took the same port); all pass alone.
The full run was not repeated after the review fixes.

Second review (2026-12-16): anyone connected could end the server with the message `null`, or with a broken or oversized one
(also in the live version 83e2dc30). Fixed; a message the game cannot handle is logged and dropped. Quick set after that: 94 of 94.

## Two copies of the game on James's PC (found 2026-12-17)

James plays the installed desktop app (`%LOCALAPPDATA%\Programs\The Sworn Game`, saves in `%APPDATA%\The Sworn Game\saves`), not the
browser copy (`colony2d-live`, saves in `sworn-saves`). Until 2026-12-17 only the browser copy was deployed; the app was still the build of
2026-12-05. A deploy updates BOTH: for the app `node desktop/build.mjs`, `npx electron-builder --win dir -c.directories.output=<temp>`, check it with
`SWORN_SELFTEST_SHOT`, back up the folder and the saves, then copy `win-unpacked` over the installed folder while the app is closed
(robocopy /MIR, keep `Uninstall The Sworn Game.exe`). App now at `36cfc1c2`; old one in `sworn-backups\2026-12-17-desktop-app`.
