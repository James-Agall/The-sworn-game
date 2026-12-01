# Live deployment — 1 December 2026

James explicitly authorized deployment in chat: “what have you done so far, and you can deploy to live”. This supersedes the earlier no-live restriction for this deployment only. No Git push was requested or performed.

Deployed tested game revision 6d2afdf1068e58800e0bb076a64de52c092d28a4 from paper-doll to /home/james/colony2d-live. The previous live revision is an ancestor of this release; no newer live code was dropped. Packed atlas was regenerated (5,019 sprites), and the complete client rebuilt before stopping the game. Live server uses its frozen shared package and the original save directory. Test hooks are disabled.

The old server received graceful termination, allowing its normal shutdown-save handler to run; all saves present on disk were backed up after the server stopped. Previous release and consistent saves are retained at /home/james/colony2d-backups/20261201-6d2afdf1-081623/ (release/ and saves/). Original saves remain at /home/james/projects/the-sworn-game/server/saves.

Verified: HTTP 200 on localhost:5173, server listening on :8080, clean server boot log, 600 hero sets and 5,019 packed art entries, and PNG responses for City Watch, bridges, mine shaft and cave bat. Hero rig remains disabled. No gameplay tests were run against live.

Use http://localhost:5173/ and hard-refresh to discard the older client. Continue in the menu loads saved progress. New placement/layout content appears in new locations/worlds; already generated world objects are not restamped.

Operational receipt: /home/james/colony2d-live/deployment-result.json. Future automated tests must still use scratch saves/private ports. Future deployments and pushes require authorization for their own scope.
