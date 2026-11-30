# Approved hero pixel style

1. James approved the complete idle master on 2026-11-30: “this looks good i prefer how pixilated this is”. Keep `art-sources/paper-doll/master/approved-pixel-finish.png` as the visual style reference, plus the transparent approved idle.
2. The approved master is 89 logical pixels from hair to soles inside a 256x240 transparent cell. Display enlargements use nearest-neighbour sampling and integer zoom. Do not add finer armour/weapon texture just because a generated source is large.
3. Normalize the whole drawing once. Head, neck, hand, sword and shield stay together. Do not return to the rejected detached-head overlays, broad skin snapping or circular finger patches.
4. Match the warm outline, compact shading clusters, modest head size, plain linen/leather/iron and connected neck/collar and gripping hand of the approved master. No new tint, gold ornamentation or portrait-style face.
5. Current animation draft has the approved idle unchanged, four walk poses, six sword-attack poses and a crimson-marked recoil. One common normalization scale is used for all eleven generated poses; translation centres the trousers and aligns ground y=163. Genuine crouch/step changes are retained rather than independently stretching poses.
6. The first motion review is complete (point 7). New equipment still needs visual review for fit, proportions and pixel consistency; motion acceptance does not approve equipment variants.

7. James approved the reviewed sword-and-shield motion on 2026-11-30: “sure this is fine”. The exact approved atlas hash is recorded in approval.json; the build only retains approved status while that hash matches. Further equipment must preserve this reference.

8. James rejected the first fitted leather armour draft. Do not expand it into more armour. The next review is the smaller sword-and-axe attachment experiment, `/paper-doll-weapons.html`, on one intact weapon-ready idle drawing.

9. James accepted the one-pose sword/axe fit. Its canonical weapons and idle are frozen by `weapon-swap/approval.json`. The walking/attack attachment proof at `/paper-doll-weapon-motion.html` uses these same pieces at scale 1, with explicit per-pose fists; new motion still needs review.


10. James accepted the sword/axe motion and authorized all weapons/tools, four matched outfits and mounted artwork. The complete-body library at `/paper-doll-library.html` is the current review; it does not resume the rejected leather patch or detached-head approach. T2 gloves and T3 steel gauntlets are integral to every body family. Keep newly generated plain equipment at the same logical pixel density. Mounted tool work is intentionally absent; carry while riding and work on foot.


11. Section 22's full library was rejected on 2026-11-30 as too polished/detailed. Current next gate is approval of FOUR still outfit samples, shown against the actual NPCs in `sheets/style-approval-v2-comparison.png`. Use simpler clusters/shading and bolder outlines. Proposed 64px drawing density is pending approval; do not treat it or the new complete outfits as accepted yet. Do not recreate animations before James confirms each outfit.


12. Current choice is option1 from the ten fresh coarse cartoon heroes. User explicitly authorized motion after changing level1 to bareheaded mail. See `CHOSEN-HERO-MOTION.md` and handover24. Use bold outlines, broad flat clusters and ~36px standing density. Do not resume the rejected detailed library or 64px NPC-like approval proposals. The first64 new-style sword/shield poses retain complete heads/bodies; other equipment and mounted variants are still to be authored.
