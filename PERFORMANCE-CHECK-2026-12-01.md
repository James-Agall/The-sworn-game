> Latest live release: **203312b2**, conversations + performance, deployed with James’s explicit authorization. See [RELEASE-LLM-PERF-2026-12-01.md](RELEASE-LLM-PERF-2026-12-01.md). AI dialogue defaults Off; test hooks are disabled. Earlier no-deploy notes below are historical.

# Performance check — 1 December 2026

The crowded-view CPU bottleneck improved, but **100 FPS is still a target, not a verified standard**. The private Chrome session presented at 60 FPS / roughly 16.7 ms. Both valid crowded comparisons reduced ticker CPU p95 from 10.8–11.0 ms to 7.7–8.1 ms. Snapshot application remains a separate main-thread cost, so this does not prove a complete frame fits 10 ms on a high-refresh display.

Work is on `perf-100fps`, based on play-build `6a09e3d16f59003e4ad86faabcc5bc1467c715e7`. The main/live checkout and LLM review branches were not modified. No push or deploy. The LLM feature branches are not part of this baseline; enabling local inference while playing requires a separate GPU-contention check.

## Changes built

1. **Reuse soldier/monster role-ring geometry.** Pixi graphics preparation and renderer instruction building were prominent in browser profiles. Previously, every snapshot rebuilt all role, clan, fallback-armour and hero rings as vector paths. The client now shares immutable vector contexts by style and reuses positioned marker objects. All colours, stroke widths, alpha, dimensions, hero pips, native ring order and visibility rules remain the same. There is no raster replacement, art simplification or LOD-threshold change. Removed units release their references; the pool retains at most 64 unused styles beyond live styles, and parent destruction releases the cache.
2. **Skip unchanged trail pruning.** A soldier moving less than the existing 3-pixel trail-sampling distance has no new recorded point. Its trail length/pruning cannot change, so that repeated scan is skipped. Spacing, sampling distance, follower targets, collision, route choices, AI frequency and formation rules remain unchanged.

No hero rig, new art, gameplay adjustment, lower simulation/network rate, lower resolution or artificial FPS counter change was introduced.

## Browser results

Windows Chrome headless, native RTX 3050 Laptop GPU through ANGLE/D3D11, 1920×1080, seed 42, a 1024-square creative world. Each valid crowded scene requested 600 soldiers; 598 placements succeeded, with 629 total unit records. Fresh-world normal scenes had 19 unit records. The same 1 ms CPU profiler sampling and eight-second warm windows were used; the figures below are the final rolling 240-frame overlay windows. Chunk queues were empty, with no browser exceptions or warm tasks over 50 ms in the valid samples.

| Warm scene / metric | Before, first / repeat | After, first / repeat |
|---|---:|---:|
| Ordinary town ticker CPU avg | 3.67 / 3.94 ms | 4.09 / 4.11 ms |
| Ordinary town ticker CPU p95 | 4.90 / 6.00 ms | 5.50 / 5.60 ms |
| Crowded ticker CPU avg | 7.00 / 6.67 ms | 6.08 / 5.86 ms |
| Crowded ticker CPU p95 | 11.00 / 10.80 ms | 8.10 / 7.70 ms |
| Crowded renderer draw avg | 6.22 / 5.71 ms | 5.23 / 4.96 ms |
| Crowded snapshot apply avg | 4.26 / 4.65 ms | 4.16 / 3.96 ms |
| Crowded snapshot apply p95 | 6.10 / 7.20 ms | 6.20 / 5.90 ms |
| Crowded GPU avg | 0.88 / 1.14 ms | 1.10 / 1.54 ms |

The main benefit is crowded CPU rendering. Ordinary-town timings do not demonstrate an improvement; the small increase in average CPU is retained here rather than hidden. GPU time also rose, while remaining well below 10 ms in these samples. Do not extrapolate this small set of live, evolving scenes into a universal speed or FPS guarantee. UUID-driven unit ordering and timing mean it is not an identical-tick replay. Ticker CPU excludes snapshot callbacks, and p95 values from separate phases must not be treated as a measured combined-frame p95.

The first pair used separate fresh private backends. The controlled repeat used the frozen original client bundle and candidate bundle against the same updated backend, with an explicit native world restart for each run, isolating the client change. Two intervening runs accidentally retained previously spawned units; their raw files remain, but are explicitly excluded in the receipt. Neither was used for the table.

## Server capacity check

Private fresh-save servers, normal 20 Hz simulation, seed 42, 6.5-second unprofiled windows. This is a **50 ms server-tick budget**, separate from the renderer's 10 ms target. The legacy-staff benchmark setup is held the same on both sides.

| Scenario | Before avg / p95 / max | After avg / p95 / max |
|---|---:|---:|
| town-1024 | 4.62 / 8.05 / 26.81 ms | 4.74 / 8.34 / 20.60 ms |
| march-300 | 6.38 / 10.89 / 14.98 ms | 5.71 / 9.92 / 15.64 ms |
| march-1000 | 14.69 / 22.28 / 48.44 ms | 14.06 / 23.94 / 54.04 ms |
| battle-300 | 11.25 / 20.17 / 34.37 ms | 11.03 / 20.80 / 26.30 ms |

Server results are mixed: the marching average fell slightly, while p95 did not consistently improve and one 1000-unit tick reached 54.0 ms. No general server-tail speedup is claimed. The focused profile points to formation-column work, path searches, separation, snapshot construction/serialization and allocation as remaining costs. Existing simulation and decision cadence were retained.

The initial 256-square private world generated in about 397 ms and the menu-created 1024-square world in about 1,595 ms in the preview log. Startup/asset loading and cold chunk uploads are outside the warm-frame result; no world-generator change was justified by this pass.

## Next work toward a reliable 100 FPS

1. Profile and reduce **snapshot application**, particularly unchanged unit/HUD/selection updates. It still consumes around 4 ms average / 6 ms p95 in the crowded view, outside the ticker measurement. Preserve 20 Hz state updates and interpolation.
2. Reduce remaining **renderer instruction rebuilding and batching cost** while retaining exact tree/building depth and hidden-hero outlines. Any actor-container or static-layer restructure needs depth, camera re-entry, roofs and attachment checks before adoption.
3. Follow up **1000-unit server tail latency** with allocation-aware formation/snapshot profiling and longer samples. Reuse work with correct invalidation; do not slow AI or change path/collision rules to hit a number.
4. Verify the combined frame on an actual **120/144 Hz foreground display path**, including travel, combat, weather and chunk entry. The observed 60 Hz path cannot establish 100 FPS. Also measure optional Ollama GPU contention separately before enabling it for that session.

## Checks and review

- Shared, server and client TypeScript checks pass; the client production build passes.
- Four targeted suites pass: role-ring, trail-cache, forest-column and render-depth.
- The ring test compares native vector instructions/styles for all 144 style combinations, shared geometry, repositioning/reordering, death/removal, style changes, bounded idle retention and live-parent destruction.
- 15,000 moving/stationary trail states and follower targets match the original logic exactly. The native forest-column route still clears obstacles and reforms without penetration.
- Smoke passes 35/35 and current save/load passes, using private ports and fresh temporary saves (`COLONY_WORLD_SEED=13` for verification).

Compact measurements: `docs/performance/2026-12-01.json`. Full raw profiles, logs, screenshots and scripts are retained in the Codex workspace under `outputs/performance-2026-12-01` and `work/perf-check`. The diagnostic preview and browser processes were stopped by their own recorded identities; live ports and saves were not used.

### James's short browser checklist

1. On the review branch, open the game with `?perf=1` on a high-refresh display; compare actual frame p95 with the 10 ms target, not just average FPS. Allow asset/chunk loading to finish before checking warm numbers.
2. Inspect role/clan/armour/hero rings on soldiers and monsters. Switch armour, enter/leave strategy view, remove units and restart the world; rings should keep their appearance and disappear/reappear correctly.
3. March a large group through forest and a gate. Reorder, engage an enemy and finish the move: no new spacing, collision or response delay.
4. Walk behind trees/houses and cross chunk edges while fighting. Outlines, depths, animation and camera re-entry must remain correct. Inspect snapshot-application spikes and long-session memory as well as FPS.
