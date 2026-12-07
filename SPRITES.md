# colony2d Sprite & Animation Tracker

> **Standing rule:** whenever a new character, unit, monster, building, or decorative object is
> added to the game, add it to this file — both to the "Already sourced" inventory once art
> exists, and to "Outstanding" (with a ready-to-use prompt) if it doesn't yet. This file should
> always reflect the true current state of game art, not just what existed when it was written.

All art is generated externally (ChatGPT image generation) and dropped into
`client/public/sprites/`. Style convention throughout: chunky 16-bit pixel art, thick black
outline, flat cel-shaded coloring, transparent background. There's no fixed pixel scale — raw
source image sizes vary and get normalized in code (`COLONIST_SPRITE_HEIGHT`,
`PLAYER_SPRITE_HEIGHT`, per-kind `MOB_VISUALS` sizing, the building-tier box-fit scaling in
`setTileSprite`) — so every prompt below anchors scale by saying "match the existing sprite"
rather than giving a pixel number.

---

## Current coverage audit — 17 November 2026

The historical “Outstanding” prompts below are not an authoritative missing-file list: many were fulfilled by the autumn pack. All 4,548 pre-existing sprite PNGs were present, nonempty, synchronized with the deployed client and their atlas regions; 799 exported runtime URLs resolved. This pass adds 16 sprites: four weather icons, medicine chest, counter, anvil, throne, manure, two seed bags, exit mat, three hemp stages and forge. See `art-sources/sprite-completion-20261117/README.md` for reproduction, validation and remaining scope boundaries.

Long tables/wardrobes, resource piles/haul loads, wheat plots, dirt floors and matching work/shears icons now use existing art. Hero NPC sheets have 560 aligned frames plus the one-handed spear/shield correction; other supported character configurations retain the painted rig. Cave art is delivered as a library; cave gameplay is not implemented by this art pass.

## Already sourced (in `client/public/sprites/`)

### Painted player rig — #106–109 (2026-11-16)
69 separate painted parts + 14 default aliases, transparent PNGs in `client/public/rig/parts/painted-v1/`; integrated through `heroRig.ts`. Four local source atlases and prompts are in `art-sources/character-creator-20261116/`. Layouts are `scripts/rig-layouts/painted-106-limbs.json` through `painted-109-weapons.json`. Includes limbs, male/female torso and heads, hair/front/back, T1–T3 helms, swords, axes, spears, bows and shields. Existing arrow effects and horse frames are reused.


**Colonists (static pose, 12):** lumberjack, farmer, knight, archer, ironMiner, rockMiner, bishop,
farmhand, artisan, militia, spearman, pikeman.

**Player (walk + attack animated):** `playerWalk0-3` (mounted knight with banner) and
`playerAttack0-1` (lance thrust, no banner), cut from `art-sources/Mounted Knight Pixel Art Sprite
Sheet.png`. Wired as `PLAYER_ANIM_URLS` in `client/src/main.ts`: walk while moving, idle = walk
frame 0, and the thrust plays once on the local Space press or when a melee effect originates at a
player's position (so other players' attacks animate too). Both rows are centered on the horse's
body (bottom 130px), not the banner or lance, so the feet-pinned row swap doesn't hop. The blue
banner/barding hues match the old art (99.8% of blue pixels fully inside the recolor shader's hue
gate), so the per-player hue shift still works. `PLAYER_SPRITE_HEIGHT` went 64 -> 68 so the horse
keeps its old ~40px on-screen width under the taller banner. `player.png` stays as the fallback
if any frame fails to load. `playerIdle.png` (the banner standing frame) is extracted but unused,
per the idle = walk-frame-0 convention.

**Monsters (10 kinds, walk + attack animated):** goblin, wolf, goblinCrossbow, orc, skeleton,
armoredOrc, giantSpider, darkShaman, troll, ogre. Each kind has `<kind>Walk0-3` + `<kind>Attack0-2`
(70 PNGs), wired as a one-look entry in `MOB_VARIANT_URLS` in `client/src/main.ts`, so they use the
bandits' client-side walk/attack inference. The static `<kind>.png` files stay on disk as the
fallback texture only.
- Sources (in `art-sources/`): `Pixel Art Monster Sprite Sheets.png` (goblin, wolf, crossbowman,
  orc), `Pixel Fantasy Monster Animation Sprite Sheet.png` (skeleton, armoured orc, giant spider,
  dark shaman), `Pixel Art Troll and Ogre Cycles.png` (troll, ogre). All three sheets are drawn
  facing right, so no frames were mirrored.
- Extraction: the first sheet carries a real silhouette alpha, which was used directly. The other two
  are opaque, so their dark vignette backgrounds were flood-filled away from the border, stopping at
  the black outline. Outline gaps that leaked into dark-shaded interiors were re-filled. Label pills
  and the grid divider lines were dropped. Detached frame parts stay with their frame: the
  crossbow bolt, the troll and ogre debris, and the Dark Shaman's orb glow. Each row is normalized
  onto one shared canvas with the same convention as the colonist sets: feet on the bottom edge,
  centered on the mass centroid.
- Ranged kinds play their attack cycle at stand-off range (`MOB_ATTACK_ANIM_RANGE_OVERRIDES_PX`).
  That is goblinCrossbow at `TILE_SIZE * 4 + 16` and darkShaman at `TILE_SIZE * 5 + 16`, each
  matching its server range plus slack, like banditArcher.
- Scale: the set's size is still `radius * MOB_SPRITE_SIZE_PER_RADIUS`. Wolf and giantSpider
  (`MOB_ANIM_FIT_LONGER_SIDE`) fit it along the first walk frame's longer side, as the static
  textures did, so they don't balloon horizontally. Every other kind fits it by height, because a
  walk canvas is widened around the centroid for weapon reach. Rendered body heights land within
  0.93-1.00x of the old static art, from goblin ~23px up to ogre ~51px.

**Bandits (Encampment guardians, 3 MobKinds):** each kind has one fixed look with walk + attack
frames (`MOB_VARIANT_URLS` in `client/src/main.ts`). Encampments pick among them 5:3:1
(`ENCAMPMENT_GUARDIAN_WEIGHTS` in `server/src/index.ts`):
- `banditClubman` (melee, the rank-and-file guard), hooded clubman: `banditClubmanWalk0-4`,
  `banditClubmanAttack0-3` (idle = first walk frame).
- `banditElite` (melee mini-boss, rendered ~1.45x a regular bandit), masked axe bandit:
  `bandit.png` (static/idle), `banditWalk0-3`, `banditAttack0-2`.
- `banditArcher` (ranged, fires arrows), hooded archer: `banditArcherWalk0-3`, `banditArcherAttack0-2`. The source sheet was inconsistent
  (Walk0-1 hold a club, Attack1 is a spear throw), so the game only plays the bow frames: walk =
  Walk2 + Attack0, attack = Attack0 → Walk3 (arrow loosed) → Attack2. Walk0-1 and Attack1 are kept
  on disk but unused.

**Half-Latch (static pose, 5 variants):** `halfLatch0-4.png`: the same wisp-like shadow sliver in
five tints (charcoal, slate blue, violet, green, grey), picked per mob by a stable id hash.

**Buildings (30, all tiers, plus the tiered Builders' Guild / huts / Town Center below):** woodWall, stoneWall, barracks, castleLv2, castleLv3, archeryRange,
archerTower, militiaCamp, militiaCamp2, militiaCamp3, cottage, bigCottage, cottageLv2, church,
lumberjackPost, farmPlot, barn, pasture, orchard, sheepPasture, hempField, ironMine, quarry,
tailorShop, blacksmith, jewelersWorkshop, brewery, bazaar, tradingPost, tavern.

**Environment / ground:** tree, rock, ironOre (+ ironOre2, ironOre3 variants), grassFloor1,
grassFloor2, hillsFloor, swampFloor, waterTile, dirtFloor, darkDirtFloor, sandFloor, snowFloor,
marshFloor, lavaFloor, voidFloor.

**Ruins decoration props:** bridge, stoneArch, ruinWall1, ruinWall2, statue, rubble.

**Encampment decoration props:** campfire, cart, barrel, crate, fence, cross, lanternPost, banner.

**Gravestones (transient death markers):** `gravestone.png` and `gravestone2.png`, no longer
unused: every colonist, soldier or monster death drops one (random variant) at the death spot, rendered ~20px tall
(`GRAVESTONE_HEIGHT`) in the ground decoration layer under units. Driven by the snapshot's
`gravestones` list; the server clears them all at the next dawn.

**Decorative nature scatter:** tallGrass, flowers1, bush3.

**Fire and water loops (4 frames each):** `campfire0-3`, `lanternPost0-3`, `waterTile0-3`, from
`art-sources/Pixel Art Fire and Water Sprite Sheet.png` (flood-filled off its light vignette; the
water tiles are straight square crops resized to 64x64). Wired via `TILE_ANIM` in `main.ts`: one
shared clock steps every animated tile slot (no per-sprite timers), campfire 140ms/frame, lantern
200ms, water 450ms. Fires are phase-offset per tile by a stable hash; water stays in sync so
neighbours line up. Each loop shares one canvas, so the box-fit scale from frame 0 holds for every
frame. The static `campfire.png`/`lanternPost.png`/`waterTile.png` stay as fallbacks.
The same `campfire0-3` frames double as **burning-building flames** (client `syncDamagedBuildings`):
one pooled overlay per damaged building, 12/18/26px wide below 75/50/25% HP, on the shared clock,
plus a soot tint on the building and a dark-tinted `fx-poof` smoke puff below 50%. No new art.

**Blood splatters (6):** `bloodSplatter0-5` (small blob, medium splash, large splash, streak, pool,
faded pool), from `art-sources/Pixel Art Blood Splatter Sprite Sheet.png` (saturated-red mask
plus the dark outline hugging it). Client-only: 35% of melee hits stamp a small one (0/1/3, 12px),
and every new gravestone (i.e. every death) stamps a large one (2/4/5, 22px). They sit at 60% alpha
in the bottom of the decor layer, with a random flip. The oldest is dropped past 80, and all are
cleared when the snapshot flips from night to day (the same dawn at which the server clears the
gravestones) and on any welcome/restart.

**Wildlife:** `deerWalk0-3` + `deerGraze0-1` (one shared canvas), `crow0-3` (perch + 3 flap frames),
`frog0-2` (sit, leap, sit), from `art-sources/Pixel Wildlife and Wound Overlay Sheet.png`.
- Deer are no longer client-only: since 2026-10-14 they are real server game (snapshot `wildlife`, see
  "Hunting, foraging and slow farming: stand-ins" below), drawn by `syncWildlife` in `main.ts`: walk
  frames while walking, graze frames while standing, the walk cycle at double speed while fleeing.
- Crows and frogs stay ambient and client-only (`WILDLIFE` in `main.ts`): rolled per client on every
  welcome, frogs on Swamp or next to Water, crows on any Empty tile, counts scaling with the eligible area
  and capped (16/14). They wander near their spawn point and only ever target a tile that is Empty at
  that moment, never reach the server, and have no gameplay effect. Crows flap to a new perch on an arc,
  drawn over everything while flying. Frogs hop with a small arc. All wildlife is depth-sorted in the
  tile layer by the tile it stands on, so buildings in front hide it, and the night overlay dims it.

**Event toast icons (6):** `icon-event-night/dawn/upgrade/death/ward/deserter`, from
`art-sources/Pixel Art Icon Sheet_ Events and Orders.png`, labels masked. Shown at 18px
(`.event-icon`) at the start of each toast in the event feed, picked by the event's category.

**Stance icons (3):** `icon-stance-defensive/normal/aggressive` (same sheet). Shown at 15px in the
"Selected: N · <stance> (Z/X/E)" HUD line when the selection shares one stance. "Mixed" keeps text
only.

**Town Center tiers (wired 2026-10-15):** Town Centers have levels now (snapshot `buildingLevels`), and the art
follows them via `TILE_LEVEL_ART`: Lv1 `townCenterLv1.png`, Lv2 `townCenterLv2.png`, Lv3 `townCenterKeep.png`.
Each skips the box fit with its own `TOWN_CENTER_LEVEL_FIT` width/anchor in `main.ts` (3 / 3 / 3.2 tiles wide,
anchored on the plaza's statue / the keep's court), and the per-Town-Center HP bar sits above whichever art is
shown. `townCenterMarker.png` is the placement ghost while the Town Center tool (key `0`) is selected.
`townCenter.png` below stays as the fallback if a tier file is missing.

**Town Center (fallback):** dedicated `townCenter.png`, a plaza scene with a ring of timber buildings,
a central statue fountain, market stalls and its own cobble/grass ground patch. It is cut from
`art-sources/Isometric Medieval Landmark Collection.png`. It replaces the old procedural
`drawTile()`/`gridGraphics` keep, and that layer was deleted. It skips the building box fit: it
renders 3.5 tiles wide (`TOWN_CENTER_WIDTH_TILES`, 112x72px), and the anchor
(`TOWN_CENTER_ANCHOR`, 0.51/0.67) puts the patch's diamond center, the statue, on the tile center.
The HP bar sits just above the art's flag, about 54px above the tile center (it used to be 24px).

**Sourced but not wired (design calls pending):**
- `castleRuin.png` (`art-sources/Isometric Castle Ruin and Gate Sprite Sheet.png`): the Phase 5
  Castle Ruin landmark, a collapsed keep with toppled towers on its own ground patch. Needs its
  own size/anchor like the Town Center when Phase 5 lands.
- `gateWoodClosed/Open/Damaged.png` and `gateStoneClosed/Open/Damaged.png` (same sheet): the full
  state sets for the gates below, cut tight per state (not a shared canvas yet; align them when
  wired). `art-sources/Medieval Gate Sprite Sheet.png` is a second, lower-quality painterly gate
  set and was not extracted.
- `torch0-3.png` (fire/water sheet): a 4-frame wall torch loop. There's no torch prop or wall-mount
  spot yet; it's meant for gates and castle walls.
- `icon-order-move/attack/rally.png` (icon sheet): command icons. No existing UI spot shows them
  (move/attack orders draw a Graphics marker), so they're staged for a future cursor or command bar.
- `playerIdle.png`: see Player above.
- `castleKeep.png` (same landmark sheet): a walled castle with four towers and a gatehouse ramp.
  A possible Castle Lv3 look, but it would replace `castleLv3.png` and needs its own size/anchor
  like the Town Center. Its ground patch touches the right edge of the source image.
- `abbeyGrounds.png` (same sheet): the abbey with its fenced graveyard, trees and statues as one
  scene. It would duplicate the props world-gen already places around `abbeyHall.png`, so using it
  means retiring those props for a single multi-tile landmark sprite.
- `gateWood.png` / `gateStone.png` (`art-sources/Wooden and Stone Medieval Gates.png`): a palisade
  gate with two watchtowers, and a stone gatehouse with a portcullis. They need a new buildable
  gate tile type with its own rules (passable for colonists/units, blocking for mobs?) in the
  server and both `protocol.ts` copies.

**Saint Wren's Abbey (world-gen landmark):** the hall is the dedicated `abbeyHall.png` (long stone
nave + bell tower, rendered at 2x the box fit), surrounded by existing statue, fence, cross,
lanternPost props.

**Ward Stone:** dedicated `wardStone.png` (carved grey obelisk with a gold sunburst, rune grooves
and candle stubs at the base). Keeps the existing 0.75 size factor, which renders it ~44px tall:
smaller than the Church (~53px), a little taller than the cross prop (~38px).

**Farm Plot growth states:** driven by real server state, the snapshot's `farmStages` since 2026-10-15
(`readyFarmPlots` / `sownFarmPlots` / `fallowFarmPlots` are still sent but the client no longer reads them):
`farmPlotSown.png` (first third of the 3-day grow), `farmPlotSprouting.png` (second third), `farmPlotGrowing.png`
(last third), `farmPlotReady.png` (ripe, being cut), `farmPlotHarvested.png` (stubble for 8 s after each
harvest), `farmPlotFallow.png` (resting after 5 harvests). Since 2026-10-15 all four
come from one matched set (`art-sources/Medieval Farming Game Asset Atlas.png`, #34); the old
`farmPlotGrowing`/`farmPlotReady` art was overwritten (still in git history) so the four states read as one
style. Every stage file is optional: a missing one falls back to `farmPlotGrowing.png`. A plot whose Barn is
unstaffed or missing freezes on whichever art it was showing.

**UI resource icons (13):** `icon-wood`, `icon-iron`, `icon-rock`, `icon-gold`, `icon-grain`,
`icon-meat`, `icon-fruit`, `icon-wool`, `icon-cotton`, `icon-clothes`, `icon-tools`,
`icon-luxuryItems`, `icon-alcohol`. They are shown at 15px (`.econ-icon`) before each label in
the Colony panel: the core-stats rows in `client/index.html` and the goods rows that
`GOODS_GROUPS` builds in `main.ts`. The Market / Gold Shop buttons still use text only.

**Combat effects (4):** `fx-slash`, `fx-spark`, `fx-poof`, `fx-arrow`, all client-side and
visual-only (the `activeEffects` system in `main.ts`):
- Melee hits (knight/militia line, melee mobs, and the player's own attack) flash a slash rotated
  along the attack direction at the target for 160ms. `AttackEffect` gained an optional `melee`
  flag, and the server now emits an effect for melee hits too. Before this, only ranged attacks
  produced one.
- Ranged attacks (archers, archer towers, goblin crossbowmen, bandit archers) fire an arrow that
  flies from attacker to target (60-260ms depending on distance) and ends in a small spark. A Dark
  Shaman instead fires a purple-tinted spark "bolt", detected client-side by matching the effect's
  origin to a darkShaman mob's position, since effects don't carry the attacker's kind.
- A grey poof (420ms, swelling, drifting up, fading) plays wherever a visible mob or colonist
  disappears from the snapshot. That also covers non-death removals, such as a worker dismissed
  when their post is demolished. It doesn't play for workers hidden inside their post, or for the
  mass wipe on a welcome/restart.

**Animations (one PNG per frame, `<kind><Cycle><n>.png`), all 12 colonist kinds:**
- Soldiers, walk + attack: knight (4 + 4), archer (4 + 6), militia, spearman, pikeman (4 + 3 each).
- Workers, walk + work cycle (4 + 3 each): lumberjack (`Chop`), farmer (`Harvest`), ironMiner and
  rockMiner (`Mine`), bishop (`Heal`), farmhand (`Tend`), artisan (`Craft`).
- Every row from this batch was normalized at extraction onto one shared canvas per row (feet on
  the bottom edge, centered on the body's mass centroid). The client renders each set at one
  constant scale with feet-pinned anchors, so bodies don't resize as weapons swing out.
- Source fixes: pikemanWalk1/3 had no pike in the source sheet, so frame 3's pike was grafted on.
  The neutral source frame (pike in the other hand) was dropped, and the cycle is ping-ponged.
  pikemanAttack2 still shows a stray second pike from the source.
- Militia/Spearman/Pikeman share one scale (derived from Militia's own un-inflated walk canvas,
  not each kind's own) since Pikeman/Spearman's raised polearm otherwise inflates their walk
  canvas height and under-scales their body.
- Idle (standing still) reuses each set's own walk-frame 0, not a separate static pose texture —
  using the independently-extracted static PNG there caused a visible size pop on every
  idle<->walk/action transition.
- All art is drawn facing right. Every unit, mob, and the player flip horizontally (`applyFacing`
  in `main.ts`) based on net horizontal movement direction, with a small dead zone so vertical-only
  movement doesn't snap back to a default facing.

**Hunting, foraging and slow farming (wired 2026-10-15).** From `art-sources/Medieval Fantasy Worker and Hut
Sprite Sheet.png` (#28-#31) and `art-sources/Medieval Farming Game Asset Atlas.png` (#32-#34). Each hook is still
loaded optionally (`loadOptionalTextures` in `main.ts`): if a file goes missing, the old tinted stand-in comes back.
- Hunter worker: `hunterWalk0-3`, `hunterHunt0-2` (draw, loose, lower), `hunterCarry0-1` (deer carcass on the
  shoulders). Forager: `foragerWalk0-3`, `foragerForage0-2` (includes the berry bush she picks from),
  `foragerCarry0-1` (full basket). The carry cycle plays in the server's `carrying` state (walking the load
  home); `AnimSet.carry` is optional and falls back to walk. Each row is on one shared canvas, feet on the bottom
  edge, centred on the mass centroid. Static fallbacks stay `archer.png` / `farmhand.png`.
- Hunter's Hut / Forager's Hut: all three tiers wired (`hunterHut`, `hunterHutLv2/Lv3`, `foragerHut`,
  `foragerHutLv2/Lv3`) through `TILE_LEVEL_ART`, driven by the snapshot's `buildingLevels` (since 2026-10-15). A
  higher tier never renders smaller than the one before (`TILE_LEVEL_MIN_HEIGHT`).
- Wild forage: `berryBushRipe/Picked`, `appleTreeRipe/Picked`, `mushroomRipe/Picked`. The pear/plum row
  (`pearTreeRipe/Picked.png`) is wired as a look variant: about half of all fruit trees (stable tile-position
  hash, `TILE_OPTIONAL_ALT_ART`) use it, in both the ripe and the picked state.
- Huntable game: `rabbitWalk0-3` + `rabbitIdle0-1` (sit/nibble), `boarWalk0-3` + `boarGraze0-1`,
  `pheasantWalk0-3` + `pheasantFlap0-2` (take-off, the flee cycle), and `deerRun0-3` (flee). Each kind's frames
  share one pixel scale; rendered width still comes from `WILDLIFE_ART.size` (first walk frame). `deerRun` was
  resampled 1.8x so it matches the older `deerWalk` pixel density (the client scales every deer frame by the walk
  frame's width). `deerFallen.png` (wired 2026-10-15, client-only): a killed deer lies at its death spot for
  2.6 s, fading out over the last quarter, then leaves its blood stain (`spawnFallenDeer`); other game just
  leaves the stain.
- Field and pasture states (wired 2026-10-15) via `FARM_STAGE_ART`, driven by the snapshot's `farmStages`
  (the server's 0..1 progress through the farmhand's 3-day cycle): Hemp Field `hempFieldSown` (first third) /
  `hempFieldGrowing` / `hempFieldRipe` (last third); Pasture `pastureGrowing` / `pastureFat` (last 30%); Sheep
  Pasture `sheepPastureSheared` (first 25%, right after the wool lands) / `sheepPastureWoolly` /
  `sheepPastureReady` (last 20%); Orchard `orchardBlossoming` (first 35%) / plain `orchard` / `orchardFruiting`
  (last 35%). An unstaffed farm shows its plain art.

**Gameplay VFX sheet 2 (#26, wired 2026-10-15):** `fx-build0-3`, `fx-upgrade0-3`, `fx-heal0-3`, `fx-poison0-3`,
`fx-wardPulse0-3`, `fx-wardLapse0-3`, from `art-sources/Medieval Fantasy Strategy Sprite Sheet.png` (glow fringe
recovered by colour-to-alpha against the light checker; each set on one shared canvas). Played by `spawnFxAnim`
(4 frames over the effect's life, fade in the last quarter), all client-side, from existing data only:
- Build / upgrade: when our own placement is confirmed by a `tileUpdate` (bare ground = build; a building that
  turned into a different tile, e.g. House -> Big House, = upgrade), and for in-place level-ups (no tileUpdate)
  when the server's `upgrade` event arrives while we have a recent pending placement on that same building.
  Other players' builds don't play it.
- Heal: once per 0.9s at a Bishop in the `healing` state.
- Poison: at the target of a melee hit whose origin is a Giant Spider (the server's poison source).
- Ward pulse: once per 1.8s at the Ward Stone a priest is tending (`warding` state, post = the stone).
- Ward lapse: at a Ward Stone when a Half-Latch first appears on or next to it (the server spawns one at the
  stone on a lapse). The ward rings are drawn in the tile layer just beneath the stone so the sheet's own baked-in
  obelisk is hidden behind `wardStone.png`.

**Wound overlays (#24, wired 2026-10-15):** `woundLight/Bleeding/Heavy.png` (small) and `...Large.png`, from
`art-sources/Pixel Art Sigils, Auras, and Wound Overlays.png` (real alpha; these replace the rough decals lifted
off example units in the 2026-10-14 batch). Drawn over colonists and mobs as hp drops (`updateWound`): light below
66% hp, bleeding below 40%, heavy below 20%. Colonists use the small set at 14px; mobs use 0.55x their rendered
size, with the Large set for orc, armoredOrc, troll and ogre. One sprite per unit, created on its first damaged
snapshot and then only moved/retextured (hidden while healthy or hidden at a post).

**Builders and construction (#35, wired 2026-10-15):** `builderWalk0-3`, `builderBuild0-3` (the action cycle while
hammering at a site), `builderCarry0-1` (plank on the shoulder, played in the `carrying` state while hauling to a
site), loaded optionally (`COLONIST_OPTIONAL_ANIM_URLS`; the tinted lumberjack set is the stand-in). Builders'
Guild tiers `buildersGuild.png`, `buildersGuildLv2.png`, `buildersGuildLv3.png` follow the building's level.
Construction sites have no art of their own: the target building's sprite is drawn at 45% alpha with a warm tint,
under a Graphics scaffold and a progress bar; an in-place upgrade shows a small yellow up-arrow badge and bar.

**Hunger marks (#16, wired 2026-10-15):** `sigil-gorrath/nemri/rux/morvain/gunne/vhorrun.png` drawn 16px above a
marked mob's hp bar with a tinted name label over it, and `aura-<same names>.png` 40px wide on the ground under it
(decor layer, alpha pulsing 0.35-0.85). Marked mobs render 1.25x. The server sends `mark` (HungerMark) in MobSnapshot.

**Battered armor (#25, wired 2026-10-15):** below 50% hp an idle (not walking/attacking) pikeman colonist or armoured
orc shows `pikemanBattered.png` / `armoredOrcBattered.png` instead of the idle frame, sized to the unit's normal
height with its feet where the idle frame puts them. The animated sets keep playing while moving/attacking (the wound
overlays show the damage there). `knightBattered.png` is not used: the knight's walk/attack set is drawn in a much
chunkier style, so the detailed pose read as a different unit; a hurt knight (and any of the three while animating
or if its pose art is missing) is tinted darker (0x9a948c) instead. The `...Pristine.png` poses are unused.

**Roads (#27, wired 2026-10-15):** Road and Cobble Road tiles, autotiled on the client from their 4 orthogonal road
neighbours (the two types connect to each other). The delivered `road-*` files mostly don't match their names
(measured: `straightH` and `tJunctionB` are vertical straights, `tJunctionT` is a cross, `deadEndB/L/R` and
`cornerBL/BR` have extra stubs), so only the pieces that match are used and rotated for the rest: `road-deadEndT`
(N), `road-straightV` (N+S), `road-cornerTL` (E+S), `road-cornerTR` (S+W), `road-tJunctionR` (E+S+W),
`road-tJunctionL` (N+E+W), `road-cross`, `road-isolated`. Cobble Road: `cobbleRoad.png` (vertical strip, rotated for
E-W) on straight runs and dead ends, `cobblePlaza.png` everywhere else. Unused: `road-straightH`, `road-tJunctionT/B`,
`road-deadEndB/L/R`, `road-cornerBL/BR` (a redraw with the names' connections would let them in).

**Cavalry, siege, Ogre Warlord, boulder VFX (#15, #37-#42, wired 2026-10-28).** From
`art-sources/Pixel Art Ogre and Cavalry Sprite Sheets.png`, `art-sources/Medieval Isometric Siege Sprite Sheet.png` and
`art-sources/Medieval Pixel Art Combat Sprite Sheet.png`. Kept at source resolution (4px padding) like the other sets;
the client scales. Every file loads optionally: a missing one brings back the old tinted stand-in.
- Cavalry: `cavalryWalk0-3`, `cavalryAttack0-2` (`COLONIST_OPTIONAL_ANIM_URLS.cavalry`, 50px tall; the blue-grey tint is
  gone), `cavalryCharge0`: client-inferred charge (no server flag): after `CAVALRY_CHARGE_TILES` (5) of straight riding
  the lance pose replaces the gallop and `fx-dust0` puffs trail the hooves every 200ms (`cavalryChargeRun`). Rows are
  centred on the horse's legs, not the sword/lance.
- Stables `stables` / `stablesLv2` / `stablesLv3` (`TILE_OPTIONAL_ART` + `TILE_LEVEL_ART`), Siege Workshop
  `siegeWorkshop`, both box-fit like the Blacksmith.
- Colony engines (`COLONIST_OPTIONAL_ANIM_URLS`): `batteringRamWalk0-3` + `batteringRamAttack0-2` (40px tall incl.
  pennant), `catapultWalk0-3` + action `catapultLoad0-2` then `catapultFire0-2` on one canvas (38px tall). Raider
  engines (`MOB_OPTIONAL_VARIANT_URLS`): `mobBatteringRamWalk0-1` (the sheet's third move "frame" is two frames drawn
  overlapping, so only two are used) + `mobBatteringRamAttack0-2`, `mobCatapultWalk0-3` + `mobCatapultLoad/Fire0-2`
  (attack cycle plays at the server's 11-tile range). `MOB_TINT` now only applies to the fallback props.
  `...Destroyed.png` (all four): a destroyed engine leaves its wreck for 4s at its last spot (`dropSiegeWrecks`),
  same pixel scale as its set. The rams were drawn facing left and are mirrored; catapults face right as drawn.
- Ogre Warlord (`WARLORD_URLS`, the ogre with boss `warlord`): `ogreWarlordWalk0-3` + `ogreWarlordIdle` (one canvas),
  `ogreWarlordAttack0-2`, `ogreWarlordRoar0-2`. Standing still it shows the idle pose and roars when first seen, then
  every ~9-12s (`warlordIdleFrame`). `WARLORD_ANIM_SIZE` 64 x `BOSS_RENDER_SCALE` 1.6 puts the body (without the
  banner) at ~82px. Mini-boss elite ogres keep the scaled ogre set.
- Boulder: `fx-boulder0-4` (one random rock per shot, tumbling arc) and `fx-boulderImpact0-3` (dust burst, large to
  small, 40px wide, feet-anchored) in `spawnEffect`'s `e.boulder` branch.
- Not wired: `shockKnightReady0-2` (guard, sword draw, raised) and `shockKnightAttack0-2` (guard, thrust, recovery),
  one shared canvas. The sheet has no walk cycle, and mixing these with the old knightWalk frames would swap art styles
  mid-step, so knights keep their old set until a matching walk row exists (see #44).

**Connected walls & oriented gates (#59-#62, wired 2026-10-28).** From
`art-sources/Pixel Art Wall and Gate Tileset Atlas.png` (a labelled poster on a blurred grey background, cut by
flood-filling the background up to each sprite's black outline; captions and the outer blur halo dropped). Kept at
source resolution, each set on one shared canvas with a bottom-centre anchor; the client draws every piece and gate at
one scale (`WALL_ART_PX_PER_TILE` = 68 atlas px per tile, so a horizontal straight spans ~1.2 tiles and overlaps its
neighbours). Everything loads optionally (`WALL_ART_URLS`): an incomplete wall set or a missing gate file brings back
`woodWall` / `stoneWall` / `gateWoodClosed` / `gateWoodOpen`.
- `woodWall_00..15`, `stoneWall_00..15`: piece = 4-bit mask of the orthogonal neighbours (N=1, E=2, S=4, W=8) that are
  the same wall material or a Gate (`wallArtFor`). Wood and stone walls do not connect to each other.
- `woodWallDmg_00..15`, `stoneWallDmg_00..15` (#62 "Damaged"; no "Breached" sheet was delivered): shown below 50% HP
  (`WALL_DAMAGED_PERMILLE`, the fire-tier-2 line), soot tint as before.
- Gates `gate{Wood,Stone}{H,V}{Closed,Open,Damaged,Overrun}`: H when a wall/gate is east or west, V when only north/south,
  H when alone; stone when stone-wall neighbours outnumber wood ones (there is one Gate tile type); state from the
  snapshot flags (overrun > open > damaged below 50% HP > closed). The old `gateWood*` / `gateStone*` files stay as fallback.
- Art problems found while cutting (redraw candidates; contact sheets in the session scratchpad, `walls/out/cs_*.png`):
  - The "vertical" gates (rows 2 and 4) are drawn front-on exactly like the horizontal ones (two posts left and right,
    door facing the camera), so a gate in a north-south wall does not read as turned; it needs a side-on redraw.
  - Corner, T and cross pieces are compact log/pillar clusters narrower than a tile, so there is a visible gap between
    them and the straights that join them. Straights do not meet the tile edge at the same height on every side as the
    request asked; vertical straights (#5) are two posts / one pillar and a N-S run reads as a column of separate posts.
  - Mask conventions are hard to read from the art: wood #1 and #8 (N / W end caps) are the same single log as the
    post #0, and nothing in the end caps or corners points toward the connected side. Stone #6 (SE corner) and #7
    (T N+E+S) look alike, as do stone #11 (T N+E+W) and #12 (SW corner).
  - A few pixels of the blurred background halo survive on `gateWoodHOverrun` (top right), `gateWoodVOpen` and
    `gateWoodVOverrun` (between the posts), and `gateStoneVDamaged` has a see-through slit in the broken door (the
    source shows background through it).

**Armour tiers, Blacksmith, spell icons, character sheet (#45-#48, #53, #54, #57, #58, wired 2026-10-29).** From
`art-sources/Medieval Knight and Cavalry Sprite Sheet.png`, `art-sources/Spearman and Pikeman Animation Sheets.png` and
`art-sources/Medieval Pixel Art Blacksmith Asset Sheet.png` (labelled posters: the background was flood-filled away from
the region border up to each sprite's outline (the spear sheet by its alpha), enclosed near-white gaps dropped, captions
excluded by crop bands, frames split by connected figure so overlapping spears/lances stay with their owner).
- `{knight,spearman,pikeman,cavalry}T{1,2,3}Walk0-3` + `...T{n}Attack0-2` (84 PNGs; cavalry walk = the gallop row).
  Resampled per kind (one factor from tier 1) to the base set's pixel scale (body height feet-to-head, cavalry by
  horse length), each row on one shared canvas with the feet 4px above the bottom edge and the body centred. Wired as
  `COLONIST_TIER_ANIM_URLS` (optional): `ColonistSnapshot.armourTier` 1-3 picks the set with the base set's `scale`;
  0 / missing files keep the base set plus the armour-tier ring. Tier sets skip the cavalry couched-lance pose and the
  battered pose (base-set art). Heroes keep their class art.
- `blacksmithForge0-3` (#53, one shared canvas, aligned on the ground patch): looped (180 ms) while the snapshot's
  `forgeBusy` lists the Blacksmith (forge queue not empty and a smith posted), only at level 1 (or when the level's art
  is missing). `blacksmithLv2` (Smithy), `blacksmithLv3` (Armoury) (#54) via `TILE_LEVEL_ART`.
- `ui-spell0-7` (#57, 64x64): in `SPELLS` table order (fire bolt, thunder, frost, heal, ward, rally banner, summon,
  curse; `SpellDef.icon`), drawn in the spell bar, the sheet's spell slots and spell book, and on Spell Tomes.
- `ui-characterSheet.png` (#58, the full 712x458 panel with its baked placeholder labels) is used only as the hero
  sheet's 18px 9-slice `border-image` frame (the labels sit inside the ring, hidden); `ui-slotSocket.png` (76x76; its
  baked helmet is hidden the same way) is the 10px-slice rim of every `.hs-socket`. The DOM slots are unchanged.

### Batch 2 (2026-10-30 sheets, wired 2026-10-30)

Cut from five poster sheets (copied to `art-sources/`): background flood-filled away, captions excluded, each set
normalised to one canvas per animation row with a bottom-centre anchor, kept at source pixel scale (like every other
sprite; the code scales). `effectsd/Parchment Heraldry Icon Grid-1.png` is painted, not pixel art: not used.

- `Medieval Caravan Sprite Sheet.png` (#63-#65): `traderWagon{1,2,3}Walk0-5` (6 move frames), `Hit0`, `Destroyed`,
  one canvas per level; `Idle` = a copy of Walk1 (the sheet has no idle; Walk0 is drawn slightly smaller than the
  rest). Wired via `WAGON_ART_URLS` (walk / hit counts follow the arrays). `Destroyed` is staged only (wagons have no
  wreck hook yet).
- `Medieval Trading Post Pixel Art Assets.png`: `tradingPostLv2`, `tradingPostLv3` (#66, `TILE_LEVEL_ART`), and the
  #67 icons `ui-tradeRoute` (wagon status line; `ui-tradeAlert` instead while the wagon is below full HP),
  `ui-tradeProfit` (staged), `ui-relation` (settlement Trade line when trade is refused). 64x64 like `ui-spell*`.
- `Fantasy Pixel-Art Camp Asset Sprite Sheet.png`: `keepRuinWood/Orc/Stone` (#77; a RuinedKeep tile drawn by its
  site's faction: bandit / orc / human), `keepScaffold` (shown instead of the faded Town Center while a razed keep is
  rebuilt to capture it), `tentVertical`, `tentHorizontal` + `_green` / `_red` (part of #74; Tent tiles by faction:
  bandit beige, orc green, human red, upright or long by position hash). Staged only (no hook yet): `clanEmblem0-5`,
  `clanBanner0-2` (#78, greyscale for tinting), `ui-warband`, `campFounding0-3` (#79).
- `Pixel Fantasy Game UI and Goblin Rider Sprite Sheet-2.png`: goblin wolf rider (#83) `goblinRiderWalk0-3`,
  `Attack0-2` (wired via `MOB_OPTIONAL_VARIANT_URLS`), `Death0-2` (Death2, the wolf down, is left as a fading wreck
  like the siege engines), `goblinRiderVetWalk0-3` / `VetAttack0-2` (Hunger-marked riders); staged: `Charge0-2`,
  `Idle` (= Walk0), `Hit`, `VetDeath0-1`. #80: `ui-rel0-5` (hostile..vassal; trade panel relation line and the
  settlement Trade line), `ui-tribute` / `ui-callToArms` / `ui-vassal` (vassal rows). #81: `ui-questNew` /
  `ui-questActive` (quest list seal and minimap marker), `ui-reward` (quest reward line); staged `ui-questPanel`,
  `ui-questEntry`. #82: `ui-role{Infantry,Archers,Cavalry,Knights,Siege,Clergy,Heroes}` on the regiment cards;
  staged `ui-order{AttackMove,Hold,Retreat,Charge,Bombard,HoldFire,Skirmish,Cycle}`, `ui-shape{Line,Block,Wedge,
  Loose}`, `ui-regimentFlag0-2`, `ui-regimentBanner`, `ui-regimentCard`.
- `Fantasy Wall and Moat Tileset Atlas.png`: `rubbleWood0-2` / `rubbleStone0-2` (#71; fallen NPC walls, wood at
  bandit / orc forts, stone at human settlements) wired. Staged under their final names (phase H): `moat_00-15`,
  `moatRipple0-2`, `moatDigging` (#72), `drawbridge{Wood,Iron}{H,V}{Lowered,Raised,Damaged,Destroyed}` (#73); staged
  for later: `{wood,stone}WallBreached{H,V,Corner}`, `gate{Wood,Stone}Breached`. NOT used (see below):
  `{wood,stone}Wall{,Dmg}B2_00-15`, `gate{Wood,WoodDmg,Stone,StoneDmg}VSide{Closed,Open,Damaged,Overrun}`.

- `art-sources/Fantasy Game Effect Sprite Sheet.png` (in Downloads, not copied): a lower-quality duplicate of VFX
  sheet 2 with stray gate art. Ignored.

---

## Outstanding — with ready-to-use prompts

(#11, #13, #17-#23 were sourced on 2026-10-14, #16, #24-#36 on 2026-10-15 and #15, #37-#42 on 2026-10-28, and their
prompts removed. See "Already sourced" above. Still open: #14 below, and #43/#44 (partly delivered). Delivered but not yet in the game: the earlier Castle Ruin,
gate and torch art under "Sourced but not wired".)

---

## New requests (2026-10-12 batch) — for upcoming phases and polish

Each prompt follows the file's convention: chunky 16-bit pixel art, thick black outline, flat
cel-shaded color, transparent background, one generation per block, and an explicit **scale line**
anchoring size to an existing sprite. Grouped by the feature they unlock.

### Combat feedback & world life

### 14. Ward Priest — dedicated sprite + walk/tend cycle

The Ward Priest currently reuses the Church bishop art, so the two are indistinguishable.
> Pixel art character animation sprite sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, muted desaturated medieval palette. A wandering ward-keeper priest, clearly distinct from the existing Bishop sprite (which wears a tall cream-and-gold mitre): plain undyed grey-and-ash robes with a deep hood, a rope belt, a hand lantern with a warm candle glow in one hand and a short iron-shod staff in the other, a few pale wax drips on the sleeve. Humble and weathered, not ceremonial. Match the art style, outline weight and palette of the existing Bishop and Farmhand sprites. **Scale: same body height as the existing colonist sprites (Bishop, Farmer) — about 28px tall on screen; lantern and staff may extend slightly beyond that.** In one image: Row 1 "Walk Cycle" — 4 frames, same scale and camera angle facing right, lantern swinging slightly. Row 2 "Tend Cycle" — 3 frames: kneeling or bending to the stone with the lantern lowered, raising the lantern so its light flares, standing back up. Transparent background, feet on the bottom edge of a shared canvas, clean PNG.

## New requests (2026-10-28 batch) — cavalry, siege

For ROADMAP "Cavalry & siege" (2026-10-27): cavalry from the Stables, battering rams and catapults from the Siege
Workshop, the raids' own rams and catapults, and knights recast as shock troops. #37-#42 are wired now (see
"Already sourced"); #43/#44 are partly delivered (table at the end). Same convention as above: chunky 16-bit pixel art, thick black outline,
flat cel-shaded color, transparent background, one generation per block, an explicit **scale line** anchoring to an
existing sprite, "match the existing X sprite".

(#37-#42 were delivered and wired on 2026-10-28; see "Already sourced".)

### 43. Cavalry charge dust trail VFX

Partly delivered: the combat sheet had one dust puff (`fx-dust0`), which the charge trail uses, drifting and fading. A 4-frame loop would still read better.
> Pixel art VFX sprite sheet, chunky 16-bit retro style, thick black outline (thin on the wisps), flat cel-shaded coloring, matching the existing fx-poof effect. One row "Charge dust" — 4 frames of a low dust cloud kicked up behind galloping hooves, drifting back and fading, with a few clods of earth; about 24px wide on screen. Transparent background, one shared canvas, clean PNG. Files: `fx-chargeDust0-3`.

### 44. Knight shock-trooper — heavier-armour variant (walk + attack)

Knights are now shock troops (front centre); their art should look heavier than the militia line around them.
Partly delivered: `shockKnightReady0-2` / `shockKnightAttack0-2` (standing guard/draw/strike poses, no walk), on disk but not wired. Still needed: the walk row, in that same style.
> Pixel art character animation sprite sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, muted desaturated medieval palette. The existing Knight, upgraded to a heavy shock trooper: full plate with broad layered pauldrons, a great helm with a narrow visor slit, a tall tower shield with a painted colony sigil, a heavy arming sword or flanged mace, a short dark surcoat. Same character and palette as the existing knightWalk / knightAttack frames, just heavier. **Scale: the same body height as the existing knight frames (about 28px on screen); the tower shield may reach slightly above the shoulder.** In one image: Row 1 "Walk Cycle" — 4 frames facing right, a heavy measured step behind the shield. Row 2 "Attack Cycle" — 3 frames: shield braced, a shield-bash plus overhead cut, recovery. Transparent background, feet on the bottom edge of a shared canvas, clean PNG. Files: `knightShockWalk0-3`, `knightShockAttack0-2`.

### Placeholders in use (wire the real art here)

| Item | In game as | Placeholder now | Where to wire it |
|---|---|---|---|
| #43 Charge dust | cavalry charge (client-inferred) | single `fx-dust0` puff, drifted and faded | `spawnChargeDust`; a 4-frame `fx-chargeDust0-3` would replace the single puff |
| #44 Knight shock | colonist `knight` | the existing knight frames (`shockKnight*` poses on disk, unwired: no walk row) | `COLONIST_ANIM_URLS.knight` (or an optional set) once a matching walk row exists |

## New requests (2026-10-29 batch) — armour & weapon tiers

For ROADMAP "Armour & weapons" (2026-10-28): knights, spearmen, pikemen and cavalry now muster with armour and a
weapon of tier 1-3 from the colony's stock (forged at the Blacksmith, tier = its level; looted from armoured foes
and camps). #45-#48, #53, #54, #57 and #58 were delivered and wired on 2026-10-29 (see "Already sourced"; prompts
removed); #49-#52, #55 and #56 need regenerating (see "Regenerate" below). Same convention as
above: chunky 16-bit pixel art, thick black outline, flat cel-shaded color, transparent background, one generation
per block, an explicit **scale line** anchoring to an existing sprite.

**Tier progression (applies to every on-unit sheet below):** tier 1 "iron & leather" — plain, functional, dull
grey iron over brown leather, no ornament; tier 2 "steel" — brighter steel, coloured trim on the tabard / edges,
added pauldrons and a gorget; tier 3 "gilded plate" — full plate with gold edging and filigree, a plume or crest,
a faint warm glow on the weapon edge. The silhouette must stay the same unit at every tier (same pose, height and
feet position), only heavier and brighter, so the three rows read as one progression. Rarity colours used across
icons and UI: bronze `#cd7f32` (T1), silver `#c0c8d0` (T2), gold `#f2c94c` (T3) — the same colours as today's
placeholder rings.

### 49. Equipment stock icons — armour / weapon x 3 tiers (Colony panel)

> Pixel art UI icon set, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, matching the existing resource icons (icon-iron, icon-tools, icon-clothes). Six small inventory icons in one row, left to right: armour T1 (an iron-and-leather cuirass, bronze rim), armour T2 (a steel breastplate with pauldrons, silver rim), armour T3 (a gilded breastplate, gold rim), weapon T1 (a plain iron sword, bronze rim), weapon T2 (a steel sword with a coloured grip, silver rim), weapon T3 (a gilded sword with a faint glow, gold rim). **Scale: the same size as the existing icon-iron.png (about 16x16 on screen); identical canvas per icon.** Transparent background, evenly spaced, clean PNG. Files: `icon-armourT1-3`, `icon-weaponT1-3`.

### 50. Per-family armour & weapon icons — 2 sheets (armour, weapon), 6 icons x 3 tiers, 32x32

For a later unit/equipment panel (and the hero/character sheet in #57). One sheet per slot on a shared 32x32 grid.
> Pixel art UI icon sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, muted medieval palette, matching the existing resource icons. A strict grid of 32x32 cells, 6 columns x 3 rows; row 1 tier 1 (iron & leather) with a bronze `#cd7f32` square rarity border, row 2 tier 2 (steel, trim) with a silver `#c0c8d0` border, row 3 tier 3 (gilded plate) with a gold `#f2c94c` border and a soft glow. ARMOUR sheet columns: knight plate cuirass, knight tower shield, spearman brigandine, pikeman breastplate + morion, cavalry rider plate, cavalry horse barding (chanfron + caparison). WEAPON sheet columns: knight arming sword, knight flanged mace, spearman spear, pikeman pike, cavalry lance, cavalry sabre. Each item centred in its cell, the same pose across tiers so the tiers read as upgrades of one item. **Scale: each icon fills about 26px of its 32x32 cell; every cell the same size.** Transparent background, clean PNG. Files: `equipArmourSheet.png`, `equipWeaponSheet.png` (cells addressed by column, tier).

### 51. Relic set — unique armour & weapon icons (32x32)

For hero and player equipment (not in the game yet; see Notes).
> Pixel art UI icon sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring. A named relic set, "the Sworn Relics", 8 icons on a strict 32x32 grid in one row, each in a purple-to-teal gradient "relic" border with a soft teal glow and a few sparkle pixels: armour — helm (a crowned great helm), chest (an engraved cuirass with a glowing sigil), legs (greaves with rune bands), shield-or-cloak (a heater shield with the colony sigil, or a star-flecked cloak); weapons — sword (a rune-etched longsword), spear (a winged spear), bow (a recurve bow with glowing string), staff (a gnarled staff with a floating teal crystal). Pale steel and old gold, with teal rune light. Match the style and outline weight of #50. **Scale: each icon fills about 26px of its 32x32 cell.** Transparent background, clean PNG. Files: `relicHelm`, `relicChest`, `relicLegs`, `relicShield`, `relicSword`, `relicSpear`, `relicBow`, `relicStaff` (or one `relicSheet.png`).

### 52. Loot pickup sparkle VFX

> Pixel art VFX sprite sheet, chunky 16-bit retro style, thick black outline (thin on the sparkles), flat cel-shaded coloring, matching the existing fx-spark / fx-poof effects. One row "Loot sparkle" — 4 frames: a small burst of gold and white star glints rising from the ground with a faint ring, peaking then fading upward; about 20px across on screen (a bit larger than fx-spark). Optional row 2: the same in teal for relics. Transparent background, one shared canvas per row, clean PNG. Files: `fx-loot0-3` (`fx-lootRelic0-3`).

### 55. Player rider — visible-equipment overlay set (3 tiers + relic)

Paper-doll layers drawn over the player's existing mounted-knight frames (no new body).
> Pixel art equipment overlay sprite sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, drawn to sit EXACTLY over the existing playerWalk0-3 and playerAttack0-1 frames (same canvas, same pixel positions; everything else transparent). Four layers: helm, chest (cuirass + pauldrons), cloak, weapon-in-hand (lance on walk, sword on attack). Four sets: tier 1 iron & leather, tier 2 steel with trim and pauldrons, tier 3 gilded plate with a plume and a faint glow, and a relic set (purple-teal rune light, matching #51). **Scale: identical to the player frames (about 68px tall with the banner); frame-for-frame registered.** Layout: one block per set (tier 1, tier 2, tier 3, relic), each block with a "Walk" row (4 frames) and an "Attack" row (3 frames — a 3-frame cut to replace the current 2-frame thrust), each row showing the four layers stacked as separate rows in fixed order (helm, chest, cloak, weapon). Transparent background, clean PNG. Files: `playerEquip{T1,T2,T3,Relic}{Helm,Chest,Cloak,Weapon}{Walk0-3,Attack0-2}`.

### 56. Generic HERO unit — base + visible-equipment overlay set

> Pixel art character animation sprite sheet, chunky 16-bit retro style, thick black outline, flat cel-shaded coloring, muted desaturated medieval palette. A generic on-foot hero of the colony: a bareheaded figure in a plain linen tunic and boots, neutral pose, built as a paper-doll base. Then the same overlay layers as #55 — helm, chest, cloak, weapon-in-hand (sword) — in tier 1 / tier 2 / tier 3 / relic sets, drawn to register exactly over the base. Match the proportions and palette of the existing knight frames. **Scale: the same body height as the existing knight frames (about 28px on screen).** Rows: base "Walk" (4 frames facing right) and "Attack" (3 frames: raise, cut, recovery); then per set the four layers over the same 4 + 3 frames. Transparent background, feet on the bottom edge, clean PNG. Files: `heroWalk0-3`, `heroAttack0-2`, `heroEquip{T1,T2,T3,Relic}{Helm,Chest,Cloak,Weapon}{Walk0-3,Attack0-2}`.

### Placeholders in use (wire the real art here)

| Item | In game as | Placeholder now | Where to wire it |
|---|---|---|---|
| #49 stock icons | Colony panel `#stat-equipment` | text only ("Armour T1/T2/T3: 2/0/1 · Weapons: 3/1/0", amber when a slot is empty) | `refreshEquipmentLine` |
| #50, #51, #55, #56 | hero / player gear and relics on the character sheet | placeholder icons (coloured square + glyph, rarity border); no gear drawn on the units | `itemIcon` (icons, `/sprites/<item.icon>.png`); unit overlays: future work |
| #52 loot sparkle | drops / camp loot (server toast only) | none (toast only) | needs a drop position in the snapshot or an `AttackEffect` flag |

## New requests (2026-10-30 batch) — connected walls & oriented gates

#59-#62 were delivered and wired on 2026-10-28 (see "Already sourced"; their prompts are removed). Still wanted:
side-on "vertical" gates (the delivered ones are front-on), wider corner/T/cross pieces that reach the tile edges on
their connected sides, and the #62 "Breached" (~15% HP) sheets.

## New requests (2026-10-30 batch) — trader wagons & Trading Post levels

#63-#67 were delivered and wired on 2026-10-30 (see "Already sourced", Batch 2); prompts removed.

## New requests (2026-10-30 batch) — everything else the roadmap needs

Grouped by feature. All pixel art in the game's existing chunky 16-bit style (thick dark-ink outline, flat shading,
3/4 top-down view), transparent PNGs, no text, and each prompt should be pointed at the named existing sprite for
scale. Until each arrives the client keeps its current placeholder (tinted or drawn shapes); nothing here blocks play.

### Unit & FX leftovers

### 68. Shock knight — walk row (and idle)
> Match the delivered `shockKnightReady0-2` / `shockKnightAttack0-2` poses exactly (same armour, shield and lance).
> Add the missing rows on one sheet: **walk 4 frames** facing RIGHT (heavy plated stride, lance carried upright,
> shield on the arm), **idle 1 frame**. **Same frame size as the delivered knight poses.** Files:
> `shockKnightWalk0-3.png`, `shockKnightIdle.png`. Wires up the unwired #44.

### 69. Charge dust trail — 4 frames
> Match the single delivered `fx-dust0` puff. A cavalry-charge dust cloud kicked up behind galloping hooves: 4 frames,
> puff grows, spreads and fades, soft pixel clusters in dusty tan with lighter highlights. **About 32x24 px per
> frame.** Files: `fx-chargeDust0-3.png`. Replaces the single-frame placeholder (#43).

### Walls, moats and drawbridges

> **Batch 2 review (2026-10-30):** the delivered #70 redraw is WORSE than the 2026-10-28 atlas and is not used:
> the pieces are ~30-40 px compact posts and clumps at a smaller scale than the current set, the masks don't follow
> the N=1/E=2/S=4/W=8 order (1 and 2 are horizontal runs, 5 and 10 are lone posts), and the corner / T / cross
> pieces don't reach the tile edges, so neither runs nor junctions would connect. The side-on gates are the right
> idea but at the same smaller scale, so they would not meet the current walls. Staged as `*B2_NN` /
> `gate*VSide*` only. Still wanted: everything in #70 below, drawn at the current atlas scale (~84x95 per piece).
> #71 breached pieces share that scale (staged); #71 rubble, #72 and #73 were delivered (moat masks are unverified
> until phase H wires them). Still missing: #74 camp props other than the tents (and the camp-stage emblems),
> #75 the whole orc set, #76 the settlement buildings, #68, #69.

### 70. Wall piece redraws (fixes the delivered atlas)
> Match the delivered `woodWall_00..15` / `stoneWall_00..15` atlas look. Redraw only what is wrong: (1) corner,
> T-junction and cross pieces (indices 3, 6, 7, 9, 11-15) must be full tile width on every connected side so
> neighbouring pieces touch with no gap; (2) the vertical straight (5) must tile seamlessly top-to-bottom as a
> continuous wall, not a pair of loose posts; (3) end caps (1, 2, 4, 8) must visibly point away from the open side
> and differ from the lone post (0); (4) side-on **vertical gates** for wood and stone (closed / open / damaged /
> overrun) drawn edge-on, door facing sideways, not front-on. Same canvas size and bottom-centre anchor as the
> delivered set. Files: `woodWall_00..15.png`, `stoneWall_00..15.png`, `woodWallDmg_00..15.png`,
> `stoneWallDmg_00..15.png`, `gate{Wood,Stone}V{Closed,Open,Damaged,Overrun}.png`.

### 71. Wall breached and rubble states
> Match #70. For wood and stone: a **breached** (~15% HP) version of the straight (horizontal + vertical), corner and
> gate pieces, and **rubble** tiles for a destroyed wall (3 variants each: scattered logs and splinters for wood,
> tumbled stone blocks for stone) that read as walkable ground. Files: `woodWallBreached{H,V,Corner}.png`,
> `stoneWallBreached{H,V,Corner}.png`, `gateWoodBreached.png`, `gateStoneBreached.png`, `rubbleWood0-2.png`,
> `rubbleStone0-2.png`.

### 72. Moat — connected water tiles (16-piece mask set)
> A dug moat in the same piece order as the walls (N=1, E=2, S=4, W=8; 0 isolated pond, 5 vertical, 10 horizontal,
> 15 cross, and the end caps / corners / T pieces): dark blue-green still water inside a dirt-and-grass bank with a
> thin lighter ripple line, edges meeting seamlessly with neighbours. Same tile size as the ground tiles. Also: a
> **3-frame ripple** loop for the water, and a **"being dug" construction state** (raw earth trench with a shovel
> and spoil heap). Files: `moat_00..15.png`, `moatRipple0-2.png`, `moatDigging.png`.

### 73. Drawbridge — wood and reinforced
> Spans one moat tile. Match the wood and stone wall palettes. For each of **wood** and **iron-banded**, horizontal
> (spans a north-south moat) and vertical (spans an east-west moat): **lowered** (walkable plank deck with rope
> rails), **raised** (deck standing upright as a gate, chains taut), **damaged**, **destroyed** (broken planks
> floating in the water). Files: `drawbridge{Wood,Iron}{H,V}{Lowered,Raised,Damaged,Destroyed}.png` (16 files).

### Forts, camps and growth

### 74. Bandit camp set with growth stages
> Match the existing bandit mob and wood-wall art. Camp pieces, each about one tile except where noted: **small tent**,
> **big tent** (2x2), **lean-to**, **log watchtower platform**, **cooking fire with pot**, **loot cart**, **weapon
> rack**, **trophy pole** (skull and rags), **ragged banner**, **supply crates and barrels**. Plus four **camp
> stage** emblems for the minimap and growth readout (tier 1 campfire, tier 2 palisade, tier 3 watchtowers, tier 4
> war hall). Files: `banditTent.png`, `banditTentBig.png`, `banditLeanTo.png`, `banditWatchtower.png`,
> `banditFire.png`, `banditCart.png`, `banditRack.png`, `banditTrophy.png`, `banditBanner.png`, `banditCrates.png`,
> `campTier1-4.png`.

### 75. Orc stockade set
> Match the existing orc mob art. Crude, heavier, green-grey: **hide tent**, **big war tent** (2x2), **war drum**,
> **boar pen** (fenced, with a boar), **crude iron forge with anvil**, **iron-ore stockpile**, **skull trophy poles**,
> **tusk gate** (wood gate variant, horizontal and vertical, closed/open/damaged/overrun), **chieftain's hall**
> (3x3), **orc war banner**. Files: `orcTent.png`, `orcTentBig.png`, `orcDrum.png`, `orcPen.png`, `orcForge.png`,
> `orcOre.png`, `orcTrophy.png`, `orcGate{H,V}{Closed,Open,Damaged,Overrun}.png`, `orcHall.png`, `orcBanner.png`.

### 76. Human settlement buildings
> Match the existing house, barn, church and castle sprites. Neutral human village and town pieces: **market stall**,
> **inn / tavern**, **windmill / mill**, **town hall** (2x2), **guardhouse** (gate-side), **well**, **signpost**,
> **quest notice board**, **smithy**, **fenced farmstead**, **riverside dock** with a small boat, and a large
> **town keep** (3x3) for the Riverwatch garrison town. Files: `settleMarket.png`, `settleInn.png`,
> `settleMill.png`, `settleHall.png`, `settleGuardhouse.png`, `settleWell.png`, `settleSign.png`,
> `settleBoard.png`, `settleSmithy.png`, `settleFarm.png`, `settleDock.png`, `settleKeep.png`.

### 84. Progression tree stations and items (2026-11-03)
> Match the existing blacksmith and lumberjack post art. **Charcoal burner** (a turf-covered earth clamp with smoke
> and a stack of logs; levels 1-3 bigger), **bloomery** (squat clay-and-stone shaft furnace with bellows; level 2-3
> a taller stone **blast furnace** with a chimney). Item icons for the Build panel (32 px): stone axe, stone pick,
> stone knife, timber props, hide, bellows, charcoal, iron bloom, anvil, hammer & tongs. Files:
> `charcoalBurner.png`, `bloomery.png`, `blastFurnace.png`, `item{StoneAxe,StonePick,StoneKnife,TimberProps,Hide,
> Bellows,Charcoal,IronBloom,Anvil,SmithTools}.png`. Stand-ins now: the campfire prop tinted dark brown and the
> blacksmith tinted red (`client/src/worldVisuals.ts` TILE_STANDIN_TINT); items are text only.
> Phase 4 (food): **mill** (timber watermill / post windmill, levels 1-3), **bakery** (cottage with a domed clay
> oven and chimney smoke), item icons wooden plow, millstone, clay oven, flour sack, gruel bowl, flatbread, sourdough
> crock, bread loaf. Files: `mill.png`, `bakery.png`, `item{WoodenPlow,Millstone,ClayOven,Flour,Gruel,Flatbread,
> SourdoughStarter,Bread}.png`. Stand-ins: the barn tinted pale (mill) and the tavern tinted warm (bakery).

### 85. Prisoner / captive (2026-11-06)
> Match the existing villager / farmer art (28 px tall, feet at the bottom edge). A **captive villager** kneeling or
> standing with wrists bound by a rope (idle: 2 frames, a slow sway; no walk row needed: captives stand at camp
> hearths until freed), plus a **freed** pose (standing, rope gone, 1 frame) for the ones waiting at a burnt camp.
> Files: `prisoner.png`, `prisonerIdle0-1.png`, `prisonerFreed.png`. Stand-in now: the villager sprite
> (`farmer.png`) tinted grey with a drawn rope loop at the wrists (`client/src/main.ts` syncCaptives); the freed ones
> are the villager tinted pale, untied.

### 86. Pasture animals: cow, pig and sheep pastures (2026-11-06)
> Match the existing `pasture` / `pastureFat` / `sheepPasture*` art (same fenced 2x2 paddock, drawn on one canvas
> and scaled across the 2x2 block like the other pastures). **Cow pasture**: the current Pasture art already shows
> brown-and-white cows and stays as the Cow pasture (`pasture`, `pastureGrowing`, `pastureFat`); optional
> cow-specific redraws `cowPasture.png` / `cowPastureGrowing.png` / `cowPastureFat.png` (2-3 cows, a hide drying
> on the fence). **Pig pasture** (new, TileType.PigPasture = 104): muddy pen with a wallow, a trough and a lean-to
> sty, 3-4 pink pigs; states like the cow pasture: `pigPasture.png` (empty pen), `pigPastureGrowing.png` (piglets),
> `pigPastureFat.png` (fat pigs, last 30% of the cycle). Optional unit loop for later: pigs rooting, 2 frames of
> 32x24 (`pigRoot0-1.png`). **Sheep pasture** now also gives meat (wool + meat): no new art needed; optional
> `sheepPastureReady` variant with a shearing stool. Stand-in now: the Pig pasture uses `pastureFat` tinted pink
> (`client/src/worldVisuals.ts` TILE_STANDIN_TINT 0xffa8b8); a `pigPasture.png` dropped in `client/public/sprites/`
> replaces it automatically (TILE_OPTIONAL_ART). The 2x2 Orchard reuses the `orchard*` art scaled across the block.

### RimWorld / Stardew systems (PLAN-rimworld-stardew.md, 2026-11-09)
> View is flat top-down / 3/4, art tile-aligned on the 32px grid (NOT isometric). Everything below is drawn in code as
> procedural stand-ins first (coloured blocks, edge shading); these are the real-art requests. Match the existing
> Stardew-like palette of the roads/walls. Numbers #90+ so they do not collide with parallel entries.

### 90. Modular structure tiles (phase 1) — 32x32 each, autotiled
> **Walls** (wood plank, wood palisade, stone block, reinforced stone): 16-piece connection mask set each (isolated,
> end x4, straight x2, corner x4, T x4, cross), top-down with a visible front face (~8px) so they read as 3/4.
> **Damaged/breached** states (50% cracked, rubble) per material. **Doors** (wood, iron-bound): closed, open, broken,
> both orientations. **Windows** (shutters, glass): in wall, both orientations. **Floors**: packed dirt, wood planks,
> flagstone, cobble, carpet/rug (red, blue); 4 variants each to avoid tiling. **Roofs**: thatch, wood shingle, clay
> tile, slate; seamless, with a ridge line variant and an eave edge piece; plus a 50% faded cutaway version used when
> the hero is inside. **Blueprint ghosts**: translucent blue overlay for planned wall/floor/door/window/roof, and a
> scaffold/construction-in-progress overlay (2 frames).

> **Phase 1 stand-ins in use (2026-11-09, `client/src/structureArt.ts`, all procedural 32x32, pending the art above):**
> wood / stone floor; wood / stone window (horizontal + vertical); wood / stone door (horizontal + vertical, open +
> closed); bed; thatch roof and clay-tile roof (plain tile, no ridge / eave pieces yet, faded by alpha when inside).
> Walls keep their existing 16-piece art; doors and windows join it. Still missing entirely: door broken state,
> window damaged state, blueprint ghost tiles (a construction site shows the faded piece), roof ridge / eave pieces.
> **2026-11-09: doors, windows, floors, rug, roofs and furniture now use the sliced atlas art; see "#90-#97 delivery
> status" below (the stand-ins remain as automatic fallbacks).**

### 91. Furniture and room items (phase 2) — 32x32 or 32x64 (2 tiles)
> Bed (single, double; wood, straw pallet), table (small, long), chair/stool, bench, chest, shelf, wardrobe, hearth/fireplace
> (lit/unlit), lamp/candle stand (lit/unlit), rug, banner, statue/trophy (beauty), workbench, cooking pot/stove, barrel,
> sack pile, weapon rack, armour stand, altar, well. Each with a 2-frame idle where it has fire/light. Room-quality
> HUD icons (16px): room size, beauty, cleanliness, warmth, wealth; room-role badges: bedroom, kitchen, workshop, hall,
> barracks, storeroom, hospital, church.

> **Phase 2 stand-ins in use (2026-11-09, `client/src/structureArt.ts` furnitureTex, procedural 32x32, pending the art
> above):** table, chair, chest, shelf, hearth (lit, no animation), lamp (with a glow disc), rug (one tile, tiles side by
> side), workbench, statue, weapon rack. The Room panel draws its stats as plain coloured bars (no icons / role badges yet).

### 92. Zones, hauling and job priorities (phases 3-4) — UI + overlays
> Zone overlay tiles (32x32 translucent, edge-tiled, 6 colours): growing zone, stockpile zone, home area, pasture/animal
> area, no-go/forbidden; zone placement cursor icons. Stockpile filter icons (16px): food, wood, stone, ore, metal,
> cloth, tools, weapons, armour, medicine, everything. Work-priority table icons (24px): farming, hauling, building,
> crafting, mining, woodcutting, hunting, cooking, doctor, fighting, research/learning, plus priority number badges 1-4
> and an 'off' mark. Hauling carry sprites: villager carrying a sack/crate/log/stone (4 dirs, 2 frames).

> **Phase 3 stand-ins in use (2026-11-09, `client/src/zones.ts`, drawn with Graphics):** zone overlays are flat
> translucent fills + 2 px edge lines in 4 colours (growing green, stockpile amber, home blue, animal purple); loose goods
> are a rounded square "sack" tinted per good; the Zones tab uses text buttons (no icons); haulers show no carried load.

> **Phase 4 in use (2026-11-09, `client/src/work.ts`, `spriteRegistry.ts WORK_ICON`):** the Work tab uses the staged
> `icons/priority_1..4` / `priority_off` badges and `work_building / work_farming / work_mining / work_crafting /
> work_hauling`. Still pending (substitutes in use): **woodcutting** (`tool_axe`), **hunting** (`stock_food`), **cooking**
> (`work_harvest`), **fighting** (`stock_weapons`); doctor / research are not game systems yet. Default mode shows a
> text check mark for "on".

### 93. Farming tiles and crops by season (phase 3 + 5) — 32x32
> Soil: untilled grass, tilled, tilled+watered (dark), tilled in frost. Crop growth stages (5 each: seed, sprout, young,
> mature, ready) for wheat, flax/hemp, vegetables, berries, root crop, with spring/summer/autumn variants and a
> withered/dead stage. Seed bag item icon, watering can/hoe/axe/pickaxe/scythe tool icons (hero tools), tool-use swing
> animation for the hero (4 dirs x 3 frames per tool). Scarecrow, sprinkler, fence post/gate (wood).

> **Phase 3 stand-ins in use (2026-11-09, `client/src/zones.ts` draw):** tilled soil = brown tile with 4 furrow lines;
> sown = pale seed dots; growing = green sprout bars; ripe = gold (wheat) / dark green (hemp) blocks. One look for both
> crops until ripe; no watered / withered / seasonal variants yet.

### 94. Seasons and weather (phase 5b)
> Four ground/tree tint sets or separate tile variants (spring blossom, summer green, autumn orange/red leaves, winter
> snow-covered grass, trees, rocks, roofs). Weather overlays: rain (streak particles + puddle ripples), snow, fog,
> storm flash; calendar HUD icons (season emblem x4, weather x4, festival marker). Day-of-season strip. Frozen water tile.

### 95. Interiors (phase 5c) — tile sets 32x32
> Interior floor + back-wall + side-wall pieces for: house/cottage, tavern, shop, church, barracks, smithy, bakery,
> barn, castle hall; door-in-wall and 'exit mat' tile; interior lighting overlay (warm vignette); stairs up/down.
> Cutaway wall pieces so a room can be seen into from the front.

### 96. Animals living in buildings (phase 5d)
> Buildings: chicken coop, barn (cow/horse), pig sty, sheep pen, stable, each with empty/occupied states and door
> open/closed. Animal sprites (idle 2f, walk 4f x 4 dirs, eat/graze 2f, sleep 1f): chicken, rooster, chick, cow, calf,
> pig, piglet, sheep (shorn/woolly), lamb, horse, foal, dog, cat. Items/icons: egg, milk bucket, wool bundle, hay bale,
> feed trough, water trough, shearing shears, milk pail. Needs icons (hunger, thirst, happy, sick).
> **Wired 2026-11-10 (phase 5d)**: one pose each (hen, rooster, chick, cow, calf/foal, pig, sheep a/b, horse brown/grey,
> pony), the four occupied-state buildings (coop, cow barn, sty, pen), icons egg / hay bale / milk pail and the four need
> icons. **Still needed**: walk (4 dirs), graze / eat and sleep frames per animal; piglet, lamb, shorn sheep, separate
> calf; empty vs occupied building states and door open / closed; a Stables animal variant; dog / cat (staged, unused).

### 97. Hero and villager life (phases 4-5)
> Villager task animations (4 dirs x 4 frames): sowing, watering, harvesting, hauling, building (hammer), chopping,
> mining, cooking, sleeping in bed (top-down lying), eating at table, sitting. Hero stamina/energy bar and tool
> hotbar UI frame, inventory slot frames, 'tired' and 'hungry' status icons.

### 98. Building blueprints (building templates, 2026-11-10)
> The Blueprints tab's thumbnails and ghost (`client/src/blueprints.ts`) draw floors, beds, furniture, doors and
> windows with the #90 / #91 piece art; everything else is a stand-in colour block from the legend
> (`shared/src/buildingTemplates.ts` BUILDING_LEGEND): **walls** (no single-tile wall art outside the autotiler),
> **stations** standing in a room (forge, oven, mill stone, loom, brew vat, inn counter, altar, jeweller's bench: today
> the whole prefab building sprite is drawn on that one tile) and **annexes** (market stall, barn, stables, coop, ...).
> Wanted: 32x32 top-down **station pieces** that read as furniture inside a room (an anvil + forge hearth, a clay oven,
> a millstone on a frame, a loom, a brew vat, a tavern counter with kegs, an altar, a jeweller's bench), so a modular
> Blacksmith reads as a room with a forge rather than a house sprite inside a house; a small **wall icon** per wall
> material for the thumbnails; and an optional **blueprint ghost** tint / hatch overlay. Files:
> `station{Forge,Oven,Millstone,Loom,BrewVat,Counter,Altar,Jeweller}.png`, `thumbWall{Wood,Stone}.png`.

### 99. Settlement templates (2026-11-10)
> Neutral settlements are now built from the modular building templates (#98), so the #76 settlement sprites are
> needed less: houses, taverns, chapels, smithies are walls / floors / furniture with roofs. Still wanted / stand-ins
> now: a **well** (today a single Water tile), a **village palisade gate** that matches the wood wall (the stone
> `Gate` art is used), **market stalls** for a plaza (the Bazaar prefab sprite stands in, #76 `settleMarket.png`),
> a **town keep / town hall** for the anchor tile (the SiteKeep stand-in; #76 `settleHall.png` / `settleKeep.png`),
> **signpost / notice board** props for the trader / quest slots (#76), and **lantern posts / fences** in a town
> palette. No new tile types were added.

### 100. Two-tile furniture and the infirmary (gap closure G1, 2026-11-10)
> New pieces drawn today by procedural stand-ins (`client/src/structureArt.ts` furnitureTex) stretched over their
> tiles: **Long Table** (2x1), **Wardrobe** (1x2), **Medicine Chest** (1x1); the **Bed** is now 2 tiles (1x2) and its
> 1-tile `bed.png` is stretched over both (a turned piece is the same art rotated 90 degrees). Wanted, top-down at
> 64 px per tile: `bed_long.png` (64x128), `table_long.png` (128x64), `wardrobe.png` (64x128), `medicine_chest.png`
> (64x64, a white chest with a red cross or herb bundles), plus a Room panel icon `room_infirmary.png` (32x32) and an
> item icon for **herbs**. No staged art covers these yet.

### 101. Hauler loads (gap closure G2, 2026-11-10)
> Zone haulers now show what they carry with tiny Graphics stand-ins above the head (`client/src/main.ts`
> drawHaulLoad): a sack (food / cloth), a log (wood), two stones (stone / ore), a crate (anything else). The staged
> `villager/haul_sack_1..5.png` frames (#97) are a full-body carry animation for one character only; wanted instead (or
> as well): 16x16 load icons `load_{sack,log,stones,crate}.png`, or carry frames per villager look so the body anim can
> be swapped while hauling.

### 102. Animals: riding, tools, manure (gap closure G6, 2026-11-10)
> Stand-ins today: a **mounted hero** is the hero sprite lifted 8 px over the horse's livestock pose (`client/src/
> animals.ts`, LF_RIDDEN); a **horse cart** has no art (wagons only move faster). Hotbar / item icons: **shears** use
> `tool_scythe`, the **milk pail** the existing `item_milk_pail`, **manure** the `item_hay_bale`. Wanted: mounted hero
> walk frames per facing (rider + horse, or a rider-only overlay that sits on `animal_horse_*`), a horse-drawn wagon
> sprite (2 tiles long) for the Trading Post wagon, 32x32 icons `tool_shears.png`, `item_manure.png` (a small dung
> heap / sack), and optionally a "fleeing" pose or dust puff for frightened animals.

### 103. Living interiors: NPC poses, patrons, stairs (gap closure G5, 2026-11-10)
> Stand-ins today (`client/src/interior.ts`): indoor NPCs reuse each colonist kind's world walk / action frames
> (kinds still on a stand-in set get one still frame and a code hop / tilt); **idle** is a code bob; **seated** is the
> standing sprite 3 px lower and squashed; **asleep** is the standing sprite rotated 90 degrees over the bed with "z z"
> text; **speech bubbles** are drawn in code; **stairs up / down** are code-drawn steps / a dark stairwell. Wanted:
> per kind (villager, bishop, knight, militia, baker / smith workers) a 4-direction idle (2 frames) and walk (4 frames)
> set at indoor scale (32 px tiles, ~40 px tall), a seated-at-table pose (side and back views, with / without a mug),
> a lying-in-bed pose (or a bed with an occupied blanket overlay for `bed` / `bed_blue_double`), smith hammer swing and
> baker kneading 2-frame loops, a barkeep wiping the counter, 32x32 `stairs_up_wood`, `stairs_up_stone`,
> `stairs_down_wood`, `stairs_down_stone` (3/4 view, top of the stairs toward the back wall), and a 9-slice speech
> bubble.

### 104. Settlement quest giver and moat towns (gap closure G7, 2026-11-10)
> The settlement **quest giver** (mob kind `townHerald`: reeve / bailiff / herald) borrows the artisan sprite and
> walk / craft frames with a gold tint (`client/src/unitVisuals.ts`); the **"!"** over it is a code-drawn text glyph.
> Wanted: a herald / reeve figure (tabard or a scroll in hand, 4 walk + 2 idle frames, colonist scale), a 16x24
> `quest_mark.png` (gold "!" on a parchment tag) and optionally a **notice board** prop for the quest slot. Moated
> towns use the existing moat / drawbridge art (#forts phase H); a settlement **stream** is the plain Water tile (a
> narrow-stream / ford autotile would read better).

### 105. Modular keeps, yard fences, gate passages (gap closure G8, 2026-11-10)
> Stand-ins today: the **Keep anchor** in a keep blueprint is the prefab Keep sprite on one tile inside the hall
> (`castleKeep`), a settlement keep inside a building the SiteKeep stand-in; **yard fences** use the camp / settlement
> fence prop (`fence.png`, one tile, no joins) and a yard gate is the stone/wood `Gate` art; the **gate passage
> floor** is the stone floor. Wanted: a 32x32 **throne / lord's seat** (or banner dais) piece for the keep anchor so
> it reads as furniture in the hall; an autotiled **wooden yard fence** (straight / corner / T / end, 32x32, low
> rails) plus a **fence gate** (open / closed); an optional cobbled **passage floor** with a portcullis-shadow
> overlay for gatehouses.

### 110. Clay pit and kiln (2026-11-18)
> Match the existing quarry / blacksmith post art (32x32 tiles, the building drawn on its own tile). **Clay pit** (a
> dug hollow of wet orange-grey clay with a plank ramp, a shovel stuck in a spoil heap and a few drying clay blocks;
> levels 1-3 wider and deeper with a lean-to), **kiln** (a squat beehive kiln of brick and clay with a fire mouth,
> stacked pots and a woodpile; level 2-3 a bigger brick updraught kiln with a chimney and smoke). Item icons for the
> Build panel (32 px): wooden shovel, clay lump, clay pot (storage jar), bricks, roof tiles, tableware (plate + cup),
> crucible. Files: `clayPit.png`, `kiln.png`, `kilnLevel2.png`, `item{WoodenShovel,Clay,ClayPot,Bricks,RoofTiles,
> Tableware,Crucible}.png`. Stand-ins now: the quarry post tinted clay-brown (clay pit) and the blacksmith tinted
> orange (kiln) (`client/src/worldVisuals.ts` TILE_SPRITE_FILES / TILE_STANDIN_TINT); items are text only.

### #90-#97 delivery status (2026-11-09: sliced ChatGPT atlases, `art-sources/rimworld-stardew/`)
> Processed by `art-sources/rimworld-stardew/wire_sprites.py` into `client/public/sprites/<group>/`; registry and
> loaders in `client/src/spriteRegistry.ts`. Every wired file is optional: a missing png falls back to the procedural
> stand-in (structureArt.ts) or hides its icon. The art is AI-painted (~60-110 px native, not a pixel grid); it was
> box-downscaled to 64 px per tile (2x the 32 px grid) / 32 px icons with hard alpha and despecked.
>
> **Wired:**
> - #90: wood / stone **doors** (closed + open, H + V) and **windows** (H + V), baked onto the EXISTING wall straights
>   (`woodWall_10/05`, `stoneWall_10/05`) so they sit in a wall run at the walls' 68 px/tile scale. Wood closed =
>   `door_wood_plank_closed_a`, wood open = derived doorway (dark opening + leaf), stone = `door_wood_stonearch_closed`
>   / `_open_a`; windows = `window_wood_glass_a` / `window_stone_arch_a`; V = squashed into the column (edge-on
>   stand-in). **Floors**: wood (`floor_wood_a_1-3`) and stone (`floor_flagstone_1-3`), 3 variants by tile hash.
>   **Roofs**: thatch (wood rooms), clay tile (stone rooms), cropped from the slope pieces (one plain tile, no ridge /
>   eave yet); the cutaway keeps the code alpha fade (the atlas `*_faded` roofs are too rough). Blueprint ghosts keep
>   the code overlay (faded + tinted piece; the atlas ghosts are opaque blue rectangles).
> - #91: bed, table, chair, chest, shelf (bookshelf), hearth (lit fireplace), lamp (candelabra), rug, workbench,
>   statue, weapon rack. Room panel: role badges (bedroom, barracks, kitchen, workshop, hall, storeroom, church) and
>   stat icons (size, beauty, cleanliness, warmth).
> - #92: stockpile filter icons in the Zones panel. Resources panel: tool / gear icons (axe, pickaxe, hammer & tongs,
>   flour sack, weapons, armour). Zone overlays stay Graphics (the atlas zones are opaque baked rectangles).
>
> **Staged only** (copied, not used yet): `structure/extra/` (double / red / straw beds, long table, stool, bench,
> wardrobe, stove, cauldron, oven, braziers, candelabras, lantern, banners, armour stand, altar, well, barrel, sacks,
> crates, stalls, cart, iron / barred doors, shutters, stained glass, roof corner / ridge / peak pieces, dirt floors,
> rug variants, scaffold), `structure/roof_slate.png`; `icons/` work types (6), priority 1-4 + off, hero tools (axe,
> hoe, pickaxe, scythe, seed bag, watering can), item icons (egg, milk, wool, hay, shears, trough), needs (happy,
> heart, sick, thirst, hungry, tired), season emblems (small + large), rain icon, festival, room wealth / hospital /
> castle; `seasons/` (4 trees, 4 ground tiles, water), `weather/` (opaque overlays, reference only), `crops/`,
> `animals/` (17 animals, 4 occupied buildings), `villager/` (task animations: sow, water, harvest, haul sack,
> hammer, chop, mine, cook, sleep in bed, eat, sit, bowl carry; plus the hat farmer's 2 haul sets), `ui/` (stamina
> bar, hotbars). The villager animations are NOT wired: they are a different character (curly-haired, ~100 px,
> one facing) from the colonist sprites, so hauling / building / sleeping frames would visibly swap the person.
>
> **Still needed (regenerate in ChatGPT).** Prompt rules for every request: "pixel art on a strict 32x32 px grid
> (1 art pixel = 1 px, no anti-aliasing, no painterly shading), 1 px dark outline, TRANSPARENT background (no
> vignette, no checkerboard, no glow backing), ONE asset class per image, laid out on a labelled grid with 8 px
> gaps, top-down 3/4 view matching the attached wall / colonist sprites":
> 1. **Wall connection sets** (#90): wood palisade, wood plank, stone block, reinforced stone; all 16 neighbour-mask
>    pieces each in mask order N=1 E=2 S=4 W=8, plus damaged variants. (Walls currently keep the old art.)
> 2. **Doors / windows in walls** (#90): per material (wood, stone, iron-bound) a 32x40 piece for H (east-west wall,
>    face-on) and V (north-south wall, edge-on), states closed / open / broken; windows H / V intact / damaged.
> 3. **Seamless roofs** (#90): thatch, wood shingle, clay tile, slate as 32x32 seamlessly tiling fills + ridge line,
>    eave edge (4 sides) and corner pieces; a semi-transparent cutaway version with clean edges.
> 4. **Floors** (#90): dirt, wood planks, flagstone, cobble, carpet red / blue / green, 4 seamless variants each.
> 5. **Furniture** (#91): unlit + 2-frame lit idle for hearth / lamp / candle; double bed; crate shelf; hospital
>    bed; 16 px room HUD icons as flat glyphs (not 60 px shields).
> 6. **Zone overlays** (#92): truly translucent 32x32 edge-tile sets (fill + 4 edges + 4 corners) per zone colour,
>    zone cursor icons, stockpile "everything" icon, the 5 missing work icons (woodcutting, hunting, cooking,
>    doctor, fighting, research).
> 7. **Hauling / task animations** (#92 / #97) drawn ON THE EXISTING COLONIST SPRITE (same character, size and
>    palette), 4 directions x 4 frames: carry sack / crate / log / stone, hammer, sow, water, harvest, chop, mine,
>    cook, sleep in bed (top-down lying), eat, sit.
> 8. **Crops** (#93): 5 stages for wheat, flax, vegetables, berries, root, with season variants; untilled grass.
> 9. **Seasons / weather** (#94): snow-covered rocks / roofs, weather as transparent particle frames (rain streaks,
>    snowflakes, fog wisps, lightning flash), small sun / snow / storm icons.
> 10. **Interiors** (#95): modular back-wall / side-wall / cutaway pieces per building type, exit mat, lighting
>     overlays on transparency.
> 11. **Animals** (#96): idle 2f, walk 4 dirs x 4f, eat / sleep for each animal; piglet, lamb, shorn sheep, calf;
>     buildings empty + occupied, stable; feed trough.

> **Stardew phase 5a (hero tools, 2026-11-09) wiring:** the hotbar uses the staged `icons/tool_*` (hoe, watering can,
> seed bag, scythe, axe, pickaxe) and the Resources panel shows them for the new items. Not used: `ui/hotbar_a.png` /
> `hotbar_b.png` (5 slots, one with a baked-in pickaxe / highlight; the hotbar needs 6) and `ui/stamina_bar.png` (fill
> baked in) - the frame and the energy bar are CSS stand-ins. Tilled / watered soil and hero-plot crops are the Graphics
> stand-ins of the zones layer (watered = darker soil). **Still needed for 5a:** hero tool swing animations on the
> EXISTING hero sprite, 4 directions x 3-4 frames each: hoe swing, watering can pour, sowing (scatter), scythe sweep,
> axe chop, pickaxe strike (today the sword swing stands in on Space / click, plus the progress ring); a 6-slot empty hotbar frame + selected-slot frame
> (32x32 slots, transparent between slots); an empty stamina bar frame + separate fill strip; a faced-tile cursor
> (32x32 corner brackets); seed bag icons per crop (wheat, hemp).

> **Stardew phase 5b (seasons / weather, 2026-11-09) wiring:** the calendar row under the sundial uses the staged
> `icons/season_<season>.png` (32x32 at 18 px) and `icons/weather_rain.png`; the other weather kinds hide their icon and
> show the word. Seasons are TINTS (shared/src/calendar.ts SEASON_GROUND_TINT / SEASON_TREE_TINT on the grass floor /
> scatter containers and on tree sprites); the staged `seasons/` tree / ground pngs are not used (single opaque tiles
> that do not match the floor's two-texture variety or the tree art's size). Weather is a procedural screen overlay
> (rain / storm streaks, snow dots, fog veil, storm flash); the staged `weather/` pngs are opaque baked tiles (reference
> only). **Still needed for 5b:** weather icons 32x32 for clear (sun), storm, snow, fog (matching `weather_rain`);
> seasonal floor variants (2 textures each for spring flowers, autumn leaves, winter snow) at the grass floor's size;
> seasonal tree variants (blossom / autumn / bare+snow) for every tree texture (same canvas and anchor as the current
> trees); a frozen water tile set; a withered / frost-killed crop stage; optional puddle and snow-cover ground overlays
> (transparent 32x32, 2-3 variants each); a soft transparent rain-streak / snowflake particle sprite (8x16 / 8x8).

> **Stardew phase 5c (interiors, 2026-11-09) wiring:** `client/src/interior.ts` tiles each room procedurally: floors are
> the wired `structure/floor_wood_*` / `floor_stone_*` (dirt = a flat stand-in colour), walls are drawn in code (a top
> cap, a plank / stone-course face toward the room), the exit mat is a drawn red rug, the warm vignette is a canvas
> radial gradient. Furniture uses the wired furniture pngs (bed, chest, table, chair, lamp, rug, shelf, statue, weapon
> rack, workbench) and, loaded on demand, the extra atlas pieces (`structure/extra/`: fireplace_lit_b, wardrobe,
> altar_candles, bench as pews, oven_round, barrel, crates_barrels_stack, sacks_pile, hay_pile_crate, armor_stand,
> banner_red, stove_iron as the forge, stall_market_red, candelabra_b, bed_blue_double), each scaled into one tile.
> Counter, anvil and high seat are coloured stand-in blocks. NPCs reuse the colonist sprites (settlement NPCs: the
> villager / bishop art). The staged whole-room paintings (`art-sources/rimworld-stardew/normalised/builder/
> interior_room_*`) do not fit the template grids: not used. **Still needed for 5c (#95):** per building type, 32x32
> interior wall sets on transparency (back wall with a face, side walls / caps, inner corners, a door-in-wall for the
> exit, wood / stone / plaster variants for house, tavern, shop, church, barracks, smithy, bakery, barn, great hall);
> an exit mat / threshold tile; a dirt floor tile (2-3 variants) matching the wood / stone floors; a shop counter
> (1x1 pieces: end, middle, corner), an anvil, a high seat / throne, a church pew and altar sized to one tile; a
> transparent warm lighting overlay (vignette + window light shafts); stairs up / down (later).

#77-#83 were delivered on 2026-10-30 (see "Already sourced", Batch 2); prompts removed. Still missing from those
prompts: #82 the Follow order icon, the state glyphs (wavering / routing / outflanked) and the time-control icons;
#83 has no veteran attack row (the veteran charge row stands in) and no separate idle frame.

## Regenerate (2026-10-29 delivery review)

Delivered 2026-10-29 and good: #45-#48 (knight, cavalry, spearman, pikeman tiers), #53, #54, #57, #58, wired
2026-10-29 (see "Already sourced"). These two sheets came back unusable and need regenerating:

- **#49-#52 equipment, per-family armour and weapon icons, relics, loot sparkle** (`Medieval Pixel Art Equipment and
  Relics.png`): the icons are blurry painted images, not clean pixel art; tier labels repeat or are wrong (T2 twice in
  a row, two rows both titled weapon); the sparkles are faint. Redo as crisp 32x32 pixel icons with a metal-coloured
  frame per tier (bronze / silver / gold) and a distinct silhouette per family, one clearly labelled row each.
- **#55-#56 rider and hero equipment overlays** (`Medieval Knight Equipment Sprite Atlas.png`): blurry, garbled titles,
  and the pieces are scattered rather than laid out per animation frame. Redo as a clean grid, one row per slot (head,
  chest, legs, weapon, cloak) per frame of the base walk/attack animation, each piece pre-positioned to overlay the base
  sprite frame exactly (same canvas size as the base frames), per tier T1-T3 plus a relic tint.

## Notes on process

- One generation per image block, not one frame per generation — frame-to-frame consistency
  (scale, proportions, camera angle) only holds up if related frames are generated together in a
  single image, same as the Knight/Archer animation sheets.
- Always point a new prompt at an existing sprite for the same character/kind when one exists —
  "match the existing X sprite" is the actual scale and style anchor, since there's no numeric
  pixel scale shared across prompts.
- After cropping/isolating new art, it goes in `client/public/sprites/` and gets wired into
  `client/src/main.ts` (and, for anything with gameplay meaning — new unit kinds, new tile types —
  `server/src/index.ts` and both `protocol.ts` copies).


## Autumn art integration — 2026-11-11
61 source sheets / 3218 cells; all 1310 existing PNG paths replaced using an explicit mapping. Additional normalized frames are in client/public/sprites/autumn/frames. See art-sources/autumn-style-v1/AUTUMN-INTEGRATION-HANDOVER.txt for mappings, original-art backup, animation wiring and limitations. Inspect /sprite-preview.html for all frames and an X/Y cave assembly. Cave assets and extra variants are available; no new cave simulation was added. Live deployment was not performed.


## Hero wardrobe and menu refresh — 2026-11-11
Hero wardrobe reuses installed autumn frames through runtime canvas/Pixi composition; no extra generated art sheets are needed. Six base origins, five horse palette variants, tiered armour, sword/spear/club/bow/staff, mounted/unmounted states and interior appearance are wired. Character origin accents remain visible on armour; equipment may cover the base outfit. Horse coats are cosmetic rider choices. Existing art includes some baked equipment, so these are composed tier outfits rather than an exhaustive per-limb armour doll. Inspect the new Hero menu previews for each combination.

## Autumn art audit — 2026-11-11 (Claude)
User report: "a lot of the art is cut off and fucked up". Tools and the installed map: `art-sources/autumn-audit/`
(README there gives the order); contact sheets / screenshots were made in a scratch folder, not committed.

**What was wrong**
- **Grid cuts.** The Codex export cut every atlas on a fixed grid, but the generated sheets do not sit on that grid:
  1003 of 3218 source cells touched their cell edge. In the runtime set, 342 sprites were cut (heads, feet, skirts,
  spear tips, building eaves, tree tops) and 292 carried pieces of the neighbouring cell (feet of the row above
  floating over spearmen / pikemen / rabbits, a woman's skirt hem over every child pose, a T3 spearman's legs
  inside the pikeman frames: the T3 spearman had no shins and looked a size smaller).
- **Per-row scale.** Each sheet row was scaled to its own tallest frame, so one person changed size between rows
  (T1 / T3 tiers, a raised pike, tool rows vs walk rows).
- **Wrong slots.** `campfire.png` (Charcoal Burner) was a wall torch tile, `lanternPost.png` a wall lantern tile,
  `cross.png` an altar, `fence.png` a plank bridge over water, `archerTower.png` a second archery range, the
  pastures / sheep pastures (7 files) an occupied barn building, `townCenterMarker.png` (town-centre placement
  ghost) a heraldic shield; `campfire0-3` (Prop campfire) were bare flames without the stone ring.
- **Tiles.** Every road / cobble / moat / shore / water / roof cell had a dark frame, so roads, moats, ponds and
  roofs showed a grid; mask 3 (N+E corner) was drawn as N+W in all four connection sets (a loop's bottom-left corner
  turned the wrong way); floors had semi-transparent pixels; grassFloor2 was ~20% darker than grassFloor1
  (checkerboard ground).
- **Wiring.** Hero on foot rescaled every frame by its measured height (popped during swings); hero tool frames,
  worker task frames and hero-class / village-life frames used the walk set's scale although they come from other
  sheets; the body measurement counted raised spears / pikes / plumes (spearmen drawn small); human mobs (bandits,
  settlement folk) were scaled by canvas height, not body; long beasts (wolf, spider, goblin rider) were fitted to
  the padded canvas width; the mounted rider was squashed horizontally (0.75 x 0.92); the sprite preview squashed
  the hero.

**What was fixed**
- All actor / prop / icon / effect / furniture art (runtime paths and `autumn/frames`) re-extracted from the atlases
  by connected components (touching sprites split at their narrowest neck, detached bits sent to the nearest
  sprite, far fragments < 15% dropped), 2 px padding, then re-normalised: feet on one baseline (y=126 of 128),
  centred on the body's opaque-mass centroid (no drift between frames), one scale per sheet for one-person sheets.
  Audit after: 0 grid cuts, 0 neighbour pieces (stray-fragment check 215 -> 2).
- Wrong slots remapped: campfire -> camps-nature campfire, lanternPost -> furniture lantern post, cross -> celtic
  cross, fence -> rail fence (finishing-details), archerTower -> stone archer tower; campfire0-3 = the stone-ring
  campfire with a flickering flame.
- Roads / cobble / moat / shore masks de-framed and mask 3 rebuilt; water, ripple and roof tiles de-framed; floors
  opaque; grassFloor2 colour-matched.
- Code (`client/src/main.ts`): body height = largest blob after a 1 px erosion (weapons ignored); every human state
  uses one scale per look / sheet (`autumnHumanScale`): hero walk / swing / tools, worker task directions, hero
  classes, village life; tier sets measured per tier; bandits and settlement folk use HUMAN_CHAR_PX x radius/8; long
  beasts fit their opaque width. `heroAppearance.ts`: rider drawn at a uniform 0.875 scale. Preview page keeps the
  hero's aspect.

**Restored from `pre-autumn-runtime.zip`** (no fitting autumn cell): `pasture.png`, `pastureFat.png`,
`pastureGrowing.png`, `sheepPasture.png`, `sheepPastureReady.png`, `sheepPastureSheared.png`,
`sheepPastureWoolly.png`, `townCenterMarker.png`. They are in the old style; regenerate in autumn style.

**Still needs regenerating / known imperfect**
- Pastures (cow / sheep / pig) as fenced grazing tiles, and a town-centre placement ghost, in the autumn style.
- `torch0-3` are bare flames (unused by the game today); `structure/extra/candelabra_*` use the altar cell, the extra
  doors / windows all use one door / window cell (staged, unused).
- `human-tasks` sheet (library only, not wired) is drawn on an 11-column spacing over a 10-column grid: several
  cells hold two poses. Regenerate or re-grid before using it.
- `pikemanAttack2` / `pikemanT1Attack2` keep a loose spear head from the neighbouring pose.
- Crops / soil / farm plots and drawbridges keep their framed bed look (intended as beds, but adjoining plots show a
  border grid).
- Hero wardrobe overlays (`heroAppearance.ts`: armour torso / helmet copied from fixed pixel rectangles of other
  rows) only line up roughly; a real per-layer paper doll needs art made for it.
- Gates are a door piece set into the wall (Codex choice), not the old gatehouse towers; walls and wall kits were
  not re-cut (grid sheets).


## Delivered and integrated (2026-11-16) — rigged character parts (#106-#109)

The briefs below are retained for reference. Completed intake uses the **painted-** layouts, which follow the observed generated sheets.


For the character creator (docs/colony2d/PLAN-character-creator.md): a player character built from SEPARATE parts on a shared skeleton
(head, torso, upper arm, forearm + hand, thigh, shin + boot, plus gear) so any gender / build / hair / armour / weapon combination
animates the same way and can ride a horse. The rig exists and runs (`client/public/rig/limbs.html`); it currently uses PLACEHOLDER
parts generated in code (`client/public/rig/parts/placeholder/`, made by `scripts/make-placeholder-rig-parts.mjs`) and parts cut from
the existing hero art. Real parts replace the placeholders by file name, no code change (the rig reads `manifest.json`).

**What a part must be (applies to every sheet below, unlike the unit sheets above):**
- A PART, not a character: one limb or piece per cell, drawn straight and on its own, never a pose of a whole person.
- Pure SIDE view facing RIGHT (not the 3/4 view of the hero sheets): the rig swings parts about joints, so a 3/4 limb shows its
  wrong face when turned. Limbs hang STRAIGHT DOWN with the joint (shoulder / elbow / hip / knee) at the TOP of the cell.
- Joint ends are ROUND and overlap: each limb's top end is a rounded cap larger than the limb, so rotating it never opens a gap.
- Same painted style as `heroes/base-01` (soft shading, dark near-black ~2 px rim, warm palette, light from the upper left, no flat cel
  shading), transparent background, no ground shadow, no weapon, no motion blur.
- Scale: the assembled character is ~98 px tall inside a 128 px frame (the existing hero). Parts at that scale: thigh ~17 px long,
  shin + boot ~20 (boot toe pointing right), upper arm ~15, forearm + hand ~17, torso ~31 (shoulder to hip), head ~28. Draw each part
  in a 128 x 128 cell. **Anchors (the slicer maps these exactly, so please obey them):** limbs (#106 arms, thighs, shins): joint centre on the cell's
  vertical centre line, 20 px from the cell top; foot: ankle at x 44, y 36 (heel to the left of it, toe to the right); torso (#107): waist point (the bottom
  centre of the torso) at x 64, y 100; pelvis: root point at x 64, y 44; head, hair, hair back, helms (#108): the neck base at x 64, y 96 (all of them on the SAME
  point so they overlay); weapons (#109): the grip at x 64, y 20 (spear: y 44; bow and shield: their centre at x 64, y 64).
- Skin tone and hair colour are recoloured in code, so draw ONE neutral mid skin tone (`#e0ad7c`) and GREY-SCALE hair.

**Joint map (what rotates, and the part around it):** neck -> head + neck stub (#108); waist -> torso (#107) on the pelvis; shoulder -> shoulder cap + upper arm; elbow -> forearm + hand; hip -> hip cap + thigh (femur); knee -> shin + boot shaft (knee cap on top); ankle -> foot. A labelled placeholder sheet of every part with its pivot is at `client/public/rig/parts-sheet.html` (also `parts/bodyset/parts-sheet.png`, 128 x 128 cells): match its layout.

### 106. Limb sheet — arms and legs (one sheet, 128 x 128 cells)

> Painted game sprite parts sheet, same soft-shaded style, dark rim and warm palette as the existing hero sprite (heroes/base-01), transparent background. A strict grid of 128x128 cells. Every part is drawn SEPARATELY, straight, in pure side view facing right, hanging straight down with its joint at the top of the cell, with a rounded overlapping cap at the joint. Row 1, upper arm (shoulder cap at the top): cream tunic sleeve; bare skin; iron pauldron + plate sleeve (tier 1, dull grey iron over brown leather); steel (tier 2, brighter, coloured trim); gilded plate (tier 3, gold edging). Row 2, forearm + hand (elbow cap at the top, closed gripping hand at the bottom): bare skin with a brown leather bracer; bare skin; iron vambrace + gauntlet (T1); steel (T2); gilded (T3). Row 3, forearm + OPEN hand (same five variants). Row 4, thigh (hip cap at the top): dark grey trousers; bare skin; the same with tier 1-3 plate cuisse only if the tier art needs it (otherwise repeat trousers). Row 5, shin + boot SHAFT (knee cap at the top, ends at the ankle, NO foot): trouser leg into a brown leather boot shaft; bare shin; boot shaft with iron greave (T1); steel (T2); gilded (T3). Row 6, FOOT (a separate part; ankle joint at its top-left, heel to the left, toe pointing right, flat sole): leather boot foot; bare foot; iron-shod (T1); steel (T2); gilded (T3). No weapons, no ground shadow, no text. Match the scale of heroes/base-01: thigh ~14 px of bone (hip cap on top, ~25 px tall in all), shin + boot shaft ~21 px tall, foot ~28 px long and ~13 px tall, upper arm ~21 px tall, forearm + hand ~25 px tall.

### 107. Torso sheet — tunic and body armour, male and female

> Same style and rules as #106. A strict grid of 128x128 cells; each cell one TORSO piece (shoulder line to hip, no head, no arms, no legs) in pure side view facing right, hip at the bottom centre, drawn straight. Row 1 male: cloth tunic with belt and buckle; iron breastplate over leather (T1); steel with a coloured tabard (T2); gilded plate with gold filigree (T3). Row 2 female: the same four pieces, narrower shoulders, a slightly defined waist and hip. Row 3: the PELVIS / hips piece (waist to crotch, with the hip sockets round, a belt line on top; one in trousers, one bare) that the torso's waist joint and both thighs attach to. The armour pieces must cover the shoulder socket round (so a separate upper-arm piece can be attached) and end at the hip line. Torso ~31 px tall at the hero's scale.

### 108. Head sheet — faces, hair, helms

> Same style and rules as #106. A strict grid of 128x128 cells; head pieces in pure side view facing right, neck stub at the bottom centre. Row 1 male heads, NO hair, three faces (plain, stern, bearded). Row 2 female heads, no hair, three faces (plain, stern, freckled). Row 3 hair, GREY-SCALE only, drawn as an overlay that fits the heads above, front part: short, long, ponytail, (bald = no piece). Row 4 hair back part (the hair behind the neck and shoulders) for long and ponytail, grey-scale. Row 5 helms that cover the whole head: iron great helm (T1), steel with a visor slit (T2), gilded with a crest (T3); pieces must leave the neck stub visible. Head ~28 px tall at the hero's scale.

### 109. Weapon and shield sheet — parts, not icons

> Same style and rules as #106. A strict grid of 128x128 cells; each cell one item drawn straight, vertical, held end at the TOP (grip at 20 px from the top), blade / head pointing DOWN, side view. Row 1 sword (T1 iron, T2 steel, T3 gilded). Row 2 axe (same tiers; haft vertical, head to the right). Row 3 spear (the shaft is long: ~100 px, the head at the bottom; grip at one third from the top). Row 4 bow (unstrung rest pose, vertical, grip at the centre) and an arrow. Row 5 round shield seen from the side-front, three tiers (T1 wood and iron, T2 steel rim, T3 gilded). Match the scale of the hero's existing sword (heroes/base-05).

**Wiring (when a sheet arrives):** `node scripts/slice-rig-sheet.mjs <sheet.png> scripts/rig-layouts/sheet-106-limbs.json --out client/public/rig/parts/chatgpt --merge`
(and `sheet-107-torso.json`, `sheet-108-heads.json`, `sheet-109-weapons.json`). It crops each cell, removes an opaque background, drops specks, rescales each part to the
rig's size, reads the pivot from the anchors above (limbs also cross-checked against the joint cap), writes `manifest.json`, `slice-report.json` (anything marked CHECK needs a
look) and `slice-preview.png` (every part drawn on its pivot, to eyeball alignment). Then open `rig/body.html?parts=chatgpt`. `node scripts/test-slice-rig-sheet.mjs` tests the slicer.


## Character art correction — 2026-11-16

The user rejected the first detailed/gilded art. Active player art is now `grounded-v2`: simpler angular shading,
plain iron/steel/leather/wood, smaller heads (20 px instead of 28), slimmer torsos and weapons, and new adult horse anatomy.
All five horse coats have four individually drawn walking frames and saddle pivots; coats no longer tint the saddle/cloth.
The shared skeleton, creator, equipment, mounted/foot/interior rendering, saves, other players and crimson hurt effects remain integrated.
Tier 3 gear is named Tempered Steel. Existing saved item names are preserved; their rendered gear uses the new art.

Three transparent source atlases (body, heads/gear, horses), including one body-joint correction, supply 79 unique PNGs plus 14 aliases.
Runtime assets: `client/public/rig/parts/grounded-v2`. Intake layouts/prompts: `scripts/rig-layouts/grounded-*.json`.
Raw sources: `art-sources/character-restyle-20261116` (local archive). The older painted-v1 pack remains available for comparison.
World human height stays 25 px with the existing small player build variation; horse scale is fitted to that human scale.

Validation: client/server typechecks, production build, appearance suite, character-sheet suite using its standard
`COLONY_HERO_RESPAWN=1` test environment, 768 contact-sheet poses and all 24 face/hair pairings.
Eight browser flows pass in development and the built game: creator cancellation, Creative, edit/save, real mounting,
interior, Continue, Solo, missing-art fallback. No browser errors or failed image requests. These use scratch saves/private ports.
The character-sheet test's immediate-respawn assertion fails without its required legacy-respawn environment; gameplay was not altered.

Preview/source folder: `C:/Users/maxim/Documents/Codex/2026-11-10/go-x20/outputs/character-restyle`.
No live deployment and no push. Visual taste and prolonged multiplayer animation review remain subjective/manual checks.

## #111 Deep mines stand-ins (2026-11-18)
- Deposits: Coal seam = `rock` tinted 0x4a4650; Copper ore = `ironOre` tinted 0xe0a070; Tin ore = `rock` tinted 0xc8d4e0.
- Mines: Coal Mine = `quarry` tinted dark; Copper Mine = `ironMine` tinted copper; Tin Mine = `quarry` tinted pale.
- Mobs: `caveSpider` = giantSpider walk/attack frames, smaller (radius 6.5), tint 0xc89070; `caveBat` = halfLatch idle
  frames, tint 0x9a7a8a. Wanted: a cave spider and a bat set (4 walk + 3 attack) and a skeleton-miner variant.
- Interior props drawn in code (client/src/interior.ts): `oreFace` (rock face with ore flecks per mine), `timberProp`.
  Wanted: ore face / timber prop / mine-cart tiles in the interiors-v2 style.

## #112 Winter stand-ins (2026-11-19)
- Person card "Needs warm clothes" / "Freezing" / "Cold home" badge: the weather icon `icons/weather_snow.png`.
- Garment items (Wool tunic, Winter coat, Boots): no icon; the Resources panel's lettered chip stands in.
- Wanted: item icons for a wool tunic, a winter coat and boots (the `item:` icon size of the Resources panel), a
  "cold" person badge (a shivering figure or a blue thermometer), and optional coat overlays for villagers in winter.

## #113 Agriculture extras stand-ins (2026-11-19)
- Buildings (tinted stand-ins, client/src/worldVisuals.ts): Salt Works = `campfire` tinted white 0xe8e8f0; Smokehouse =
  `tavern` tinted smoky brown 0x8a6a58; Dairy = `barn` tinted cream 0xf4f0d8; Cellar = `quarry` tinted 0x9a8a78.
- Hops crop: the hemp crop stages tinted pale green 0xc8f0a0 (client/src/zones.ts).
- Items (Salt, Smoked meat, Salted meat, Rennet, Cheese, Iron plow, Hops, Hop cuttings, Ale): no icon; the Resources
  panel's lettered chip stands in.
- Person card "Sick: bad food" badge: a plain ochre chip, no icon.
- Wanted: salt pans (a brine hearth with pans), a smokehouse (hut with smoke and hanging meat), a dairy (whitewashed
  hut with churns), a cellar door (stone steps into a mound); hop bines on poles (sown / growing / ripe); item icons for
  the nine items; a "sick" badge icon (a green face or a bowl).

## #114 Industry extras stand-ins (2026-11-19)
- Buildings (tinted stand-ins, client/src/worldVisuals.ts): Foundry = `blacksmith` tinted bronze 0xd8a050; Glassworks =
  `blacksmith` tinted glass-green 0x90d0d8; Stamp Mill = `barn` tinted grey 0xa8b0b8; Mint = `tavern` tinted gold
  0xf0d878; Lime Quarry = `quarry` tinted 0xf4f0e0; Gold Mine = `ironMine` tinted 0xf0d870; Lead Mine = `ironMine` tinted
  0x8a90a0.
- Deposits: Limestone = `rock` tinted 0xf0ecdc; Gold ore = `ironOre` tinted 0xf0d050; Lead ore = `rock` tinted 0x7a8090.
  Mine interiors: the ore face flecks per mine (client/src/interior.ts ORE_FLECK).
- Items (Bronze, Bronze tools / weapons / armour, Limestone, Gold ore, Lead ore, Washed tin, Gold dust, Sand, Steel, Glass,
  Window glass, Bottles, Coins, Lead): no icon; the Resources panel's lettered chip stands in.
- Wanted: a foundry (crucible furnace with moulds), a water-wheel stamp mill with washing troughs, a glassworks (beehive
  furnace), a mint (stone strongroom with a screw press); limestone / gold / lead outcrops; item icons for the fifteen
  items; a bronze tint or overlay for soldiers in bronze gear.


## #115 Layered mines stand-ins (2026-11-19)
- The way down to a Mine's next level (interior prop `mineShaft`) is drawn with the Mine's own world sprite
  (`/sprites/ironMine.png`), temporarily. Wanted: a ladder / winch-head over a dark shaft in the interiors-v2 style.
- The Mine keeps the old Iron Mine art in the world; its ore face flecks by level (copper, iron, gold) inside.

## #116 Mining rework placeholders (2026-11-26)
- **STILL TO SUPPLY: `quarry-pit`** (`client/public/sprites/quarry-pit.png`, used only for the Quarry, TileType.RockMinePost,
  in `client/src/worldVisuals.ts`). It is a PLACEHOLDER: a byte-for-byte copy of `quarry.png`, so the Quarry looks
  exactly as before. Wanted: a stepped open-cut stone pit (terraced grey rock walls, a hoist or ramp, a few dressed
  blocks), 128x128 like `quarry.png`, clearly different from the Mine (`ironMine`). Do NOT change `quarry.png` itself:
  the Clay Pit, Cellar and the inert legacy Coal / Tin Mine and Lime Quarry stand-ins reuse it.
- The six deposit tiles (coal seam, copper / tin ore, limestone, gold / lead ore) are retired: world gen no longer makes
  them and their `rock` / `ironOre` stand-in mappings are gone. Iron ore (`ironOre`, `ironOre2`, `ironOre3`) is the one
  mineral tile on the map.
- Mineral nodes inside a Mine reuse the per-ore underground art (`/sprites/underground-v4/<ore>.png`: copperOre,
  tinOre, limestone, iron, coal, goldOre, leadOre), chosen by the ore each node currently holds; a depleted node is drawn
  faded. The Quarry's rock nodes reuse `underground-v2/rock-column.png`. No new art.

## #117 Village run + farming queue — art wanted (2026-11-30)
Painted style like the autumn pack / hero sheets (not pixel art). Everything below runs on stand-ins or text until
delivered; each section's agent wires a missing file as optional (falls back to the stand-in). Existing art to reuse
first: `icons/festival.png`, `icons/work_cooking.png`, `icons/item_bread.png`, `icons/seed_*.png`, `icons/tool_seedbag.png`,
`crops/*`, `villager/cook_*`, `autumn/frames/human-tasks/cook-*`, throne, banner, campfire, archeryRange.

### Shipped 2026-11-29 with no art (nice to have)
- **Knocked-out follower**: a "downed" badge for the hero sheet Party box / Church panel (bandaged head or a cot
  icon, 32 px), and a "Recovering" badge (sling / bandage, 32 px). Now: text only.
- **Town crier**: a small bell / scroll icon for crier toasts and Chronicle lines (32 px). Now: the dawn icon.
- **Holding court**: a gavel-and-scales "dispute" icon for the journal and a fair / harsh / generous reputation trio
  (scales, mailed fist, open hand; 32 px). Now: text chips. The high seat reuses the throne.
- **Difficulty**: prowlers and ambush bandits reuse wolf / bandit art; wanted an "ambush" marker (crossed blades over
  grass) for the minimap and toasts (32 px).

### Festivals + market days (queue item 1) — WIRED 2026-11-30, running on stand-ins
Wired as optional files under `client/public/sprites/festival/` (a missing file falls back to the stand-in; see
`client/src/festivals.ts` FESTIVAL_PROP_ART and `client/src/game/buildingPanel.ts` festIcon). Painted style, transparent
background, the object standing on the bottom edge of the canvas (drawn bottom-centre on its tile).
- **Festival ground props** (placed on free ground around the Hall while a festival runs, cleared after):

  | Wanted file | What | Drawn size | Stand-in now |
  | --- | --- | --- | --- |
  | `festival/bunting.png` | bunting on two poles | 1.5 tiles tall | `structure/extra/banner_red.png` / `banner_blue.png` (alternating) |
  | `festival/maypole.png` | maypole with ribbons | 1.9 tiles tall | `structure/extra/banner_post_blue.png` |
  | `festival/feast_table.png` | trestle feast table with food | 1.6 tiles wide | `structure/extra/table_long.png` |
  | `festival/bonfire0.png` .. `bonfire3.png` | big midwinter bonfire, 4-frame flicker (64x64) | 1.7 tiles wide | `campfire0.png` .. `campfire3.png` |
  | `festival/lantern_post.png` | lantern on a post | 1.4 tiles tall | `structure/extra/lantern.png` |
  | `festival/stall_red.png`, `stall_blue.png`, `stall_green.png` | market stall, awning in 3 colours | 1.7 tiles tall | `structure/extra/stall_market_red.png` / `stall_market_blue.png` |
  | `festival/market_goods.png` | crates / baskets of goods by the stalls | 1.1 tiles wide | `structure/extra/market_crates_small.png` |
  | `festival/target_butt.png` | archery target butt on a stand | 1.3 tiles wide | `archeryRange.png` (the whole building, scaled down) |
  | `festival/strength_stone.png` | lifting stone (or caber) | 0.75 tiles wide | `fx-boulder0.png` |
  | `festival/sparring_ring.png` | roped sparring ring corner | 1.3 tiles tall | `structure/extra/armor_stand.png` |
- **Festival icons** (32 px, the Hall panel's Festivals row and buttons): `festival/icon_harvestFeast.png` (sheaf +
  loaf), `icon_midwinterFire.png` (flame in snow), `icon_marketDay.png` (stall awning + coin), `icon_archery.png`,
  `icon_strength.png`, `icon_sparring.png` (contest: laurel / ribbon with the contest's tool), `icon_called.png`
  (the row header). Stand-in for all: `icons/festival.png`.
- **Villager poses** (optional, not wired: villagers keep working during a festival): cheering (2 frames), dancing (4
  frames), eating at a table (exists: reuse).

### Hero's own garden (queue item 4a) — WIRED 2026-11-30, running on stand-ins
Optional files are preloaded; a missing one falls back to the stand-in (`client/src/zones.ts` RARE_CROP_ART,
`client/src/spriteRegistry.ts` ITEM_ICON). Painted style, transparent background, 32x32 unless noted.
- **Rare crop stages** (drawn on the hero's own plot tiles; the stand-in is tinted, a painted file is drawn untinted):

  | Wanted file | What | Stand-in now (sown / growing / ripe, tint) |
  | --- | --- | --- |
  | `crops/goldenBeet_sown.png`, `_growing.png`, `_ripe.png` | golden beet | `crop_seedling_green` / `crop_veg_leafy` / `crop_root_turnip`, gold tint |
  | `crops/saffron_sown.png`, `_growing.png`, `_ripe.png` | saffron crocus (purple flowers, red threads) | `crop_seedling_b` / `crop_flax_young` / `crop_flax_ready`, lilac tint |
  | `crops/honeyMelon_sown.png`, `_growing.png`, `_ripe.png` | honey melon on the vine | `crop_seedling_green` / `crop_veg_leafy` / `crop_berry_orange`, pale tint |
- **Item icons** (Resources panel; not yet wired as optional files, edit ITEM_ICON when they land): rare seed packets
  `icons/seed_goldenBeet.png`, `seed_saffron.png`, `seed_honeyMelon.png` (stand-in: `icons/tool_seedbag.png`); produce
  `icons/item_goldenBeet.png` (stand-in `crops/crop_root_turnip.png`), `item_saffron.png` (stand-in `icons/item_herbs.png`),
  `item_honeyMelon.png` (stand-in `crops/crop_berry_orange.png`).
- Still wanted, not wired: a garden-bed tile (planked edge, nicer than a field; watered variant) and bronze / silver /
  gold quality star overlays (12-16 px). Now: grades are text (Poor / Good / Fine).

### Cooking with buffs (queue item 4b) — WIRED 2026-11-30, running on stand-ins
- **Meal buff icons** (24-32 px, the strip under the hero bar's vitals; optional, `client/src/herolife.ts`
  MEAL_ICON_STANDIN, the file is tried first): `icons/buff_stamina.png` (stand-in `icons/item_bread.png`),
  `icons/buff_warmth.png` (stand-in `icons/stat_warmth.png`), `icons/buff_work.png` (stand-in `icons/work_cooking.png`).
  Grade shows as `*` / `**` / `***` and the time left as text (no timer ring yet).
- **Dish icons** (32 px; not yet wired as optional files, edit ITEM_ICON when they land): `icons/item_beetStew.png`
  (stand-in `icons/work_cooking.png`), `icons/item_saffronBroth.png` (stand-in `icons/item_gruel.png`),
  `icons/item_melonTart.png` (stand-in `icons/item_flatbread.png`).
- No new cooking station: the hero cooks at existing hearths (own hall / house interiors, or next to the Town Center,
  Keep, a house, Tavern, Bakery, Smokehouse), so no station art is needed.

## Current hero delivery — 30 November 2026

The earlier #106–109 painted body-part rig request is **retired by the user's newer explicit instruction**. Do not generate or enable human rig parts to satisfy that historical queue. Complete selected detailed-style hero sprites are now wired in: four matched outfits, 18 weapon/tool choices, compatible shields, foot and five mounted horse coats, idle/walk/action/hurt (mounted tools carry only). See `docs/paper-doll/HERO-SPRITES.md` for source, exact prompts, 600 atlas sets / 7,584 frames and validation. No live deployment.


## Active queue completion — 1 December 2026 (supersedes historical stand-in notes)

The active art/gameplay queue is complete in the paper-doll checkout; no live deployment. `art-sources/world-completion/intake.json` maps 176 delivered runtime PNGs to retained built-in generation sources/hashes/cells. `validation.json` records the passing audit. All 84 progression items/eight carried resources and all registered base/optional building files resolve.

#110–117 active gaps now have dedicated industrial buildings, mine shaft, cave bat/spider/miner animations, resource/clothing/food icons, three-stage hops/rare crops, festival props/icons, garden beds, quality/status icons, renewed pastures and a placement marker. The 26 workplace families have 78 furnished/usable interiors. Four populated tactical forts and continuous axis-aligned bridges are wired. Court, companion, crier, cold, sickness, ambush and meal icons use the new art. Existing autumn NPC/animal work animations remain reused.

The obsolete human rig (#106–109), removed blueprint houses and retired mineral-deposit buildings are not active missing-art requests. Purely optional festival dancing/cheering is not enabled by the current mechanics and remains outside runtime requirements. Complete hero sprite coverage is documented in `docs/paper-doll/HERO-SPRITES.md`; no rig fallback is permitted.

Queue crafting art: sprites/trades contains the carpenter and mason exteriors (128 px), nine trade-tool icons and a wooden mallet (48 px). Optional workshop art retains the existing building fallback.
