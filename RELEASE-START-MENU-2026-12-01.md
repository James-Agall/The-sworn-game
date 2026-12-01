# Start menu deployed — 1 December 2026

James approved “Deploy now”, paused preparation, then explicitly requested “finish deployment”. The approved menu is now live at http://localhost:5173/.

Live runtime: **7b517bf4e16be81b8f33d06ade7ddb0ce1af7c8b**. Tested feature: `e5d4b7869bbf005e8f1c8e27d25677e9fc62c4c3`. Main/play-build contains the feature via --no-ff merge. No push.

The primary actions are Continue, New Game and Join a Match. Continue resumes the latest saved game; New Game offers Colony/Solo/Creative and creates one fresh world; Join finds a host and lists its real clans, allowing a clan join or a new clan. Joining does not reset the world, claim settings, load a save or reset the saved hero. Each host still runs one active world; New Game explains that existing players will move to the new world.

Validation before deployment: three TypeScript checks, startup/clans/save-load suites, smoke 35/35 and production build passed. A private browser readiness check exercised the menu flows and showed no page errors or failed assets. The final frozen production bundle was checked privately again before installation. Full playtest checklist: START-MENU-2026-12-01.md and MANUAL-TESTS.md.

Live verification passed: served bundle matches disk, new menu controls exist, GET /match lists clans, and HTTP/WebSocket welcome/snapshot work. Production test hooks remain disabled, optional local dialogue defaults Off. These were readiness checks, not gameplay/reset commands against live. All 600 painted hero sets, 5,019 atlas entries and six sheet hashes are preserved; no rig.

The live services were already stopped when deployment resumed, so there was no running world to autosave at this installation. All **42 existing disk-save files** were retained and hash-verified in `/home/james/colony2d-backups/20261201-menu-e5d4b786-165735/saves`, with another copy in `pre-shutdown-saves`. The previous build is retained at `/home/james/colony2d-backups/20261201-menu-e5d4b786-165735/release` for rollback. No test saves touched the original save directory, and scripts/live.sh was not run or edited.

Receipt: `/home/james/colony2d-live/deployment-result.json`. This note is a subsequent documentation-only commit; runtime matches the deployed merge.

Refresh with Ctrl+F5. Use Continue to resume saved progress, New Game to create a fresh world, or Join a Match to join/found a clan in a running world.
