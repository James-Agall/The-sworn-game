# Hero equipment artwork library

Created 2026-11-30 for The Sworn, using the accepted coarse sword/axe attachment proof. Open **review.html** directly in a browser. It is self-contained and does not contact the game server.

## Coverage

- Four matched complete outfits: linen, leather, mail with breastplate, fitted steel plate. Tier 2 has brown gloves; tier 3 has steel gauntlets. Heads remain part of the complete figures.
- Sword, axe, spear, pike, club, mace, bow, staff and unarmed. The accepted sword and axe cutouts are unchanged. One-handed choices also have round-shield variants; bow and pike use a free off-hand.
- All nine current game tools: hoe, watering can, seeds, scythe, woodcutting axe, pick, shears, milk pail and manure. `toolAxe` is the art-library name for the game's tool `axe`.
- On-foot idle, four-step walk, action and crimson hurt. Separate body sequences cover swings, one/two-handed thrusts, archery, overhead tool strikes, scythe sweeps, pouring/scattering and crouching animal care.
- Mounted idle, four-step travel, combat and hurt. Tools are **carried mounted; work is on foot**, as requested.
- Bay, chestnut, black, grey and palomino horse atlases, eight frames each. Rider artwork is shared between horse coats.

The library contains **384 complete body poses**, **200 equipment/outfit/mode sets**, **2,692 composed frames**, and 40 horse frames. Reused poses are counted as composed frames, not new original drawings.

## Files and alignment

`sprites/manifest.json` is the index. Each composed atlas has four columns of **320×256** transparent cells. Use the frame indices and timings in `sets[key].clips`; do not assume the action starts at the same index for every item. A wider cell leaves room for a fully extended pike.

`foot-*` atlases contain complete equipped humans. `mounted-*` atlases contain **riders only**. For a mounted frame, draw the chosen `horse-COAT.png` frame at **(32,0)**, then the corresponding rider cell at **(0,0)**. `horseFrame` is recorded per composed frame. Horse source cells are 256×240; their hooves sit at y211. Foot ground is y163. Common root is x152 in final cells.

`sprites/bodies/` and `sprites/items/` preserve complete human frames and separate newly authored equipment. `manifest.bodyFits` contains observed hand centres. `items/items.json` records handle pivots and bow nocks. No detached-head or limb rig is used. Shields cover their far-hand grips; the original near fingers are restored over the weapon handle. Two-handed shafts pass through both observed hand centres. Bow strings, arrows, water and seeds use small game-style effects.

Normalise a whole figure once, then use nearest-neighbour enlargement. Standing density is 89 logical pixels. Do not shrink a human to a different size merely because a raised hand expands its bounds. Matched armour is painted on complete bodies; the rejected leather overlay is not used.

## Review and validation

Cycle equipment, all four outfits and all five coats. Watch Walk and Attack/work at normal and slow speeds; inspect raised, impact and recovery grips. Pause and scrub, mirror, toggle equipment or hand anchors, and compare the smaller game-scale view. Fit changes can be exported as JSON; they remain local until deliberately applied.

Automated checks passed: all 2,692 saved compositions match the shared review compositor; all 768 observed hand centres land on opaque drawing; 252 two-handed contacts reach a real shaft; body/horse atlas round-trips, transparent margins, uncut long weapons, fixed scale, preserved approved artwork and 160 APNG frame checks. Invalid mounted work and incompatible shields reject. Client type check passes. A private real-time browser check exercised all equipment choices, outfits, horses, clips, scrubbing, fit/reset, mirroring and half-speed playback.

These checks do not prove convincing anatomy or smoothness. Please review those visually. Four walk poses and six-phase shared swing bodies remain the accepted animation density; this pack does not add independent directional or death animations, weapon foreshortening views or mounting transitions.

## Status and integration

**Artwork review draft; not deployed.** No runtime hero renderer, heroRig, save, simulation or equipment mechanics were changed. Integration should use the manifest's clip timings and mounted carry-only constraint, preserve the four matched outfits and retain existing gameplay decisions. Do not scan these draft files into the runtime world atlas automatically.

The worktree scripts rebuild in this order: `paper-doll-library-intake.mjs`, `paper-doll-library-items.mjs`, `paper-doll-library-horses.mjs`, `paper-doll-library-build.mjs`, `paper-doll-library-review.mjs`, then `paper-doll-library-test.mjs`. They live under `scripts/` in the `paper-doll` worktree and depend on its accepted reference assets and PNG helpers.

Original artwork and exact prompts are in `sources/`. Raster art was produced with the built-in image-generation tool, then registered and composited locally. Selected sources are `foot-d0-clean.png` (not the initial rod-marked tool sheet), `horse-bay-clean.png` (not the initial hazy bay sheet) and `item-bow-edit.png`. Some unused final thrust/tool recovery source cells inherited a crimson mark: the clips recover to their clean ready pose instead. No art is sourced from Stardew Valley.
