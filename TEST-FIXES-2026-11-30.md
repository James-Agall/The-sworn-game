# Test fixes 2026-11-30 (branch fix-tests)

All fixes are TEST fixes: the game behaviour each test tripped on was an intended later change. No game bugs fixed.
Common cause: the region world (worldgen 12+, 182c4ec) is now the generator for 128+ maps (no scattered camps,
region cities everywhere, streaming on from 128 tiles), plus long days (9f5b8de), starter sword (abb570c) and tree
sizes (52fb613).

| Test | Cause | Fix | Commit |
|---|---|---|---|
| camp-templates | 160 map at v23 has no scattered camps | D/B generate at worldgen 11 | 15f3c40 |
| camp-hearth | 160 map has no loose bandit camp | boot an 80 map | fe24741 |
| ground-items | despawn hard-coded the old 375 s day | 3 x 562 s x 20 ticks | 64a2cba |
| settlement-templates | 256 map at v23 has only region cities (tier 3) | D at worldgen 11 | 286e939 |
| town-center | stale SOLID walk got stuck; hit is 18 with starter sword | teleport hook; 15 x damageMult | 44ae873 |
| hunger-roads | Halls are 3x3, only anchor tile checked | open patch + full 3x3 check | a097db0 |
| streaming-abstract | stamp search too small; warband check raced chunk reclassify / engaged | search 16; force reclassify, stand 12 tiles off | a4991d1 |
| warbands | streaming on at 256: warband abstract only when COLD (never, TC anchor) | assert the streaming rule | 7a5f648 |
| wagons | no human fort template fits a 256 region map | trade with a world-gen settlement | c43ba7a |
| villager-talk | hub option renamed (e609da1) | new label | 9811706 |
| streaming-world | no bandit/orc sites on region world | stamp a Thornwick | e1770f0 |
| quests (flaky) | stamp misses, fort out of range, unsighted keep, landmark camps | world giver + in-range fort, wait for reveal, skip landmarks (10/10) | a8c3b52 |
| formation C (flaky) | target was a guardian ~70 tiles off | spawn a troll 9-12 tiles off (4/4) | c0a633a |
| upgrades-church | wood +1/3/6 by tree size; sword damage; mobs near; stuck walks | match rules, clear mobs, teleport in (e) (3/3 alone) | 7dfb1f2 |

## Left
- goals-castle (160): region world has no outdoor Ogre Warlord / guardians / mini-boss packs (Castle Ruin is an
  entrance). QUESTION for James: "Clear the Castle Ruin" (castleCleared) looks unreachable on 128+ maps; same for
  strife (no bandit/orc sites generated). Not changed.
- smoke, save-load, agri-extra, combat-line: 6/6 passes each, flake not reproduced, not changed.
- upgrades-church still flaked once in the full run (its walk to a new site, gotoNewSite, stuck; 3/3 alone).
- Full suite on fix-tests: 122/140. Failing outside this queue item (not investigated): appearance,
  builders-farmers, character-sheet, data-templates, day-respawn, halflatch-ward-lapse, keep-footprints,
  player-workstations, settlements, shelter-overflow (timeout), sites, walls-regrow, ward-priest-patrol,
  work-priorities, world-512, world-gen-poi (+ goals-castle, upgrades-church above).
