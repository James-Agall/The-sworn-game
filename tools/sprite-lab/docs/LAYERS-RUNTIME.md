# Baked layers at runtime: design note (not implemented)

How the game could draw the player from the Layers tab's baked layers (`client/public/rig/layers/<set>/`,
format `sworn-layers/1`, README "Layers tab") instead of baking the full rig per pose. Nothing here is built yet; the
game still draws the player from the NPC hero sheets, or from `heroFrame` with `?rig=1`.

## What the game would load

- `layers.json` once (small: ~190 KB for 6 looks; per look ~32 KB of pins).
- Per visible LOOK, its atlases: 27 PNGs (9 clips x legs / torso / head) + 3 horse atlases, ~1.4 MB of PNG, decoded
  ~5.5 MB RGBA (the walk torso atlas is the largest: 16 frames x 3 planes of ~47 x 58). Load lazily per clip: an idle
  player needs 3 small atlases (~110 KB). As GPU textures, one texture per atlas (all are <= 2048 px a side).
- A look is a `HeroVisual` reduced to the parts the rig draws: `lookId(visual)` in `shared/layers.ts` gives the folder
  (`m1-sword1-sh1-hm1-a0-f0h1c1s1-bay`). Gear the baked set does not have (another tier, another hair colour) falls back
  to `heroFrame` (today's path) or to the nearest baked look; a background bake could fill the gap.

## Cache keys

- Texture cache: `<set>/<look>/<layer>-<clip>` -> texture (one per atlas), LRU by look, pinned for every look on screen.
- Frame lookup needs no cache: `(layer, clip, frame, plane)` -> a sub-rectangle (`cellAt`), pins from layers.json.
- Compare: today's `heroFrame` cache key is `[appearance, armour, weapon, tiers, helmet, shield, state, q, mounted,
  facing]` -> one 256 x 192 canvas + texture per pose (384-entry LRU, ~49 MB at full size). Layers replace that with
  ~30 textures per look shared by every pose and pairing.

## Choosing clips from the player state

| game state                | legs clip      | torso clip       | head clip          | sync  |
|---------------------------|----------------|------------------|--------------------|-------|
| standing                  | idle           | idle             | idle               | legs  |
| walking                   | walk           | walk             | walk               | legs (phase = the walk phase main.ts already advances per 11 world px) |
| attacking, standing       | attack         | attack           | attack             | legs (one-shot: the attack phase) |
| attacking while moving    | walk           | attack           | attack             | own (attack phase from the attack timer, legs from the walk phase) |
| hurt                      | (current legs) | hurt             | hurt               | own   |
| crouching (sneak)         | crouch / crouch-walk | crouch / crouch-walk / attack | same as torso | legs; crouch-walk moves at 0.6x |
| mounted                   | mounted / mounted-walk | mounted / mounted-walk / mounted-attack | same as torso | legs; the horse comes with the legs clip |
| working (chop, mine, ...) | idle (or walk)  | work-<task> (not baked yet) | idle        | own   |

Frame = `floor(phase x frames)`, phases exactly as heroFrame quantises them today (the baked frame counts divide the
game's 32 / 36 / 12 steps, so every baked frame is a pose the game already draws).

## How heroFrame would switch

1. `loadHeroRig()` also fetches `/rig/layers/player-v1/layers.json`.
2. A new `heroLayers(v, pose, mounted)` returns `{ parts: [{ texture, frame rect, x, y }], anchor }` (or `undefined` when
   the look is not baked, and the caller falls back to `heroFrame`). It picks the clips with the table above, the frames
   with `syncFrame`, places the layers with `placeLayers` (pure, already in `shared/layers.ts`; move it to
   `shared/src/` or copy it), and lists the planes in `stack` order.
3. The renderer draws those 3-7 sprites in one container instead of one baked texture: same anchor (the legs' `ground`
   pin = the old canvas point (120, 163) / (120, 211)), same scale (`gameScale` = 25 / bodyHeight 101), mirrored for
   `facing: -1` by scaling the container (pins mirror with it, the bake is facing right only).
4. Behind a flag first (`?layers=1`, like `?rig=1`), with golden comparisons: for matched pairs the stacked layers are
   the heroFrame canvas within ~1% of the figure's pixels (README "Layers tab").

## Replacing a layer by hand

A hand-painted layer (say, a better crouched torso, or a work animation) only has to provide:

- an atlas PNG in the same cell layout: `frames` cells per plane, cell `i = planeIndex x frames + frame` at
  `((i % cols) x w, floor(i / cols) x h)`; transparent background; painted at the bake scale (101 px tall figure);
- for every frame the pins of that layer in cell pixels: torso `waist`, `neck`, `handN`, `handF`; legs `hip`, `ground`
  (+ `seat` when mounted); head `neck`; horse `saddle`;
- an outline that does NOT close at the joins: no rim across the waist (the torso hem overlaps the legs' top by a few
  pixels and the legs' top edge has no outline where the hem covers it), and none across the neck (the head's chin sits
  over the collar). The baked layers are made that way (`composePlane` in heroRig.ts) and are a good template: open one
  in the Draw tab, paint over it, keep the pins.
- the `layers.json` entry (`atlases["<layer>/<clip>"]` with file, w, h, cols, origin, planes, frames[].pins). `origin`
  only matters for comparisons with the full rig; any value is fine for a hand-made layer.

## Clips needed next (work / interact)

The rig has no poses for these yet, so they need a heroRig pose (or hand-painted torso layers) before they can be baked:

- torso: guard (shield up), block, heavy swing with hold, bow draw-and-hold, cast / point, throw;
- work torsos (legs idle or walk): chop (axe overhead), mine (pick), hammer (anvil), till / hoe, water (pour), carry
  (arms forward, an object pin between the hands), gather (bend down: needs a crouch-like legs clip too), fish;
- legs: sidestep / dodge, run (longer stride, more lean: the walk with STRIDE x 1.3), sit (on a bench: a `seat` pin
  like mounted), kneel, lie / sleep, death (fall: a full-body clip, layers matched);
- head: blink (2-3 frames on the face), turn (look back), hurt flinch is baked; talk (mouth) would need face art.
