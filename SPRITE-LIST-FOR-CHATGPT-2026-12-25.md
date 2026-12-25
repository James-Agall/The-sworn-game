# Sprite list for Sworn (for ChatGPT)

Written 2026-12-25 from the game's code and art files (branch `minigames-2026-12-24`, plus the boats on `queue-2026-12-19`).

## 1. What to do with this list

You are making sprites for Sworn, a medieval village and adventure game seen from above at an angle. Part 2 holds the rules for every sprite. Part 3 lists the sprites to make. Part 4 lists the art that already exists, so do not make those again.

- Make **one group** from part 3 at a time (A1, A2, B1 and so on), when I name it. Do not start on your own.
- I will attach one or two existing sprites as a style reference. Match them.
- Deliver each group as one PNG sheet on an even grid, in the order of the table, left to right, then top to bottom. Use one row per animation. Then list which cell is which file name.
- Backgrounds, and pieces over 512 px wide, come as one picture each.
- If you cannot draw at the exact size, draw larger at a whole multiple (2x, 3x or 4x) with the same proportions. The picture is then scaled down without smoothing.

Status words: **Missing** = no picture exists; the game draws simple shapes, a letter or nothing. **Placeholder** = the game shows a borrowed or copied picture. **Exists** = finished; everything in part 4.

To make: 221 rows, 438 files (282 missing, 156 placeholders). Existing: 5657 files.

## 2. Rules for every sprite

**Style**
- Painted medieval pixel art, medium detail, crisp visible pixels. Grounded and practical: linen, wool, leather, wood, stone, plain iron.
- No gold ornament, no ornate fantasy armour, no modern things. Not photorealistic, not cute big-headed figures, no smooth vector look.
- People have natural proportions with small heads.
- Shade in small clean clusters of 3 to 5 tones per material. No noisy speckle, no smooth gradients.

**Palette**
- Warm, muted autumn colours: browns, ochre, moss green, brick red, slate blue, cream, warm grey stone.
- Useful anchors: dark brown #392b1d, wood #6e5436, tan #a88856, cream #fff1cf, green #4f7a2a, red #a02a1c, gold #d9a020. These are guides; mix tones between them.
- Bright orange and yellow only for fire, glowing metal and lit windows.

**Outline**
- Dark warm outline round the whole shape, near black: #191414 outside, #2a211e just inside. About 2 px thick on a person 98 px tall; 1 to 2 px on a 64 px icon.
- Inner lines are thinner and a darker tone of the material, not black.
- Floors, water, backgrounds and cloth-like overlays have no outline at the picture's edge.

**Light and shadow**
- Light comes from the upper left. No cast shadow on the ground, no glow round the object, no vignette.

**Perspective**
- Straight-on view from a little above: you see the front of a thing and a little of its top. Vertical lines stay vertical, and the base runs level from left to right.
- No isometric or diamond view, no vanishing point, no tilted floor.
- People and animals: side view, turned slightly to the viewer.
- Floors, water, roads and bridge decks: straight from above.
- Exceptions are named in the group (boats and some mini game pieces from straight above, map symbols as ink drawings).

**Tile size and scale**
- One map tile is 32x32 px on screen at normal zoom. Draw tile art at **64x64 px per tile**.
- One tile is about 2.2 m. A standing person is about 25 px tall in the world, so a little under one tile.
- A person is drawn about 98 px tall in a 128 px high frame, and the game scales it down. Keep that proportion in every frame.
- No single file may be wider or taller than 1024 px.

**Transparent background**
- Real transparency (PNG with alpha), not a drawn checkerboard, not white, not a coloured card.
- Only backgrounds (`bg_...`), floors and square rock tiles fill the whole picture.
- Edges are clean: no pale fringe and no leftover background pixels.
- No text, numbers, labels, grid lines, frames, signatures or watermarks.

**Anchor point (the spot that touches the ground)**
- People, animals and monsters: feet on the bottom edge of the picture, body centred left to right.
- Buildings, trees and props: bottom centre. The base touches the bottom edge, with 5 to 8 px of empty space on the other sides.
- Icons: centred, 4 px empty on every side.
- Mini game pieces and boats: centred.
- Floors: no anchor; they fill the tile and join themselves on all four sides without a visible seam.
- Pieces that lie over each other (gate watch faces, fleece, cracks) must line up on the same canvas.

**Frames and directions**
- "4 x 1" in the tables means 4 frames, 1 direction.
- Characters with 1 direction **face right**. The game mirrors them for left, so avoid writing or marks that look wrong when mirrored.
- Characters with 4 directions use n (back), e (right), s (front), w (left).
- Walk, 4 frames: right foot forward, passing, left foot forward, passing. It loops from the last frame to the first.
- Attack or work, 3 frames: wind-up, strike, recover.
- Every frame of one character has the same canvas, body size, foot line, clothes, colours and equipment. Only the pose changes.
- For flames, lamps and other things that stand still, only the moving part may change; the rest is identical pixel for pixel.

**Sheet layout**
- Even grid: all cells in a sheet have the same size, the size given in the table (or a whole multiple).
- One object per cell, whole and not cut off, with empty space round it. Nothing touches or crosses into the next cell.
- No gaps, borders or lines between cells. At most 10 columns.
- The sheet is only for delivery. The game needs **one PNG file per frame**, cut from the sheet with the exact file name in the table.

**Names and folders**
- File names in the tables are exact, including capitals. `{0-3}` means four files: 0, 1, 2 and 3. `{a,b}` means one file for each word.
- Frame numbers start at 0 unless the table says otherwise.
- All folders start at the root of the game's repository.

**The player hero**
- The hero is only made of complete painted frames. Never deliver separate arms, legs, heads, helmets or weapons to put together.

**Common mistakes to avoid**
- A glow or dark circle behind the object, a fake checkerboard, sprites that touch, labels in the picture, the character changing between frames, or facing left.

**Prompt to start each group with**

> Match the attached reference: grounded medieval pixel art, medium detail, crisp visible pixels, warm muted materials, dark readable outline, natural proportions with small heads. Not photorealistic, not cute. True transparent background, no checkerboard, no shadow, no glow, no text, no grid lines. Evenly spaced rows and columns, each sprite whole and alone in its own equal cell with empty space round it. Same character, clothes, colours and size in all cells of a row, facing right, feet on the same line.

## 3. Sprites to make

Suggested order: A, B, C, D, E, then the mini games (G), then the map symbols (F).

"(new name)" means that no file has this name yet. The same goes for every Missing row. Those names are proposals: the game will show the pictures only after its code is pointed at them. Rows without that remark replace a file that the game already loads.

### A1. Boats (seen from straight above)

Folder: `client/public/sprites/boats/`. Used in: boats on rivers, lakes and the sea. These files are on the branch `queue-2026-12-19`, not on this one.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `rowboat.png` | Small rowing boat, two benches, oars laid inside | 80x38 | 1 x 1 | Placeholder: made from old bridge planks |
| `fishingBoat.png` | Fishing boat with a net and a fish hold | 104x46 | 1 x 1 | Placeholder: made from old bridge planks |
| `riverBarge.png` | Long flat barge with cargo space | 158x58 | 1 x 1 | Placeholder: made from old bridge planks |
| `seaShip.png` | Sea ship, deck, mast and furled sail | 198x96 | 1 x 1 | Placeholder: made from old bridge planks |
| `pirateShip.png` | Same size of ship, dark patched hull, ragged dark red sail | 198x96 | 1 x 1 | Missing: a sea ship tinted dark is used |

Boat rules: the bow points RIGHT, the boat fills the canvas, centred, and there is no water, wake or people. The game turns the picture to every heading, so keep the light even and draw no shadow. Keep these exact sizes, because the game does not rescale boats.

### A2. Shore buildings

Folder: `client/public/sprites/trades/`. Used in: the Dock and the Shipyard on the map. Also on the branch `queue-2026-12-19`.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `dock.png` | Small timber boathouse on a plank jetty, coiled rope, a mooring post | 256x256 | 1 x 1 | Placeholder: glued together from the carpenter and bridge planks |
| `shipyard.png` | Bigger timber yard on a slipway with a half-built hull on ribs | 256x256 | 1 x 1 | Placeholder: glued together from the carpenter, barn and bridge planks |

### B1. Townspeople of other towns

Folder: `client/public/sprites/`. Used in: soldiers and workers of the computer-run towns. Today they look exactly like your own people.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `townGuardWalk{0-3}.png` | Town guard: blue-grey tabard, kettle helmet, spear and round shield; walking | 160x128 | 4 x 1 | Placeholder: borrows militia (new name) |
| `townGuardAttack{0-2}.png` | The same person: stab the spear | 160x128 | 3 x 1 | Placeholder: borrows militia (new name) |
| `townArcherWalk{0-3}.png` | Town archer: blue-grey hood, longbow; walking | 160x128 | 4 x 1 | Placeholder: borrows archer (new name) |
| `townArcherAttack{0-2}.png` | The same person: draw, aim, loose | 160x128 | 3 x 1 | Placeholder: borrows archer (new name) |
| `townKnightWalk{0-3}.png` | Town knight: blue-grey surcoat over mail, sword and shield; walking | 160x128 | 4 x 1 | Placeholder: borrows knight (new name) |
| `townKnightAttack{0-2}.png` | The same person: swing the sword | 160x128 | 3 x 1 | Placeholder: borrows knight (new name) |
| `townFarmerWalk{0-3}.png` | Town farmer: straw hat, undyed smock; walking | 160x128 | 4 x 1 | Placeholder: borrows farmer (new name) |
| `townFarmerAttack{0-2}.png` | The same person: swing a sickle | 160x128 | 3 x 1 | Placeholder: borrows farmer (new name) |
| `townMinerWalk{0-3}.png` | Town miner: leather cap, sooty apron; walking | 160x128 | 4 x 1 | Placeholder: borrows ironMiner (new name) |
| `townMinerAttack{0-2}.png` | The same person: swing a pickaxe | 160x128 | 3 x 1 | Placeholder: borrows ironMiner (new name) |
| `townPriestWalk{0-3}.png` | Town priest: cream robe, wooden cross; walking | 160x128 | 4 x 1 | Placeholder: borrows bishop (new name) |
| `townPriestAttack{0-2}.png` | The same person: raise a hand in blessing | 160x128 | 3 x 1 | Placeholder: borrows bishop (new name) |
| `townHeraldWalk{0-3}.png` | Town herald: ochre tabard, horn and scroll; walking | 160x128 | 4 x 1 | Placeholder: borrows artisan (new name) |
| `townHeraldAttack{0-2}.png` | The same person: lift and blow the horn | 160x128 | 3 x 1 | Placeholder: borrows artisan (new name) |

### B2. Skeleton warriors called by the Summon spell

Folder: `client/public/sprites/`. Used in: two skeletons fight beside the hero for a short time.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `summonedSkeletonWalk{0-3}.png` | Skeleton in rusty scraps with a notched sword, faint pale blue eyes; walking | 160x128 | 4 x 1 | Placeholder: borrows the militia (new name) |
| `summonedSkeletonAttack{0-2}.png` | The same skeleton: wind up, slash, recover | 160x128 | 3 x 1 | Placeholder: borrows the militia (new name) |

### B3. Veteran goblin rider

Folder: `client/public/sprites/`. Used in: a stronger goblin on a wolf. The files exist, but are copies of the ordinary goblin rider.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `goblinRiderVetWalk{0-3}.png` | Scarred goblin in iron bits on a big dark wolf; running | 140x128 | 4 x 1 | Placeholder: copy of the ordinary rider |
| `goblinRiderVetAttack{0-2}.png` | The same rider: lift, strike, recover | 140x128 | 3 x 1 | Placeholder: copy of the ordinary rider |

### C1. Fields and orchards that do not change when they should

Folder: `client/public/sprites/`. Used in: farm tiles on the map. Each file exists, but is a copy of another stage.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `orchardBlossoming.png` | Fruit tree in pale pink and white blossom, no fruit | 128x128 | 1 x 1 | Placeholder: copy of the picked apple tree |
| `orchardFruiting.png` | The same tree in full leaf with small green fruit | 128x128 | 1 x 1 | Placeholder: copy of the ripe apple tree |
| `pearTreeRipe.png` | Taller, narrow pear tree with yellow-green pears | 128x128 | 1 x 1 | Placeholder: copy of the apple tree |
| `pearTreePicked.png` | The same pear tree without fruit | 128x128 | 1 x 1 | Placeholder: copy of the apple tree |
| `hempFieldGrowing.png` | Hemp half grown, thin green stalks, on a soil tile | 64x64 | 1 x 1 | Placeholder: copy of the ripe field |
| `sheepPastureReady.png` | Fenced sheep with very thick wool, one bag of wool at the fence | 128x128 | 1 x 1 | Placeholder: copy of the woolly stage |
| `pastureGrowing.png` | Fenced young, lean cattle on short grass | 128x128 | 1 x 1 | Placeholder: copy of the plain pasture |

### C2. Animated things whose frames are all the same

Folder: `client/public/sprites/`. Used in: lights and work fires on the map; they are meant to flicker.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `lanternPost{0-3}.png` | Lantern on a post, flame flickering; only the flame and glow on the glass change | 128x128 | 4 x 1 | Placeholder: four identical frames |
| `blacksmithForge{0-3}.png` | The smithy exactly as in towns-v2/blacksmith-v3.png (attach it), with the forge fire rising and falling; only the fire changes | 128x128 | 4 x 1 | Placeholder: four identical frames |
| `rabbitIdle1.png` | Rabbit sitting up with its ears raised (rabbitIdle0 is the normal sitting pose) | 156x128 | 1 x 1 | Placeholder: copy of rabbitIdle0 |

### C3. Ruins, gates and tents that share one picture

Folder: `client/public/sprites/`. Used in: old keeps, broken gates and camps on the map.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `keepRuinWood.png` | Burnt timber keep of bandits, charred posts | 128x128 | 1 x 1 | Placeholder: all three ruins are one picture |
| `keepRuinOrc.png` | Crude orc keep of hides, bone and rough logs, fallen in | 128x128 | 1 x 1 | Placeholder: all three ruins are one picture |
| `gateWoodHOverrun.png` | Timber gate broken through, seen from the front, doors torn off | 68x88 | 1 x 1 | Placeholder: copy of the damaged gate |
| `gateWoodVOverrun.png` | The same broken gate in a wall that runs up and down | 68x88 | 1 x 1 | Placeholder: copy of the damaged gate |
| `gateStoneHOverrun.png` | Stone gate broken through, from the front, rubble in the opening | 68x88 | 1 x 1 | Placeholder: copy of the damaged gate |
| `gateStoneVOverrun.png` | The same broken stone gate in a wall that runs up and down | 68x88 | 1 x 1 | Placeholder: copy of the damaged gate |

### C4. Camp and bridge pieces

Folder: `client/public/sprites/regions-v2/`. Used in: bandit camps and river crossings.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `bandit-hall.png` | Large hide-and-timber bandit chief's hall, skulls and a red rag banner | 256x256 | 1 x 1 | Placeholder: borrows the tent (new name) |
| `camp-entrance.png` | Gap in a stake fence with two torches, front view | 256x256 | 1 x 1 | Placeholder: borrows the tent (new name) |
| `stone-bridge-h.png` | Stone bridge deck running left to right, low walls top and bottom, seamless left and right | 128x128 | 1 x 1 | Placeholder: borrows the wooden bridge (new name) |
| `stone-bridge-v.png` | Stone bridge deck running up and down, low walls left and right, seamless top and bottom | 128x128 | 1 x 1 | Placeholder: borrows the wooden bridge (new name) |

### C5. Town pets and second animal colours

Folder: `client/public/sprites/animals/`. Used in: pets in towns and the male horse. Same pose as the first animal, another coat.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `animal_cat_dark.png` | Dark grey tabby cat standing | 175x128 | 1 x 1 | Placeholder: copy of the orange cat |
| `animal_dog_gray.png` | Grey shaggy dog standing | 170x128 | 1 x 1 | Placeholder: copy of the brown dog |
| `animal_horse_gray.png` | Grey horse standing | 151x128 | 1 x 1 | Placeholder: copy of the brown horse |

### C6. Other pictures that are copies of each other

Folder: `client/public/sprites/`. Used in: camps, broken forts and the shadow demon Half-Latch.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `halfLatch{0-4}.png` | Half-Latch: small black smoke demon with glowing orange eyes, wisps curling as it drifts; loops, facing right | 186x128 | 5 x 1 | Placeholder: five identical frames |
| `rubbleWood{1-2}.png` | Broken timber wall pieces, two new shapes (rubbleWood0 is fine) | 128x128 | 2 x 1 | Placeholder: copies of rubbleWood0 |
| `rubbleStone{1-2}.png` | Broken stone wall pieces, two new shapes, whole and not cut off at the right | 128x128 | 2 x 1 | Placeholder: copies of rubbleStone0 |
| `{tentVertical,tentVertical_red,tentVertical_green}.png` | Tent seen from its long side, opening not visible: cream bandit, red-trimmed human, green orc | 128x128 | 3 x 1 | Placeholder: copies of the front views tentHorizontal, _red and _green |

### D1. Weapon icons for each quality

Folder: `client/public/sprites/icons/gear/`. Used in: inventory, shop and crafting. Today each weapon has one icon for every quality. Draw all icons slanting from bottom left to top right.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `sword_t{1-4}.png` | Sword: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `axe_t{1-4}.png` | Axe: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `spear_t{1-4}.png` | Spear: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `pike_t{1-4}.png` | Pike: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `club_t{1-4}.png` | Club: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `mace_t{1-4}.png` | Mace: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `bow_t{1-4}.png` | Bow: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `staff_t{1-4}.png` | Staff: 1 crude wood or leather-bound, 2 bronze, 3 iron, 4 steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |

### D2. Other gear icons

Folder: `client/public/sprites/icons/gear/`. Used in: inventory, armoury and crafting.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `stock_weapon_t{1-4}.png` | Small rack of weapons: crude, bronze, iron, steel | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `stock_armour_t{1-4}.png` | Body armour: leather, bronze scale, iron mail, steel plate | 64x64 | 4 x 1 | Placeholder: one icon for all four (new name) |
| `trinket.png` | Simple charm on a cord | 64x64 | 1 x 1 | Missing: a letter T is shown |
| `repair_kit.png` | Leather roll with needle, rivets and a small hammer | 64x64 | 1 x 1 | Missing: a text symbol is shown |

### D3. Message icons

Folder: `client/public/sprites/`. Used in: the messages that slide in at the side of the screen.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `icon-event-raid.png` | Burning torch crossed with a sword | 64x64 | 1 x 1 | Placeholder: borrows the deserter icon (new name) |
| `icon-event-build.png` | Hammer over a wooden frame | 64x64 | 1 x 1 | Placeholder: borrows the upgrade icon (new name) |
| `icon-event-milestone.png` | Laurel wreath round a plain banner | 64x64 | 1 x 1 | Placeholder: borrows the upgrade icon (new name) |
| `icon-event-boss.png` | Horned helmet on a stake | 64x64 | 1 x 1 | Placeholder: borrows the death icon (new name) |
| `icon-event-morale.png` | Drooping banner | 64x64 | 1 x 1 | Placeholder: borrows the deserter icon (new name) |

### D4. Milk icon

Folder: `client/public/sprites/icons/`. Used in: inventory and crafting.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `item_milk.png` | Clay jug of milk with a cloth cap (the pail icon stays the tool) | 64x64 | 1 x 1 | Placeholder: borrows the milk pail (new name) |

### E. Furniture that is empty or put out

Folder: `client/public/sprites/interiors-v2/`. Used in: inside houses and halls, after the thing on it was taken or the fire went out. Must match the full version of the same piece.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `weapon_rack_empty.png` | Wooden weapon rack with nothing on it | 64x96 | 1 x 1 | Missing: simple shapes drawn by code |
| `armour_stand_empty.png` | Bare wooden armour stand | 64x96 | 1 x 1 | Missing: simple shapes drawn by code |
| `hearth_cold.png` | Stone hearth, ash and burnt logs, no fire | 64x64 | 1 x 1 | Missing: simple shapes drawn by code |
| `lamp_unlit.png` | Standing lamp with no flame | 64x96 | 1 x 1 | Missing: simple shapes drawn by code |

### F. Campaign map symbols

Folder: `client/public/sprites/worldmap/`. Used in: the world map in campaign mode (on the branch `queue-2026-12-19`). Style exception: brown ink drawing (#392b1d) with flat muted colour, like an old hand-drawn map. Must read clearly at 16 to 24 px.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `land_forest.png` | Clump of small ink trees | 64x64 | 1 x 1 | Missing: drawn by code |
| `land_hills.png` | Two ink hills with hatching | 64x64 | 1 x 1 | Missing: drawn by code |
| `land_marsh.png` | Reeds over two water lines | 64x64 | 1 x 1 | Missing: drawn by code |
| `land_water.png` | Single wave line | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_home.png` | Your walled town, golden walls, red roof, flag | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_town.png` | Another walled town, cream walls, light grey roof (the game colours the roof) | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_camp_bandit.png` | Dark red tent | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_camp_orc.png` | Moss-green hide tent with bone tips | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_hostcamp.png` | Two cream tents behind a palisade | 64x64 | 1 x 1 | Missing: drawn by code |
| `place_caravan.png` | Covered cart from the side | 64x64 | 1 x 1 | Missing: drawn by code |
| `band_bandit.png` | Crossed swords, dark red | 64x64 | 1 x 1 | Missing: drawn by code |
| `band_orc.png` | Crossed axes, moss green | 64x64 | 1 x 1 | Missing: drawn by code |
| `band_human.png` | Crossed swords, slate blue | 64x64 | 1 x 1 | Missing: drawn by code |
| `army_marker.png` | Your own army: a flag on a round slate-blue seal | 64x64 | 1 x 1 | Missing: drawn by code |

### G0. Mini games: shared backgrounds and tools

Folder: `client/public/sprites/minigames/shared/`. Used in: every mini game screen (640x380). The screen is a close-up of a work place, so these are bigger and more detailed than map art.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `bg_bench.png` | Wooden workbench top, from slightly above; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_stone.png` | Stone workshop floor and wall; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_grass.png` | Meadow in autumn light; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_dirt.png` | Trodden earth yard; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_wood.png` | Plank wall and floor; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_dark.png` | Dark cave or furnace room; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_water.png` | Shallow stream, from above; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_sky.png` | Autumn sky over low hills; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `bg_cloth.png` | Plain linen cloth laid flat; calm middle, no objects | 640x380 | 1 x 1 | Missing: flat colours drawn by code |
| `hammer.png` | Smith's hammer | 96x96 | 1 x 1 | Missing |
| `chisel.png` | Iron chisel, wooden handle | 96x96 | 1 x 1 | Missing |
| `needle.png` | Bone needle with thread | 96x96 | 1 x 1 | Missing |
| `smoke_puff{0-3}.png` | White puff of smoke or steam growing and fading | 96x96 | 4 x 1 | Missing |
| `flame{0-3}.png` | Small open flame, looping | 96x96 | 4 x 1 | Missing |
| `wind_flag{0-3}.png` | Narrow cloth pennant on a pole: hanging, light, strong, stiff wind; blowing right | 128x128 | 4 x 1 | Missing |

### G1. Kneading and baking

Folder: `client/public/sprites/minigames/bakery/`. Used in: Bakery.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `dough{0-3}.png` | Ball of dough: rough, being pressed, smoother, smooth | 280x200 | 4 x 1 | Missing |
| `oven_inside.png` | Arched brick oven opening with embers, front view | 512x320 | 1 x 1 | Missing |
| `loaf{0-2}.png` | Round loaf on a peel: pale dough, golden, burnt | 140x112 | 3 x 1 | Missing |

### G2. Brewing

Folder: `client/public/sprites/minigames/brewery/`. Used in: Brewery.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `vat.png` | Copper brewing vat over a fire pit, front view, no flames | 360x320 | 1 x 1 | Missing |
| `foam{0-2}.png` | Foam on top of the vat: low, rising, boiling over | 320x120 | 3 x 1 | Missing |
| `hops.png` | Small handful of green hop cones | 96x96 | 1 x 1 | Missing |

### G3. Cheese making

Folder: `client/public/sprites/minigames/dairy/`. Used in: Dairy.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `curd_vat.png` | Wooden vat full of white curd, from slightly above | 480x280 | 1 x 1 | Missing |
| `curd_knife.png` | Long curd knife with several blades | 96x200 | 1 x 1 | Missing |
| `cheese_press.png` | Wooden screw press, empty, front view | 320x360 | 1 x 1 | Missing |
| `cheese_wheel_fresh.png` | Pale fresh cheese wheel | 160x112 | 1 x 1 | Missing |

### G4. Turning the cheese wheels

Folder: `client/public/sprites/minigames/wheels/`. Used in: Dairy.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `wheel{0-2}.png` | Cheese wheel on a shelf: fresh, ripe, mouldy | 128x96 | 3 x 1 | Missing |
| `wheel_turned.png` | The same ripe wheel, other side up | 128x96 | 1 x 1 | Missing |

### G5. The charcoal clamp

Folder: `client/public/sprites/minigames/charcoal/`. Used in: Charcoal burner.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `clamp.png` | Low earth-covered wood mound, side view, no smoke | 1024x344 | 1 x 1 | Missing |
| `vent{0-1}.png` | Small vent hole in earth: open, plugged with turf | 96x64 | 2 x 1 | Missing |
| `smoke_blue{0-3}.png` | Thin blue smoke rising (danger), looping | 96x160 | 4 x 1 | Missing |

### G6. Smelting

Folder: `client/public/sprites/minigames/bloomery/`. Used in: Bloomery.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `furnace.png` | Clay and stone chimney furnace, cut open to show the fire hole, front view | 320x480 | 1 x 1 | Missing |
| `bloom{0-2}.png` | Lump of iron: dull red, orange, yellow-white | 160x128 | 3 x 1 | Missing |

### G7. Forging

Folder: `client/public/sprites/minigames/forge/`. Used in: Blacksmith.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `coals{0-2}.png` | Bed of coals from slightly above: low, red, white-hot | 320x160 | 3 x 1 | Missing |
| `bar{0-3}.png` | Iron bar held in tongs, pointing right: grey, red, orange, yellow-white | 320x96 | 4 x 1 | Missing |
| `quench_trough.png` | Wooden trough of dark water | 240x160 | 1 x 1 | Missing |

### G8. Throwing pots

Folder: `client/public/sprites/minigames/pottery/`. Used in: Kiln.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `wheel_table.png` | Potter's wheel, front view, empty | 400x240 | 1 x 1 | Missing |
| `clay{0-3}.png` | Clay on the wheel: lump, low bowl, tall jar, collapsed | 240x280 | 4 x 1 | Missing |
| `hands.png` | Two clay-covered hands reaching in from below | 320x200 | 1 x 1 | Missing |

### G9. Blowing glass

Folder: `client/public/sprites/minigames/glass/`. Used in: Glassworks.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `blowpipe.png` | Long iron blowpipe lying left to right | 480x40 | 1 x 1 | Missing |
| `glass{0-3}.png` | Molten glass on the pipe end: small, round, large, cracked | 240x240 | 4 x 1 | Missing |

### G10. Joinery

Folder: `client/public/sprites/minigames/joinery/`. Used in: Carpenter.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `plank.png` | Pine plank lying left to right | 640x112 | 1 x 1 | Missing |
| `saw.png` | Hand saw, teeth down | 240x96 | 1 x 1 | Missing |
| `tenon.png` | Beam end with a tongue, pointing right | 280x112 | 1 x 1 | Missing |
| `mortise.png` | Beam end with a matching slot, pointing left | 280x112 | 1 x 1 | Missing |

### G11. Stone carving

Folder: `client/public/sprites/minigames/carving/`. Used in: Mason.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `block{0-3}.png` | Stone on a stand: raw block, rough figure, half-carved figure, finished kneeling saint | 320x480 | 4 x 1 | Missing |
| `crack{0-1}.png` | Crack to lay over stone: hairline, deep | 96x96 | 2 x 1 | Missing |

### G12. Tailoring

Folder: `client/public/sprites/minigames/tailoring/`. Used in: Tailor.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `cloth.png` | Folded-out plain linen, from above | 480x320 | 1 x 1 | Missing |
| `piece_{body,back,sleeve_l,sleeve_r,collar,hood,pocket,belt}.png` | Cut cloth pattern piece, flat, undyed cream (the game dyes it) | 128x128 | 8 x 1 | Missing |

### G13. Gem cutting

Folder: `client/public/sprites/minigames/gems/`. Used in: Luxury workshop.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `gem{0-3}.png` | Gem: rough stone, first facets, cut and shining, broken | 240x240 | 4 x 1 | Missing |
| `grinding_wheel{0-1}.png` | Foot-driven grinding wheel, side view, two turning frames | 320x280 | 2 x 1 | Missing |

### G14. Striking coins

Folder: `client/public/sprites/minigames/striking/`. Used in: Mint.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `coin{0-2}.png` | Coin from above: blank, struck well with a crown, struck off centre | 96x96 | 3 x 1 | Missing |
| `die.png` | Iron coin die held upright | 96x192 | 1 x 1 | Missing |
| `anvil_block.png` | Tree stump with an iron plate, front view | 240x200 | 1 x 1 | Missing |

### G15. Harvest and sowing

Folder: `client/public/sprites/minigames/harvest/`. Used in: Barn.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `wheat{0-1}.png` | Clump of ripe wheat: standing, bending | 96x160 | 2 x 1 | Missing |
| `stubble.png` | Cut wheat stubble | 96x48 | 1 x 1 | Missing |
| `soil{0-1}.png` | Strip of ploughed soil: bare, sown | 128x64 | 2 x 1 | Missing |

### G16. Shearing

Folder: `client/public/sprites/minigames/shearing/`. Used in: Sheep pen.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `sheep_side.png` | Sheep lying on its side, shorn skin, head to the left | 640x360 | 1 x 1 | Missing |
| `fleece_patch{0-2}.png` | Tuft of thick fleece to lay over the sheep, three shapes | 96x96 | 3 x 1 | Missing |

### G17. Shaking the orchard

Folder: `client/public/sprites/minigames/orchard/`. Used in: Orchard.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `branch.png` | Thick leafy apple branch reaching across from the left | 1024x240 | 1 x 1 | Missing |
| `apple{0-1}.png` | Apple: ripe red, brown and rotten | 64x64 | 2 x 1 | Missing |
| `wasp{0-1}.png` | Wasp facing right, wings up and down | 64x64 | 2 x 1 | Missing |
| `basket.png` | Wicker basket, front view | 192x144 | 1 x 1 | Missing |

### G18. Working the vein

Folder: `client/public/sprites/minigames/mining/`. Used in: Iron mine.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `rock_{soft,plain,hard,granite}{0-1}.png` | Square rock face, fills the tile: whole, cracked | 96x96 | 2 x 4 | Missing |
| `cell_open.png` | Dug-out dark cell, fills the tile | 96x96 | 1 x 1 | Missing |
| `ore_{iron,copper,gold}.png` | Rock face with a rich vein, fills the tile | 96x96 | 3 x 1 | Missing |
| `prop.png` | Timber pit prop | 96x96 | 1 x 1 | Missing |
| `nest.png` | Bats and webs in a dark hole | 96x96 | 1 x 1 | Missing |

### G19. Splitting stone

Folder: `client/public/sprites/minigames/quarry/`. Used in: Quarry.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `block.png` | Large stone block with a faint grain line, front view | 640x360 | 1 x 1 | Missing |
| `block_split.png` | The same block split cleanly along the grain | 640x360 | 1 x 1 | Missing |
| `wedge.png` | Iron wedge | 64x96 | 1 x 1 | Missing |

### G20. Panning

Folder: `client/public/sprites/minigames/panning/`. Used in: Stamp mill.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `pan.png` | Round shallow pan from above, empty | 480x480 | 1 x 1 | Missing |
| `sand.png` | Heap of wet sand to lay in the pan | 320x320 | 1 x 1 | Missing |
| `gold_flake{0-2}.png` | Tiny gold flake, three shapes | 32x32 | 3 x 1 | Missing |

### G21. Felling a great tree

Folder: `client/public/sprites/minigames/felling/`. Used in: Lumberjack.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `trunk_top.png` | Tree trunk cut seen from straight above, growth rings | 200x200 | 1 x 1 | Missing |
| `crown_top.png` | Tree crown from straight above | 360x360 | 1 x 1 | Missing |
| `fallen_tree.png` | Felled tree lying to the right, from above | 640x240 | 1 x 1 | Missing |
| `person_top.png` | Villager from straight above | 64x64 | 1 x 1 | Missing |
| `hut_top.png` | Small thatched hut from straight above | 160x160 | 1 x 1 | Missing |

### G22. Hunting

Folder: `client/public/sprites/minigames/hunting/`. Used in: Hunter hut.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `hunter_top.png` | Crouching hunter with a bow from straight above, facing up | 96x96 | 1 x 1 | Missing |
| `track{0-1}.png` | Pair of deer prints, pointing up: fresh dark, old faint | 48x48 | 2 x 1 | Missing |

### G23. Foraging

Folder: `client/public/sprites/minigames/foraging/`. Used in: Forager hut.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `penny_bun.png` | Good mushroom: fat brown cap, no spots, no ring | 96x96 | 1 x 1 | Missing |
| `devils_bolete.png` | Bad twin of the penny bun: pale cap, red foot | 96x96 | 1 x 1 | Missing |
| `meadow_cap.png` | Good mushroom: cream cap, ring on the stem, no spots | 96x96 | 1 x 1 | Missing |
| `death_cap.png` | Bad twin of the meadow cap: same cream cap and ring, with spots | 96x96 | 1 x 1 | Missing |
| `yarrow.png` | Good herb: flat white flower heads, plain green stem | 96x96 | 1 x 1 | Missing |
| `hemlock.png` | Bad twin of yarrow: same white flowers, ring of purple marks on the stem | 96x96 | 1 x 1 | Missing |
| `comfrey.png` | Good herb: broad leaves, drooping purple bells, no spots | 96x96 | 1 x 1 | Missing |
| `foxglove.png` | Bad twin of comfrey: same purple bells, with spots inside | 96x96 | 1 x 1 | Missing |

### G24. Haggling

Folder: `client/public/sprites/minigames/haggling/`. Used in: Market and traders.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `merchant{0-3}.png` | Trader's head and shoulders, facing left: pleased, thinking, annoyed, walking off | 256x256 | 4 x 1 | Missing |

### G25. Lifting the stone

Folder: `client/public/sprites/minigames/strength/`. Used in: Festival.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `lifter{0-3}.png` | Strong villager in shirt sleeves, front view: gripping, knees, waist, overhead. Hands empty; the game adds the stone | 256x320 | 4 x 1 | Missing |

### G26. Tavern kitchen

Folder: `client/public/sprites/minigames/kitchen/`. Used in: Tavern.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `station_{shelf,board,hearth,counter}.png` | Kitchen station, front view: store shelf, chopping board, hearth with two pots, serving counter | 240x240 | 4 x 1 | Missing |
| `pottage{0-3}.png` | Pottage: grain and roots, chopped, steaming bowl, burnt | 96x96 | 4 x 1 | Missing |
| `roast{0-3}.png` | Roast: raw joint, jointed meat, roasted, burnt | 96x96 | 4 x 1 | Missing |
| `cheese_board{0-1}.png` | Cheese board: whole cheese and flatbread, sliced on a board | 96x96 | 2 x 1 | Missing |
| `innkeeper.png` | Innkeeper with an apron, whole body, facing right, empty hands | 160x240 | 1 x 1 | Missing |

### G27. Dice and cards

Folder: `client/public/sprites/minigames/wagers/`. Used in: Tavern.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `die{1-6}.png` | Bone die, face up with 1, 2, 3, 4, 5, 6 dots | 96x96 | 6 x 1 | Missing |
| `card_back.png` | Playing card, back, woven pattern | 96x144 | 1 x 1 | Missing |
| `card_blank.png` | Playing card, face, empty parchment (the game writes the value) | 96x144 | 1 x 1 | Missing |
| `suit_{cup,sword,coin,staff}.png` | Card symbol, one colour | 48x48 | 4 x 1 | Missing |
| `chip.png` | Gold coin used as a stake | 64x64 | 1 x 1 | Missing |

### G28. Sparring

Folder: `client/public/sprites/minigames/sparring/`. Used in: Militia camp.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `sergeant_{idle,high,low,lunge,open,hit}.png` | Sergeant seen from the front, sword and round shield: guard, blow from above, blow from below, thrust, guard dropped, hit | 256x320 | 6 x 1 | Missing |
| `own_shield.png` | Your round shield from behind, bottom of the screen | 320x240 | 1 x 1 | Missing |

### G29. Shooting at the butts

Folder: `client/public/sprites/minigames/archery/`. Used in: Archery range.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `target.png` | Straw target on a stand, painted rings, front view | 280x320 | 1 x 1 | Missing |
| `bow{0-2}.png` | Your bow in your hands from behind: at rest, half drawn, full draw | 320x380 | 3 x 1 | Missing |
| `arrow.png` | Arrow pointing straight up | 24x160 | 1 x 1 | Missing |

### G30. Siege engines

Folder: `client/public/sprites/minigames/siege/`. Used in: Siege workshop.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `joint{0-1}.png` | Timber joint: loose, tight | 128x128 | 2 x 1 | Missing |
| `peg.png` | Wooden peg | 48x96 | 1 x 1 | Missing |
| `boulder.png` | Round boulder | 80x80 | 1 x 1 | Missing |
| `wall_breached.png` | Stretch of stone wall with a hole through it | 240x208 | 1 x 1 | Missing |

### G31. Gate watch

Folder: `client/public/sprites/minigames/gatewatch/`. Used in: Barracks gate.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `face.png` | Bald clean-shaven face, front view, head and neck; every other piece lies over it | 192x224 | 1 x 1 | Missing |
| `hair_{black,red,fair,grey}.png` | Hair only, to fit the face | 192x224 | 4 x 1 | Missing |
| `hat_{hood,wide}.png` | Headgear only: hood, wide hat | 192x224 | 2 x 1 | Missing |
| `beard_{moustache,full}.png` | Beard only, light grey (the game colours it) | 192x224 | 2 x 1 | Missing |
| `scar.png` | Scar across one cheek only | 192x224 | 1 x 1 | Missing |
| `seal_{cross,triangle,ring,dots}.png` | Red wax seal with this mark | 96x96 | 4 x 1 | Missing |
| `goods_{salt,bread,wool,blades,poison,coin_dies}.png` | What a traveller carries: salt sack, loaves, wool bale, bundle of blades, dark poison bottle, coin dies | 96x96 | 6 x 1 | Missing |
| `notice.png` | Blank parchment notice nailed to a board | 320x400 | 1 x 1 | Missing |

### G32. Tending the wounded

Folder: `client/public/sprites/minigames/healing/`. Used in: Medicine chest.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `cot.png` | Straw cot with a wool blanket, empty, from slightly above | 256x160 | 1 x 1 | Missing |
| `patient{0-2}.png` | Wounded villager on the cot under the blanket: in pain, resting, still with eyes closed | 256x160 | 3 x 1 | Missing |
| `wound_{cut,break,fever}.png` | Badge: bleeding cut, broken bone, fever | 64x64 | 3 x 1 | Missing |
| `treat_{bandage,splint,herbs}.png` | Linen bandage, wooden splint, bowl of herbs | 96x96 | 3 x 1 | Missing |

### G33. Ringing the changes

Folder: `client/public/sprites/minigames/bells/`. Used in: Church.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `bell_{1-4}.png` | Bronze bell hanging straight, from smallest to largest; the game swings it from the top middle | 192x192 | 4 x 1 | Missing |
| `beam.png` | Heavy oak beam, left to right | 1024x80 | 1 x 1 | Missing |
| `rope.png` | Bell rope with a woollen grip | 32x240 | 1 x 1 | Missing |

### G34. Milking

Folder: `client/public/sprites/minigames/milking/`. Used in: Livestock barn.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `bucket{0-2}.png` | Wooden bucket: empty, half full, full of milk | 192x160 | 3 x 1 | Missing |
| `milk_jet.png` | Thin jet of milk running down | 24x128 | 1 x 1 | Missing |

### G35. Breaking and tilting

Folder: `client/public/sprites/minigames/stables/`. Used in: Stables.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `quintain.png` | Swinging post with a painted shield and a sandbag | 256x360 | 1 x 1 | Missing |
| `lance.png` | Wooden lance pointing right | 480x32 | 1 x 1 | Missing |
| `ring.png` | Iron ring on a cord | 64x96 | 1 x 1 | Missing |
| `fence.png` | Paddock fence, seamless left and right | 256x128 | 1 x 1 | Missing |

### G36. Truffle hunt

Folder: `client/public/sprites/minigames/truffles/`. Used in: Pig sty.

| File | Shows | Size px | Frames x directions | Status |
|---|---|---|---|---|
| `truffle.png` | Black truffle | 64x64 | 1 x 1 | Missing |
| `hole.png` | Small dug hole with loose earth, from slightly above | 96x64 | 1 x 1 | Missing |
| `pig_dig{0-2}.png` | Pig facing right with its snout down, digging | 178x128 | 3 x 1 | Missing |

### H. Bigger gaps: do not make these yet, James decides first

- **Hero body, face and hair choices.** The character screen offers a female body, faces, skins and hair colours, but the painted hero has one look. A second look means every hero sheet again: 600 sheets, 7,584 frames of 320x256 px.
- **Net hauling and fishing.** This mini game is not built yet. It will need a net, fish for river, lake and sea, a rod and a boat's side. The kinds of fish are not decided.
- **Four troop lines** of different regions share the ordinary soldiers' pictures.

### I. Drawn by code on purpose: no sprite wanted

Rain, snow, storm and fog; moving water and shore edges; selection rings; health and progress bars; aiming marks; road lines and region borders on maps.

## 4. Art that already exists (status: Exists)

Do not make these again, except where part 3 lists the same file as a placeholder. All paths are under `client/public/sprites/` unless noted. A name such as `wolfWalk{0-3}` is what it shows (a wolf walking) with its frames. † = the file exists, but no use of it was found in the code.

**Hero** — `client/public/hero-sprites/atlases/`, 600 sheets. Name: `<foot or mounted>-t<0-3>-<item>[-shield][-<horse coat>].png`. Cells of 320x256 px, 4 columns; body 89 px tall; the middle of the body at x=152; ground at y=163 on foot and y=211 on horseback. 2 idle, 4 walk, the action and 1 hurt frame, facing right.
- Outfits: t0 linen, t1 mail with a bare head, t2 reinforced mail, t3 plate.
- Items: unarmed, sword, axe, spear, pike, club, mace, bow, staff, hoe, wateringCan, seeds, scythe, toolAxe, pick, shears, milkPail, manure.
- Horse coats: bay, chestnut, black, grey, palomino.
- Weapon icons, `client/public/hero-sprites/icons/`: sword, axe, spear, pike, club, mace, bow, staff (thin strips, for example 58x11).

**UI and goods icons — `client/public/sprites/`** (89 files, 64x64 unless noted). Shown at 14 to 28 px in panels. 1 frame, 1 direction.

clanEmblem{0-5} †; icon-alcohol; icon-clothes; icon-cotton; icon-event-dawn; icon-event-death; icon-event-deserter; icon-event-night; icon-event-upgrade; icon-event-ward; icon-fish; icon-fruit; icon-gold; icon-grain; icon-hemp; icon-iron; icon-luxuryItems; icon-meat; icon-order-attack; icon-order-attackMove; icon-order-move; icon-order-rally; icon-rock; icon-stance-aggressive; icon-stance-defensive; icon-stance-normal; icon-tools; icon-wood; icon-wool; ui-callToArms; ui-characterSheet; ui-orderAttackMove (128x128); ui-orderBombard; ui-orderCharge; ui-orderCycle; ui-orderHold; ui-orderHoldFire; ui-orderRetreat; ui-orderSkirmish; ui-questActive; ui-questDone; ui-questEntry; ui-questFailed; ui-questNew; ui-questPanel; ui-regimentBanner; ui-regimentCard; ui-regimentFlag{0-2}; ui-rel{0-5}; ui-relation; ui-reward; ui-roleArchers; ui-roleCavalry; ui-roleClergy; ui-roleHeroes; ui-roleInfantry; ui-roleKnights; ui-roleSiege; ui-shapeBlock; ui-shapeLine; ui-shapeLoose; ui-shapeWedge; ui-slotSocket; ui-spell{0-7}; ui-tradeAlert; ui-tradeProfit; ui-tradeRoute; ui-tribute; ui-vassal; ui-warband

**Walls, gates, drawbridges and moats — `client/public/sprites/`** (221 files, 68x88 unless noted). Map tiles. `_00` to `_15` is the neighbour number: add 1 if joined to the north, 2 east, 4 south, 8 west.

drawbridgeIronHDamaged (64x64) †; drawbridgeIronHDestroyed (64x64) †; drawbridgeIronHLowered (64x64) †; drawbridgeIronHRaised (64x64) †; drawbridgeIronVDamaged (64x64) †; drawbridgeIronVDestroyed (64x64) †; drawbridgeIronVLowered (64x64) †; drawbridgeIronVRaised (64x64) †; drawbridgeWoodHDamaged (64x64); drawbridgeWoodHDestroyed (64x64); drawbridgeWoodHLowered (64x64); drawbridgeWoodHRaised (64x64); drawbridgeWoodVDamaged (64x64); drawbridgeWoodVDestroyed (64x64); drawbridgeWoodVLowered (64x64); drawbridgeWoodVRaised (64x64); gateStone; gateStoneBreached; gateStoneClosed; gateStoneDamaged; gateStoneDmgVSideClosed; gateStoneDmgVSideDamaged; gateStoneDmgVSideOpen; gateStoneDmgVSideOverrun; gateStoneHClosed; gateStoneHDamaged; gateStoneHOpen; gateStoneHOverrun; gateStoneOpen; gateStoneVClosed; gateStoneVDamaged; gateStoneVOpen; gateStoneVOverrun; gateStoneVSideClosed; gateStoneVSideDamaged; gateStoneVSideOpen; gateStoneVSideOverrun; gateWood; gateWoodBreached; gateWoodClosed; gateWoodDamaged; gateWoodDmgVSideClosed; gateWoodDmgVSideDamaged; gateWoodDmgVSideOpen; gateWoodDmgVSideOverrun; gateWoodHClosed; gateWoodHDamaged; gateWoodHOpen; gateWoodHOverrun; gateWoodOpen; gateWoodVClosed; gateWoodVDamaged; gateWoodVOpen; gateWoodVOverrun; gateWoodVSideClosed; gateWoodVSideDamaged; gateWoodVSideOpen; gateWoodVSideOverrun; moatDigging (128x128); moatRipple{0-2} (64x64) †; moat_{00-15} (64x64); rubble (128x128); rubbleStone{0-2} (128x128); rubbleWood{0-2} (128x128); stoneWall; stoneWallB2_{00-15} †; stoneWallBreachedCorner †; stoneWallBreachedH †; stoneWallBreachedV †; stoneWallDmgB2_{00-15} †; stoneWallDmg_{00-15}; stoneWall_{00-15}; woodWall; woodWallB2_{00-15} †; woodWallBreachedCorner †; woodWallBreachedH †; woodWallBreachedV †; woodWallDmgB2_{00-15} †; woodWallDmg_{00-15}; woodWall_{00-15}

**Floors, fields and roads — `client/public/sprites/`** (53 files, 64x64 unless noted). Map tiles; floors must be seamless.

cobblePlaza; cobbleRoad; darkDirtFloor †; dirtFloor; farmPlot †; farmPlotFallow; farmPlotGrowing; farmPlotHarvested; farmPlotReady; farmPlotSown; farmPlotSprouting; grassFloor{1-2}; hempField; hempFieldGrowing; hempFieldRipe; hempFieldSown; hillsFloor; lavaFloor †; marshFloor †; pasture (128x128); pastureFat (128x128); pastureGrowing (128x128); road-cornerBL †; road-cornerBR †; road-cornerTL; road-cornerTR; road-cross; road-deadEndB †; road-deadEndL †; road-deadEndR †; road-deadEndT; road-isolated; road-straightH †; road-straightV; road-tJunctionB †; road-tJunctionL; road-tJunctionR; road-tJunctionT †; sandFloor; sheepPasture (128x128); sheepPastureReady (128x128); sheepPastureSheared (128x128); sheepPastureWoolly (128x128); snowFloor †; swampFloor; townCenterMarker; voidFloor †; waterTile, waterTile{0-3}

**Effects and wounds — `client/public/sprites/`** (56 files, 128x128 unless noted). Short effects drawn over units and buildings.

aura-gorrath; aura-gunne; aura-morvain; aura-nemri; aura-rux; aura-vhorrun; bloodSplatter{0-5}; fx-arrow; fx-boulder{0-4}; fx-boulderImpact{0-3}; fx-build{0-3}; fx-dust0; fx-heal{0-3}; fx-poison{0-3}; fx-poof; fx-slash; fx-spark; fx-upgrade{0-3}; fx-wardLapse{0-3}; fx-wardPulse{0-3}; woundBleeding; woundBleedingLarge; woundHeavy; woundHeavyLarge; woundLight; woundLightLarge

**Your people and soldiers — `client/public/sprites/`** (284 files, 154x128 unless noted). 1 direction, facing right, mirrored for left. Walk 4 frames, action 2 to 6. T1 to T3 are armour levels.

archer (183x128); archerAttack{0-5} (183x128); archerWalk{0-3} (183x128); artisan (132x128); artisanCraft{0-2} (132x128); artisanWalk{0-3} (132x128); batteringRamAttack{0-2} (173x128); batteringRamDestroyed (173x128); batteringRamWalk{0-3} (173x128); bishop (112x128); bishopHeal{0-2} (112x128); bishopWalk{0-3} (112x128); builderBuild{0-3} (98x128); builderCarry{0-1} (98x128); builderWalk{0-3} (98x128); catapultDestroyed (133x128); catapultFire{0-2} (133x128); catapultLoad{0-2} (133x128); catapultWalk{0-3} (133x128); cavalryAttack{0-2} (149x128); cavalryCharge0 (149x128); cavalryT1Attack{0-2} (149x128); cavalryT1Walk{0-3} (149x128); cavalryT2Attack{0-2} (149x128); cavalryT2Walk{0-3} (149x128); cavalryT3Attack{0-2} (149x128); cavalryT3Walk{0-3} (149x128); cavalryWalk{0-3} (149x128); farmer (120x128); farmerHarvest{0-2} (120x128); farmerWalk{0-3} (120x128); farmhand (120x128); farmhandTend{0-2} (120x128); farmhandWalk{0-3} (120x128); foragerCarry{0-1} (132x128); foragerForage{0-2} (132x128); foragerWalk{0-3} (132x128); hunterCarry{0-1} (132x128); hunterHunt{0-2} (132x128); hunterWalk{0-3} (132x128); ironMiner (98x128) †; ironMinerMine{0-2} (98x128); ironMinerWalk{0-3} (98x128); knight (141x128); knightAttack{0-3} (141x128); knightBattered (141x128) †; knightPristine (141x128) †; knightT1Attack{0-2} (141x128); knightT1Walk{0-3} (141x128); knightT2Attack{0-2} (141x128); knightT2Walk{0-3} (141x128); knightT3Attack{0-2} (141x128); knightT3Walk{0-3} (141x128); knightWalk{0-3} (141x128); lumberjack (120x128); lumberjackChop{0-2} (120x128); lumberjackWalk{0-3} (120x128); militia (183x128); militiaAttack{0-2} (183x128); militiaWalk{0-3} (183x128); pikeman †; pikemanAttack{0-2}; pikemanBattered; pikemanPristine †; pikemanT1Attack{0-2}; pikemanT1Walk{0-3}; pikemanT2Attack{0-2}; pikemanT2Walk{0-3}; pikemanT3Attack{0-2}; pikemanT3Walk{0-3}; pikemanWalk{0-3}; player (155x128); playerAttack{0-1} (155x128); playerIdle (155x128) †; playerWalk{0-3} (155x128); rockMiner (98x128); rockMinerMine{0-2} (98x128); rockMinerWalk{0-3} (98x128); shockKnightAttack{0-2} (141x128) †; shockKnightReady{0-2} (141x128) †; spearman †; spearmanAttack{0-2}; spearmanT1Attack{0-2}; spearmanT1Walk{0-3}; spearmanT2Attack{0-2}; spearmanT2Walk{0-3}; spearmanT3Attack{0-2}; spearmanT3Walk{0-3}; spearmanWalk{0-3}; traderWagon1Destroyed (172x128) †; traderWagon1Hit0 (172x128); traderWagon1Idle (172x128); traderWagon1Walk{0-5} (172x128); traderWagon2Destroyed (164x128) †; traderWagon2Hit0 (164x128); traderWagon2Idle (164x128); traderWagon2Walk{0-5} (164x128); traderWagon3Destroyed (165x128) †; traderWagon3Hit0 (165x128); traderWagon3Idle (165x128); traderWagon3Walk{0-5} (165x128)

**Monsters, bandits and wildlife — `client/public/sprites/`** (200 files, 126x128 unless noted). 1 direction, facing right, mirrored for left. Walk 4 frames, attack 3.

armoredOrc (153x128) †; armoredOrcAttack{0-2} (153x128); armoredOrcBattered (153x128); armoredOrcPristine (153x128) †; armoredOrcWalk{0-3} (153x128); bandit; banditArcherAttack{0-2}; banditArcherWalk{0-3}; banditAttack{0-2}; banditClubmanAttack{0-3}; banditClubmanWalk{0-4}; banditWalk{0-3}; boarGraze{0-1} (185x128); boarWalk{0-3} (185x128); crow{0-3} (128x128); darkShaman (176x128) †; darkShamanAttack{0-2} (176x128); darkShamanWalk{0-3} (176x128); deerFallen (179x128); deerGraze{0-1} (179x128); deerRun{0-3} (179x128); deerWalk{0-3} (179x128); frog{0-2} (128x128); giantSpider (189x128); giantSpiderAttack{0-2} (189x128); giantSpiderWalk{0-3} (189x128); goblin (150x128) †; goblinAttack{0-2} (150x128); goblinCrossbow (164x128) †; goblinCrossbowAttack{0-2} (164x128); goblinCrossbowWalk{0-3} (164x128); goblinRiderAttack{0-2} (140x128); goblinRiderCharge{0-2} (140x128) †; goblinRiderDeath{0-2} (140x128); goblinRiderHit (140x128) †; goblinRiderIdle (140x128) †; goblinRiderVetAttack{0-2} (140x128); goblinRiderVetDeath{0-1} (140x128) †; goblinRiderVetWalk{0-3} (140x128); goblinRiderWalk{0-3} (140x128); goblinWalk{0-3} (150x128); halfLatch{0-4} (186x128); mobBatteringRamAttack{0-2} (173x128); mobBatteringRamDestroyed (173x128); mobBatteringRamWalk{0-1} (173x128); mobCatapultDestroyed (133x128); mobCatapultFire{0-2} (133x128); mobCatapultLoad{0-2} (133x128); mobCatapultWalk{0-3} (133x128); ogre (144x128) †; ogreAttack{0-2} (144x128); ogreWalk{0-3} (144x128); ogreWarlordAttack{0-2} (202x128); ogreWarlordIdle (202x128); ogreWarlordRoar{0-2} (202x128); ogreWarlordWalk{0-3} (202x128); orc (146x128) †; orcAttack{0-2} (146x128); orcWalk{0-3} (146x128); pheasantFlap{0-2} (233x128); pheasantWalk{0-3} (233x128); rabbitIdle{0-1} (156x128); rabbitWalk{0-3} (156x128); skeleton (190x128) †; skeletonAttack{0-2} (190x128); skeletonWalk{0-3} (190x128); troll (166x128) †; trollAttack{0-2} (166x128); trollWalk{0-3} (166x128); wolf (192x128); wolfAttack{0-2} (192x128); wolfWalk{0-3} (192x128)

**Buildings, trees and props — `client/public/sprites/`** (129 files, 128x128 unless noted). Map objects, bottom centre on the tile. Lv2 and Lv3 are upgrades.

abbeyGrounds †; abbeyHall; appleTreePicked; appleTreeRipe; archerTower; archeryRange; bakery; banner †; barn; barracks; barrel; bazaar; berryBushPicked; berryBushRipe; bigCottage; blacksmith; blacksmithForge{0-3}; blacksmithLv{2-3}; brewery; bridge †; buildersGuild; buildersGuildLv{2-3}; bush3; campfire, campfire{0-3}; campFounding{0-3} †; cart; castleKeep; castleLv{2-3}; castleRuin †; church; clanBanner{0-2} (64x64/128x128) †; cottage; cottageLv2; crate; cross; fence; flowers1; foragerHut; foragerHutLv{2-3}; gravestone, gravestone2; hunterHut; hunterHutLv{2-3}; ironMine; ironOre, ironOre{2-3}; jewelersWorkshop; jewelersWorkshopLv{2-3} †; keepRuinOrc; keepRuinStone; keepRuinWood; keepScaffold; lanternPost, lanternPost{0-3}; lumberjackPost; militiaCamp, militiaCamp{2-3}; mill; mushroomPicked; mushroomRipe; orchard; orchardBlossoming; orchardFruiting; pearTreePicked; pearTreeRipe; pigPasture; pigPastureReady; quarry-pit; quarry; rock; ruinWall{1-2}; siegeWorkshop; sigil-gorrath; sigil-gunne; sigil-morvain; sigil-nemri; sigil-rux; sigil-vhorrun; stables; stablesLv{2-3}; statue; stoneArch; tailorShop; tallGrass; tavern; tentHorizontal; tentHorizontal_green; tentHorizontal_red; tentVertical; tentVertical_green; tentVertical_red; torch{0-3} †; townCenter; townCenterKeep †; townCenterLv{1-2}; tradingPost; tradingPostLv{2-3}; tree; wardStone

**`client/public/sprites/adventure/`** (4 files, 96x96 unless noted). Notes, keys and pots to find indoors.

keys; note; pot; pouch

**`client/public/sprites/animals/`** (21 files, 128x128 unless noted). Farm animals and pets standing, and their houses. Facing right.

animal_cat_dark (175x128); animal_cat_orange (175x128); animal_chicken_hen (123x128); animal_chicken_rooster (123x128); animal_chick_a (135x128); animal_chick_b (135x128); animal_cow (151x128); animal_cow_and_calf_pair; animal_dog_brown (170x128); animal_dog_gray (170x128); animal_foal_or_calf (175x128); animal_horse_brown (151x128); animal_horse_gray (151x128); animal_pig (178x128); animal_pony_brown (144x128); animal_sheep_a (162x128); animal_sheep_b (170x128); building_barn_cows; building_chicken_coop; building_pig_sty; building_sheep_pen

**`client/public/sprites/bridges-complete/`** (18 files, 64x64 unless noted). Bridge middles, ends and corners.

h-bank; h-lowered (128x64); h-middle; h-raised (128x64); long-h-bank; long-h-middle; long-h-pier; long-v-bank; long-v-middle; long-v-pier; stone-h-bank; stone-h-middle; stone-v-bank; stone-v-middle; v-bank; v-lowered (64x128); v-middle; v-raised (64x128)

**`client/public/sprites/cozy-walls/`** (20 files, 64x44 unless noted). House walls from the inside: a front strip and thin caps.

beam †; cap-h (64x10) †; cap-v (12x64) †; corner †; doorway †; jamb-left (12x64) †; jamb-right (12x64) †; junction †; panel †; picture †; plaster †; stone-beam †; stone-cap-h (64x10) †; stone-cap-v (12x64) †; stone-corner †; stone-doorway †; stone-panel †; stone-picture †; stone-window †; window †

**`client/public/sprites/creatures-complete/`** (24 files, 128x128 unless noted). Cave creatures, facing right, feet at y=120.

caveBatAttack{0-2}; caveBatHurt; caveBatWalk{0-3}; caveSpiderAttack{0-2}; caveSpiderHurt; caveSpiderWalk{0-3}; skeletonMinerAttack{0-2}; skeletonMinerHurt; skeletonMinerWalk{0-3}

**`client/public/sprites/crops/`** (44 files, 64x64 unless noted). Crop stages, soil and field props. Plants stand on y=60.

crop_berry_orange; crop_berry_red; crop_flax_ready; crop_flax_young; crop_frost_teal; crop_root_turnip; crop_seedling_b; crop_seedling_green; crop_veg_leafy; crop_wheat_stage{1-5}; crop_withered; fence_gate_wood (128x128); fence_post_wood (128x128); garden_dry (128x128); garden_seedling (128x128); garden_watered (128x128); goldenBeet_growing; goldenBeet_ripe; goldenBeet_sown; hemp_growing; hemp_ripe; hemp_sown; honeyMelon_growing; honeyMelon_ripe; honeyMelon_sown; hops_growing (128x128); hops_ripe (128x128); hops_sown (128x128); prop_hat_posts (128x128); saffron_growing; saffron_ripe; saffron_sown; scarecrow (128x128); soil_frost; soil_tile_{1-2}; soil_tilled; soil_watered_dark; soil_watered_droplet; sprinkler (128x128)

**`client/public/sprites/festival/`** (22 files, 128x128 unless noted). Festival stalls, props and icons.

bonfire{0-3}; bunting; feast_table; icon_archery (64x64); icon_called (64x64); icon_harvestFeast (64x64); icon_marketDay (64x64); icon_midwinterFire (64x64); icon_sparring (64x64); icon_strength (64x64); lantern_post; market_goods; maypole; sparring_ring; stall_blue; stall_green; stall_red; strength_stone; target_butt

**`client/public/sprites/fortifications/`** (32 files, 64x64 unless noted). Rampart, gates, bridges, fence and ladders at 64 px per tile.

bridge_h_closed (128x64); bridge_h_open (128x64); bridge_v_closed (64x128); bridge_v_open (64x128); edge_e; edge_n; edge_s; edge_w; fence_h (64x20); fence_v (16x64); gate_h_closed (128x96); gate_h_open (128x96); gate_v_closed (64x160); gate_v_open (64x160); ladder_h (64x32); ladder_v (32x64); rampart_{00-15}

**`client/public/sprites/hero-hud/`** (6 files, 153x320 unless noted). Hero window pictures.

armour-stand; backpack (121x128); heart (93x128); rest (126x128); spellbook (116x128); stomach (122x128)

**`client/public/sprites/hero-npc/`** (8 files, 2560x1680 unless noted). Old sheets: 10 columns x 7 rows of 256x240.

armour-0-foot; armour-0-mounted; armour-1-foot; armour-1-mounted; armour-2-foot; armour-2-mounted; armour-3-foot; armour-3-mounted

**`client/public/sprites/icons/`** (114 files, 64x64 unless noted). Item, tool, need, work, room, season and weather icons.

ambush; buff_stamina; buff_warmth; buff_work; cold; crier; dispute; downed; fair; festival; generous; harsh; item_anvil; item_bellows; item_bread; item_carpenterTools; item_charcoal; item_clayOven; item_drawbridge; item_egg; item_flatbread; item_flour; item_gruel; item_hay_bale; item_herbs; item_hide; item_ironBloom; item_ladder; item_manure; item_milk_bucket; item_milk_pail; item_millstone; item_shears; item_smithTools; item_sourdoughStarter; item_stoneKnife; item_timberProps; item_water_trough; item_woodenPlow; item_wool_bundle; need_happy; need_heart; need_hungry; need_sick; need_thirst; need_tired; priority_{1-4}; priority_off; quality_bronze; quality_gold; quality_silver; recovering; room_barracks; room_bedroom; room_castle; room_church; room_hall; room_hospital; room_kitchen; room_storeroom; room_workshop; season_autumn; season_autumn_large; season_spring; season_spring_large; season_summer; season_summer_large; season_winter; season_winter_large; seed_hemp; seed_wheat; sick; stat_beauty; stat_cleanliness; stat_size; stat_warmth; stat_wealth; stock_all; stock_armour; stock_cloth; stock_food; stock_medicine; stock_metal; stock_ore; stock_stone; stock_tools; stock_weapons; stock_wood; tool_axe; tool_hoe; tool_pickaxe; tool_scythe; tool_seedbag; tool_watering_can; weather_clear; weather_fog; weather_rain; weather_snow; weather_storm; work_building; work_cooking; work_crafting; work_doctor; work_farming; work_fighting; work_harvest; work_hauling; work_hunting; work_mining; work_research; work_woodcutting

**`client/public/sprites/industry-complete/`** (13 files, 256x256 unless noted). Workshops on the map.

bloomery; cellar; city-watch; clay-pit; dairy; glassworks; kiln; mint; quarry-pit; ruined-keep (320x256); salt-works; smokehouse; stamp-mill

**`client/public/sprites/interiors-v2/`** (32 files, 64x64 unless noted). Furniture with 4 directions: n, e, s, w.

bed_e; bed_n; bed_s; bed_w; chair_e; chair_n; chair_s; chair_w; chest_e; chest_n; chest_open_e; chest_open_n; chest_open_s; chest_open_w; chest_s; chest_w; hearth_e; hearth_n; hearth_s; hearth_w; shelf_e; shelf_n; shelf_s; shelf_w; table_e; table_n; table_s; table_w; wardrobe_e; wardrobe_n; wardrobe_s; wardrobe_w

**`client/public/sprites/npc-variants/`** (48 files, 64x80 unless noted). Villagers: 4 looks x 4 directions x 3 walking frames, named look_direction_frame.

0_e_{0-2}; 0_n_{0-2}; 0_s_{0-2}; 0_w_{0-2}; 1_e_{0-2}; 1_n_{0-2}; 1_s_{0-2}; 1_w_{0-2}; 2_e_{0-2}; 2_n_{0-2}; 2_s_{0-2}; 2_w_{0-2}; 3_e_{0-2}; 3_n_{0-2}; 3_s_{0-2}; 3_w_{0-2}

**`client/public/sprites/player-bases/`** (10 files, 192x192 unless noted). Player homes on the map.

cottage; farmhouse; gatehouse; hill-burrow; hunting-lodge; keep; longhouse; manor; townhouse; watchtower

**`client/public/sprites/regions-v2/`** (10 files, 256x256 unless noted). Trees, bridges and camp pieces.

birch; bridge-h (128x128); bridge-v (128x128); cage; marsh (128x128); oak; pine; reeds; tent; willow

**`client/public/sprites/regions-v3/`** (4 files, 256x256 unless noted). Rocks and cave or ruin entrances.

cave-entrance; rock-block; rock-ridge; ruin-entrance

**`client/public/sprites/regions-v4/`** (9 files, 512x512 unless noted). Large landmarks.

bandit-gate; brambles; great-cave; ruin-masonry; ruin-tower; skeleton; skulls; watchtower; web

**`client/public/sprites/resources-complete/`** (54 files, 64x64 unless noted). Item icons.

ale; beetStew; bones; boots; bottles; bricks; bronze; bronzePick; bronzeTools; cheese; city_watch; clay; clayPot; coal; coat; coins; copperOre; crucible; crushedIron; gems; glass; glassPanes; goldDust; goldenBeet; goldenBeetSeeds; goldOre; honeyMelon; honeyMelonSeeds; hops; hopSeeds; ironPick; ironPlow; lead; leadOre; limestone; melonTart; mineLamps; minePump; mineVent; rennet; roofTiles; saffron; saffronBroth; saffronBulbs; salt; saltedMeat; sand; smokedMeat; steel; tableware; tinOre; tunic; washedTin; woodenShovel

**`client/public/sprites/ruins-v1/`** (9 files, 512x512 unless noted). Ruin rooms.

broken-statue (234x382) †; cave-opening (388x376); column-rubble (366x267) †; flagstone †; sarcophagus (359x216) †; wall-core †; wall-face (384x184) †; wall-rim (384x99); wall-side (116x368)

**`client/public/sprites/ruins-v2/`** (6 files, 512x512 unless noted). Ruin rooms, newer.

courtyard †; door-arch (369x419) †; paving †; room-floor; wall-core; wall-face (384x210)

**`client/public/sprites/seasons/`** (9 files, 64x64 unless noted). Seasonal ground and trees.

ground_autumn_leaves; ground_spring_flowers; ground_summer_grass; ground_winter_snow; tile_water_frozen_or_water; tree_autumn_orange (128x128); tree_spring_blossom (128x128); tree_summer_green (128x128); tree_winter_snow (128x128)

**`client/public/sprites/special-cast/`** (11 files, 960x960 unless noted). 100 named characters. One sheet per group: 960x960, 10 rows (one character each) x 10 columns of 96x96: 2 idle, 4 walk, 3 action, 1 hurt. Body 48 px, feet at y=84.

beasts; commons; court; faith; masters; outlaws; ruin-open-gate (247x256); rural; watch; wayfarers; youngfolk

**`client/public/sprites/structure/`** (33 files, 68x88 unless noted). Room parts placed by the player.

bed (64x96); chair (64x96); chest (64x96); door_stone_h_closed; door_stone_h_open; door_stone_v_closed; door_stone_v_open; door_wood_h_closed; door_wood_h_open; door_wood_v_closed; door_wood_v_open; floor_stone_{1-3} (64x64); floor_wood_{1-3} (64x64); hearth (64x96); lamp (64x96); medicine_chest (64x64); roof_slate (64x64) †; roof_thatch (64x64); roof_tile (64x64); rug (64x64); shelf (64x96); statue (64x96); table (64x96); weapon_rack (64x96); window_stone_h; window_stone_v; window_wood_h; window_wood_v; workbench (64x96)

**`client/public/sprites/structure/extra/`** (75 files, 64x96 unless noted). More furniture and props.

altar_candles †; anvil (64x64) †; armor_stand †; banner_blue †; banner_post_blue †; banner_red †; barrel; bed_blue_double †; bed_red_single †; bed_straw †; bench †; brazier_pot (128x128) †; campfire_cauldron (128x128) †; candelabra_b †; candelabra_c †; candelabra_d †; cart_produce (128x128) †; cauldron (128x128) †; chest_locked †; counter (64x64) †; crates_barrels_stack (128x128); door_barred_closed_a (68x88) †; door_iron_arched_closed_a (68x88) †; door_iron_closed (68x88) †; door_wood_arched_closed (68x88); door_wood_plank_closed_b (68x88) †; door_wood_stonearch_open_b (68x88); door_wood_stonearch_open_c (68x88) †; door_wood_stonearch_open_d (68x88) †; exit_mat (64x64) †; fireplace_lit_b †; floor_dirt_{1-3} (64x64); floor_wood_b_{1-3} (64x64) †; forge (64x64) †; frame_hut_wood (128x128) †; hay_pile_crate †; jar_clay (128x128) †; lantern †; market_crates_small (128x128) †; oven_round †; plant_pot (128x128) †; roof_clay_corner (64x64) †; roof_clay_ridge_pair (64x64) †; roof_slate_blue_peak (64x64) †; roof_slate_corner (64x64) †; roof_slate_peak (64x64) †; roof_slate_ridge_pair (64x64) †; roof_thatch_corner (64x64) †; roof_thatch_peak (64x64) †; roof_thatch_ridge_pair (64x64) †; rug_blue_{1-3} (64x64) †; rug_red_{2-3} (64x64) †; sacks_pile †; scaffold_frame (128x128) †; signpost_hanging †; stall_market_blue †; stall_market_red †; stool †; storage_rack_fence (128x128) †; stove_iron †; table_long; throne (64x64) †; wardrobe; well_stone †; window_shutters_a (68x88) †; window_shutters_b (68x88) †; window_stone_stained_a (68x88) †; window_wood_glass_b (68x88) †

**`client/public/sprites/towns-v2/`** (19 files, 192x192 unless noted). Town houses, 4 each for 3 cultures, and roads.

blacksmith-v3 (256x256); charcoal-v3 (256x256); hearthmoor-{0-3}; ironhold-{0-3}; quest-board (256x256); riverwatch-{0-3}; road-cobble (128x128); road-earth (128x128); road-gravel (128x128); road-setts (128x128)

**`client/public/sprites/towns-v2/industry/`** (18 files, 256x256 unless noted). Town workshops.

hearthmoor-barn; hearthmoor-blacksmith; hearthmoor-bloomery; hearthmoor-brewery; hearthmoor-carpenter; hearthmoor-tailor; ironhold-barn; ironhold-blacksmith; ironhold-bloomery; ironhold-brewery; ironhold-carpenter; ironhold-tailor; riverwatch-barn; riverwatch-blacksmith; riverwatch-bloomery; riverwatch-brewery; riverwatch-carpenter; riverwatch-tailor

**`client/public/sprites/trades/`** (12 files, 48x48 unless noted). Trade tools and two workshops.

blowpipe; brewingVat; carpenter (128x128); coinDies; foragingBasket; jewelerTools; mason (128x128); pitchfork; potterTools; smelterTools; smokingRacks; woodenMallet

**`client/public/sprites/ui/`** (3 files, 64x64 unless noted). Small interface icons.

hotbar_a; hotbar_b; stamina_bar

**`client/public/sprites/underground-v2/`** (10 files, 374x235 unless noted). Cave pieces, older.

bone-rock †; cliff-face (384x169) †; crystals (297x225) †; fungus (357x211) †; ore-rock (348x215) †; rock-column (253x319) †; rock-rim (384x55) †; side-wall (127x346) †; stalagmites (330x273) †; stone-floor (512x512) †

**`client/public/sprites/underground-v3/`** (9 files, 512x512 unless noted). Mine pieces.

cliff-face (384x204) †; minecart (271x253); platform (339x343); rail-ew †; rail-ne †; rail-ns †; rock-rim (384x82) †; side-wall (100x374) †; stone-floor

**`client/public/sprites/underground-v4/`** (16 files, 512x512 unless noted). Ore, mine walls and rails.

cliff-face (384x225); coal (261x215) †; copperOre (255x212) †; goldOre (270x204) †; iron (274x206) †; leadOre (275x212) †; limestone (255x210) †; rail-ne †; rail-ns †; rock-body; rock-rim (384x111); side-wall (111x294); tinOre (261x211) †; tool-rack (281x222) †; wheelbarrow (291x185) †; workbench (293x209) †

**`client/public/sprites/underground-v5/`** (1 files, 512x497 unless noted). Cave floor.

mining-adit

**`client/public/sprites/villager/`** (58 files, 153x128 unless noted). Village work poses, 4 to 5 frames each, facing right.

bowl_carry_{1-5} †; chop_{1-3} (121x128) †; cook_{1-3} (121x128) †; eat_table_a_{1-3} (137x128) †; eat_table_b_{1-3} (137x128) †; farmer_haul_a_{1-5} (137x128) †; farmer_haul_b_{1-5} (137x128) †; hammer_{1-5} (121x128) †; harvest_{1-5} †; haul_sack_{1-5} †; mine_{1-2} (121x128) †; sit_{1-2} (137x128) †; sleep_bed_{1-2} (137x128) †; sow_{1-5} †; water_{1-5} †

**`client/public/sprites/weather/`** (4 files, 128x128 unless noted). Weather pictures.

weather_fog; weather_rain; weather_snow; weather_storm

**`client/public/sprites/workstations/`** (13 files, 160x160 unless noted). Craft stations inside workshops.

brinePan; cellarRack; cheeseRack; clayTrough; coalBench; coinPress; glassFurnace; grainMill; mineShaft (128x128); oreStamp; potteryWheel; smokingRack; watchTable

**`client/public/sprites/autumn/frames/<sheet>/`**: the main painted set. One folder per sheet, files `<row>-01.png` and so on; the number in brackets is how many frames the row has. Direction rows have 12 frames: 4 each for east, north, south (`human-life-directions`: east, south, north); west is mirrored. ‡ = library sheet: the frames exist, but the game does not load the sheet as a whole (many of its frames were copied to the files above).

- `animal-building-states` (128x128): coop [8], cow-barn [8], kennel [8], pigsty [8], sheep-pen [8], stable [8]
- `animal-idle-eat-sleep` ‡ (173x128, 163x128, 160x128 and others): calf-pig [10], chick-cow [10], dog-cat [10], hen-rooster [10], horse-foal [10], piglet-woolly-sheep [10], shorn-sheep-lamb [10]
- `animal-walks-a` (123x128, 175x128, 135x128 and others): calf [12], chick [12], cow [12], hen [12], rooster [12]
- `animal-walks-b` (167x128, 178x128, 175x128 and others): lamb [12], pig [12], piglet [12], shorn-sheep [12], woolly-sheep [12]
- `animal-walks-c` (175x128, 170x128, 144x128 and others): cat [12], dog [12], foal [12], horse [12]
- `bandits` ‡ (126x128): archer [10], clubman [10], elite [10]
- `bridges-water-roofs` ‡ (64x64): clay-roofs [8], iron-bridges [8], roof-corners [8], shingle-roofs [8], slate-roofs [8], thatch-roofs [8], water-animation [8], wood-bridges [8]
- `camps-nature` ‡ (128x128): camp [8], ground-plants [8], plants [8], rock-ore [8], ruins [8], seasonal-trees [8]
- `cave-props` ‡ (128x128): entrances [8], fungus-bones-webs [8], lighting [8], mine-rail [8], mineral-deposits [8], rock-formations [8], supports-stairs [8], water-effects [8]
- `cave-surfaces` ‡ (64x64): chasm-00-07 [8], chasm-08-15 [8], dry-floors [8], stone-earth-corners [8], stone-earth-edges [8], water-00-07 [8], water-08-15 [8], wet-floors [8]
- `cave-walls` ‡ (68x88): basalt-00-07 [8], basalt-08-15 [8], broken-basalt-00-07 [8], broken-basalt-08-15 [8], limestone-00-07 [8], limestone-08-15 [8], moss-00-07 [8], moss-08-15 [8]
- `civic-buildings` (128x128): church [8], cottage [8], hospital [8], market [8], tavern [8], townhall [8]
- `combat-animation-completion` ‡ (182x128): archer [11], club-bandit [11], knight [11], warlord [11]
- `crops` ‡ (64x64): berries [8], farm-props [8], flax [8], roots [8], vegetables [8], wheat [8]
- `equipment-overlays` ‡ (64x64): set1 [8], set2 [8], set3 [8], set4 [8], set5 [8], set6 [8]
- `equipment-relic-icons` ‡ (64x64): relic [12], tier1 [12], tier2 [12], tier3 [12]
- `exterior-walls-damaged` ‡ (68x88): exterior-stone-00-07 [8], exterior-stone-08-15 [8], exterior-timber-00-07 [8], exterior-timber-08-15 [8], palisade-00-07 [8], palisade-08-15 [8], reinforced-stone-00-07 [8], reinforced-stone-08-15 [8]
- `finishing-details` ‡ (128x128): arrows-wardstone [8], crow-frog [8], props [8], seasons-weather [8], soil [8], weather-effects [8]
- `floors-roofs-terrain` ‡ (64x64): biomes-water [8], clay-slate [8], cobble-rugs [8], ground [8], moat-bridge [8], roads [8], thatch-shingle [8], wood-stone [8]
- `furniture-stations` (128x128): beds-seating [8], hearth-light-altar [8], stairs-signs [8], storage [8], supplies [8], workstations [8]
- `heavy-soldiers-v4` ‡ (141x128): heavy-clubman [10], knight-t1 [10], knight-t2 [10], knight-t3 [10]
- `hero-tool-actions` (122x128): axe [12], hoe [12], pickaxe [12], scythe [12], watering-can [12]
- `heroes` (155x128): base [10], champion [10], mage [10], marksman [10]
- `human-life-directions` (137x128): carry-loads [12], eat [12], sit [12], sleep [12]
- `human-tasks` ‡ (79x128): cook [10], harvest [10], haul [10], repair [10], sow [10], water [10]
- `human-tasks-directions-a` (153x128): harvest [12], haul [12], sow [12], water [12]
- `human-tasks-directions-b` (121x128): build [12], chop [12], cook [12], mine [12]
- `infantry-v2` ‡ (183x128): archer [10], militia [10], pikeman [10], spearman [10]
- `interior-walls` (68x88): brick-00-07 [8], brick-08-15 [8], dressed-stone-00-07 [8], dressed-stone-08-15 [8], interior-timber-00-07 [8], interior-timber-08-15 [8], plaster-00-07 [8], plaster-08-15 [8]
- `interior-walls-damaged` ‡ (68x88): brick-00-07 [8], brick-08-15 [8], dressed-stone-00-07 [8], dressed-stone-08-15 [8], interior-timber-00-07 [8], interior-timber-08-15 [8], plaster-00-07 [8], plaster-08-15 [8]
- `interiors-weather-ui` ‡ (128x128): alternate-frontwalls [8], backwalls [8], castle-stairs [8], fog-lightning [8], hud-rooms [8], rain-snow [8], weather-icons [8], work-icons [8]
- `large-monsters` ‡ (153x128, 144x128, 146x128 and others): armoured-orc [10], ogre [10], orc [10], troll [10], warlord [10]
- `livestock` ‡ (169x128, 146x128, 151x128 and others): cow [8], dog-cat [8], hen [8], horse [8], pig [8], rooster-chick [8], shorn-sheep [8], woolly-sheep [8]
- `magic-world-effects` ‡ (128x128): build-upgrade [8], fire-smoke [8], heal-poison [8], ripple-dust [8], slash-impact [8], ward [8]
- `military-animal-buildings` (128x128): barn-coop [8], barracks [8], castle [8], range-tower [8], stable [8], sty-pen [8]
- `mounted-units-v2` (149x128): cavalry-t1 [10], cavalry-t2 [10], cavalry-t3 [10], mounted-player [10]
- `openings-fences-damage-xy` ‡ (128x128): fences [8], gates [8], palisade-reinforced-damage [8], stone-openings [8], wood-openings [8], wood-stone-damage [8]
- `production-buildings` (128x128): bakery-mill [8], brewery [8], lumber [8], mine [8], smith [8], tailor [8]
- `projectiles-faction-effects` ‡ (128x128): amber [8], blue [8], green [8], impacts [8], projectiles [8], red [8], violet [8], white [8]
- `resources-tools` ‡ (64x64): food [10], loads-seeds [10], materials [10], needs-priorities [10], supplies [10], tools [10]
- `shared-hit-effects` ‡ (128x128): crimson-hit [8], gold-teal-sparks [8], persistent-wounds [8], stone-wood-impact [8]
- `small-monsters` ‡ (164x128, 150x128, 186x128 and others): crossbow-goblin [10], goblin [10], half-latch [10], shaman [10], skeleton [10], spider [10]
- `spear-pike-tiers` ‡ (154x128): pike-t1 [10], pike-t2 [10], pike-t3 [10], spear-t1 [10], spear-t2 [10], spear-t3 [10]
- `specialist-building-tiers` (128x128): builders-guild [12], forager-hut [12], hunter-hut [12], jeweller [12]
- `specialists-npcs` ‡ (112x128): barkeeper [10], healer [10], herald [10], priest [10], trader [10]
- `square-terrain` ‡ (64x64): biomes-water [8], cobble-rugs [8], grass-earth [8], wood-stone [8]
- `terrain-connections` (64x64): cobble-road-00-07 [8], cobble-road-08-15 [8], dirt-road-00-07 [8], dirt-road-08-15 [8], moat-00-07 [8], moat-08-15 [8], shore-00-07 [8], shore-08-15 [8]
- `ui-events-quests` ‡ (64x64): clans [8], events-needs [8], needs-goods [8], panels-flags [8], relations [8], spells [8], stances-formation [8], trade-quests [8]
- `ui-roles-orders` ‡ (64x64): command [8], jobs [8], orders [8], roles [8], rooms [8], stats [8], stock [8], work [8]
- `village-life` (145x128, 139x128, 152x128 and others): adult-man [10], adult-woman [10], captive [10], child [10], elder [10]
- `wagons-riders` ‡ (204x128, 182x128, 172x128 and others): cart [8], veteran-rider [8], wagon-t1 [8], wagon-t2 [8], wagon-t3 [8]
- `wall-kit-construction` ‡ (128x128): brick [10], dressed-stone [10], exterior-stone [10], exterior-timber [10], interior-timber [10], palisade [10], plaster [10], reinforced-stone [10]
- `wall-kit-doors` ‡ (128x128): brick [8], dressed-stone [8], exterior-stone [8], exterior-timber [8], interior-timber [8], palisade [8], plaster [8], reinforced-stone [8]
- `wall-kit-finishing` ‡ (128x128): buttresses-pillars-corners [8], cutaway-caps [8], end-caps [8], sills-eaves-vents [8], stone-arches [8], timber-arches [8], transitions [8], trim [8]
- `wall-kit-windows` ‡ (128x128): brick [8], dressed-stone [8], exterior-stone [8], exterior-timber [8], interior-timber [8], palisade [8], plaster [8], reinforced-stone [8]
- `walls-doors` ‡ (68x88): exterior-stone-00-07 [8], exterior-stone-08-15 [8], exterior-timber-00-07 [8], exterior-timber-08-15 [8], palisade-00-07 [8], palisade-08-15 [8], reinforced-stone-00-07 [8], reinforced-stone-08-15 [8]
- `wildlife-v2` ‡ (185x128, 179x128, 140x128 and others): boar [10], deer [10], goblin-rider [10], pheasant [10], rabbit [10], wolf [10]
- `workers-a-transparent` ‡ (120x128): farmer [8], farmhand [8], lumberjack [8]
- `workers-b` ‡ (98x128): builder [10], iron-miner [10], rock-miner [10]
- `workers-c` ‡ (132x128): artisan [10], forager [10], hunter [10]
- `young-animals-transport` ‡ (167x128, 157x128, 133x128 and others): calf [8], catapult [8], foal [8], lamb [8], piglet [8], ram [8]
