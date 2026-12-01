# Combat, region content and queue integration — 1 December 2026

James authorized implementation and live deployment after reading HANDOVER-CODEX.md and HANDOVER-CHATGPT-2026-12-01.md. This supersedes the earlier no-deploy note. No push is authorized.

## Result

- Merged current play-build into paper-doll, then shove-guardbreak with --no-ff (0c4eba8f). combat-depth is already an ancestor of shove-guardbreak: Git correctly reports it up to date. Retained current village/festival/farming, companions, complete painted hero sprites and ten-enemy tactical camp interiors.
- Combat now includes the existing committed strikes, enemy telegraphs, parries, dodges, shield bash/kick, pushes and guard breaks. The guide explains guard/brace and Right Mouse + Space. Restored combat stamina visibility below the illustrated hero vitals.
- Golden beet stew increases combat stamina maximum and regeneration, obeying normal recovery delay, guard drain and exhaustion. Tool energy remains unchanged. The buff expires correctly and is saved through the existing meal state.
- Worldgen 24 restores one Ogre Warlord, Castle Ruin guardians, mini-boss packs, and bandit/orc sites on 128/160/256/512 region worlds. Their footprints are reserved before terrain/scenery generation, preserving city reservations and native ruin decoration/entrance. Historical generation versions remain unchanged.
- Returning defenders now plan with their own site's gate permissions. Stationary posted town sentries no longer hold a gate open merely by standing beside it; travelling residents can still pass through their own gates. Player entry remains governed by day/night and diplomatic permissions.
- All previously delivered art and usable workplace interiors remain wired. The audit covers 176 runtime PNGs, 84 resource items, eight carried resources, 78 workplace rooms, four strategic camp variants and continuous horizontal/vertical bridges. The hero rig remains prohibited.

## Validation

Targeted tests only; no full npm test and no test servers on live ports. Type checks pass for server, client and shared. Private-browser review passed: visible draining combat stamina, native dairy crafting, Watch roster interaction, ten camp enemies, no missing sprite responses and no page errors. Art audit passes, with rigAllowed false.

Passed the handover's appearance, builders-farmers, character-sheet, data-templates, day-respawn, keep-footprints, player-workstations, settlements, shelter-overflow, sites, walls-regrow, ward-priest-patrol, work-priorities, world-512 and world-gen-poi suites. The separately noted upgrades-church suite also passed. Combat-depth, player-combat, combat-line, shove, stamina, farming, slow-farming, festivals, guide and current save/load checks passed. goals-castle passes with three fresh worlds at each of 128/160/256/512, real streamed boss snapshots, goal progression/rewards and save/load.

Final ward-lapse and slow-farming checks pass. Smoke passes all 35 checks (22.2 seconds); current-format save/load passes.

The combat-line stress fixture (100 enemies) averaged about 1.9 ms/server tick; this is not a client FPS measurement or a guarantee for every world.

## Test fixture repairs

Retained assertions of real behavior, updating stale fixtures to current timed attacks, people staffing, actual generated towns/gates, interior chest interaction and registered footprints. Ward/shelter clock jumps shorten setup; the ward's actual grace and duplicate-spawn observation remain real-time. A demon already in melee range proves activity by a committed attack as well as movement. Streaming audits count parked entities globally and approach their chunk to assert the actual client snapshot.

The original data-templates-golden.json remains untouched. data-templates-schema-20261201.json separately records deliberate current save fields and 26 additional workplace bindings. Original geometry, draw counts, template data and interior layout hashes remain checked against the original migration baseline. No test was skipped or disabled.

Main and paper-doll started clean for this integration. The newer explicit request to repair the named failures covers halflatch-ward-lapse and shelter-overflow; only those two of the six historically protected tests were changed here. The other four remain untouched.

Two early concurrently started test runners collided while allocating private ports. Their affected results were discarded and the relevant suites rerun sequentially. Do not run multiple copies of scripts/run-tests.mjs concurrently. The runner now also recognizes spawnSync regression wrappers, avoiding an unnecessary second server, and gives every test process a scratch save directory, including wrappers. The slow-farming pasture fixture refreshes occupancy and moves the hero into real placement range.

## Deployment and follow-up

Deployed **04465e98** to http://localhost:5173/ on 1 December 2026. Previous live build and all 36 disk-save files are retained at `/home/james/colony2d-backups/20261201-04465e98-095723-retry`. Both services, all six atlas sheets and required assets respond successfully. Complete hero sprites remain selected; rigAllowed is false.

Used a prepared frozen release: build first, validate current live process IDs, gracefully stop, copy all disk saves, retain the old release, install the prepared release and verify both services and served art. Preserve save locations and keep test hooks disabled. No destructive live.sh rebuild. Exact revision and backup path are recorded in `~/colony2d-live/deployment-result.json` and the desktop output `outputs/live-deployment.json`.

The first installation attempt detected an older atlas copied from the main checkout and automatically rolled back. Rebuilt all 5,019 atlas entries, retained the initial save backup, and deployed successfully on retry. The six packed image hashes match the previously verified live artwork. Future prepared builds regenerate the atlas before building.

Start a NEW game for the additional generated bosses/sites; this is not an old-save migration. Future farming chains, fervour, terrain modifiers, squads, feints and other parked work remain parked.

Manual browser checklist: see the new section in MANUAL-TESTS.md. Automated screenshots do not replace James's visual playtest.
