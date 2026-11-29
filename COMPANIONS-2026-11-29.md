# Companions that follow the hero (2026-11-29)

Branch `companions` (off play-build b8fda52). Spec: QUEUE.md "QUEUED 2026-11-29 — companions follow the hero".

## Design (from what the code has)

### What exists
- **The adventure companion.** `server/src/companions.ts` handles one hired companion per hero profile. It already
  does the hard interior part for that single actor: inside a building, the colonist is taken out of the world
  map and walks a path on the room grid (`roomPath`, `clearSight`). It strikes the monsters of hostile interiors
  with `mines.ts companionInteriorAttack`. Monsters can hit it through a player proxy (`companionTargets` /
  `hurtCompanionProxy`). The interior view draws it (`companionSnapshots` / `companionLive`).
- **The "Follow me" button.** Adventure mode's command bar has a "Follow me" button (Shift+G; `main.ts
  partyCommand`). Today it sends an army `follow` order (`orders.ts updateFollowOrder`): the group re-forms behind
  the player every few tiles at its own marching speed, never enters buildings, and is dropped by any other order.
- **Guard AI.** `units.ts updateGuardColonist` picks targets around the unit's rally point (stance alert range,
  leash) and walks back to the rally at the unit's own speed (`returnToRally`).

### Followers (new: `server/src/followers.ts`)
- **Who.** Your own commandable fighters: recruited Keep heroes (`hero`) and knights, cavalry, archers, militia,
  spearmen, pikemen, bishops. Siege engines, wagons and the Ward Priest are excluded. At most **6 per hero**
  (`FOLLOW_MAX`).
- **State.** `Colonist.follow` holds the owner's hero profile key and is saved with the colonist. `followRest`
  marks a follower that retreated from a fight inside a building.
- **Turning it on and off.** A new message, `follow { unitIds, on }`.
  - On: units are taken out of their order group and keep their stance.
  - Off, or a move order from the player: the unit stays where it is (rally at its current position).
  - Saves without these fields load with nobody following.

### World side (a hook in `updateColonist` before the kind AI, like the wedding guests)
- **Formation.** A loose formation behind the hero, 3 abreast: row r is 1.5 + 1.1·r tiles back, and columns sit
  1.1 tiles apart. It is turned to the hero's heading, taken from the hero's movement, with the last heading kept
  when the hero stands still.
- **Pace.**
  - Within `FOLLOW_CATCHUP_TILES` (3) of its slot, a follower moves at
    `min(own speed, max(hero's measured speed, settle speed))`. It never outruns the hero, and settles into place
    when the hero stops.
  - Further back it moves at its own full speed until it has caught up.
  - When the hero rides (faster than anyone on foot), followers fall back, catch up at full speed, and are placed
    beside the hero if more than `FOLLOW_TELEPORT_TILES` (40) away or unable to path ("keep following across the
    map").
- **Stopping.** At its slot (within 0.35 tiles) the follower stops: no path, idle.
- **Defending the hero.** A hostile attacking the hero, or any active hostile within `FOLLOW_DEFEND_TILES` (6)
  of the hero, hands the follower back to the normal guard AI. Its rally point sits on its slot beside the hero,
  so it fights around the hero, then resumes following.
- **The owner offline or dead.** The follower falls back to its normal AI where it stands.

### Interiors (from `sim.ts`, next to `stepCompanions`)
- **Entering.** When the hero is inside a building, its followers within `FOLLOW_ENTER_TILES` (10) of the door go
  in with it. Each is taken out of the world map, like the companion, and kept in an inside list. Its world body
  waits at the door, so a save while it is inside still writes it out (the saved colonists include those inside)
  and a load puts it back at the door.
- **Inside.**
  - Followers appear beside the hero and walk the room grid to stay within about a tile and a half.
  - In hostile interiors (camps, caves, ruins, mines: every `mineRecAt` interior) they strike monsters with
    `companionInteriorAttack`: reach 5 for archers, 1.5 for others; damage = unit damage × 0.5 clamped to 4..15;
    cooldown 24 ticks for melee, 30 for ranged.
  - Monsters attack them through the same proxy mechanism as the companion.
- **Layers and storeys.** When the hero changes mine layer or storey, followers move to the new layer at the
  hero's position.
- **Leaving.** When the hero exits (or goes offline or dies), followers are placed back on walkable tiles beside
  the hero and resume following.
- **Retreat.** A follower at 25% HP or less inside a hostile interior retreats: it leaves to the door outside and
  will not go in again until it is back over 50%. It is not loot and drops nothing.
- **Death.** If a blow kills a follower inside anyway, the normal death rules apply via `damageColonist`: a Keep
  hero comes back at dawn / dusk for its fee, and a soldier's post becomes a vacancy.
- **Peaceful interiors** (homes, hall, church): followers just stand beside the hero.

### UI
- **Command bar.** The adventure "Follow me" button (one click, Shift+G) now sends `follow`. When everyone
  selected is already following, the button reads "Stop following" and turns it off.
- **Hero sheet.** A Keep hero's tab gets a Follow me / Stop following toggle.
- **Snapshot.** `ColonistSnapshot.follow` marks units following the viewing hero, which drives the button state.
- The command bar's JS placement (`selection.ts placeCommandBar`) is untouched.

### Sections (each committed and reported)
1. World follow + UI + save.
2. Interiors (enter / leave, layers, combat, retreat).

## Section 1 built: world follow + UI (results)

- Built as designed, with one change found while testing. **Pace:** a knight marches at 110 px/s but the hero
  walks at 150, so "the hero's pace" means followers adopt the hero's speed whatever their own:
  - Near their slot they move at the hero's measured speed, plus `FOLLOW_CLOSE_RATE` (20 px/s per tile behind) to
    close a small gap.
  - Further back they run at the larger of their own speed and 1.25 × the hero's pace.
  - On a clear straight line they steer straight at the slot; otherwise they path to it.
- The hero's attacker is chased past the guard leash, set as an ordered target.
- Fixed in passing: the troop orders bar never moved beside the hotbar (b8fda52). `placeCommandBar` tested
  `hotbar.offsetParent`, which is always null for a `position: fixed` element, so the bar stayed under the hotbar
  and its buttons (Follow me among them) could not be clicked. It now tests `getClientRects().length`. The smoke
  test checks the bar sits beside or above the hotbar.
- Files: `server/src/followers.ts` (new). Hooks in `colonists.ts` (updateColonist), `orders.ts` (a move order ends
  following), `index.ts` (the `follow` message; snapshot `follow`), `types.ts`, `companions.ts` (`roomPath`
  exported), `testhooks.ts` (`followers`). Shared `protocol.ts`. Client `main.ts` (Follow me toggle and label),
  `game/heroSheet.ts` (hero tab toggle), `game/selection.ts` (the bar placement fix), `index.html` (tooltip).
- Tests:
  - `npm test -- followers`: PASS, 26 checks.
    - C: the cap of 6, a villager or siege engine refused, a Keep hero accepted, toggling off, a move order and a
      regiment order each end following.
    - F: reaching slots, stopping, staying still, no stacking.
    - S: at the hero's pace within 15% when at the slot, never ahead, keeping up over 10 s of walking, settling,
      catching up at its own speed, placed beside the hero when 40+ tiles away.
    - D: a nearby hostile is fought, the hero's attacker is chased, the rally stays beside the hero.
    - O: owner offline, `follow` saved, older saves not following.
  - server and client `tsc --noEmit`: clean.
  - Browser smoke `node client/followers-smoke.mjs --out <scratch> --port 32470`: 11/11 PASS. Box-select 3
    soldiers and a Keep hero, then Follow me: 4 follow and the button reads "Stop following". Walk 15 tiles east:
    all within 3 tiles, none ahead, still when the hero is still. The hero tab toggle is present.
    Screenshots: `docs/companions/1-selected-party.png`, `2-walking-with-followers.png`,
    `3-stopped-with-followers.png`, `4-hero-sheet-toggle.png`.
  - Related suites PASS: adventure-experience, adventure, combat-line, followers, formation, hero-test, orders,
    regiment-groups, regiment, romance, save-load, smoke, stances, strategy-view, village-people.
  - wagons-test FAILS: "stamped on another fort's grounds", 3 of 3 runs here and 2 of 2 on base b8fda52, so it is
    pre-existing.
