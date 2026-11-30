# Companions that follow the hero (2026-11-29)

## Section 2 design (2026-11-29): followers in buildings, knock-out instead of death, revive at a Church

### What section 1 left
`followers.ts` already holds the interior half (an `inside` list, `goIn` / `comeOut`, `stepInside` on the room grid,
`followerSnapshots` / `followerLive`, the monster proxy `followerTargets` / `hurtFollowerProxy`,
`followersInsideForSave`), built on the adventure companion's pieces (`companionRoomGrid`, `roomPath`,
`clearSight`, `companionInteriorAttack`). None of it was wired: `sim.ts` never stepped it, mines.ts never targeted it,
interiors.ts never drew it, saves.ts never wrote it. Section 2 wires it rather than writing a parallel system.

### Wiring
- `sim.ts`: `stepFollowersInside()` beside `stepCompanions()`.
- `mines.ts` `updateMines`: monsters target `followerTargets(ps)` as well as the companion proxies. `biteHero` asks
  `hurtFollowerProxy` first (today `hurtCompanionProxy` swallows every ally proxy, so a follower could never be hit).
- `interiors.ts`: the view's NPCs and the live NPC list include `followerSnapshots` / `followerLive`. A follower
  entering, or moving with the hero to another storey / mine layer, re-sends the view so it appears at once.
- `saves.ts`: followers inside are saved with the colonists (their world body waits at the door; a load puts them
  there). `resetFollowers()` on a new / loaded world.
- `heroes.ts` roster: Keep heroes inside a building are still "alive"; knocked-out ones show as "knocked out".
- Peaceful interiors (homes, hall, church, tavern ...): followers stand beside the hero, no combat. Hostile ones
  (every interior with a `mineRecAt` record: bandit camps, caves, ruins, mines): they strike monsters and are struck.
  They are not loot (they are not mobs or ground items).

### Knock-out instead of death (every party follower, world and interiors)
- Hook in `combat.ts damageColonist`, beside `companionDowned`: a unit with `follow` set reaching 0 HP is knocked
  out, not killed: no grave, no death toast, no vacancy / respawn, no hero fee.
- It leaves the party (`follow` cleared) and the map (out of `colonists` / `inside`), and is held in a knocked-out list
  as `Colonist.knockedOut = { owner, church }` (saved with the colonists; restored into the list on load).
- `church` = the nearest own Church (ChurchPost of the follower's clan, not a town's) to where it fell, or null:
  "knocked out, awaiting a Church". Once a second the list is re-checked: a newly built Church takes those waiting
  (toast), a destroyed one sends its patients to the next nearest (or back to waiting).
- Revive: message `reviveFollower { id }`. The hero must be at an own Church: inside its interior, or within
  `FOLLOW_REVIVE_RANGE_TILES` (4) of it outside. Any own Church will do (they are carried to the nearest; the hero
  need not chase that exact one). Cost `FOLLOW_REVIVE_GOLD` = 15 clan gold (the same price as the companion's forge
  recovery). The follower stands up beside the hero and rejoins the party if there is room (else stays there).
- Offered in: the Church's building panel (a Revive row per knocked-out follower of yours), and the hero sheet's
  Player tab (a "Party" box listing the knocked-out with a Revive button, enabled when you stand at / in a Church).
- Reduced stats after revive: `Colonist.recover = { until, base, cap }` (saved): max HP `cap` = 75% of `base`, damage
  x0.75 (in `units.ts unitStats`, so every blow it strikes, world or interior), for 3 game days (`until` in
  cycleTicks). If something else rewrites its max HP meanwhile (level up, building upgrade), that becomes the new base.
  At `until` the max HP returns to base (HP is not topped up). Constants in one place: `shared/src/party.ts`.
- Not changed: soldiers / villagers that are not following die as before.

### The expedition companion (companions.ts)
It already never dies: at 0 HP it is "injured" and recovered at Hesta's forge for 15 gold after a day. Kept as it is
(its own place and story), and made consistent with followers: a companion recovered at the forge also gets the
same 3-day "Recovering" state (75% max HP, 75% damage; its interior blows use the same multiplier).

### Client
- `PlayerSnapshot.party.down`: this hero's knocked-out followers (name, kind, the Church or null).
- `ColonistSnapshot.recover`: game days left of reduced stats.
- Hero sheet Player tab: "Party" box: knocked out (at which Church, or "awaiting a Church: build one") with Revive
  (15 gold) buttons, and recovering followers ("Recovering, 2 days"). A Keep hero tab shows "Recovering" / "Knocked
  out" in its HP line.
- Church panel: Revive buttons. Toasts (event feed) for knock-out, carried to a Church, revive, recovered.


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

## Section 2 built: buildings, knock-out, Church revive (results)

- Built as designed above. Choices made:
  - **Revive:** 15 clan gold, the same price as the companion's forge recovery. It works at any own Church, from inside
    it or within 4 tiles of it outside. A knocked-out follower is still recorded as lying in the nearest Church.
  - **After the revive:** the follower rejoins the party if there is room. If the party is full, it stays where it
    stood up and does not follow.
  - **The 25% retreat from section 1 is kept.** Followers inside a hostile building fall back to the door at 25% HP,
    so most knock-outs happen to a follower caught by a heavy blow.
  - **Expedition companion:** it keeps its forge recovery. Once recovered, it also gets the 3-day "Recovering" state.
  - **Keep heroes:** a hero inside a building now counts in the Keep roster (before, it was missing from the roster
    while indoors). A knocked-out hero shows as "knocked out: revive at a Church".
- **Files:**
  - New: `shared/src/party.ts` (the constants and the party snapshot type).
  - Server: `followers.ts`, with hooks in `combat.ts`, `units.ts`, `sim.ts`, `mines.ts`, `interiors.ts`, `saves.ts`,
    `index.ts`, `construction.ts`, `heroes.ts`, `companions.ts` and `types.ts`.
  - Shared: `protocol.ts`.
  - Client: `game/heroSheet.ts` (the Party box and the Recovering / knocked-out HP text), `game/buildingPanel.ts`
    (the Church's Revive buttons) and `index.html`.
- **Tests:**
  - `npm test -- followers`: PASS, 83 checks (26 from section 1 and 57 new). The new ones cover:
    - Buildings:
      - In and out of a Tavern, walking around the room, upstairs and back.
      - A follower more than 10 tiles from the door stays outside.
      - A bandit camp: they hit the bandits and the bandits hit them.
      - A 3-level Mine, down a layer and back up.
    - Knock-outs:
      - With no Church, then a Church built, then that Church destroyed.
      - A revive refused away from a Church, then done beside one and from inside one.
      - The 15 gold cost, and 75% max HP and damage for 3 days, then full strength again.
      - A max HP change during recovery becomes the new base.
      - A revive with the party full.
      - A soldier that is not following still dies; a Keep hero follower is knocked out instead.
      - A knock-out inside the camp.
    - Save / load: followers inside, knocked out and recovering all save and load, and an older save loads unchanged.
  - server and client `tsc --noEmit`: clean.
  - Related suites PASS: adventure-experience, adventure, followers, interior-drops, interior-interactions-wire,
    interior-refresh, interiors, mines, orders, player-combat, romance, save-load, smoke, village-people.
  - upgrades-church FAILS (5 lines: a houses site walk, the friendly-fire hit and bishop healing, the grain harvest).
    It is on the list of known failures from base f6e204e, and none of those lines involve following units. I did not
    run it again on base.
  - Browser smoke: not run. There is no Chromium on this machine (the path `followers-smoke.mjs` expects is gone).
    `followers-smoke.mjs` is unchanged, and there are no screenshots for section 2.

## Manual checklist for James (section 2)

1. Select 3 soldiers and a Keep hero and press Follow me (Shift+G). Walk into one of your houses or the Tavern: they
   appear beside you inside and walk after you around the room.
2. Go up the Tavern / Hall stairs: they come up with you. Come back down and leave: they come out beside you and
   keep following.
3. Enter a bandit camp or cave with them: they attack the bandits, and the bandits attack them.
4. In a Mine of level 2 or more, climb down the shaft: they come down to the new level with you.
5. Let a follower fall to 0 HP in the open: there is no grave and no "has died". The toast says it is knocked out
   and carried to your Church, or "awaiting a Church" if you have none.
6. Open the hero sheet (`) on the Player tab: "Your party" lists it. With no Church, Revive is greyed out with
   "build one".
7. Build or walk to your Church: the Revive (15 gold) button is enabled beside the Church and inside it. Clicking
   the Church also shows the Revive buttons in its panel.
8. Revive it: it stands up beside you, back in the party, at 75% health. The party box reads "Recovering, 3 days".
9. Let 3 game days pass: a "has recovered" toast, and its full max HP is back.
10. Save while followers are inside a building and one is knocked out, then load: the knocked-out one still lies
    in its Church, and the others stand by the door.
