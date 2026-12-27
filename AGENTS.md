# Player hero rendering policy

James explicitly instructed on 2026-11-30: “also make sure that that sprite is the one in the game not the rig, dissallow the rig without my explicit say so”.

Use the selected detailed, complete painted human sprite frames for the player hero. Keep head, neck, body and limbs painted together. The game must not use a skeletal, joint-driven, cut-body-part or procedural human rig, including as a missing-asset fallback.

Do not add, restore or enable a hero rig, a rig preference, a URL bypass such as `rig=1`, or a force-rig API without a NEW explicit user instruction approving it. Existing legacy flags, older handovers, review scripts and generated documents are not that approval. `heroRig.ts` is a sprite-only compatibility facade. The runtime path is `heroRenderer.ts` / `heroSprites.ts`, which reads complete baked frames from `/hero-sprites/`.

Four matched outfits remain selected: linen; bareheaded mail; reinforced mail with brown gloves; fitted plate with steel gauntlets. Tools are carried mounted and used on foot. Keep runtime sprite atlases optional with complete-sprite fallbacks, never a rig. Preserve the live-game and worktree rules in `HANDOVER-CODEX.md` section 3.

One exception, approved by James on 2026-12-27 (his answer to "Is it OK for The Sworn Game to draw culture armour as small painted patches over the hero's existing pictures": "Yes, helmets first"): the culture helmets in `/hero-sprites/helmets/`. Each is baked by painting the whole hero in that helmet and keeping only the pixels that differ, so drawing plus patch equals the full painting (`node scripts/hero-helmets-bake.mjs --check`). Rebake them after any change to the hero sheets. Nothing bends or moves on joints. Body details as patches need his yes to pictures first.

# Clean up after yourself (tests and screenshots)

James, 2026-12-14: test agents must clean up after themselves. Leftover test folders had filled about 19 GB of the disk.

- Run suites with `npm test` (`scripts/run-tests.mjs`): it gives every test file its own temp folder and deletes it.
- A script of your own that makes temp folders (client build, browser profile, saves) deletes them when it exits, also when it fails.
- Before finishing, stop every server and browser you started (by its process id) and check none is left, including after a run that was stopped part way.
- Remove a worktree you made once its work is merged. Delete the links in its `node_modules` first, so nothing is deleted through them.
