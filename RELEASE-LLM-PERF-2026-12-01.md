> Deployed live: **3a052a6a**, NPC conversation holds and contextual follow-ups. See [RELEASE-NPC-CONVERSATIONS-2026-12-01.md](RELEASE-NPC-CONVERSATIONS-2026-12-01.md). Earlier deployment status and eight-line cutoff notes below are historical. Local dialogue still defaults Off.

# Latest live release — conversations and performance, 1 December 2026

James explicitly requested: “deploy all the work we have done and bring my version up to latest”. This authorizes merging the completed conversation/performance work into play-build and replacing live. Earlier no-deploy/no-main-change notes in the feature reports are historical. No Git push was requested or performed.

Live code: **203312b20ebe81d67f57d435ac968483ab7e5549** at http://localhost:5173/. Tested combined candidate: `1d084e50ac16936db30e0700bf9289812f5fad8c`. The main checkout has both branches merged with --no-ff. This note is a subsequent documentation-only commit; runtime source is unchanged.

## Included

- Local NPC conversation plumbing, template-first villager lines/bubbles, local facts, bounded saved memory, code-owned allowed acts, and typed Talk (120 characters, three-second limit, roughly eight accepted consecutive lines).
- Tavern-rumour introductions, separate court-party pleas and crier wording on the same toast. Material claims, map reveals, quantities, choices, rewards and rulings remain controlled by game code. Scripted named-character stories/quests remain intact.
- Shared native vector geometry for unit role/clan/armour/hero rings and skipped unchanged soldier-trail pruning. Existing art, spacing, collision, AI/simulation cadence, tree/building depth and complete painted hero sprites remain unchanged. The rig remains prohibited.
- A startup-readiness repair in the dialogue integration test: it now waits for the private HTTP listener, rather than assuming the earlier startup log means the port accepts connections. No assertions were removed or weakened.

Voice and commander/strategy/tactics Phases 4/4b were not added. Other parked plans were not resumed.

## Defaults and use

**Local NPC dialogue starts OFF**, with no Ollama calls while disabled. After refreshing the game and connecting, open Settings → Display → Local NPC dialogue → Talk to enable it. The first cold preload can take around 25 seconds; original templates remain available. Ollama uses `http://localhost:11434`, model `qwen3:4b`, unless overridden by the existing environment settings. This is a shared server setting, not saved in the world.

Real-model Phase 3 wording quality and James's full visual playtest remain outstanding. The guarded feature was deployed disabled; no repeat real-model sampling was performed. Previous ordinary-line latency measurements are in LLM-TALK-2026-12-01.md. Performance measurements improved crowded ticker CPU p95 to 7.7–8.1 ms, but **100 FPS is not verified** on the sampled 60 Hz path, and snapshot application remains extra work.

## Validation

All three TypeScript projects pass. All nine targeted suites pass (court, crier, forest-column, llm-integration, llm-phase3, llm, trail-cache, render-depth, role-ring), smoke passes 35/35 and current save/load passes. Tests used private ports/fresh temporary saves and fake Ollama, never live gameplay hooks. The first integration-test run exposed the readiness race, which was fixed and retested successfully.

The complete atlas was regenerated before the production build: **5,019 entries and 600 complete hero sets**. All atlas mappings and all six sheet hashes match previously verified live art. The frozen release loaded in a private Windows browser with no page errors/failed asset responses; its Talk selector was present, enabled after connection, and Off by default.

Live verification passed: HTTP and WebSocket readiness, the exact served client bundle hash, dialogue mode Off, production test hooks disabled, all six atlas sheet responses and existing sprite assets. These were read-only health checks; no gameplay or model-enabling tests were performed against live.

## Saves, backup and operation

Original save directory: `/home/james/projects/the-sworn-game/server/saves`. **All 38 existing disk files are preserved** in `/home/james/colony2d-backups/20261201-latest-1d084e50-123128/saves`, with another pre-shutdown copy in `pre-shutdown-saves`. The previous frozen release is retained in `/home/james/colony2d-backups/20261201-latest-1d084e50-123128/release` for rollback. File hashes were compared after the old processes stopped. The old server was stopped gracefully; it did not emit a new shutdown-autosave line in this session. No existing save file was discarded or replaced by test data.

The prepared release was built and checked before stopping live; installation took a brief restart. Only verified live process groups were stopped. The old release would have been restored automatically on a failed startup/health check. The destructive live.sh rebuild path was not used or edited. Ignore-only tool metadata was excluded from runtime source comparisons.

Operational receipt: `/home/james/colony2d-live/deployment-result.json`; desktop copy: `outputs/deploy-latest/deployment.json`. Current live revision is in `deployed-revision`. Both services run from the frozen copy and original saves, with `COLONY_TEST_HOOKS=0` and `SWORN_LLM_MODE=off`.

## Quick check for James

1. Hard-refresh http://localhost:5173/ (Ctrl+F5) and use Continue to resume saved progress.
2. To try the new conversations, select Local NPC dialogue → Talk in Settings after connecting. Let preload finish, then greet/type to an ordinary villager. Check template fallback and keep quest/reward choices explicit.
3. Inspect rumours, both court parties and one crier announcement; facts and ruling options stay readable. Close a pending exchange or switch Talk Off; no late panel should reopen.
4. Move troops through a forest/gate and inspect their rings, hero occlusion and animation. Use `?perf=1` to inspect snapshot/frame costs on a high-refresh display; this release does not promise a universal 100 FPS.
