# Art and gameplay queue — completed 1 December 2026

Completed in the paper-doll checkout and subsequently deployed live with James’s explicit authorization on 1 December 2026. See DEPLOYMENT-2026-12-01.md. No Git push.

- Hero remains complete painted sprites: 600 atlas sets, 7,584 frames; four matched outfits, 18 equipment choices, foot and five horse coats. Rig remains prohibited. See docs/paper-doll/HERO-SPRITES.md.
- Delivered 176 new/replacement runtime PNGs, including 13 dedicated building exteriors, resource icons, workstations, bridges, crops, festival props, cave creatures and status art. Sources, built-in generation prompts and slicing maps: art-sources/world-completion/. Reproduction: node scripts/world-art-intake.mjs.
- Every one of the 84 progression items and eight carried resources has an existing icon. All registered base/optional building files resolve. Historical unused rig/blueprint/deposit-mine requests remain retired; optional festival dancing is not a runtime requirement (villagers retain their jobs).
- 26 workplace types have three layouts each: 78 enterable rooms with chests and usable native crafting/workstation actions. Animal stations tend their houses; City Watch desk opens its roster; Cellar opens Stockpile.
- Four bandit stockades have distinct barracks, prison, chief’s hall and yards, screened entry, two flanks, collision cover, ten enemies and native adventure interactions. Tent bases now reserve their painted width.
- Horizontal/vertical bridge spans have continuous decks and matching alpha edges; two-lane direction selection and two-tile raised/lowered drawbridge assets are wired.
- Neutral domestic herds can be clicked to tame, physically follow/wait, and join compatible houses with room. Full/wrong-species houses do not consume animals. Current-format saves preserve herds.
- Keepers gain XP between chores while they have animals. Hunters use reachable firing approaches and bounded distinct prey-spawn candidates, avoiding unlucky repeated random tiles. No direct fake meat awards.
- City Watch takes up to 12 existing soldiers per house. Painted zones cache loops favouring gates, roads, buildings and accessible walls; gate pauses, normal combat and manual commands are retained. Watch training stops at level 3 (300 XP); ownership/civilian rejection and destroyed-house cleanup are covered.

## Verification
- TypeScript checks: client, server, shared passed.
- Production client build passed to /tmp/sworn-art-final-client-20261201. Standard large-bundle warning only.
- Standard smoke suite: 35/35 passed on private ports/scratch saves.
- Targeted suites: animals, interiors, zones, work-priorities and homestead-watch passed. The last includes hunter meat production, tame/follow/wait, full/incompatible houses, keeper XP, patrol ownership/movement/XP/manual override and current-format save/load.
- Artwork audit passed: 176 assets with real transparency; 84 items; eight resources; 78 reachable workshop rooms; four forts and 48 adventure placement seeds; connected bridge decks.
- Actual-game browser review passed: Dairy crafting, Watch desk/roster, ten fort enemies, no browser errors or missing sprite responses. Screenshot checked for readable rooms, larger tents, towers, cover and enemies.
- Hero browser check passed 587 selections and 576 clipping checks; exact selected-source default pixels; bounded 12 atlas/128 frame cache; missing-atlas complete-sprite fallback; no rig requests.

Manual taste checks and long multiplayer play remain useful, but there is no implementation or failing check left in this queue. See MANUAL-TESTS.md for a short play checklist. Do not run live.sh or touch port 8080. Deployment and push require a separate explicit instruction.
