# The Sworn Game: paper-doll hero, handover for ChatGPT / Codex (2026-11-30)

Owner: James. Repo `git@github.com:James-Agall/The-sworn-game.git`. This work lives ONLY in the worktree
`/home/james/projects/the-sworn-game-paperdoll`, branch `paper-doll`.

Read in this order: this file; `~/docs/colony2d/PLAN-paper-doll-stardew.md` (the plan, the measured drift numbers);
`~/docs/colony2d/SPEC-paper-doll-chatgpt.md` (how the sprites are generated: references, prompts, file names);
`HANDOVER-CODEX.md` in the repo root (general repo layout, tests, hard rules). Older idea, superseded:
`~/docs/colony2d/SPEC-paper-doll-hero.md`.

---

## 1. Goal

The hero is drawn like a Stardew Valley paper doll:
- ONE base body holds every pose (the only per-frame art). It is made once, from the existing tier-0 hero frames with
  the weapons cleaned out.
- Everything else is a SINGLE image: bald heads, hair, helmets, chest overlays (3 leans), pauldrons, belts, cloaks,
  weapons, shields, tools.
- A template (`template.json`) says, for every frame of every pose family, where each piece goes (anchor point, angle,
  lean, layer order). Code places, scales and rotates the pieces. Generated pieces can therefore never come out
  offset, because their position in the generated image is thrown away.
- Colour variants (armour tier, clan colours, skin, hair colour, trouser / tunic tint) are recolours, not new images.

Why: ChatGPT cannot redraw the same pose twice in the same place. Measured on the 4 tiers of hero-npc (89 px body):
belt line spread up to 8.5 px, head centre spread up to 14.1 px, worst body overlap IoU 0.35 (plan section 0).

## 2. Decisions so far

| date | decision | by |
|---|---|---|
| 2026-11-28 | No bone rig for the hero; `heroRig.ts` stays as it is (fallback), no rig work | James |
| 2026-11-28 | Paper-doll WIP paused: "no solution decided yet" (WIP commit ebe8f48) | James |
| 2026-11-30 | Approach = Stardew-style: one base body + single-image pieces placed by a template | James |
| 2026-11-30 | Helmets are a SEPARATE layer, drawn without a head. All heads, hair and helmets fit ONE standard skull (R4) | James |
| 2026-11-30 | Plan only for now. ChatGPT / Codex do most of the work: ChatGPT generates the sprites, Codex builds the code | James |
| 2026-11-30 | Heads are drawn BALD; hair is its own piece and layer | this doc (fixes plan 4.2) |
| 2026-11-30 | Heads, hair, helmets and chest pieces are painted ON a flat cyan #00FFFF mannequin (R4 skull, R6 torso) that the intake keys out. This gives exact registration for free. The finished helmet piece still has no head in it | James 2026-11-30: confirmed (section 10) |

## 3. Current repo state

| thing | state |
|---|---|
| branch `paper-doll` | 1 commit on top of `81ea751` (which is in `play-build`): `ebe8f48` "WIP paper-doll step 1 (stopped by James)". `play-build` is 39 commits ahead; rebase or merge `play-build` in before P7 (runtime) |
| other worktrees | `the-sworn-game` (play-build), `-village` (festivals: another agent is working there NOW), `-combat`, `-cull`, `-lab` (sprite-lab), `-spawn`, plus agent worktrees. Do not touch any of them |
| Sprite Lab | lives on branch `sprite-lab` (`tools/sprite-lab/`, worktree `the-sworn-game-lab`), NOT merged into play-build or paper-doll. Not used: Pieces view goes in paper-doll.html (section 10) |
| runtime hero art | `client/public/sprites/hero-npc/armour-<0..3>-<foot|mounted>.png`, 10 cols x 7 rows of 256x240 cells. Loaded and drawn by `client/src/npcHero.ts` |

### What is in WIP commit ebe8f48

| file | what | keep? |
|---|---|---|
| `scripts/slice-paper-doll.mjs` | slices hero-npc foot sheets into backarm / legs / torso / head per tier; harvests the sword; finds the sword per frame (brute-force pivot x angle x flip x length); cleans it out and repaints (onion-peel fill + rim) | REUSE the measuring and sword code (`torsoCx`, `belt`, `headCx`, `harvestSword`, `findSword`, `cleanSword`) for P1-P3. The per-tier slicing into legs / torso / head is throw-away |
| `scripts/lib/place-tool.mjs` | draws a normalised tool image at pivot + angle (clockwise, y down), optional flip and scale, bilinear | REUSE as is (compositor for contact sheets and the intake preview) |
| `scripts/paper-doll-report.mjs` | alignment numbers + contact sheets | REUSE its contact-sheet code; it reads `client/public/paper-doll/` which does not exist (see 3.1) |
| `client/public/paper-doll.html` | preview page: mix tiers, play clips, overlays for cut lines / anchors | REUSE as the start of the anchor editor + Pieces view; fix its `BASE` path |
| `client/public/sprites/paper-doll/<0..3>/...` | 1,280 sliced PNGs + `0..3/tool/sword.png` | THROW AWAY (git rm in P1). Keep `0/tool/sword.png` as the P3 reference until P3 replaces it |
| `client/public/sprites/paper-doll/template.json` | step-1 template: per row / frame `waist`, `collar`, `legsCut`, `hip`, `neck`, `handFront`, `handAngle` (sword row only), per-tier measurements, `tools.sword` | THROW AWAY the format; the hip / collar numbers are a useful starting guess for P2 |
| `docs/paper-doll/alignment.json` + `mix-*.png`, `sword-cleanout-*.png` | the measured drift and contact sheets | KEEP (evidence for the plan) |

### 3.1 Problems found in the WIP (fix in P1)

1. The slicer's own header says output must NOT be under `client/public/sprites/` because `scripts/pack-atlas.mjs`
   packs every PNG there into the runtime atlas; but the commit put all 1,284 PNGs in `client/public/sprites/paper-doll/`.
   They would bloat the game atlas. Rule from now on: work files and refs go to `art-sources/paper-doll/` or
   `client/public/paper-doll/`; ONLY final runtime pieces (base body sheet, hand covers, accepted pieces,
   `template.json`) go under `client/public/sprites/paper-doll/`.
2. `paper-doll.html` loads `/paper-doll/template.json` and `paper-doll-report.mjs` reads `client/public/paper-doll/`,
   but the files are at `/sprites/paper-doll/`. Both are broken as committed.
3. The sword clean-out leaves visible smudges and stray rim pixels where the blade crossed the legs (see
   `docs/paper-doll/sword-cleanout-t0.png`, middle row). P1 must fix these (better fill, or ChatGPT edit-in-place per
   SPEC 6.0).
4. The weapon hand in the sword row is at x 102-117 at idle / walk (BEHIND the torso centre x 120), not in front as the
   plan's example (`handFront` x 138) shows. Name anchors by what they hold (`weaponHand`, `offHand`), not front / back.
5. Measured sizes differ from the plan's example `sizeClass` (see 4.3).

## 4. File map (to create or change)

| path | phase | what |
|---|---|---|
| `scripts/paper-doll-base.mjs` | P1 | builds the base body from tier-0: cleans weapons out of all 7 rows, writes base sheet + hand covers |
| `client/public/sprites/paper-doll/base-foot.png` | P1 | base body atlas, same layout as hero-npc (10 cols x 7 rows of 256x240) |
| `client/public/sprites/paper-doll/handcover-foot.png` | P1 | the weapon-hand fist per frame, same layout, transparent elsewhere |
| `client/public/sprites/paper-doll/base-masks-foot.png` | P1 / P6 | tint masks for trousers and tunic (one channel each), same layout |
| `scripts/paper-doll-anchors.mjs` | P2 | auto-measures anchors, writes `template.json` draft |
| `client/public/sprites/paper-doll/template.json` | P2 | the frozen template (section 5.1) |
| `client/public/paper-doll.html` | P2, P4 | anchor editor (drag anchors, save JSON) + Pieces view |
| `scripts/paper-doll-refs.mjs` | P2-P3 | writes reference images R0-R6 (SPEC section 3) to `art-sources/paper-doll/refs/` |
| `scripts/paper-doll-harvest.mjs` | P3 | harvests sword, axe, spear, bow, shield, kettle hat, great helm, jerkin from hero-npc as pieces |
| `scripts/paper-doll-intake.mjs` | P4 | normalise + validate ChatGPT PNGs (section 6) |
| `scripts/lib/paper-doll-compose.mjs` | P3 | one compositor used by scripts, the preview page (as an ES module) and the runtime port |
| `client/public/sprites/paper-doll/pieces/<kind>/<id>.png` + `<id>.json` | P3-P5 | accepted pieces |
| `client/public/sprites/paper-doll/pieces/index.json` | P4 | list of pieces (the runtime and the preview load this) |
| `art-sources/paper-doll/inbox/` | P5 | James drops ChatGPT PNGs here (SPEC section 8) |
| `docs/paper-doll/sheets/` | all | contact sheets for James |
| `client/src/paperDoll.ts` | P7 | runtime compositor (new) |
| `client/src/npcHero.ts` | P7 | calls `paperDoll.ts` first, falls back to today's sheets |
| `server/paper-doll-test.mjs` or `client/paper-doll-test.mjs` | P4, P7 | node test for intake rules and compositor maths (follow the `client/*-test.mjs` pattern) |
| `MANUAL-TESTS.md` | each phase James checks | a short checklist section "Paper-doll hero" |

## 5. The template (`client/public/sprites/paper-doll/template.json`)

### 5.1 Schema

Coordinates are cell px (256x240 cell, y down). Angles in degrees, clockwise positive (y down), 0 = the piece's
canonical direction (+x for weapons and tools, i.e. blade / head pointing right; 0 = upright for heads and chests).
Everything is authored facing RIGHT; left = mirror about x = 120, applied after composition (as `npcHero.ts` does now).

```json
{
  "version": 2,
  "cell": [256, 240], "ground": [120, 163], "groundMounted": [120, 211], "facing": "right",
  "clips": { "idle": [0, 1], "walk": [2, 3, 4, 5], "attack": [6, 7, 8], "hurt": [9] },
  "families": ["sword", "sword-shield", "spear", "spear-shield", "axe", "axe-shield", "bow"],
  "skull": {
    "ref": "art-sources/paper-doll/refs/R4-skull-mannequin.png",
    "size": [0, 0],
    "neckCut": [0, 0], "brow": [0, 0], "nape": [0, 0], "crown": [0, 0], "chin": [0, 0]
  },
  "torso": { "ref": "art-sources/paper-doll/refs/R6-torso-mannequin-upright.png", "collar": [0, 0], "belt": [0, 0] },
  "sizeClass": { "skull": 0, "chest": 0, "sword": 0, "axe": 0, "spear": 0, "bow": 0, "shield": 0, "pick": 0, "hammer": 0, "hoe": 0 },
  "layerOrder": ["cloak", "offItemBack", "body", "chest", "belt", "pauldron", "head", "hair", "helmet",
                 "hairBelowRim", "weaponBack", "weapon", "handCover", "offItemFront", "fx"],
  "frames": {
    "sword": [
      {
        "frame": 0,
        "neck":   { "x": 0, "y": 0, "rot": 0 },
        "chest":  { "x": 0, "y": 0, "rot": 0, "lean": "upright" },
        "hip":    { "x": 0, "y": 0 },
        "shoulder": { "x": 0, "y": 0, "rot": 0 },
        "weaponHand": { "x": 0, "y": 0, "rot": 0, "flip": false, "behind": false },
        "offHand":    { "x": 0, "y": 0, "rot": 0, "flip": false, "behind": true },
        "hide": []
      }
    ]
  },
  "mounted": {}
}
```

Field rules:

| field | meaning |
|---|---|
| `skull.*` | points on the R4 mannequin in R4 pixel space, measured once after SPEC step 7.0. Every head / hair / helmet piece is stored in this same space (the intake registers to R4), so placing one is: translate R4 `neckCut` to frame `neck`, scale by `sizeClass.skull / skull.size[1]`, rotate by `neck.rot` about `neckCut` |
| `torso.*` | same idea for chest / belt / pauldron pieces (R6 space), anchored at `collar` -> frame `chest` |
| `sizeClass.skull` | bald skull height crown to chin, in cell px, measured from head H0 placed on the base body (expected about 26: the plan's `head: 26` read as the bald skull; with hair the hero's head is 31 px) |
| `sizeClass.chest` | collar cut to belt line in cell px (measured about 22; the plan's 30 is too big) |
| `sizeClass.<weapon>` | full length in cell px INCLUDING the grip (the harvested sword is 35 px without grip, so a gripped sword is about 42; P3 measures each kind) |
| `neck` | centre of the neck cut on the body = where the head's `neckCut` goes. Hurt frame uses `rot` (small tilt) |
| `chest.lean` | `upright`, `forward` (about +15 deg) or `back` (about -10 deg): which of the 3 chest images; `rot` adds the remaining angle |
| `weaponHand` / `offHand` | grip centre, angle, `flip` (mirror the piece across its own axis, e.g. edge down on a backswing), `behind` (draw in `weaponBack` / `offItemBack` instead of in front of the body) |
| `hide` | layers to hide on this frame (rare; e.g. `["offItemFront"]` while the shield is fully behind the body) |
| piece JSON `flags` | `hidesHair` (all helmets), `hidesFace` (closed helmets: also hide `head`), `belowRim` (hair: the part below the ear line goes to `hairBelowRim` and stays visible under a helmet) |
| `mounted` | same `frames` structure for the mounted body; filled after foot works |

Layer notes: the hurt frame's crimson splash is painted on the tier sheets' chest. In the base body it must be moved to
the `fx` layer (cut out in P1), otherwise every chest overlay hides it.

### 5.2 Piece JSON (`pieces/<kind>/<id>.json`, written by the intake)

```json
{ "id": "sword-arming", "kind": "weapon", "type": "sword", "space": "grip",
  "size": [0, 0], "anchor": [0, 0], "length": 0, "flags": [], "variants": {},
  "source": "art-sources/paper-doll/inbox/weapon-sword-arming.png", "intake": { "date": "", "warnings": [] } }
```
`space` is `skull` (head / hair / helmet: image is in R4 space, cropped, with `offset` of the crop), `torso` (chest,
belt, pauldron), `grip` (weapons, tools, shield: anchor = grip centre, canonical angle 0), `collar` (cloak).
A chest piece lists its three images in `variants: { "upright": "...png", "forward": "...png", "back": "...png" }`.

### 5.3 Measured numbers (2026-11-30) to start from

| thing | value |
|---|---|
| tier-0 body bbox, sword idle | x 96-150, y 75-163 (55 x 89) |
| head layer (with hair), tier 0 idle | 34 w x 31 h, top y 75, collar about y 103-105 |
| collar - belt | 22 px (slicer constant `NECK`), belt y 124-137 depending on frame and row |
| torso centre x | 117.6-120.4 in all rows (the sheet slicer centred on it) |
| sword weapon hand, sword row (WIP) | idle (109,130.5) 36 deg; walk x 108-117; attack f6 (148.5,98) -119.5 deg, f7 (128.5,117.5) -11 deg; hurt (102,136) |
| harvested sword | 48x20 canvas, 35 px visible (guard 6 px + blade 29 px), pivot (8,10) inside the fist, no visible grip |
| rim colour | #100808-#201810 at the edge (#191414 nominal) |

## 6. Phases (one agent at a time; each ends with a commit and a contact sheet)

### P1: base body
Tasks:
1. `git rm -r` the throw-away WIP slices under `client/public/sprites/paper-doll/` (keep `0/tool/sword.png` copied to
   `art-sources/paper-doll/harvest/sword-wip.png`). Fix the `BASE` path in `paper-doll.html` and the input path in
   `paper-doll-report.mjs` (3.1).
2. `scripts/paper-doll-base.mjs`: for each of the 7 rows x 10 frames of `armour-0-foot.png`, find the weapon (and
   shield / bow) with the `findSword`-style search generalised per kind, record grip position + angle + flip BEFORE
   removing it (these are the P2 hand anchors), remove it, repaint. Where the repaint shows (smudge, broken rim, legs
   behind the blade), use a ChatGPT edit-in-place (SPEC 6.0; James generates it) and register it back
   (translation-only search, reject if > 2% of pixels outside the weapon mask changed).
3. Cut `handCover` per frame: the fist pixels of the weapon hand (fingers that should wrap the grip), from the
   original frame, so they can be drawn over the weapon.
4. Move the hurt splash (frame 9, crimson pixels) to an `fx` image per row.
5. Write `base-foot.png`, `handcover-foot.png`, `fx-foot.png` (layout as hero-npc).
6. Contact sheet `docs/paper-doll/sheets/P1-base.png`: 70 frames, original | base, at 4x; and the same at in-game size.

Done when: no weapon traces at 4x (no stray rim pixels, no blade-shaped smudges), every base frame's silhouette
outside the weapon mask equals the original (IoU >= 0.98), James says OK.

### P2: template
Tasks:
1. `scripts/paper-doll-anchors.mjs` writes a draft `template.json` (section 5.1): `neck` = centre of the top of the
   shoulders / collar line; `chest` = collar centre; `hip` = belt line centre (reuse `belt()`); `weaponHand` /
   `offHand` = grip centroid + angle from P1 step 2; `chest.lean` from torso axis angle (upright within +-7 deg,
   forward > 7, back < -7); `shoulder` = top of the near shoulder.
2. `paper-doll.html` anchor editor: overlay anchors on each frame; drag a point, rotate with the mouse wheel; "Save"
   downloads the JSON (no server writes). James drags what is wrong. Freeze = commit the file.
3. `scripts/paper-doll-refs.mjs`: writes R0, R1, R2, R3, R6 (+ R6a in P3). R4 / R4f are written after SPEC step 7.0.
   Smooth upscaling (Lanczos or bicubic), magenta #FF00FF canvas 1024x1024, sizes and crops as SPEC section 3.

Done when: on the overlay view, every anchor is visibly right on every frame (James clicks through 70 frames);
template validates (a node check: every family has 10 frames, every required anchor present, numbers finite).

### P3: pieces from the existing art (no ChatGPT)
Tasks:
1. `scripts/paper-doll-harvest.mjs`: harvest from hero-npc, one clean image per piece, in canonical position:
   sword, axe, spear, bow, shield (from the `-shield` rows), kettle hat (tier 1), great helm (tier 3), tier-1 jerkin
   torso (R6a). Helmets harvested from the art contain the face / hair under them: remove those pixels (keep only the
   helmet's own colours inside its rim outline); closed helms carry the face anyway.
2. Measure `sizeClass` per kind from them (length incl. a grip: for the harvested sword add the fist width as the grip).
3. Compositor `scripts/lib/paper-doll-compose.mjs`: base frame + pieces by template, in `layerOrder`, including
   `handCover` over the weapon.
4. Contact sheet: sword row with the harvested sword vs the original frames, side by side, at 4x and in-game size.

Done when: the recomposed sword row and axe row look the same as the originals at in-game size (James), and the grip
sits under the fist on every frame (no visible gap or double hand at 4x).

### P4: intake script + Pieces view
Tasks:
1. `scripts/paper-doll-intake.mjs <png...>` (or the whole inbox), steps per image:
   key out the background (colour distance; magenta, or green when the file ends `-green`), 1 px despill on the
   fringe; for mannequin kinds also key out cyan #00FFFF (tolerance for ChatGPT's slightly shaded cyan) and use the
   cyan + piece union to REGISTER the image to R4 / R6 (similarity transform: scale + translation, rotation <= 5 deg;
   the cyan must lie inside the mannequin and the mannequin inside cyan + piece); drop specks < 0.5% of the object
   area; crop; for grip kinds rotate to the canonical angle (principal axis) and find the grip (narrowest uniform
   section left of the guard / head; editable by one click in the Pieces view); scale to `sizeClass`; redraw the outer
   rim: after scaling, pixels on the silhouette boundary darkened to #191414 at 2 px (like the rim pass in
   `heroRig.ts`); write `pieces/<kind>/<id>.png` + `.json`; update `pieces/index.json`.
2. Reject rules and their reason strings (section 7).
3. Pieces view in `paper-doll.html`: load `pieces/index.json`, show each piece keyed / normalised / anchored, its
   intake warnings, and the piece on all frames of 2 families (play walk + attack), at 4x and at in-game size.
4. Node test: a deliberately bad image per reject rule (generated in the test) is rejected with the right reason; a
   harvested P3 piece passes.

Done when: the test passes; a bad image is rejected and a harvested one accepted.

### P5: ChatGPT batch 1
James generates SPEC section 7 (step 7.0 first, then 13 images) into `art-sources/paper-doll/inbox/`. The agent:
runs the refs script for R4 / R4f after 7.0 is approved, runs the intake, fixes intake bugs (not the images), writes
the contact sheets, and lists rejected images with the reason and the SPEC section 10 counter-instruction to use.

Done when: all 14 pass section 7 and look right in walk + attack at in-game size (James).

### P6: recolour
Tasks: tier and clan tints for chest overlays (hue / value remap of the leather / metal / cloth ranges, palette tables
in a JSON next to the piece), skin tone remap for heads (the 5 skin values of `HeroAppearance.skin`), hair colour remap
(6 values of `hairColor`), trouser / tunic tint on the base body through `base-masks-foot.png`.
Done when: 4 tiers x 2 clans from ONE chest set on one contact sheet; 5 skins x 6 hair colours on one sheet.

### P7: runtime
Tasks:
1. Rebase / merge `play-build` into `paper-doll` first (ask James which).
2. `client/src/paperDoll.ts`: load `template.json`, `pieces/index.json`, base / hand-cover / fx sheets (all optional:
   any missing file = return undefined, never block `Assets.load`; see HANDOVER-CODEX rule 9). Compose a frame into a
   256 x 192 (foot) / 256 x 240 (mounted) canvas with the same cache idea as `npcHeroFrame`: key = look + family +
   frame + build + facing; same build scale (0.93 / 1 / 1.07 about the ground point) and mirror about x 120; texture
   `scaleMode = 'nearest'`; `bodyHeight: 89`; cache cap like today (384).
3. Hook: in `npcHeroFrame` (`client/src/npcHero.ts`), try `paperDollFrame(v, pose, mounted)` first; if it returns
   undefined, keep today's sheet path. `heroFrame` in `heroRig.ts` stays unchanged (it already calls `npcHeroFrame`).
   Mapping from `HeroVisual`: `armour` -> chest piece + tint, `helmet` / `helmTier` -> helmet piece, `weapon` ->
   family (sword / club / mace -> sword; spear / pike / staff -> spear; axe; bow) + weapon piece, `shield` ->
   `-shield` family + shield piece, `appearance.face / hair / hairColor / skin` -> head / hair / tints. Unarmed uses
   the sword family with no weapon piece. Unlike today, helmet and armour tiers are independent.
4. Character creator (`client/src/characterCreator.ts`) shows the paper-doll result (it already uses `heroFrame`).
5. `npx tsc --noEmit -p client` clean.

Done when: in-game hero matches the preview page frame for frame; no fps drop (perf overlay before / after, same
scene); the creator shows face / hair / helmet changes.

### P8: more pieces in bulk
Same prompts (SPEC section 6), same intake. Work poses (chop / mine / hammer / till) are added to the base body first
(from existing frames or edit-in-place), then all pieces work in them through the template. Mounted after foot.

## 7. Numeric pass / fail gates (intake rejects; reason strings shown in the Pieces view)

| rule | reject when | reason string |
|---|---|---|
| one object | > 1 connected object after removing specks < 0.5% of the object's area | `two objects` |
| inside image | the object touches the image edge | `cropped by ChatGPT` |
| key colour | > 0.5% of object pixels near the key colour (or near cyan, for non-mannequin kinds) | `magenta in the piece` |
| proportions | aspect ratio > 12% off the reference piece of the same kind | `wrong proportions` |
| outline | < 80% of boundary pixels have luma < 50 (before the rim redraw) | `no outline` |
| clean cut | head neck cut / chest collar and belt cuts not straight within 2 px | `no clean cut` |
| skull | registered skull outline > 4% off R4 (mean boundary distance / skull height) | `off-skull` |
| torso | chest piece sticks out past the R6 torso by > 1/12 of its width | `too bulky` |
| level | weapon axis > 8 deg off canonical before correction | `not horizontal` (accepted, flagged) |
| seams | on any frame of a family, the piece pokes out past the base silhouette by > 3 px at the collar / waist seams | `seam gap` |
| base edit (6.0) | > 2% of pixels outside the removed object's mask changed after registration | `edit changed the body` |

Phase gates:

| phase | gate |
|---|---|
| P1 | base silhouette IoU vs original outside the weapon mask >= 0.98 on all 70 frames; zero weapon-coloured pixels left (blade grey, guard leather) within 3 px of the old weapon mask |
| P2 | every family has 10 frames; all anchors inside the body bbox + 40 px; James OK on the overlay |
| P3 | recomposed sword row vs original: body IoU >= 0.95 per frame; weapon angle within 3 deg and grip within 2 px of the original |
| P4 | each reject rule has a failing test image and gives its reason; harvested pieces pass |
| P5 | 14 / 14 accepted (after regenerations); James OK at in-game size |
| P7 | composed frame identical to the preview page (pixel diff 0 for the same inputs); frame time not worse than today by > 0.5 ms on the perf overlay |

## 8. How to verify (every phase)

- Contact sheets go in `docs/paper-doll/sheets/`: each frame drawn at 4x (nearest) AND at in-game size (the 89 px body
  smooth-scaled to about 25 px, then x3 nearest so it can be seen), with the ORIGINAL hero-npc frame next to it.
  Background the game's grass green (#6f8d4e, as the WIP report uses).
- Nothing is shown to James before that sheet exists.
- Look at the sheets yourself first (open the PNG). Check: seams at collar and waist, grip under the fist, nothing
  floating, rim unbroken, no magenta / cyan fringe.
- James does the visual and in-browser checks himself: add a SHORT checklist (5-10 lines, exact page / steps / what to
  look for) to `MANUAL-TESTS.md` under "Paper-doll hero" and tell him. Do not build browser-automation suites for
  this. A headless screenshot for your own check is fine.

## 9. House rules (from James; keep them)

1. No live deploy. Never run `scripts/live.sh`. Never touch port :8080, `~/colony2d-live`, `server/saves/` or the
   user's live game. Never push unless James says "push".
2. If you ever boot a server (you should not need to for P1-P6): set `COLONY_SAVE_DIR` to a fresh temp dir and
   `COLONY_TEST_HOOKS=1`, use a private port (not 8080, 5173, 5175, 32400). An agent once overwrote James's autosave.
3. Never kill processes by name (`pkill -f`, `killall`): kill by PID only. Other dev servers share this machine.
4. Work only in `/home/james/projects/the-sworn-game-paperdoll`. Do not touch other worktrees (`-village` is in use by
   another agent right now). Do not use the shared `git stash`.
5. One agent at a time on this branch.
6. Commits: explicit `git add <paths>` (never `git add -A` / `commit -a`); one phase (or one clear step) per commit;
   plain message "Paper-doll P<n>: <what>"; your own attribution trailer (Claude agents use
   `Co-Authored-By: Claude ... <noreply@anthropic.com>`; Codex uses its own).
7. No TODO / FIXME stubs, no `test.skip` / `.only`, no unimplemented branches. If something cannot be done, stop and
   write it under "Open questions" in this file instead.
8. New art is optional at runtime: a missing file falls back, it never aborts `Assets.load`.
9. Old-save compatibility is not needed (James starts new games).
10. Targeted tests only: `npx tsc --noEmit -p client`, the paper-doll node test, `npm run smoke` only after P7. Never the
    full `npm test`.
11. Do not change `heroRig.ts` beyond what P7 needs (nothing, ideally).
12. Keep docs plain: tables and numbered steps.

## 10. Decisions on the open questions (James 2026-11-30: "go with yours")

1. Mannequin method: YES. Heads, hair, helmets and chest pieces are painted on the flat cyan mannequin (skull / torso);
   the intake keys it out and uses it to register. Stored helmets still contain no head.
2. Standard skull: the current hero's own head with the hair removed (SPEC step 7.0).
3. Pieces view: in `paper-doll.html` on this branch. Do not depend on the unmerged `sprite-lab` branch.
4. Harvested helmets: 2 distinct (tier 1 helmet + the great helm) are enough; ChatGPT makes the rest.
5. Female base body: after the male base body works in game (after P7), as a second base body.
6. Cloaks: left out until after P7.
7. Before P7: merge `play-build` into `paper-doll` (no rebase; keeps the WIP history). Do it at the start of P7.

## 11. Start here (checklist)

1. `cd /home/james/projects/the-sworn-game-paperdoll && git status --short --branch` -> must show `## paper-doll`.
   If not, stop.
2. Read this file, the plan, the SPEC, and `HANDOVER-CODEX.md` section 3 (hard rules).
3. Open `docs/paper-doll/sword-cleanout-t0.png` and `mix-sword-idle-4x.png` to see the art and the WIP problem.
4. Read `scripts/slice-paper-doll.mjs` (measuring + sword functions) and `scripts/lib/place-tool.mjs`.
5. Check the "Open questions" above: if the phase you start depends on one that is unanswered, ask James first.
6. Do the next unfinished phase only (P1 first). Commit. Make its contact sheet. Add the MANUAL-TESTS checklist.
7. Report to James: what changed (paths), the contact sheet path, gate numbers, and what he should look at.


## 12. P1 progress and open questions — Codex, 2026-11-30

| Step | Result |
|---|---|
| Branch / starting state | `paper-doll`, clean at start |
| Atlas pollution | All 1,285 legacy files moved, byte-identically, to `client/public/paper-doll/legacy/`; archived sword at `art-sources/paper-doll/harvest/sword-wip.png` |
| Legacy preview / report | Both now read the same `/paper-doll/legacy/` location. These remain explicitly legacy proofs, not the new base-body preview |
| Measurement reuse | `scripts/lib/paper-doll-measure.mjs` contains the existing measurements, sword search and cleanup; the legacy slicer imports these helpers |
| Reproducible audit | `node scripts/paper-doll-cleanout-audit.mjs`; ten tier-0 sword frames, original / candidate / measured mask under `art-sources/paper-doll/p1-audit/` |
| Contact sheets | `docs/paper-doll/sheets/P1-sword-audit-4x.png` and `P1-sword-audit-ingame.png`; original on left, unapproved cleanup on right, frames 0–9 top to bottom |
| Measured gate | Minimum silhouette IoU outside the measured sword mask **1.000**, 10/10 above 0.98. Unchanged blade-colour candidates near the old sword remain in **8/10** frames (33 pixels total). These are diagnostic candidates, not an independent manual mask certification |
| Visual gate | **FAIL**: trousers have holes / streaks in frames 0–2 and 8–9; wrist / rim fragments remain on other frames. Even a good outside-mask score does not reconstruct the body hidden by the sword |
| Acceptance | **P1 unfinished.** Sixty other frames, hand covers and separate crimson FX are not produced; no final base atlas or P2 template is published |

Open question blocking the next P1 step: the existing clean-out cannot recover the occluded trousers and closed fist to the required visual standard. Follow SPEC 6.0 with the original cells in `art-sources/paper-doll/p1-audit/sword-<frame>-original.png`, not the damaged candidates; repaint only the removed sword area. Start with frames 0, 1, 2, 8 and 9. The candidate and mask files plus the contact sheets show the affected area. James's generated edits must be registered and checked for the <=2% outside-mask change limit before acceptance. This stops at the rule-7 blocker; it does not waive the art gate or mark P1 complete.

Checks: `node scripts/paper-doll-p1-test.mjs` verifies the archive against the WIP Git blobs, atlas exclusion, preview/report paths and rejected-audit state. `npx tsc --noEmit -p client` is the only package check required for this preparation step. No server, browser-automation suite, live deployment, push or edits to other worktrees.


## 13. User direction change — fresh bases (2026-11-30)

James: "alot of them are fucked, dont try cutting out the items, create new ones".

1. Supersedes the P1 weapon-removal / inpainting approach and the request for James to repair the old frames. Do not keep trying to clean equipment out of the old bodies.
2. Built-in image generation created `art-sources/paper-doll/generated/base-foot-unarmed-v1.png` from scratch, using original hero frames only as style references. The exact prompt is beside it as `.prompt.txt`.
3. Draft sheet: five columns by two rows, row-major: idle 0–1, walk 2–5, melee wind-up / strike / recovery 6–8, recoil 9. Empty fists and fully painted bodies from the start; transparent alpha. This is a new base-body direction sample, not an approved final 70-frame atlas.
4. Visually checked: ten separate figures, no weapons, no erased trouser holes, consistent outfit and facing. Exact scale / baseline registration, full animation playback and final game-size approval remain pending. Do not claim pixel-perfect alignment from generation alone.
5. No runtime replacement, deployment, push, P2 template freeze or other worktree changes. The old cleanup audit remains evidence of why the method was abandoned.


## 14. Fresh-art queue review delivery — Codex, 2026-11-30

| Queue item | Result |
|---|---|
| Slice and register fresh bases | 70 transparent 256x240 cells, seven families; each family also has a 2560x240 atlas. Hair crown measured from the largest brown component, so raised fists do not determine body scale. All feet y=163; crown y=75 within 1px. No old equipment was cut out |
| Animation review | `client/public/paper-doll-fresh.html`: idle, four-frame walk, three-frame attack, recoil; equipment toggle, left mirror, editable anchors, draft JSON download. Self-contained HTML and ZIP exported to the Windows workspace `outputs/paper-doll/` |
| Remaining pose families | Fresh sword+shield, spear, spear+shield, axe, axe+shield and bow sources added beside the original fresh sword-family base; prompts beside every source |
| Editable placement | `client/public/paper-doll/fresh/template.json`, version 2, draft true. Hand coordinates start from pose guides and snap to nearby skin. They are not a certified anatomical fit. Neck/chest/shoulder and weapon angles require visual approval |
| Separate new pieces | Fresh sword, axe, spear, bow, round shield and H0 bald head. Draft PNG+JSON under `client/public/paper-doll/fresh/pieces/`; original sources and exact prompts under `art-sources/paper-doll/generated/`. Built-in image generator used; no harvesting from old equipped bodies |
| Head fitting | `docs/paper-doll/sheets/fresh-head-review.png`: original versus fresh bald head on the idle body, detail and game size. Only this fitting sample removes the original head region. The 70 base frames still contain their original head/hair |
| Review sheets | `fresh-base-compare-4x.png` and `fresh-base-compare-ingame.png`: pairs original / fresh, frames 0–9 left to right; rows match template family order. `fresh-animation-review.gif`: columns idle / walk / attack / recoil, same row order. `fresh-pieces.png` shows all six pieces |
| Verification | `node scripts/paper-doll-fresh-test.mjs` passes 70-frame alpha/margin, atlas round-trip, ground/crown, hand-cover and anchor checks; six piece files, draft guard and page syntax. Legacy P1 archive check passes (1,285 byte-identical files). `npx tsc --noEmit -p client` passes. One headless screenshot confirms the self-contained review loads; James still performs motion/grip review |
| Runtime status | No changes to hero rendering, heroRig.ts, live game, other worktrees or saves; nothing under runtime `sprites/paper-doll/`, no merge, deployment or push |

### Open questions / next review gate

1. James approves the new base motion and H0 head at detail and game size. SPEC 7.0 says: “James approves it at 4x and at game size on the body.” Do not freeze the skull, publish a final P2 template or generate fitted hair/helmets against an unapproved skull.
2. After approval: make the R4 / R6 registered mannequins; generate fitted hair, armour and helmets; separate the head/hair from all base frames with clean collar seams; finalise per-frame grips/hand covers and independent crimson FX. The current hand covers are skin-mask drafts, not production-approved fists.
3. Walk leg exchange, foot sliding and all weapon/arm contacts remain a human art gate. Draft scores prove registration and file integrity, not believable animation. The original outside-weapon-mask IoU gate is obsolete for freshly drawn bodies and is not claimed here.
4. No production P4 intake/reject-rule suite or P7 compositor is claimed by this review builder. Mounted bodies remain later work, after foot acceptance.

Rebuild: `node scripts/paper-doll-align-fresh.mjs`, then `node scripts/paper-doll-fresh-build.mjs`. Rebuilding replaces draft registration; preserve any manually edited JSON first. Review files deliberately remain outside the runtime atlas.


## 15. Rejected attachment preview corrected — Codex, 2026-11-30

James rejected the first assembly: detached head, thin sword, incorrect grip and weapon hidden behind the body. See `docs/paper-doll/ATTACHMENT-RULES.md` for the Stardew research, exact parameters, limitations and reproducible rebuild.

1. `scripts/lib/paper-doll-attachment-parameters.mjs` has explicit fist/collar observations for all 70 poses. The old 14px skin search is superseded by a <=2.5px local correction.
2. `scripts/lib/paper-doll-review-compose.mjs` is the reference compositor for both scripts and browser: front weapon, original fingers above grip, pose-specific shield order, head behind collar with actual neck-cut registration. No rig or live rendering changes.
3. Newly generated `art-sources/paper-doll/generated/sword-arming-v2.png` plus exact prompt replace the thin review sword. Base body pixels are unchanged. New head normalization is 27px and remains unapproved; fitted hair/armour are not generated yet.
4. `node scripts/paper-doll-attachments-test.mjs`: 70 hand contacts and 70 head joins pass; minimum collar overlap 17px, minimum sword visibility 93.78%, maximum fist RGB error 2; two deliberately broken fixtures reject. The archive check, fresh-frame check and client type check pass.
5. A private headless screenshot confirmed rendering. One private control check confirmed head/weapon toggles, family/pose changes and mirroring update the canvas; not a browser suite or a replacement for James's visual review.
6. Current entry `/paper-doll-fresh.html` is rebuilt by `node scripts/paper-doll-review-page.mjs`. Exports are in Windows workspace `outputs/paper-doll/attachment-v2/`; the first review's GIF is rejected historical evidence. Current contact sheets are `attachment-v2-*.png`.
7. Head/hand placement is corrected; motion still uses the original four walk and three attack body poses. Do not claim six-frame Stardew animation quality, a frozen template, production P4 validation or P7 integration. No deployment, push, saves or other worktree edits.


## 16. Start again from a complete master pose — Codex, 2026-11-30

James also rejected v2. Pixel overlap and matching skin colours did not establish believable anatomy or grip. The approved new plan starts with ONE complete equipped idle drawing; James approves that pose before additional frames, separation or variants.

1. New complete source: `art-sources/paper-doll/master/idle-sword-shield-v1.png`, exact built-in image-generator prompt beside it. References were the actual `hunterWalk0.png` and `militia.png` NPC sprites, not the rejected detached head or hand-composited previews.
2. Head, neck, collar, near forearm, closed fist, sword handle and guard are painted together. No automatic skin search, detached-head placement, weapon extraction or circular finger patch was used for this master.
3. `node scripts/paper-doll-master-review.mjs` registers the WHOLE source uniformly to 89px height in a transparent 256x240 cell, ground y=163. Draft cell and metadata are under `client/public/paper-doll/master/`; they are outside the runtime atlas.
4. Review images: `docs/paper-doll/sheets/master-idle-review.png` (whole sprite 4x, source neck/grip details, game-size view); `master-idle-details.png`; `master-idle-ingame.png` (new master / hunter / militia at comparable 25px body height, enlarged 3x). Codex visually inspected them.
5. Source is 1408x1117 RGBA, 1,296,222 fully transparent pixels, visible bbox 509x832 with margins. Registered bbox is 54x89, bottom y=163. This checks export/scale only, not final art acceptance.
6. Limitations: the shield face occludes its far hand and forearm; no visibility of that grip is claimed. The sword crosses the foreground thigh in projection. This is a complete reference, not separated production layers or an animation set.
7. Windows review outputs: `outputs/paper-doll/master-idle/` (master.png, prompt.txt, normalized cell, metadata and review sheets). Prior assembly demos remain rejected experiments, not the approved foundation.
8. Next: James reviews the complete idle pose, especially the head/collar silhouette and knuckles/thumb/handle/guard relationship. Only after approval build four walk and six weapon-specific attack poses plus recoil, then author fitted layers against the locked template. Do not freeze the old H0 skull or generate armour/mounted batches now.

No live deployment, renderer changes, other worktrees, saves, merge or push.


## 17. Approved pixel finish and first motion draft — Codex, 2026-11-30

James approved the complete idle and its coarse display: “this looks good i prefer how pixilated this is”. This approves the idle/style, not the rejected detached-head H0 or all future animation frames.

1. Saved `art-sources/paper-doll/master/approved-pixel-finish.png` and `approval.json`; updated the master status and `docs/paper-doll/PIXEL-STYLE.md`. Native standing density is 89 logical pixels; after the first normalization, enlarged display uses nearest-neighbour pixels. Keep the simpler texture and modest head of this master.
2. Built-in image generation made ONE 4x3 sheet of complete equipped poses: `sword-shield-12-v1.png`, exact prompt beside it. The canonical animation keeps the approved idle unchanged as pose 0; generated duplicate idle 0 is unused. Poses 1–4 walk, 5–10 sword attack, 11 crimson-marked recoil.
3. `node scripts/paper-doll-master-animation.mjs` slices the sheet, applies one uniform scale based on median walking-body height (288 source pixels -> 89 logical pixels), translates by trouser-region centre and ground y163, and writes `client/public/paper-doll/master/animation/`. It does not individually stretch poses or separate any body/equipment pieces.
4. Transparent atlas is 3072x240, twelve 256x240 cells; individual cells plus animation.json include indices/timing/measurements. Head, neck, gripping hand, blade and shield are still painted together. Physical crouch/step changes remain; source anatomy consistency is a human art gate.
5. Private page `/paper-doll-master-animation.html` and the self-contained Windows export `outputs/paper-doll/approved-master-animation/review.html` show animation versus the unchanged approved idle, both enlarged with nearest-neighbour pixels, plus game scale.
6. Contact sheet: `docs/paper-doll/sheets/approved-master-animation-contact.png`. Animated PNG: `approved-master-motion.png`, columns Walk / Attack / Hurt. Its 48 full replacement frames preserve colour and alpha; no GIF colour quantisation.
7. Verification: approved idle cell is byte-identical; all twelve cells have genuine transparency and uncut margins; common scale and ground checked; all APNG chunk CRCs, sequence numbers, frame dimensions, timing and decompressed scanline lengths checked. Client type check passes. Codex inspected the contact sheet and a headless screenshot of the review page; James still reviews movement.
8. Next gate: review gait, sliding, consistent body/head sizes and the six-phase sword motion before equipment separation or more weapons/armour/mounted batches. This is a motion draft, not a final production animation set or an approved template.

No live deployment, runtime hero changes, saves, other worktree edits, merge or push. Old attachment demos remain rejected experiments.


## 18. Motion accepted — 2026-11-30

James: “sure this is fine”. The complete idle, pixel finish and twelve-pose sword-and-shield motion set are now approved. Acceptance is bound to the atlas SHA-256 in `art-sources/paper-doll/master/approval.json`; changing artwork makes the generator mark the result draft again. This update left every approved sprite PNG byte-identical.

Next is fitted equipment/layer authoring against these locked poses. This does not approve the rejected detached head, other weapons, armour, mounted variants or runtime deployment. Keep the approved head/neck/grip anatomy as the reference; do not revert to the old cut-out cleanup approach. No deployment or runtime changes in this acceptance update.


## 19. First fitted leather chest layer — Codex, 2026-11-30

James: “do that”, following the accepted motion and next equipment-fitting step.

1. Built-in image generation created ONE new plain sleeveless leather jerkin, painted on the exact cyan torso guide. Original PNG, exact prompt and guide are in `art-sources/paper-doll/fitted/`. No equipment was harvested from the rejected sprites.
2. `node scripts/paper-doll-fitted.mjs` normalizes that piece to 21x19 logical pixels and fits it to twelve explicit chest planes. Foreground sleeve/arm, collar, neck, shield and crossing sword have pose-specific occlusion polygons. Red hurt marks and neutral iron pixels remain protected. Base alpha stays byte-identical; the base drawing is never erased or reconstructed.
3. Outputs under `client/public/paper-doll/fitted/`: individual transparent layers/composites, layer/composite atlases (3072x240), canonical piece and `template.json` with planes, masks, base hash and measurements. These remain draft review assets OUTSIDE the runtime sprite atlas.
4. `node scripts/paper-doll-fitted-review.mjs` builds `/paper-doll-fitted.html`, a standalone before/after/layer preview with four clips, armour on/off, mirroring, pose scrubber and game scale. Windows export is `outputs/paper-doll/fitted-jerkin/review.html`. Contact sheets include idle, all twelve poses, 4x collar/raised-arm/contact comparison and game scale. `fitted-jerkin-motion.png` has Walk / Attack / Hurt columns; approved drawing above, fitted jerkin below.
5. Verification: `node scripts/paper-doll-fitted-test.mjs` passes twelve composites/atlas cells, unchanged anatomy outside the chest band, exact alpha/crimson preservation, four invalid-input rejects and 48 APNG frames (CRCs, sequences, dimensions, timing, decompression). The fit builder reports zero changed protected pixels and 1,665 changed chest pixels total. Client type check passes. Codex visually inspected the contact sheets and private browser screenshot; James reviews the moving art.
6. Exact approved master/animation PNGs are unchanged and still match the acceptance hash. Head, sword and shield remain painted into the approved complete base. This is ONLY the first chest overlay, not a separated weapon/head system, full armour tiers, mounted art or P7 integration. Review this fit before generating more equipment. No live deployment, runtime renderer changes, saves, other worktree changes, merge or push.

Rebuild order: fitted builder, fitted review builder, fitted test. The completed sheet should read as a continuous leather vest behind the collar and sleeve; it must not look like isolated colour patches. Human review remains necessary even when the numeric guards pass.


## 20. Weapon-only attachment experiment — Codex, 2026-11-30

James rejected section 19's leather fitting (“it still looks pretty shocking”) and asked to understand the limitations before planning, with a best attempt at adjustable sword and axe ONLY. The leather layer is not accepted and must not seed more armour work.

1. Scope narrowed to ONE fixed idle pose. Built-in image generation edited the complete master to remove its sword and paint the hidden trousers and closed fist. This is a new weapon-ready drawing: not a claim of byte-identical preservation from AI editing. Its head/body/shield stay together, and remain identical between weapon selections. No old sliced human, separate head or skin snapping was used.
2. Built-in image generation made a separate plain arming sword and one-handed bearded axe. Exact sources/prompts are in `art-sources/paper-doll/weapon-swap/`. The source sword's grip was too short for the drawn fist: normalization lengthens ONLY its leather section from 6 to 12 logical pixels, preserving pommel, guard and blade scale. Final sword canvas is 58x11; axe is 38x13. Piece pivots are measured inside the handles, not at a blade or hand-colour centroid.
3. `node scripts/paper-doll-weapon-swap.mjs` builds a complete 256x240 body (89px standing), separate weapons, an explicitly traced wrist/fist foreground, both composites and `template.json` under `client/public/paper-doll/weapon-swap/`. Solid source interiors arrived at alpha 252–254; normalization makes alpha >=250 opaque, retaining lower-alpha edges and true transparent padding. Weapon source reduction uses area filtering, then nearest-pixel placement. Body is never erased or reconstructed during swaps.
4. `scripts/lib/paper-doll-weapon-swap.mjs` is the same compositor in saved PNGs and browser review: complete body, transformed item, original wrist/fingers foreground. Grip default is (104.5,130), angle 15 degrees. Only the item moves; no claim of animated arms. Each weapon has independent settings.
5. `node scripts/paper-doll-weapon-review.mjs` builds `/paper-doll-weapons.html`, or standalone Windows export `outputs/paper-doll/weapon-swap/review.html`. Side-by-side sword/axe views include selected grip close-up, game scale, angle/size/grip adjustments, mirror, fingers-on/off, reset and fit JSON download. Contact sheet `weapon-swap-idle.png`: empty fist / sword / axe. `weapon-swap-grip.png`: sword / axe close-ups.
6. `node scripts/paper-doll-weapon-swap-test.mjs` verifies actual handle pivot pixels, reproducible saved composites, original opaque fist/head pixels, visible items and rejected invalid transforms. Client type check passes. A private browser check passed independent settings for both items, reset, mirror and finger occlusion. Codex inspected the complete and grip sheets. These checks establish control/file behaviour, not visual acceptance; James judges the fit.
7. Limitations established: AI edits can change unrelated details; locking a complete body stops further drift during swaps. A fixed hand mask does not change finger shape or wrist angle. One rotating image cannot supply convincing perspective, foreshortening or all sword/axe attack views. Those require pose-specific hand/arm placement and possibly more weapon views. No walking, attack, hurt, mounted or all-armour attachment coverage is claimed. Do not expand before James reviews this smaller proof.

Rebuild: weapon-swap builder, weapon-review builder, weapon-swap test. Output ZIP includes review, transparent pieces/body/foreground, metadata, sources and exact prompts. No runtime hero/heroRig changes, live deployment, other worktree/saves changes, merge or push.


## 21. Approved idle fit extended to motion — Codex, 2026-11-30

James accepted the sword/axe idle attachment (“ok this looks good, i like how it fits”), then said “go for it” for walking and attack testing. This approves the idle fit, not the new motion or rejected leather armour. `art-sources/paper-doll/weapon-swap/approval.json` binds the exact accepted body, fist foreground, pieces, composites and settings by SHA-256.

1. Built-in image generation edited the existing complete twelve-pose source to remove swords and paint the hidden surfaces/closed fists. Source and exact prompt: `art-sources/paper-doll/weapon-motion/`. Shields, head/neck and complete body anatomy remain painted together. The generated duplicate idle is ignored; frame 0 copies the exact approved weapon-ready body and weapon composites.
2. `node scripts/paper-doll-weapon-motion-base.mjs` registers the eleven new bodies using one common scale (89/291.5 = 0.3053173), translation from the trouser-region centre, ground y=163. No per-pose stretching. New body drawings remain a visual-review draft; AI editing is not claimed to preserve the former equipped motion pixel-for-pixel.
3. `scripts/lib/paper-doll-weapon-motion-parameters.mjs` contains twelve explicit grip/angle entries and traced fist contours. `node scripts/paper-doll-weapon-motion.mjs` composes the SAME accepted sword/axe pieces at scale 1 on each complete body, then restores the original wrist/finger foreground. Both items share exactly the same body frame. No head replacement, broad skin search, circular finger patch, body reconstruction or armour overlay.
4. Transparent cells/atlases under `client/public/paper-doll/weapon-motion/`: body, fist foreground, sword and axe, twelve 256x240 poses each; four 3072x240 atlases; registration and editable template JSON. Four walk poses, six shared attack body poses, idle and crimson recoil. Attack bodies test attachments for both weapons; no separate axe choreography, mounted state or full equipment system is claimed.
5. `node scripts/paper-doll-weapon-motion-review.mjs` builds `/paper-doll-weapon-motion.html`; standalone Windows export `outputs/paper-doll/weapon-motion/review.html`. It autoplays walking; Attack/Hurt/Idle, pause, previous/next, scrub, half/quarter speed, mirror, weapon/fist/anchor toggles, selected weapon per-pose fit controls, reset and full fit JSON download are available. Changes stay local to the review.
6. Contact sheets: `weapon-motion-sword.png`, `weapon-motion-axe.png`, `weapon-motion-grips.png`, `weapon-motion-bodies.png`, `weapon-motion-ingame.png`. Codex inspected these and a browser screenshot of cross-body pose 7. `weapon-motion-preview.png` is a lossless 64-frame APNG: sword left / axe right, walk above / attack below. Its 3.2s period loops five walk cycles and four attack cycles; no GIF palette reduction.
7. Verification: `node scripts/paper-doll-weapon-motion-test.mjs` passes 24 item/pose compositions, all atlas cell round-trips, body ground, hand-centre coverage, 57–79 opaque fist pixels retained per pose, constant weapon scale and exact approved idle bytes. All 64 APNG frame CRCs, sequence numbers, dimensions, timing and decompressed lengths pass. Existing idle-fit test and `npx tsc --noEmit -p client` pass.
8. A private real-time Chrome check passed all four clip selections, twelve pose scrubs, independent weapon edits/reset, identical bodies with weapons hidden, mirroring, fist foreground and half-speed playback. Chrome's accelerated screenshot clock gave a false playback stall; the final check used the real clock with software rendering. This is a private check, not a committed browser automation suite or a substitute for James's movement review.

Review gate: play Walk and Attack, inspect slipping at the grip and natural wrist angles through poses 5–9, compare body/head size across the loop, then approve or request specific corrections. Existing idle artwork and approved complete-master PNGs are untouched. No runtime hero/heroRig changes, live deploy, saves, other worktree edits, merge or push. Next steps wait for visual motion approval; do not resume rejected armour fitting automatically.

Rebuild: weapon-motion-base, weapon-motion, weapon-motion-review, weapon-motion-test (all scripts under `scripts/`). The current exported ZIP includes source/prompt, canonical weapons, all transparent cells/atlases, fit/registration metadata, static sheets, animated preview and the standalone player.


## 22. Full equipment art library — Codex, 2026-11-30

James accepted the walking/attack attachment proof: “ok thats good enough, do this for all weapons and tools, for all armour selections, both mounted and unmounted keep animation quality high and maintain the same art style”. Follow-up answers: **four matched armour outfits**; **carry tools mounted, work on foot**. That explicitly authorizes expanding section 21's accepted sword/axe reference. SHA-256 acceptance is recorded in `art-sources/paper-doll/hero-library/approved-motion.json`.

1. Read `docs/paper-doll/HERO-LIBRARY.md` for exact coverage, cell layout, rebuild and limitations. Review at `/paper-doll-library.html` or the self-contained Windows `outputs/paper-doll/hero-library/review.html`.
2. Built-in image generation created complete body sheets for four matched outfits: five foot families (swing/locomotion, thrust, bow, heavy tools, utility tools), three mounted families (swing/locomotion, thrust, bow), five horse coats and isolated equipment. Exact sources/prompts are saved. Head/neck/body remain painted together; rejected cut-out heads and the leather overlay are not used.
3. New scripts `paper-doll-library-{intake,items,horses,build,review,test}.mjs` plus `lib/paper-doll-library-{catalog,parameters,compose}.mjs` register the art and build 200 sets / 2,692 equipped frames from 384 complete body poses. Accepted sword/axe piece bytes remain unchanged. Manual hand observations and corrections replace broad colour searches. Tier 2 gloves and tier 3 gauntlets are painted into the complete outfits. Weapons stay at fixed scale 1 across poses.
4. All draft art stays in `client/public/paper-doll/hero-library/`, outside the runtime sprite atlas. Equipment atlas cell 320x256, four columns. Mounted equipped atlases are riders only: draw a 256x240 horse at (32,0), then the rider at (0,0); per-frame horse indices are in the manifest. Foot baseline y163; horse baseline y211. Do not treat mounted tool work as supported.
5. Automated validation passes all 2,692 atlas/compositor round-trips; 768 fist centres; 252 two-handed shaft contacts; 40 horse frames; 160 lossless APNG frame CRC/sequence/dimension/timing/decompression checks; original artwork acceptance hashes and invalid combination rejects. Client type check passes. A private real-time browser check exercised 18 equipment choices, all four outfits/five coats, clips, scrub, adjustments/reset, mirror, equipment visibility and half-speed playback. Codex visually inspected the body/equipment sheets, labelled missed grips and corrected their coordinates.
6. Review controls include equipment, outfit, horse coat, round shield, idle/walk/action/hurt, normal/half/quarter speed, pause/scrub, mirror, hand guides and per-pose fit download. Complete human bodies are immutable during swaps. Paused/unchanged frames do not repaint continuously.
7. New art remains a visual-review draft. The four-step walk and six shared sword/axe swing phases are not a claim of new independent directional/death animations or perfect source anatomy. Some unused B/D final recovery source cells picked up the reference crimson mark: clips use clean ready recovery, retaining proper hurt in A/C. Bay/tool cleaned sources are selected explicitly. No global tint, ornate gold, oversized heads or detached anatomy is introduced.
8. Windows pack `outputs/paper-doll/hero-library/hero-library.zip` contains the self-contained player, transparent atlases/pieces, complete bodies, layout/timing/fit metadata, sources/prompts and motion previews. This is **artwork review, not P7 runtime integration or live deployment**. No heroRig/runtime renderer changes, simulation/mechanics changes, saves, other worktree edits, push, merge or live restart.

Next: James reviews representative walking, bow draw, spear/pike, sword/axe, shield and tool contact at game scale before a separate runtime integration phase. Preserve this complete-body approach and four matched outfits.


## 23. Style reset — approval of four stills only, 2026-11-30

James rejected section 22's expanded library as too high quality/detailed for the existing game and explicitly requested approval of the art style for EACH armour outfit before recreating animations. **Section 22's artwork is not accepted for integration. Do not generate the replacement animation library until James approves the four style samples.**

1. Read actual current NPC references `hunterWalk0.png`, `militia.png`, `knightT1Walk0.png`, `knightT2Walk0.png`. New source and targeted head/shoulder proportion revision were made with the built-in image generator, not by pixelating the rejected body library. Exact source PNGs and prompts: `art-sources/paper-doll/style-approval-v2/`.
2. Four complete same-pose style proposals only: 0 linen, 1 brown leather and compact closed helmet, 2 mail/breastplate and brown gloves, 3 plain steel plate and gauntlets. No detached human parts, fancy gold or detailed metalwork. Coarser clusters, simpler shading and bolder outlines follow the game's existing NPC examples.
3. Transparent normalised samples `client/public/paper-doll/style-approval-v2/tier-0.png` through `tier-3.png`, plus `outfits.png`. A common 64-logical-pixel scale yields 66px hair-to-sole height for linen and 64px helmet-to-sole for the other three; same y88 baseline. This is a proposed new drawing density, not a runtime bodyHeight change. Approval JSON binds references/source and explicitly marks every outfit unapproved.
4. Comparison contact sheet `docs/paper-doll/sheets/style-approval-v2-comparison.png`: existing NPCs above, new four outfits below. Windows copy/review: `outputs/paper-doll/style-approval-v2/`. Ask James which tiers 0–3 he approves and what to change in the others. These stills do not constitute animation approval.
5. Only artwork, sources and documentation changed. No animation rebuild, new equipment fitting, runtime hero changes, deploy, saves, other worktrees or push. Transparency, margins and common baseline checked; no runtime test needed for approval images.


## 24. Option 1 selected; first new-style motion batch — Codex, 2026-11-30

The intervening style exploration ended with ten new coarse cartoon designs. James chose “top left is the best”, then reviewed its four armour stills and said: “the first guy shouldnt have helmet give him a mail shirt aswell , you can start on the animations”. This supersedes section 23's wait: animation authoring is now authorized. “First guy” means the first armoured level (1); level0 was already bareheaded. Section 22's detailed library remains rejected for style and must not be integrated as accepted art.

1. New accepted design reference and direction are hash-bound in `art-sources/paper-doll/chosen-motion/approval.json`. Level0 cream clothing; level1 plain grey mail shirt, brown hair, no helmet, bare hands; level2 reinforced mail, closed helmet, brown gloves; level3 fitted plate, closed helmet, steel gauntlets. Four matched outfits remain the user choice.
2. Built-in image generation corrected tier1 and made four 4x4 complete-figure on-foot sheets. Six walk steps, six sword phases, two idle and two crimson hurt = 16 poses per outfit / 64 total. One faulty-looking follow-through forearm was redrawn as a WHOLE pose before armour variants; no skin patch or body-part rig. Sources and exact prompts are saved. Use `tier0-motion-fixed.png`, not the first source.
3. `scripts/paper-doll-chosen-motion.mjs` registers complete figures with one scale per sheet, constrained hip-band translation and ground y51. Each final cell is 64x64, atlas 256x256, standing density ~36px. Sprite data/individual frames/animation.json live in `client/public/paper-doll/chosen-motion/`, outside the runtime sprite atlas. Idle rows are newly drawn motion art; only the preserved selected source is claimed byte-identical. A complete sword tip touched a source cell boundary; transparent source padding preserves it, without repainting the blade.
4. Review `/paper-doll-chosen-motion.html` or Windows `outputs/paper-doll/hero-chosen-motion/review.html`. It autoplays Walk across all four outfits; idle/attack/hurt, pause, 16-pose scrub, previous/next, slow speed, mirror and game-scale previews work. `chosen-motion-preview.png`: Walk above / Attack below, levels0–3 left to right, 96 full-replacement frames at25ms and exact 2.4s loop.
5. `node scripts/paper-doll-chosen-motion-test.mjs` passes all64 atlas cells, transparency/margins/ground/scales, no crimson outside14/15, both hurt marks, visible unhelmeted face in tier1, no exposed peach hands in tiers2/3, selected-source hash, rejected clipped fixture and all96 APNG CRC/sequence/dimension/time/decompression checks. Private real-time browser check passes clips/scrub/mirror/half-speed/mobile layout. Client type check passes. Codex inspected all64 pose contacts and the review screenshot; James still judges the movement visually.
6. Pack: Windows `outputs/paper-doll/hero-chosen-motion/hero-chosen-motion.zip`, including review, sources/prompts, transparent frames/atlases, measurements/timing and previews. Rebuild and limitations: `docs/paper-doll/CHOSEN-HERO-MOTION.md`; visual checklist in `MANUAL-TESTS.md`.

Next authorized queue: other on-foot weapons and tools, then mounted motion/horse artwork in this selected style; preserve mounted tool carry-only and work-on-foot. This first batch is sword+round shield on foot only. No runtime hero/heroRig changes, saves, other worktree writes, live server/restart/deploy, merge or push. Do not mistake review assets for runtime integration.
