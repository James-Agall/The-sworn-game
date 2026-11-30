# Player hero rendering policy

James explicitly instructed on 2026-11-30: “also make sure that that sprite is the one in the game not the rig, dissallow the rig without my explicit say so”.

Use the selected detailed, complete painted human sprite frames for the player hero. Keep head, neck, body and limbs painted together. The game must not use a skeletal, joint-driven, cut-body-part or procedural human rig, including as a missing-asset fallback.

Do not add, restore or enable a hero rig, a rig preference, a URL bypass such as `rig=1`, or a force-rig API without a NEW explicit user instruction approving it. Existing legacy flags, older handovers, review scripts and generated documents are not that approval. `heroRig.ts` is a sprite-only compatibility facade. The runtime path is `heroRenderer.ts` / `heroSprites.ts`, which reads complete baked frames from `/hero-sprites/`.

Four matched outfits remain selected: linen; bareheaded mail; reinforced mail with brown gloves; fitted plate with steel gauntlets. Tools are carried mounted and used on foot. Keep runtime sprite atlases optional with complete-sprite fallbacks, never a rig. Preserve the live-game and worktree rules in `HANDOVER-CODEX.md` section 3.
