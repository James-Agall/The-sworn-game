# Chosen hero: first animation batch

The selected base is **option 1, top left of the ten-option sheet**. This batch uses the simple cartoon pixel style chosen after the previous detailed library was rejected.

Level 1 is now a **plain mail shirt, with brown hair visible and no helmet**. Level 2 has reinforced mail, a closed helmet and brown gloves. Level 3 has fitted full plate, a closed helmet and steel gauntlets. These are four matched outfits.

Open `review.html` directly. Walk starts automatically; Idle, Sword attack and Hurt are available, plus pause, previous/next pose, a 0–15 scrubber, half/quarter speed and left-facing mirroring. The small views show approximately 25-pixel-tall people for comparison with game scale.

## Included animation

Each outfit has 16 complete drawings: 2 idle, 6 walking, 6 sword-attack phases and 2 hurt poses. **64 equipped poses total.** The head/body and held sword/shield are painted together, with no detached-head or limb rig. A broken-looking forearm in the first follow-through draft was redrawn as a complete pose before the armoured versions were made.

`chosen-motion-preview.png` is a lossless animated PNG: **walking above, sword attacks below**, outfits 0–3 left to right. Its 96 frames at 25ms make a 2.4-second loop that closes on complete walking and attack cycles.

This is the first **on-foot sword and round-shield** batch. Other weapons, tool work, mounted artwork and runtime integration are later work. Tools remain carry-only while mounted, with work on foot, as previously requested. This pack does not deploy or change the live game.

## Layout

`sprites/tier0.png` through `tier3.png` are 256×256 transparent atlases, **4 columns × 4 rows of 64×64 cells**. Individual frames are also included. Ground is y51; whole-body hip registration is x30. Standing drawing density is approximately 36 pixels; raised swords and crouches naturally change the visible bounds. Use nearest-neighbour display.

Read `sprites/animation.json` for frame names, clips, exact millisecond timing, source measurements and registration. Idle uses 0–1, walk 2–7, attack 8–13 then 0 recovery, hurt 0/14/15/0. No independent per-pose scaling is used; each source sheet has one common scale. Tier1 stays bareheaded in every pose. Crimson is present only in 14 and 15.

The exact selected idle source remains preserved and hash-bound. The animation figures are newly authored complete drawings, not a claim of pixel-identical AI copies of that idle. `reference-tier*.png` retains the original outfit references for comparison.

## Checks and review

Passed: 64 frame/atlas round-trips, true transparency and margins, common baseline and fixed per-sheet scale, crimson only in both hurt poses, exposed face throughout tier1, no bare peach hand pixels in closed-helmet higher tiers, unchanged selected source hash, and all 96 APNG frame checks (CRCs, sequences, dimensions, timing and decompression). A deliberately clipped fixture rejects. Client type check passes.

A private real-time browser check exercised all four clips, all sixteen pose selections, mirroring, half-speed playback and narrow-screen layout. This checks files and controls; it does not prove convincing anatomy or smooth motion. Please inspect the walk loop and sword wind-up, contact and follow-through visually.

Sources and exact image-generation prompts are in `sources/`. Raster artwork was produced with the built-in image-generation tool, then whole-figure registration and native PNG exports were done locally. The selected sources are explicitly `tier0-motion-fixed.png` and `tier1/2/3-motion.png`; the first unfixed source is historical evidence only.

Rebuild in the `paper-doll` worktree: `node scripts/paper-doll-chosen-motion.mjs`, `node scripts/paper-doll-chosen-motion-review.mjs`, then `node scripts/paper-doll-chosen-motion-test.mjs`. Scripts depend on that worktree's existing PNG and APNG helpers. No `heroRig.ts`, `npcHero.ts`, simulation, saves or live server files were changed.
