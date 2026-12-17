# Combat fixes (2026-12-17)

From the combat audit of the same day. Test: `server/combat-fixes-test.mts` (whole fights in-process; in the quick set). "Before" is
`85835ef2`, "after" this branch, the same seeded fights (12 each unless noted).

| # | Problem | Now | Before -> after |
|---|---|---|---|
| 1 | Soldiers on their slots let archers shoot them dead | Struck by an archer, he and the men within 3 tiles go for it, up to 7 tiles from the slot, and go home 5 s after the last blow (`noteStruck`, `answerTarget`) | 4 militia v 2 archers: 0/12 -> 12/12 won, all home after |
| 2 | Hold barely fought | `HOLD_LEASH_TILES` 0.5 -> 2.5; no chase, no answering archers | 12 spearmen on Hold v 18 orcs: 0.0 -> 3.3 left (4.3 without an order) |
| 3 | Followers froze in a fight | What the follow code picks is an ordered target, so the slot leash no longer drops it | standing idle 60% -> 6%; three archers cleared 0/12 -> 11/12 |
| 4 | All followers on one enemy | Nearest with room, enemies on the hero first, each companion already on it counts 2 tiles | six knights v 4 orcs: 0.7 -> 2.8 enemies fought at once |
| 5 | Healers fought and fell behind | A healer takes no enemy; heals near the hero, else follows | 7.6 -> 2.0 tiles behind |
| 6 | Followers ignored a hostile town's guards | Uses the same neutral check as the soldiers | test |
| 7 | Pincer stood under arrows | Not picked with a quarter or more archers against it; a centre that is shot at closes in | orcs picked it in every such battle -> never; archers won 34 of 40 -> 31 of 40 |
| 8 | Followers stayed in a fight the hero had left | Break off at 10 tiles, fight again within 4 | still 12+ tiles behind after 8 s: 4 of 4 -> 0 of 4 |

Smaller ones:

- Badly hurt followers (under 25%) fall back behind the hero until 50%: knocked out 4/12 -> 0/12.
- Soldiers on their own posts come when anyone within 14 tiles is struck (12 tiles from the post at most): 14 in a ring lost 97% -> 75%.
  Not men on a wall or gate post, on patrol, in a task force or on Defensive, and nobody through a wall.
- An enemy hit by a hero in the last 3 s turns on them when they are about as near as its soldier.
- Flanks: a band nobody opposes has no flank; against men without a regiment it faces them (it counted as facing east). Survivors by
  direction: 80-91% -> 84-90% (40 fights each).
- 200 a side at a closed wall, 500 x 500 map: slowest tick 734 -> 90 ms, average 24 -> 5 ms. Each enemy flooded the map for a way in that
  was not there; `sealedOffFromMobs` looks from inside once for all of them (towns up to 20,000 tiles inside).
- A soldier who found nobody looks again after half a second (was one second). Healers go to the worst hurt, not to heroes indoors.
- The last band of a beaten army retreats with it (`allies` in `battle.ts` remembers the fallen bands).
- A follower gives up on an enemy or patient it cannot get to (2 s without moving closer) for 6 s.

## Selecting soldiers (same update)

With a weapon drawn the left button strikes, so soldiers could not be clicked in the adventure view. The right button selects there (a
click, or a dragged box) while nobody is selected and no foe is within 320 px; with a foe near it is the shield. Ctrl + right always
selects. `rightMouseSelects` in `shared/src/combatRules.ts`; the press itself in `client/src/main.ts`.

## Left for later (second review, minor)

- A melee follower left outside while the hero is indoors still fights near its post on Retreat (`followers.ts`, `if (p.interior)`; older
  than this update).
- A second pointer (touch) pressed while a heavy strike is held can leave the strike held until Space or a lost focus (`playerCombat.ts`).

## Tests that fail now and then on the version before as well

`army-damage` (no hits on one post), `cavalry-siege` (K, G, R), `combat-line`, `economy-goods` (A), `raid-morale`, `warbands` (C, S): random maps.
