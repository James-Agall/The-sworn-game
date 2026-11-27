# Sprite Lab: handoff (2026-11-27)

## Round 6: Layers tab (the player as legs / torso / head flip-books; DONE 2026-11-27, newest last)
- Design: bake from the GAME rig (client/src/heroRig.ts), not body.html. heroRig gained an ADDITIVE, default-off bake
  path: `heroLayerFrame(v, pose, mounted, crouch)` = `heroFrame(..., allowRig=true, bake)`; `bake` skips the cache,
  records pins (ground, seat, waist, neck, handN, handF), composes each PLANE (contiguous run of the draw order:
  torso back/body/front, legs main, head back/main, horse main) with `composePlane` (compose()'s rules judged against
  the whole figure: full-frame alpha = air, full id map = neighbour; outline pixels no later plane covers copy the full
  frame's pixel) and returns before pixi. Optional crouch: hips +N px, stance x1.8, stride x0.6, lean +6 deg.
  Verified: 2160 game-path frames pixel-identical before / after (scratch script, old file served beside the new one
  on a private client Vite); `npm test -- hero hero-tools render-depth snapshot-delta` 4/4 pass.
- Format `sworn-layers/1` (shared/layers.ts: validator, formatLayers, placeLayers / stagePin / syncFrame / bobOf,
  composite / diffImages, DEFAULT_CLIPS (9), DEFAULT_LOOKS (20), STARTER_LOOKS (6), DEFAULT_COMBOS). Server
  server/layers.ts + routes `/api/layers[/<set>[/save]]`, allow-list `client/public/rig/layers/<set>/{layers.json,
  <look>/<layer>-<clip>.png}` (paths.ts). UI app/src/layers/{tab,bake}.ts, main.ts wiring (tab 5, header undo / redo /
  save / dirty, `window.__layers` hook). Headless bake `tools/sprite-lab/scripts/bake-layers.mjs`.
- Data: client/public/rig/layers/player-v1: 6 looks x 9 clips (idle, walk, attack, hurt, crouch, crouch-walk, mounted,
  mounted-walk, mounted-attack) x legs / torso / head (+ horse for the mounted clips) = 180 atlases, 8.7 MB. The full
  default set (20 looks) is ~28 MB: `bake-layers.mjs --looks defaults`, not committed.
- Quality (matched pairs, > 8 levels): sword 0.23-0.33%, spear 0.48-0.64%, bow 0.76-0.85%, unarmed ~0.6-0.7%, mounted
  walk <= 0.23%. Mixed pairs looked at 4x (scratch lab-shots/mixed-*.png): hem over the trouser tops, no waist / neck
  seam or gap.
- Tests: test/layers.test.ts (11), test/layers-smoke.test.ts (1, ~40 s); helpers.ts `heroNpc` scratch option.
- Docs: README "Layers tab" (+ format, baking, adding looks / clips, limitations), docs/LAYERS-RUNTIME.md,
  MANUAL-TESTS "Sprite Lab: Layers tab".
- Open / next: the game runtime switch (LAYERS-RUNTIME.md); work / guard / run / sit poses in heroRig before they can
  be baked; shared horse atlases per coat (they repeat per look); a "follow torso lean" option for the head.

## Round 5: Area tab, stage B part 2 (the content migrated to JSON; DONE 2026-11-27, newest last)
- Step 0 DONE: after merging `data-templates` the Lab built and `npm run lab:test` passed (82/82); added
  `"resolveJsonModule": true` to tools/sprite-lab/tsconfig.json (shared/src/interiors.ts imports JSON); tsx and Vite
  already handle `import ... with { type: "json" }` (no hook change needed).
- Step 1 DONE (commit "Area stage B: ..."): kinds `sites`, `castle-ruins`, `pois` (server/data/<kind>/, user/ writable)
  and `interiors` (shared/src/data/interiors/<9 building ids>.json, BUILT-INS WRITTEN DIRECTLY).
  Model `shared/areaData.ts` (+ dispatch in `shared/area.ts`: `KINDS`, `STORE_KINDS`, `GRID_KINDS`, `layersOf` /
  `gridOf` / `withGrid` / `linkedLayers` / `legendFor` / `uniqueSymbol`); `MOB_KINDS` = keys of shared `MOB_ROLE`
  (test: equal to server `MOB_KIND_CONFIG`); interior preview `interiorPreviewMap` = the game's `buildInteriorMap` with
  the file's layouts swapped into `INTERIOR_TEMPLATES` / `INTERIOR_UPPER_TEMPLATES` for the call (restored).
  Server: `server/paths.ts` (TEMPLATE_KINDS + the 9 interior names exactly; `shared/...` dirs for ensureDir),
  `server/interiors.ts` (list / read / save with validateInteriorFile + baseHash 409 + backup + atomic + the game's
  normalise / format; `git show HEAD:./<path>` for the diff), routes in `server/lab.ts`, stamper worker: `sites`
  (stampSiteTemplate at a tier, the edited file put into SITE_TEMPLATES in the scratch child) and `pois`
  (placePoiSite("ruin") with the edited pool in RUIN_POI's fields, N seeded samples). `shared/interiorArt.ts` reads the
  room renderer's furniture tables from client/src/interior.ts TEXT (module-private there); `shared/textdiff.ts`.
  UI: `app/src/area/{forms,interior}.ts` + tab.ts (layer bar: site Tiles / Tiers, interior Variant 1-3 / Upstairs +
  move / add / remove variant, + / - upstairs; red interiors banner; amber "not used by world-gen yet"; POI form in the
  middle panel; previews; diff modal). Tests: `test/area-data.test.ts` (new), `area-game.test.ts` (+2: game stores load
  Lab-saved sites / pois / castle files byte-equal; real stamper for sites + pois). 94/94 pass.
- Step 2 DONE: `test/area-data-smoke.test.ts` (headless: sites duplicate / paint + auto tier / Tiers grid / garrison /
  keep error + undo / real stamper tier 1 / save; castle boss rule / guardians / preview / save; POI form drag reorder /
  add / invalid count / 6 placePoiSite samples / save; interiors red banner / paint a layout / blocked-spawn error +
  undo / buildInteriorMap preview / diff vs HEAD (scratch root git-inited) / confirm + save the scratch built-in file /
  hall props locked; reload finds every edit; zero console errors). Fixes found by looking at the screenshots:
  `.toolbar[hidden]` was still displayed (the edit toolbar showed during previews since stage A), "Place building" hidden
  outside settlements, interior labels without a doubled level, 0-based variant labels (= the validator's "(variant N)"
  and interiorVariantFor's index), the site preview re-runs when the tier changes mid-run. README "Area tab, stage B
  kinds", MANUAL-TESTS "Sprite Lab: Area tab, stage B".
- Verified at the end: `npm run lab:test` 95/95 pass, `npx tsc --noEmit -p` shared / server / client / tools/sprite-lab
  clean, `npm run smoke` ALL PASS (35 checks), client `vite build` to a scratch out-dir builds. No game code changed.
- Open (game-side, not this round): world-gen use of user sites / POI pools / castle ruins (`SettlementProfile` is
  closed; generateForts / placePoiSite / placeCastleRuin read built-in ids only); interior variant semantics beyond
  "exactly 3" (the game validator refuses other counts); the Castle Ruin preview is shared-code (placeCastleRuin needs a
  map + Town Center and reads constants derived at import, so a scratch run with an edited file is not cheap).

## Round 4: Area tab, stage A (DONE 2026-11-26; README "Area tab" is the user guide; newest last)
- Step 1 DONE (commit "Area: template API ..."): `shared/area.ts` (kinds, the game stores' normalise + file format,
  validate via the game's validate*, error-cell parsing, placements / collisions, shared-code stamp previews),
  `shared/grid.ts` (pure painting ops), `server/game.ts` (loads area.ts in Node with tsx's `tsImport`: the game's
  shared code has enums + ".js" specifiers that Node's type stripping can't run), `server/templates.ts` (list / read /
  save / delete / duplicate / import / validate; built-ins read-only), allow-list `server/data/<kind>/user/<f>.json`
  in `server/paths.ts`, `server/stamp.ts` + `server/stamper/{worker.ts,alias.mjs,alias-hooks.mjs}` (the REAL
  stampCamp / stampSettlement in a child process: repo tsx, cwd server/, scratch COLONY_SAVE_DIR, ~0.8 s), Vite
  aliases (`@colony/shared/*` -> this repo's shared/src; `pixi.js` -> `app/src/area/pixi-stub.ts`).
  Tests: `area-server.test.ts`, `area-grid.test.ts`, `area-game.test.ts` (game store loads Lab files, byte-equal
  saves; real stamper == shared-code preview for camps + settlements incl. ownership).
- Step 2 DONE (commit "Area tab UI ..."): `app/src/area/{tab,render,art,pixi-stub}.ts`, PixelView `minZoom/maxZoom/
  smooth/tool/cursor` (Parts unchanged), api.ts template calls, main.ts wiring (header Save / Undo / dirty dot, keys,
  `window.__area` debug hook), CSS. `test/area-smoke.test.ts` (camp duplicate / paint / validator / undo / save /
  reload; settlement library place + collision + undo + whole turn; shared + REAL stamp previews; building art
  coverage; zero console errors). Main smoke: scratch root also copies ui-questNew / ui-questActive (worldVisuals.ts
  loads them at import).
- Step 3 DONE: dirty state compares with the saved file; smoke covers rect / select-copy-paste / mirror / resize /
  fill; README "Area tab", MANUAL-TESTS "Sprite Lab: Area tab", stage-B notes below.
- Verified at the end: `npm run lab:test` 82/82 pass (~27 s), `npx tsc --noEmit -p` shared / server / client /
  tools/sprite-lab clean, `npm run smoke` ALL PASS (35 checks). Commits c599df4, c592056, d853770, b0516ff (+ this).
- Next (stage B, a GAME-CODE change, behaviour-preserving, its own round): see "Stage B prerequisites".
- Finding: the root `node_modules/@colony/shared` link points at the MAIN checkout's shared/; the stamper worker
  re-maps it to this worktree with a resolve hook (`stamper/alias-hooks.mjs`), the result reports `sharedFrom`.
- Finding: 15 settlement built-ins list `spriteBuildings` before `rotate` / `mirror` (or omit it); the game's store
  (and so the in-game editor and the Lab) writes it last: copies are content-equal, not byte-equal, for those.

## Stage B prerequisites (forts / ruins / POIs and building interiors are CODE today)
None of these is a data file; each needs a behaviour-preserving move to JSON + a loader (built-ins read-only, `user/`
overrides like templateStore.ts) + a validator, proven with world-gen tile / ownership hashes (several seeds and sizes)
and interior maps per template x variant x level BEFORE the Lab edits them (SPEC 9.1). Pointers (this worktree):
- Forts (bandit / orc) + the settlement behaviour profiles: `SITE_TEMPLATES` server/src/constants.ts:1592-1757
  (`thornwick`, `grakkar`, `hearthmoor`, `ironhold`, `riverwatch`), type `SiteTemplate` server/src/types.ts:392 and
  `SiteTemplateId` :391 (a closed union: user ids need it widened), legend `SITE_TEMPLATE_TILES` constants.ts:1456 and
  `HUMAN_SITE_SYMBOLS` :1475 (per-template `symbols` override), `singleStage()` right below (human templates: every cell
  tier 1). Fields to keep: id, faction, label, names[], rows, tiers (same-size digit grid: the tier each cell joins at;
  below it a gate is a wall, a wall a fence), maxTier, startTier, garrison, stock, rebuildCost, symbols, workers, noun.
  Consumers: `stampSiteTemplate` server/src/sites.ts:167 (validateTemplate, templateSize, apron SITE_APRON_TILES
  constants.ts:1759), `generateForts` sites.ts:279, sighting toast sites.ts:410 (`noun`), workers sites.ts:720, growth
  sites.ts:800 / 835 (`maxTier`, tiers), creative `stampSiteSearch` server/src/creative.ts:140 and :592.
  IMPORTANT: settlement JSON `profile` ("hearthmoor" / "ironhold" / "riverwatch") points INTO SITE_TEMPLATES for the
  workers / stock / trade / quests / noun / names (stampSettlement settlementTemplates.ts:74 uses
  `SITE_TEMPLATES[t.profile]`), so those three must stay addressable by the same ids after the move.
- Ruins / scattered POIs: `placePoiSite` server/src/worldgen.ts:403 (no grid: a centrepiece from `RUIN_CENTERPIECES`
  constants.ts:1314, 0-2 extras `RUIN_EXTRAS` :1315 / `ENCAMPMENT_EXTRAS` :1316 on the 8 neighbours, 2-3 guardians on
  free tiles next to them within `POI_SITE_FOOTPRINT_RADIUS` :1311, `pickRuinGuardianKind`; "encampment" already stamps
  a tier-1 camp template). A data form would be: centrepiece pool, extras pool + count range, guardian kinds/weights +
  count range, footprint radius, hearth flag (`SITE_KIND_HAS_HEARTH`). All picks run on the seeded Math.random in a
  fixed order: keep the call order or world-gen output changes (hash test).
- Castle Ruin: `CASTLE_RUIN_LAYOUT` constants.ts:1417 (9x9 ASCII: 1 / 2 ruin walls, A arch, S statue, R rubble, B = the Ogre
  Warlord's spot, "." open), `CASTLE_RUIN_LAYOUT_TILES` :1428, `CASTLE_RUIN_FOOTPRINT_RADIUS` / `GROUNDS_RADIUS` :1435-1437, spawn distance fractions + guardian counts
  :1440-1442, placer `placeCastleRuin` worldgen.ts:589. Mini-boss packs (PoiSiteKind "miniBoss", types.ts:389) are
  spawn rules, not layouts.
- Building interiors: shared/src/interiors.ts. `INTERIOR_LEGEND` :105 (props, level-gated props such as `q` bed level 2+ /
  `Q` fine bed level 3 via `minLevel`, NPC slots `1` / `2` keepers and `v` residents, exit mat `E`, stairs `U` / `D`,
  mine-only `O P Z N M`), type `InteriorTemplate` {id, label, floor, wall, rows} ~:152,
  `INTERIOR_VARIANTS = 3`, `INTERIOR_TEMPLATES` :167 (house, tavern, church, smithy, bakery, shop, barracks, hall, barn;
  an ARRAY per id: the index is the variant `interiorVariantFor(tx, ty, level)` :546 picks from the building anchor +
  level, so order and count are part of the behaviour), `INTERIOR_UPPER_TEMPLATES` :502 (upper floors, "D" stairs
  down, no exit mat), `INTERIOR_REQUIRED_PROPS` :530 (stations a type must have), `validateInteriorTemplate(t, upper)`
  :556 (+ the all-templates check at :645), `INTERIOR_SLEEP_TEMPLATES` :695 (house, hall), `buildInteriorMap(id, level,
  variant, storey)` :804 (the builder a preview must use). The Town Center hall chest: hall-chest-test.mjs; suites to
  run after the move: interiors, interior-refresh, furniture, hall-chest, inn, home-design (+ sites/forts, regions,
  hostile-scatter, save-load, smoke for the fort part). Cave / mine / ruin encounter interiors are out of scope.
- Lab side once those are data: add kinds to `TEMPLATE_KINDS` (server/paths.ts) and `KINDS` (shared/area.ts) with their
  legend / validate / normalise; the painter, palette, validation panel, save path and stamper worker are generic.

## Round 3: Rig tab (DONE 2026-11-26; see README "Rig tab" for the user guide and the clip format)
- Commits: f4e86f4 (clip format, skeleton, built-in clips, renderer, golden test), e3d322f (Rig tab UI, exports, smoke),
  then docs / Compare clip poses / editing tests (this commit).
- Files: `shared/clip.ts` (format `sworn-clip/1`, strict validator, `formatClip`, evaluation on rig-core: keys + eases,
  loop wrap, waves, gait), `shared/pose.ts` (body.html `skeleton()` as a solver + FK / IK / grip / string modes),
  `shared/clipedit.ts` (set / move / remove keys, copy / paste pose, mirror), `app/src/rig/{tab,timeline,render,export,hook}.ts`,
  `client/public/rig/skeletons/human.json`, `client/public/rig/clips/*.json` (generator `scripts/make-builtin-clips.ts`).
  Server: clip PUT validates and refuses built-ins, `POST /api/clips/<n>/delete`, `POST /api/exports`.
- Tests: `clip.test.ts` (schema, interpolation, wrap, waves, IK, planted feet, pose modes, editing), `rig-golden.test.ts`
  (idle / walk / sword attack: 0 px differ vs body.html over 53 frames; axe / spear / bow: 504 channel checks vs
  index.html, worst 1e-13 deg), `server.test.ts` (clips, exports), `smoke.test.ts` (Rig: play, scrub, frame step,
  duplicate, drag-key, undo / redo, save, reload, contact sheet, bake, onion; Compare with a clip). All 52 pass.
- Findings: (1) body.html's walk on grounded-v2 bones: the stance foot reaches the ground only ~75% of the stance; at
  the stride ends the IK clamps and the foot hovers up to 3.4 px (true in body.html too; the Rig tab shows it with the
  orange outline / red cross). (2) The spear off hand and the bow string hand cannot always reach their IK targets with
  grounded-v2's arm lengths (13 + 16 + 3; index.html used 15 + 14). (3) heroRig.ts uses a different curve
  (`motion()`, cubic with neighbour tangents) and different attack tables than body.html / index.html.
- Next: the runtime step (README "How the game will use clips"), bending-limb meshes, Area tab.

## Progress (round 2, newest last)
- Steps 1-7 DONE (see README.md for the user-facing description, NOTICE.md for Piskel).
  - Server + validators + CLI + tests (159f14c); pristine Piskel (d818db5); app + tabs (5686220); bridge + piskel-dist
    (c90d838); smoke test (23c25a5); docs + MANUAL-TESTS (this commit).
  - `npm run lab:test`: server, manifest, validators and the headless smoke test all pass.
- Decisions made this round: browser PNG codec (`app/src/png.ts`) so pixels never pass through a canvas; the Piskel bridge
  moves raw RGBA (not PNG data URLs); hair / hairBack / helm are "overlay" families whose pivot may lie outside the image
  (they hang on the head's neck point); torso / head / pelvis / hair / helm bones point UP (`boneDir` in shared/names.ts).
- Next rounds: Rig tab, Area tab (see the final report / README limitations).

(Original round-1 notes follow.)


Spec: `/home/james/docs/colony2d/SPEC-sprite-lab.md`. This round's brief covered spec stages 2 and 3 plus a basic Compare tab.
Worktree: `/home/james/projects/the-sworn-game-lab`, branch `sprite-lab` (off `integration-test` 89abd3e). Never commit the
`node_modules` / `client/node_modules` symlinks.

## What exists (committed)
- `shared/names.ts`: name rules. Set `^[a-z0-9][a-z0-9_-]{0,40}$`, part keys, PNG file names, palette/clip names,
  `NON_PART_PNGS` (slice-preview.png, parts-sheet.png), sidecar name `lab.json`, `variantOf` / `familyOf`.
- `shared/manifest.ts`: manifest types, `deepEqual` (key order matters), a small JSON span scanner, and
  `writeManifestText(oldText, next)`. It copies every untouched part entry, top-level key and the whitespace between them
  byte-for-byte, and writes changed or new entries in the file's own indent. `checkManifestShape()` validates a manifest
  sent by a client. NOT TESTED YET.
- `tsconfig.json`: `npx tsc --noEmit -p tools/sprite-lab` passes (it checks only the two files above so far).

## Not started
Server, app shell, Parts tab, Draw tab, Compare tab, validators, CLI, tests, README, MANUAL-TESTS section, root package.json
scripts, `package.json` for the Lab.

## Findings so far (no need to work these out again)
- Node 22.23 strips TypeScript types by default: `node file.ts` runs with `.ts` import specifiers and no warning. So the
  server, CLI and tests can be `.ts` files run directly (erasable syntax only: no enums, no parameter properties). Tests: `node --test`.
- The root `node_modules` (a symlink to the main checkout) has vite 6.4.4, typescript 5.9.3 and @types/node. The Lab can use
  them without new dependencies. Do NOT `npm install` (it would change the shared node_modules). If Vite runs in middleware
  mode, set `cacheDir` to `tools/sprite-lab/.vite-cache` (gitignore it) and set `server.fs.allow` to the app dir only.
- Manifest formats differ between sets. grounded-v2 uses a 2-space indent and is exactly `JSON.stringify(m,null,2)`.
  painted-v1, bodyset, placeholder and sliced-demo use a 1-space indent. Some files end without a newline. The slicer writes
  `JSON.stringify(m,null,1)`, so a slicer `--merge` reformats a 2-space file (document this; it is not a Lab bug).
- Manifests have no z-order field (body.html and heroRig.ts hard-code the draw order). Plan: keep the Lab's draw order in a
  sidecar `client/public/rig/parts/<set>/lab.json`.
- The "joint" in the manifest is a NAME string ("shoulder", "root / hips"), not a point. The plan for the joint handle: it is
  the bone end at (pivot.x, pivot.y + len), like the yellow line in parts-sheet.html. Dragging it sets `len`.
- Palette source of truth: `client/src/heroRig.ts` `SKIN_COLORS` (5) and `HAIR_COLORS` (6). The recolour in `colored()` is:
  skin = px * skin / [224,173,124]; hair = hairColour * luminance / 115; far-side limbs x0.78. The plan: the server
  regex-extracts the arrays and constants from the file, with no fallback (show an error if the extraction fails), plus a test
  that fails if the formula text drifts. No client code changes this round.
- body.html: `?parts=<set>`. It fetches `parts/<set>/manifest.json` plus `../sprites/autumn/frames/heroes/base-05.png` and
  `champion-01.png` (both are 155x128). It is same-origin, so `iframe.contentWindow.__rig.freeze = t` and
  `__rig.sheet({frames:[{cfg:{state,helm,shield,hair},t}],cols:1,scale:1})` return a PNG data URL. The frame sits at
  (6,22) with size 256x176. Use this for the Compare tab still, so the Lab does not copy the rig code. The game scale is 0.255
  (98 px source body -> 25 px).
- Slicer: `node scripts/slice-rig-sheet.mjs <sheet> <layout> --out <dir> [--bg auto|none] [--merge] [--dry]`. It writes
  `<cell>.png`, the `default` aliases, manifest.json, slice-report.json and slice-preview.png directly, with no atomic write and
  no backup. The Lab must back up those files before it runs the slicer. Run it with execFile and no shell. Run the repo's own
  script, not one from LAB_ROOT. `scripts/lib/png.mjs` (decodePNG/encodePNG, no deps) can be reused for validators and PNG checks.
- `tools/sprite-making/validate.mjs` already has rim / soft-edge / stray heuristics (rim luminance < 60, richness > 60
  colours per 1000 px). Use them as a start for validators v1 and tune them on grounded-v2.

## Piskel (not vendored yet; a scratch clone exists)
- Upstream: github.com/piskelapp/piskel, Apache-2.0. Pin commit `eda45430e9f5a1d61d3ac4c965f25b6b705b0e6f` (2026-11-26).
- Scratch clone: `/tmp/claude-1000/-home-james/e750a2dc-86fa-43ba-992d-dfa7a0e3a701/scratchpad/lab-piskel/src`. A test build
  in `.../lab-piskel/build1` WORKED with `npm ci --ignore-scripts`, then `node scripts/sprite.js`, then
  `./node_modules/.bin/vite build`. The output is `dest/prod`, 6.5 MB in total, but most of that is source maps and the
  unminified JS. index.html loads only `js/piskel-packaged-min-<ver>.js` (489 KB) plus css/img. Without the maps and the
  unminified JS the bundle is about 1.3 MB, so it can be committed (well under 15 MB).
- What to vendor into `vendor/piskel/`: LICENSE, README.md, package.json, package-lock.json, tsconfig.json, biome.jsonc,
  vite.config.js, vite-plugins/, scripts/, src/. Skip tests/ (3.1 MB), misc/ (6.3 MB), docs/ and bin/. Commit the pristine
  copy first, then the modifications, so the diff is visible.
- Bridge plan: add a new file `src/js/lab-bridge.ts` and one line `import "./lab-bridge";` in `src/js/main.ts`, and list both
  in NOTICE.md. It imports `app`, `Piskel`, `Layer`, `Frame`, `FrameUtils` and `Descriptor` directly.
  - On `message`, check `origin === location.origin` and `source === parent`.
  - `lab:open {png, w, h, name, referencePng?}` builds a Piskel with layer "Part" and an optional "Reference" layer
    (`setOpacity(0.35)`). It must use `FrameUtils.createFromImage(img, true)` (preserveOpacity, because the art is painted with
    soft alpha), then call `app.piskelController.setPiskel(piskel)`.
  - `lab:get` returns the merged frame without the reference layer. Build that PNG from `frame.pixels` (Uint32, RGBA bytes)
    straight into ImageData so it is lossless. Do not use FrameUtils.toImage.
  - `lab:set-preview` uses `UserSettings.set(UserSettings.PREVIEW_SIZE, "original"|"best"|"full")`.
  - Send a debounced `lab:changed` on PISKEL_SAVE_STATE / HISTORY_STATE_LOADED.
  - Watch BeforeUnloadService (it can block a reload in tests).
- Tab title: "Draw (based on Piskel)". Do not use the Piskel name or logo for the product.

## Next steps, in order
1. `tools/sprite-lab/package.json` (private, type module, no deps). Add these root package.json scripts (additive only):
   `lab` = `node tools/sprite-lab/server/main.ts`, `lab:test` = `node --test tools/sprite-lab/test/`,
   `lab:validate` = `node tools/sprite-lab/cli/validate.ts`. Add `art-sources/lab/backups/` and `tools/sprite-lab/.vite-cache/`
   to .gitignore.
2. Server (`server/`), on 127.0.0.1 only, PORT default 5180, with `--root`/LAB_ROOT.
   - Security: check Host is 127.0.0.1/localhost:port. Writes need an Origin equal to our own origin, `X-Lab: 1` and a JSON
     or PNG content type. Refuse a foreign Origin or `Sec-Fetch-Site: cross-site`. Send no CORS headers.
   - Safe path resolve: refuse NUL, backslash, absolute paths, `.`/`..`/empty segments and any `%` left after one decode.
     Check that the realpath of the parent is still inside the allow-list. Refuse symlinked targets (lstat).
   - Writes are atomic (temp file in the same dir, then rename). Back up to `art-sources/lab/backups/<timestamp>/<relpath>`
     and keep the newest 30. Limit body sizes.
   - API: sets list/create; manifest GET, which returns the text sha256; save transaction POST
     `{manifest, sidecar, files:{name:b64}, deleteFiles, baseHash}`, which answers 409 if the hash is stale; palettes (heroRig
     extraction is read-only, plus art-sources/lab/palettes/*.json); clips GET/PUT; reference sprites listing under
     `client/public/sprites/`; layouts listing; slice (store the sheet in art-sources/lab/sheets/, back up, execFile the
     slicer); validate.
   - Static: client/public read-only (/rig, /sprites); /piskel from piskel-dist; the app through Vite middleware.
3. Tests for step 2 and for manifest round trips: an untouched manifest gives identical bytes on all 5 real sets, and a
   one-part edit changes only that entry.
4. Validators (`shared/validators.ts`) and the CLI, using the checks listed in the brief. Tune them on grounded-v2.
5. App shell: tabs, a shared PixelView (zoom 1-16x, pan, grid, handles), an undo service, the project model and a dirty
   indicator. Then the Parts tab, then Compare.
6. Vendor Piskel, add the bridge, build script `scripts/build-piskel.mjs`, commit `piskel-dist/`, then the Draw tab and the
   game-size strip.
7. Playwright smoke test (paths are in the original brief), screenshots in the scratchpad `lab-shots/`, README, NOTICE.md,
   MANUAL-TESTS.md section. Run tsc for shared/server/client and `npm run smoke` once.
