# Paper-doll attachment rules v2

1. Research

The primary technical breakdown at https://stardewvalleywiki.com/Modding:Farmer_sprite documents a shared head/torso/boots base, matching arm frames, animation-dependent overlay offsets and arms drawn on top. Its melee animations use six frames with unequal durations. Our three attack poses are fewer than Stardew's; revised timing improves this preview but does not add missing body poses. No Stardew artwork or source code was copied. A separate interchangeable head is our extension, not a claim about Stardew's default head system.

2. Failures in the first review

| Failure | Correction |
|---|---|
| Every weapon forced behind the whole body | Body first, front weapon, original fist pixels restored above grip. Shield goes behind the weapon when their hands overlap in projection |
| Guessed hand guides could move up to 14px to any nearby skin | Explicit per-frame fist annotations; local correction limited to 2.5px and checked against source hand pixels |
| One neck position and percentage-based piece origin | Per-frame collar positions; bald head's actual opaque neck-cut midpoint; 27px height; 2px overlap behind the original collar |
| Rectangular head removal left hair islands and clipped nearby arm pixels | Bounded per-pose head polygons; preserve the body component anchored at the waist and restore foreground hands |
| Sword blade read as a needle | Newly generated broader sword, normalized to 44x12px, 4px visible blade thickness in its middle, grip pivot (8,6) |
| Two-handed spear missed its other fist | Axis derived from both annotated fists; grip origin moved back along shaft |
| Uniform attack frame timing | Wind-up 110ms, contact 65ms, recovery 180ms; walk 160ms per pose |
| Offline proof and browser each had different rendering logic | Shared pure RGBA compositor embedded into the review page; page generation rejects failed attachment metrics |

3. Enforced parameters

| Check | Limit | This build |
|---|---|---|
| Local hand correction | <=2.5px | Maximum 2.122px across 70 frames |
| Hand colour restored above grip | <=8 RGB levels difference allowing edge alpha | Maximum 2 |
| Replacement head overlaps retained collar | >=4 opaque pixels in seam window | Minimum 17 |
| Sword visible after body/finger/shield layers | >=65% of weapon pixels | Minimum 93.78% |
| Sword blade thickness | >=3px | 4px |
| Runtime replacement | None in this phase | None |

These checks catch the rejected attachment errors; they do not certify anatomy, animation quality, perspective or final art acceptance. The head stays bald until its geometry is approved; hair and armour remain later work.

4. Rebuild and check

1. If regenerating base cells: `node scripts/paper-doll-align-fresh.mjs`, then `node scripts/paper-doll-fresh-build.mjs`. Those are the historical source-normalization steps; they do not produce the accepted attachment layout by themselves.
2. Run `node scripts/paper-doll-correct-attachments.mjs` to apply v2 piece measurements, annotation data, draw order and head fitting.
3. Run `node scripts/paper-doll-attachments-test.mjs`, then `node scripts/paper-doll-review-page.mjs`. The review builder refuses failed attachment metrics.
4. `node scripts/paper-doll-review-page.mjs --out <review-directory>` creates a self-contained preview and copies assets. The normal private-client page is `/paper-doll-fresh.html`.
5. `node scripts/paper-doll-fresh-test.mjs`, `node scripts/paper-doll-p1-test.mjs`, `npx tsc --noEmit -p client`.

The old `fresh-animation-review.gif` and first-review contacts remain rejected historical evidence. Current checks are `attachment-v2-*.png` and the corrected interactive page. No live server, deployment, push, other worktree or save changes.
