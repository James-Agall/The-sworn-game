# NPC conversations deployed — 1 December 2026

James explicitly approved deployment: “deploy it”. Live code: **3a052a6aac3d1a1a044a984fd96b158806458a49**, tested feature commit `1029e4ef3b7371f996fd3078aa49bb335d4add3a`. Main/play-build contains the feature via a --no-ff merge. No push was requested or performed.

NPCs remain still during an active conversation and resume their preserved route/job afterward. This covers colony workers, soldiers, town guards/residents and indoor residents. Damage/hostility overrides the hold; closing, leaving, disconnecting and three real minutes of inactivity release it.

Typed Talk now receives the exact question and recent dialogue as quoted data, shows a transcript and supports follow-ups without the former eight-line cutoff. Saved memory remains bounded. The model only classifies/words dialogue; native code owns effects and all quest/trade/reward choices. Adult named indoor residents can use their public authored biography. Further behavior, prompt/guard details and testing are in NPC-CONVERSATIONS-2026-12-01.md.

Local dialogue remains **Off by default**. Hard-refresh http://localhost:5173/ with Ctrl+F5, use Continue for saved progress, then enable **Settings → Display → Local NPC dialogue → Talk**. Approach a peaceful person and press E; ask a question, then a follow-up. Escape or Farewell releases them. A cold model may need to preload; templates remain available.

## Verification and limits

- Shared/server/client type checks, eight targeted suites, save/load, smoke 35/35 and the production build pass. The four conversation/LLM suites were rerun after the final changes.
- Frozen release browser readiness passed on private ports with fresh temporary saves: no page errors or failed sprite assets, Talk option present, Off by default. This was readiness checking, not James's full playtest.
- Live HTTP and WebSocket readiness passed; served client bundle matched disk; production test hooks remain disabled. Live checks were read-only; no gameplay hooks or model activation were used.
- All 5,019 atlas entries, six atlas sheet hashes and 600 complete painted hero sets are retained. No rig was introduced.
- Final real local-model two-turn sample: correct job/small_talk classification; total reply times 2675 and 2251 ms. Model work remains outside simulation ticks. This does not establish 100 FPS with GPU inference running.

## Backup and restart

Previous release: `203312b20ebe81d67f57d435ac968483ab7e5549`. Backup: `/home/james/colony2d-backups/20261201-npc-1029e4ef-134117`. Both `pre-shutdown-saves` and consistent post-shutdown `saves` retain 39 disk files; the previous frozen build is in `release` for rollback.

The old game's actual runtime received one graceful shutdown signal, allowing its save handler to finish before the build switch: `[save] autosave on SIGTERM (autosave-313): 57.9 ms`. The current world was written to autosave-313. Test data never touched the original saves. Only identified owned process groups were stopped; scripts/live.sh was not run or edited.

Operational receipt: `/home/james/colony2d-live/deployment-result.json`. Main has a subsequent documentation-only commit recording this deployment. Its runtime source matches the deployed merge.

James's short in-game checklist is at the end of MANUAL-TESTS.md.
