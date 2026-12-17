# Progression faults and fair first days (queue, 2026-12-17)

From the design and progression review of 2026-12-17. Branch `engine-fixes-2026-12-16`. James: "yes, add all these fixes
and list out". No push and no deploy until James says so. Test for the whole list: `server/fair-start-test.mts`.

| # | Fix | What changed | Status |
|---|---|---|---|
| 1 | Other towns' buildings unlocked yours | Only your own buildings count for unlocks and "built" | done |
| 2 | "Place a building" was done at the start | Wild walls no longer count; a placed site or finished building does | done |
| 3 | The Mason could never reach level 2 | Between tools the Mason carves spare stone for sale (6 rock, 1 gold), leaving 100 rock | done |
| 4 | Idle workers learnt | No XP without materials or with the store full; a batch teaches by how long it takes (30 s: 3 XP) | done |
| 5 | The Bloomery used up all iron | It leaves 20 iron; your own orders and your hero may use it | done |
| 6 | First raids too hard | A village's first 5 nights: raids grow at half pace, 20-80 % building damage, no toughness bonus, home at dawn, no Blood Night or camp raid. Counts from the village's own founding; later villages catch up with the world over 10 days | done |
| 7 | Food ran out before the harvest | 160 grain at the start, was 80. Also 4 wooden spears and 4 leather armours | done |
| 8 | The guide said training takes a day | It says training is instant and what gear is needed | done |
| 9 | Nothing pointed to the tavern | Called out in the first minute with distance and direction, marked on the map, first line of the Progression panel for the first days | done |
| 10 | Money and any words hired everyone | Two reasons that don't suit a person and they leave for good; most want weekly pay; the offer buttons fit the person; a held promise can be taken back and comes back if they move on | done |
| 11 | No small prisoner camp | New worlds get one 20-34 tiles away (2 guards, 3 prisoners) where there is room; older saves keep their map | done |
| 12 | The first Militia Camp held 2 | It holds 4 (level 2: 6, level 3: 10) | done |

## Measured

- Scripted towns, hero idle, 4 soldiers, raids on (size 512, seeds 1-4): the Town Center falls on day 5-6. Before: day 3
  (seeds 1 and 2). With nobody defending: day 3-4, before: the first night or the morning after. The script never hires
  and leaves 300-800 gold unspent, so this is a lower bound.
- No raids, 13 days, 3 worlds: Blacksmith day 5.5-6.3, iron pickaxe 8.3-10.1, steel 10.6-12.3 in all three (before: 2 of
  3 by day 16). Carpenter level 2.
- Hiring, 3,000 worlds: price and random reasons about 68 % of travellers, 35 % of sellswords; what they want plus the
  price 97 % and 82 %. Price alone (asking price): nobody.

## Open

- Soldiers on the default stance do not answer archers who shoot from 4 tiles (combat audit, 2026-12-17). The likeliest
  reason the scripted towns still fall.
- `save-load-test` (construction site pending) and `raid-march-test` (direction at a corner) fail now and then, before
  these changes too (2 of 10 and 1 of 40 on 4c722aa9).
