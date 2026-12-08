# Deployment, 2026-12-08

Live game updated from 02fb288d to dab9370f (branch `recruit-2026-12`, fast-forwarded into `clay-pit-anywhere`).
Not pushed.

## What is in it
- Recruit loyalty, promises and wages; negotiation card; village consequences; fort reinforcements.
- Work rounds: one worker looks after several stations of one field; add or drop stations in the journal.
- Conversations that hold a thread; news that villagers saw or heard; villagers who run up with it; promises; lore.
- With AI dialogue on: a raid leader may pick a building to strike.

## Checks
- Type checks (server, client), smoke (35 checks), progression audit: pass.
- Full test run: 29 suites fail here and also on 02fb288d. `tile-sprites-roundtrip` passes or fails from run to run
  on both. The two model tests that this change broke were updated and pass.
- A copy of the latest save (day 373) loaded with no errors.
- After start: ports 8080 and 5173 listening, both answer 200, clean boot log, test hooks off.
- Frame rate: `PERFORMANCE-CHECK-2026-12-08.md`.
- Not done: nobody has played or looked at the new features on screen.

## To go back
Backup: `C:\Users\maxim\sworn-backups\2026-12-08-predeploy` (`saves\` and `release\`). Stop the game with `live.ps1
stop`, copy `release\server`, `release\client\dist` and `release\shared` back over `colony2d-live`, restore saves if
needed, then start the server and client without re-snapshotting. Or reset `clay-pit-anywhere` to 02fb288d and run
`live.ps1 update`.

## Behaviour that changed
- Typed questions to your own villagers about news, family, friends, work and the like are answered by the game's
  own conversation code, not free model chat. Other questions still go to the model when AI dialogue is on.
