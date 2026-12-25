# Animation list for Sworn (for ChatGPT)

Written 2026-12-25 after looking at every animation in the game. Paste or attach this whole file.

**To make: 189 animations, 709 picture files (150 replace bad ones, 559 are new).**

## 1. The task

Make all the animations in part 3 for my game Sworn, a medieval village and adventure game. The attached pictures are frames from the game. Match them.

Work in this order: A1, A2, A3, A4, A5, B1, D1, C1, E1, B2, D2, B3, C2, E2. Groups A are faults that players see now. If you stop early, the most important ones are done.

1. In each reply, make as many finished sheets as you can, starting where you left off. Do not ask which group is next.
2. **Before a character's first sheet, ask me for its `Walk0` picture if I have not attached it.** Never invent how an existing character looks.
3. One sheet is one PNG on an even grid: **one animation per row, frame 0 on the left**. All cells in a sheet have the same size. Never mix sizes in one sheet.
4. Under each sheet, write which cell is which file name, spelled exactly as in the table, and the scale you drew at.
5. End each reply with "Done: ... / Next: ... / Files left: ...". When I write "continue", go on from "Next".
6. Never skip a file silently. If one does not work out, put it on a list called "To redo".
7. When all is done, give me a zip with **one PNG per frame**, in the folders and with the names from the tables, at the exact size.

Status: **Redo** = the file exists but is bad; keep the name and size. **New** = the file does not exist yet.

## 2. Rules for every animation

**Movement: check these before you send a sheet**
- **One character stays one character.** Same face, body size, clothes, colours, helmet and weapon in every frame of a row, and across all its rows. Only the pose changes. No helmet that comes and goes, no axe that turns into a hammer.
- **Every frame is really different.** No copied frames in a row, unless the row says something stays still.
- **Walks have four different steps:** 0 right foot forward and heel down, 1 passing with the left foot clearly lifted, 2 left foot forward and heel down, 3 passing with the right foot clearly lifted. Frames 0 and 2 must not look alike: the other leg is in front and the arms have swapped. The head is 1 to 2 px higher in 1 and 3.
- **Loops close:** walks, idles, sails, flames and smoke go from the last frame back to the first without a jump.
- **One-time movements** (attack, death, roar, dodge, kick, cast, sinking) start close to the standing pose. Attacks also end close to it.
- **Attack, 3 frames:** 0 wind-up (weapon as far back as it goes), 1 strike (weapon as far forward as it goes, body leaning in), 2 recover. The three outlines must be easy to tell apart at 25 px tall.
- **Feet stay on one line** and the body stays over the same spot. The figure does not wander across the cell; the game moves it.
- **Whole weapons.** A pike, spear, bow or banner is one unbroken piece and lies entirely inside its own cell. If it does not fit, tilt it; do not shrink the character.
- **Nothing cut off, nothing extra.** At least 4 px of empty space above and at the sides, and no scrap of a neighbouring picture.
- No motion trails, sparks, dust, blood or light, unless the row asks for them.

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

**Size**
- Every size in the tables is the size of one frame in pixels. If you cannot draw that small, draw at exactly 2, 3 or 4 times the size, and scale down without smoothing for the zip.
- "Same size as `Walk0`" means the standing body has the same height in pixels as in that file.
- In the game a person is only about 25 px tall. Movements must be big and clear to be seen.

**Transparent background**
- Real transparency (PNG with alpha), not a drawn checkerboard, not white, not a coloured card.
- Only backgrounds (`bg_...`), floors and square rock tiles fill the whole picture.
- Edges are clean: no pale fringe and no leftover background pixels.
- No text, numbers, labels, grid lines, frames, signatures or watermarks.

**Position**
- People and animals: feet 2 px above the bottom edge, body centred left to right. Facing right; the game mirrors them for left.
- Exceptions are named in the group: the hero, villagers and boats.

**Folders**
- All files go in `client/public/sprites/`, with the folder in the file name if there is one. Only the hero (D1) has another folder.
- `{0-3}` means four files ending in 0, 1, 2 and 3.

## 3. The animations

### A1. Pictures that are cut off or have rubbish in them

These show on screen as faults. Same creature, same size, whole this time.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `deerWalk{0-3}.png` | 179x128 | 4 | Redo | Fault: in frame 2 the hind legs are cut off. Brown spotted stag, calm walk, head up. 0: left front and right hind leg forward. 1: legs passing under the body. 2: right front and left hind leg forward, **all four legs whole down to the hooves**. 3: legs passing. Antlers identical in all four. |
| `creatures-complete/caveSpiderWalk{0-3}.png` | 128x128 | 4 | Redo | Fault: a slice of another spider shows along the bottom. Brown cave spider with pale back markings. The two leg groups swap: 0 group A forward, 1 passing, 2 group B forward, 3 passing. Body rises 2 px in 1 and 3. **One spider per picture, nothing else.** Feet on the bottom edge. |
| `creatures-complete/caveSpiderAttack{0-2}.png` | 128x128 | 3 | Redo | Same fault. 0: rears up, two front legs high. 1: lunges forward and low, front legs striking down, fangs out. 2: settles back. |
| `creatures-complete/skeletonMinerWalk{0-3}.png` | 128x128 | 4 | Redo | Fault: the top of the helmet is cut off. Stooped skeleton in a ragged tunic and round miner's helmet with a candle, pickaxe in the front hand. Normal walk (right foot forward, passing, left foot forward, passing), jaw hanging. **Whole helmet visible with 6 px of empty space above it.** |
| `creatures-complete/skeletonMinerAttack{0-2}.png` | 128x128 | 3 | Redo | Same fault. 0: pickaxe raised behind the head, **pick and helmet whole**. 1: pick struck down in front, body bent. 2: pulls it back to the walking hold. |
| `festival/bonfire{0-3}.png` | 128x128 | 4 | Redo | Fault: slices of other pictures show along the top. Big log fire in a ring of stones. Stones and logs identical in all four. Only the flames change: 0 low and wide, 1 rising left, 2 tallest, 3 falling right. |
| `pikemanAttack{0-2}.png` | 154x128 | 3 | Redo | Fault: the pike's point is cut off in frame 1 and floats loose behind the soldier in frame 2. Pikeman, plain iron helmet, brown gambeson, body as tall as in `pikemanWalk0`. 0: pike pulled back at hip height. 1: long thrust to the right, front knee bent, **the whole pike in one piece with its point inside the picture**. 2: pulls it back upright. Nothing floating anywhere. |
| `pikemanT2Attack{0-2}.png` | 154x128 | 3 | Redo | Fault: the pike's point is cut off in frame 1 and floats loose behind the soldier in frame 2. Pikeman, polished iron helmet and iron plates, body as tall as in `pikemanT2Walk0`. 0: pike pulled back at hip height. 1: long thrust to the right, front knee bent, **the whole pike in one piece with its point inside the picture**. 2: pulls it back upright. Nothing floating anywhere. |

### A2. Animations that are only a copy of another one

The files exist, but they show the wrong movement.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `deerRun{0-3}.png` | 179x128 | 4 | Redo | Copy of the walk. Same stag at a full gallop, body stretched long and low. 0: all legs gathered under the belly. 1: pushes off with the hind legs, front legs reaching. 2: fully stretched, all hooves off the ground. 3: lands on the front legs. Antlers laid back a little. |
| `pheasantFlap{0-2}.png` | 233x128 | 3 | Redo | Shows a bird pecking the ground. Same cock pheasant bursting into flight, feet off the ground, tail streaming behind. 0: wings straight up. 1: wings level, spread wide. 2: wings down. |
| `boarGraze{0-1}.png` | 185x128 | 2 | Redo | Frame 1 shows a roar. Same brown boar standing, rooting for food. 0: snout on the ground. 1: snout pushed forward 6 px, a few crumbs of earth, one ear flicked. Mouth closed. |
| `ogreWarlordRoar{0-2}.png` | 202x128 | 3 | Redo | Copy of the attack. The crowned ogre with the banner on his back, club hanging at his side, does **not** swing. 0: breathes in, chest swelling, head down. 1: head thrown back, mouth wide open, free arm flung out. 2: leaning forward, still roaring, fist clenched. |
| `cavalryCharge0.png` | 149x128 | 1 | Redo | Copy of the walk. The rider of `cavalryWalk0` at full charge: horse stretched out in a gallop, rider leaning forward, **lance level and pointing right**, whole lance inside the picture. |
| `catapultLoad{0-2}.png` | 133x128 | 3 | Redo | Load and fire are the same three pictures, so it seems to fire twice. Wooden catapult on four wheels. 0: arm at rest, cup empty. 1: arm winched halfway down, rope tight. 2: arm fully down and locked, stone in the cup. Frame and wheels identical in all. |
| `catapultFire{0-2}.png` | 133x128 | 3 | Redo | Follows straight on from Load. 0: arm released and halfway up, stone still in the cup, blurred by two short strokes. 1: arm upright against the crossbar, **cup empty**, frame jolted 2 px. 2: arm trembling back, cup empty, a little dust at the wheels. |

### A3. Raiders' siege engines

They are the same pictures as the player's own, so you cannot tell whose they are. Same build and size as `batteringRamWalk0` and `catapultWalk0`, but **raiders' work**: dark, rough planks, hide patches, bone and rope lashings, a torn dull red rag where the player's has the gold pennant. No gold.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `mobBatteringRamWalk{0-3}.png` | 173x128 | 4 | Redo 2, new 2 | Rolls right. The wheel spokes turn an eighth of a turn per frame; the roof rocks 1 px up in 1 and 3. |
| `mobBatteringRamAttack{0-2}.png` | 173x128 | 3 | Redo | 0: ram beam swung back under the roof. 1: beam shot out to the right as far as it goes. 2: beam halfway back, a few splinters in front. |
| `mobCatapultWalk{0-3}.png` | 133x128 | 4 | Redo | Rolls right, arm down, stone in the cup. Wheels turn an eighth of a turn per frame. |
| `mobCatapultLoad{0-2}.png` | 133x128 | 3 | Redo | Same three movements as `catapultLoad` in A2, in the raiders' look. |
| `mobCatapultFire{0-2}.png` | 133x128 | 3 | Redo | Same three movements as `catapultFire` in A2, in the raiders' look. |

### A4. The character or its gear changes in the middle of the movement

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `armoredOrcWalk{0-3}.png` | 153x128 | 4 | Redo | He seems to slide, the feet hardly leave the ground, and there is a second axe at his hip. Green orc, **closed iron helmet with slit visor**, iron shoulder plates, **one** single-bladed axe. Heavy stomp: 0 right foot far forward, 1 left knee lifted high, 2 left foot far forward, 3 right knee lifted high. |
| `armoredOrcAttack{0-2}.png` | 153x128 | 3 | Redo | The helmet turns into another one and then disappears, and the axe changes. **Exactly the orc from `armoredOrcWalk`, helmet and same axe in all three.** 0: axe raised over the back shoulder. 1: axe at the top of the swing, stepping in. 2: axe buried low in front, body bent. |
| `trollAttack{0-2}.png` | 166x128 | 3 | Redo | The weapon changes from a hammer to an axe. **The same stone-headed axe as in `trollWalk0`** and the fur mantle and tooth necklace in all three. 0: axe raised behind the head with both hands. 1: axe high, mouth open. 2: axe smashed to the ground in front, back bent. |
| `farmhandWalk{0-3}.png` | 120x128 | 4 | Redo | He carries a woodcutter's axe, though he tends animals. Same farmhand (grey-brown cap, red vest), with a **wooden pitchfork** over the shoulder. Normal walk. |
| `farmhandTend{0-2}.png` | 120x128 | 3 | Redo | Same pitchfork. 0: fork pushed into the straw at his feet. 1: lifts a forkful of hay to waist height. 2: tosses it to the right, hay leaving the fork. |
| `builderCarry{0-3}.png` | 98x128 | 4 | Redo 2, new 2 | Only one of the two frames shows the load, so it blinks on and off. Red cap, green vest. Carries a plank on his shoulder with both hands. **The load is in all four frames**, and it bobs 1 px. Normal 4-frame walk, a little bent under the weight. |
| `hunterCarry{0-3}.png` | 132x128 | 4 | Redo 2, new 2 | Only one of the two frames shows the load, so it blinks on and off. Red hood, bow on his back. Carries a brown sack with antlers sticking out over his shoulder. **The load is in all four frames**, and it bobs 1 px. Normal 4-frame walk, a little bent under the weight. |
| `foragerCarry{0-3}.png` | 132x128 | 4 | Redo 2, new 2 | Only one of the two frames shows the load, so it blinks on and off. Green hood. Carries a full basket of berries in front with both arms. **The load is in all four frames**, and it bobs 1 px. Normal 4-frame walk, a little bent under the weight. |

### A5. Armour levels that look wrong

There are three better armour sets: T1 bronze, T2 iron, T3 steel. T1 is now an exact copy of the unarmoured soldier, so the player cannot see the upgrade. T3 is painted gold, though it is steel. T2 is right: use it as the reference for the cut. Weapons, shield, body size and movements stay as in the T2 set. **T1: warm dull bronze (#8c6239, highlights #b98a52) helmet, shoulders and shins. T3: bright blue-grey steel (#aab4bd, highlights #dfe6ea), full plates, no gold.**

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `knightT1Walk{0-3}.png` | 141x128 | 4 | Redo | Knight in bronze. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `knightT1Attack{0-2}.png` | 141x128 | 3 | Redo | Same soldier in bronze. 0: sword raised behind the head. 1: long cut to the front, front knee bent. 2: back to guard. |
| `knightT3Walk{0-3}.png` | 141x128 | 4 | Redo | Knight in steel. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `knightT3Attack{0-2}.png` | 141x128 | 3 | Redo | Same soldier in steel. 0: sword raised behind the head. 1: long cut to the front, front knee bent. 2: back to guard. |
| `spearmanT1Walk{0-3}.png` | 154x128 | 4 | Redo | Spearman in bronze. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `spearmanT1Attack{0-2}.png` | 154x128 | 3 | Redo | Same soldier in bronze. 0: spear raised over the shoulder. 1: thrust to the right past the shield. 2: back to guard. Whole spear inside the picture. |
| `spearmanT3Walk{0-3}.png` | 154x128 | 4 | Redo | Spearman in steel. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `spearmanT3Attack{0-2}.png` | 154x128 | 3 | Redo | Same soldier in steel. 0: spear raised over the shoulder. 1: thrust to the right past the shield. 2: back to guard. Whole spear inside the picture. |
| `pikemanT1Walk{0-3}.png` | 154x128 | 4 | Redo | Pikeman in bronze. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `pikemanT1Attack{0-2}.png` | 154x128 | 3 | Redo | Same soldier in bronze. 0: pike pulled back at hip height. 1: long thrust, whole pike with its point inside the picture. 2: back upright. |
| `pikemanT3Walk{0-3}.png` | 154x128 | 4 | Redo | Pikeman in steel. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |
| `pikemanT3Attack{0-2}.png` | 154x128 | 3 | Redo | Same soldier in steel. 0: pike pulled back at hip height. 1: long thrust, whole pike with its point inside the picture. 2: back upright. |
| `cavalryT1Walk{0-3}.png` | 149x128 | 4 | Redo | Cavalry in bronze. Walk of the horse in 4 frames, each leg lifted in turn. |
| `cavalryT1Attack{0-2}.png` | 149x128 | 3 | Redo | Same soldier in bronze. 0: horse steps in, lance raised. 1: lance thrust level to the right. 2: lance back at the side. The horse wears a chest plate of the same metal. |
| `cavalryT3Walk{0-3}.png` | 149x128 | 4 | Redo | Cavalry in steel. Walk of the horse in 4 frames, each leg lifted in turn. |
| `cavalryT3Attack{0-2}.png` | 149x128 | 3 | Redo | Same soldier in steel. 0: horse steps in, lance raised. 1: lance thrust level to the right. 2: lance back at the side. The horse wears a chest plate of the same metal. |
| `knightT2Walk{0-3}.png` | 141x128 | 4 | Redo | Right armour, but the feet hardly move and he slides. Same iron knight. Walk: right foot forward, passing with the left foot clearly lifted, left foot forward, passing with the right foot lifted. |

### B1. Enemies dying

Nothing in the game has a death now: the body turns into a puff of smoke. Every row is a one-time movement of 4 frames. The last frame stays on the ground for a few seconds, so it must be a clear, still, lying body. **The figure is drawn at the same size as in its `Walk0` file**; the canvas is wider so that the lying body fits. No blood pool, no smoke. Unless the row says otherwise: 0 struck, body thrown back; 1 knees buckle, weapon slips; 2 falling to the ground; 3 lying on its side, head to the left, weapon beside it.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `goblinDeath{0-3}.png` | 160x128 | 4 | New | As above. Hooded goblin, knife beside him. |
| `goblinCrossbowDeath{0-3}.png` | 160x128 | 4 | New | As above. Hooded goblin, crossbow under his arm, two bolts spilled from the quiver. |
| `banditDeath{0-3}.png` | 160x128 | 4 | New | As above. Masked bandit with the shoulder plate, axe beside him. |
| `banditClubmanDeath{0-3}.png` | 160x128 | 4 | New | As above. Hooded bandit, club beside him. |
| `banditArcherDeath{0-3}.png` | 160x128 | 4 | New | As above. Hooded bandit archer, bow beside him. |
| `orcDeath{0-3}.png` | 160x128 | 4 | New | As above. Heavy fall, face down, axe under his hand. |
| `armoredOrcDeath{0-3}.png` | 160x128 | 4 | New | As above. Heavy fall, helmet stays on. |
| `darkShamanDeath{0-3}.png` | 176x128 | 4 | New | 0 struck, staff up. 1 sinks to his knees holding the staff. 2 robe folds in, staff falls. 3 heap of robe with the horned skull mask on top, the staff's light **gone out**. |
| `trollDeath{0-3}.png` | 202x128 | 4 | New | 0 staggers. 1 drops to one knee, axe falls. 2 topples forward. 3 lies flat like a fallen rock. |
| `ogreDeath{0-3}.png` | 202x128 | 4 | New | 0 staggers, hand to chest. 1 drops to both knees. 2 topples to the right. 3 lies on his belly, club beside him. |
| `ogreWarlordDeath{0-3}.png` | 240x128 | 4 | New | 0 staggers, crown slipping. 1 on one knee, leaning on the club. 2 falls, banner pole breaks. 3 lies on his side, the crown on the ground beside him, broken banner over his back. |
| `skeletonDeath{0-3}.png` | 190x128 | 4 | New | 0 struck, ribs shaken. 1 comes apart at the waist. 2 bones dropping. 3 small pile of bones with the skull on top and the sword beside it. |
| `summonedSkeletonDeath{0-3}.png` | 160x128 | 4 | New | 0 struck. 1 comes apart. 2 bones dropping and paling. 3 low heap of grey dust and rags, helmet on top. |
| `creatures-complete/skeletonMinerDeath{0-3}.png` | 160x128 | 4 | New | 0 struck. 1 comes apart. 2 bones dropping. 3 pile of bones, helmet on top, pickaxe beside it. |
| `giantSpiderDeath{0-3}.png` | 189x128 | 4 | New | 0 recoils. 1 legs give way on one side. 2 rolls over. 3 on its back, legs curled in. |
| `creatures-complete/caveSpiderDeath{0-3}.png` | 128x128 | 4 | New | Same as the giant spider, in the cave spider's look. |
| `creatures-complete/caveBatDeath{0-3}.png` | 128x128 | 4 | New | 0 struck in the air, wings thrown up. 1 tumbling. 2 hits the ground. 3 lying with one wing spread. |
| `halfLatchDeath{0-3}.png` | 186x128 | 4 | New | Smoke creature, it does not fall. 0 flares up, eyes wide. 1 torn into strands. 2 strands drifting, one eye left. 3 a few last wisps, no eyes. |
| `wolfDeath{0-3}.png` | 192x128 | 4 | New | 0 struck, yelping. 1 front legs fold. 2 rolls on its side. 3 lying on its side, legs to the right. |
| `goblinRiderDeath{0-2}.png` | 140x128 | 3 | Redo | Now three copies of the lying picture. 0: wolf stumbles, goblin thrown forward. 1: both going down. 2: grey wolf lying, goblin over its back, spear on the ground. |
| `goblinRiderVetDeath{0-2}.png` | 140x128 | 3 | Redo 2, new 1 | Same movement for the veteran of `goblinRiderVetWalk0`: iron helmet, dark wolf, axe on the ground. |

### B2. Your soldiers and people dying

Same rules and same 4 frames as B1.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `knightDeath{0-3}.png` | 160x128 | 4 | New | Falls on his shield side, helmet stays on, sword beside him. |
| `spearmanDeath{0-3}.png` | 160x128 | 4 | New | Spear falls beside him, shield on his arm. |
| `pikemanDeath{0-3}.png` | 160x128 | 4 | New | Pike falls flat behind him, whole. |
| `archerDeath{0-3}.png` | 160x128 | 4 | New | Bow falls from his hand, a few arrows spill. |
| `militiaDeath{0-3}.png` | 160x128 | 4 | New | Club beside him, cap fallen off. |
| `bishopDeath{0-3}.png` | 160x128 | 4 | New | Sinks to his knees, then lies down, mitre beside his head, staff under his arm. |
| `cavalryDeath{0-3}.png` | 200x128 | 4 | New | 0 horse rears, rider thrown back. 1 rider falling off, horse going down. 2 both on the ground. 3 horse lying on its side, rider in front of it, lance on the ground. |
| `lumberjackDeath{0-3}.png` | 160x128 | 4 | New | Axe beside him. |
| `farmerDeath{0-3}.png` | 160x128 | 4 | New | Straw hat rolls off. |
| `farmhandDeath{0-3}.png` | 160x128 | 4 | New | Pitchfork beside him. |
| `ironMinerDeath{0-3}.png` | 160x128 | 4 | New | Pickaxe beside him. |
| `rockMinerDeath{0-3}.png` | 160x128 | 4 | New | Pickaxe beside him, cap fallen off. |
| `builderDeath{0-3}.png` | 160x128 | 4 | New | Mallet beside him. |
| `hunterDeath{0-3}.png` | 160x128 | 4 | New | Bow beside him. |
| `foragerDeath{0-3}.png` | 160x128 | 4 | New | Basket tipped over, berries spilled. |
| `artisanDeath{0-3}.png` | 160x128 | 4 | New | Hammer beside him. |

### B3. Town folk and animals dying

Same rules and same 4 frames as B1.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `townGuardDeath{0-3}.png` | 160x128 | 4 | New | Spear and round shield beside him. |
| `townArcherDeath{0-3}.png` | 160x128 | 4 | New | Bow beside him, blue hood. |
| `townKnightDeath{0-3}.png` | 160x128 | 4 | New | Falls on his shield, sword beside him. |
| `townFarmerDeath{0-3}.png` | 160x128 | 4 | New | Sickle beside him, hat fallen off. |
| `townMinerDeath{0-3}.png` | 160x128 | 4 | New | Pickaxe beside him. |
| `townPriestDeath{0-3}.png` | 160x128 | 4 | New | Sinks to his knees, then lies down, cross in his hand. |
| `townHeraldDeath{0-3}.png` | 160x128 | 4 | New | Horn beside him. |
| `deerDeath{0-3}.png` | 179x128 | 4 | New | 0 struck, head up. 1 front legs fold. 2 sinks down. 3 lying on its side, antlers whole. |
| `boarDeath{0-3}.png` | 185x128 | 4 | New | 0 struck. 1 stumbles onto its snout. 2 rolls. 3 lying on its side. |
| `rabbitDeath{0-3}.png` | 156x128 | 4 | New | 0 leaps up. 1 falls. 2 rolls. 3 lying stretched out. |
| `pheasantDeath{0-3}.png` | 233x128 | 4 | New | 0 struck in the air, wings up. 1 tumbling, two feathers loose. 2 hits the ground. 3 lying, one wing half open. |

### C1. Soldiers and enemies standing still

Everyone who stands still is now frozen in the first frame of the walk, with one foot in the air or forward. Standing still, breathing. 0: normal. 1: chest and shoulders 1 px up. 2: as 1, with the small movement named here. 3: going back down. **Feet do not move at all**, and frame 3 leads back to frame 0 without a jump. Same canvas and body size as the `Walk0` file.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `knightIdle{0-3}.png` | 141x128 | 4 | New | Both feet planted, shield up. Turns the helmet slightly. |
| `knightT1Idle{0-3}.png` | 141x128 | 4 | New | Same in bronze. |
| `knightT2Idle{0-3}.png` | 141x128 | 4 | New | Same in iron. |
| `knightT3Idle{0-3}.png` | 141x128 | 4 | New | Same in steel. |
| `spearmanIdle{0-3}.png` | 154x128 | 4 | New | Spear upright, butt on the ground. Shifts his grip. |
| `pikemanIdle{0-3}.png` | 154x128 | 4 | New | Pike upright, butt on the ground, point inside the picture. Looks up along it. |
| `archerIdle{0-3}.png` | 183x128 | 4 | New | Bow lowered. Touches the quiver. |
| `militiaIdle{0-3}.png` | 183x128 | 4 | New | Club on his shoulder. Rolls the shoulder. |
| `bishopIdle{0-3}.png` | 112x128 | 4 | New | Both hands on the staff. Bows his head. |
| `cavalryIdle{0-3}.png` | 149x128 | 4 | New | Horse standing on four legs. It flicks its tail and dips its head. |
| `goblinIdle{0-3}.png` | 150x128 | 4 | New | Hunched. Twitches the knife. |
| `goblinCrossbowIdle{0-3}.png` | 164x128 | 4 | New | Crossbow held low. Looks aside. |
| `goblinRiderIdle{0-3}.png` | 140x128 | 4 | New | Wolf standing. The wolf lowers its head and sniffs. |
| `banditIdle{0-3}.png` | 126x128 | 4 | New | Axe held across the body. Shifts his grip. |
| `banditClubmanIdle{0-3}.png` | 126x128 | 4 | New | Club tapped into his palm. |
| `banditArcherIdle{0-3}.png` | 126x128 | 4 | New | Bow lowered. Looks aside. |
| `orcIdle{0-3}.png` | 146x128 | 4 | New | Axe hanging. Snorts, jaw moves. |
| `armoredOrcIdle{0-3}.png` | 153x128 | 4 | New | Axe on his shoulder. Helmet turns. |
| `trollIdle{0-3}.png` | 166x128 | 4 | New | Arms hanging, axe head on the ground. Scratches his side. |
| `ogreIdle{0-3}.png` | 144x128 | 4 | New | Club on the ground. Belly rises and falls. |
| `skeletonIdle{0-3}.png` | 190x128 | 4 | New | Sword hanging. Jaw drops and closes; it does not breathe. |
| `darkShamanIdle{0-3}.png` | 176x128 | 4 | New | Staff upright. The staff's light grows and fades. |
| `giantSpiderIdle{0-3}.png` | 189x128 | 4 | New | All eight feet down. Lifts one front leg. |
| `wolfIdle{0-3}.png` | 192x128 | 4 | New | Four feet down. Ears turn, tail moves. |

### C2. Workers and town folk standing still

Same rules as C1.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `lumberjackIdle{0-3}.png` | 120x128 | 4 | New | Axe head on the ground, hands on the handle. Wipes his brow. |
| `farmerIdle{0-3}.png` | 120x128 | 4 | New | Sickle at his side. Pushes his hat back. |
| `farmhandIdle{0-3}.png` | 120x128 | 4 | New | Leans on the pitchfork. Shifts his weight. |
| `ironMinerIdle{0-3}.png` | 98x128 | 4 | New | Pickaxe on his shoulder. Lamp flickers. |
| `rockMinerIdle{0-3}.png` | 98x128 | 4 | New | Leans on the pickaxe. Stretches his neck. |
| `builderIdle{0-3}.png` | 98x128 | 4 | New | Mallet in his belt, hands on hips. Nods. |
| `hunterIdle{0-3}.png` | 132x128 | 4 | New | Bow lowered. Looks round. |
| `foragerIdle{0-3}.png` | 132x128 | 4 | New | Hands folded. Adjusts the hood. |
| `artisanIdle{0-3}.png` | 132x128 | 4 | New | Hammer hanging. Rubs his beard. |
| `townGuardIdle{0-3}.png` | 160x128 | 4 | New | Spear upright, shield at his side. Turns his head. |
| `townArcherIdle{0-3}.png` | 160x128 | 4 | New | Bow lowered. Touches the quiver. |
| `townKnightIdle{0-3}.png` | 160x128 | 4 | New | Sword point on the ground, hands on the hilt. Helmet turns. |
| `townFarmerIdle{0-3}.png` | 160x128 | 4 | New | Sickle at his side. Pushes his hat back. |
| `townMinerIdle{0-3}.png` | 160x128 | 4 | New | Leans on the pickaxe. Wipes his brow. |
| `townPriestIdle{0-3}.png` | 160x128 | 4 | New | Cross held to his chest. Bows his head. |
| `townHeraldIdle{0-3}.png` | 160x128 | 4 | New | Horn at his hip. Straightens up. |

### D1. The player hero

The hero can fall, dodge, kick, cast spells, build and gather, but has no pictures for it: the game plays a weapon swing or a still pose. Folder: `client/public/hero-sprites/extra/`. Attach one frame of the hero in each outfit; **face, hair, body and clothes must match it exactly**.

This group has its own measurements: canvas **320x256**, the hero 89 px tall when standing, feet on the line **y = 163**, body centred on **x = 152**, facing right. Empty hands unless the row says otherwise, no shield. Complete painted figures only, never loose parts. Make the four outfits as four rows of one sheet: **t0** linen shirt and trousers, **t1** mail shirt without a helmet, **t2** reinforced mail, **t3** full steel plate.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `t0-fall{0-4}.png` | 320x256 | 5 | New | Linen. 0 struck, bent back. 1 knees buckle. 2 falling forward on one arm. 3 hits the ground. 4 lying on the side, eyes closed (this frame stays). |
| `t0-rise{0-3}.png` | 320x256 | 4 | New | Linen. Follows `fall`. 0 pushes up on both arms. 1 on one knee, head down. 2 half up, hand on the knee. 3 standing. |
| `t0-dodge{0-4}.png` | 320x256 | 5 | New | Linen. Low roll to the right. 0 crouches. 1 dives, hands down. 2 rolled up in a ball. 3 comes out on one knee. 4 standing, ready. |
| `t0-kick{0-3}.png` | 320x256 | 4 | New | Linen. 0 weight on the back leg, knee drawn up. 1 leg stretched out to the right at waist height. 2 leg pulled back. 3 both feet down. |
| `t0-cast{0-5}.png` | 320x256 | 6 | New | Linen. 0 hands together at the chest. 1 hands drawn back to the left hip. 2 arms raised. 3 both palms thrust to the right. 4 holds it, leaning in. 5 arms down. **No light or magic drawn**; the game adds it. |
| `t0-build{0-5}.png` | 320x256 | 6 | New | Linen. Holds a wooden-handled iron hammer in all six. 0 hammer at the hip. 1 raised to the shoulder. 2 raised over the head. 3 halfway down. 4 strikes at knee height in front. 5 bounces back. |
| `t0-gather{0-4}.png` | 320x256 | 5 | New | Linen. 0 bends down. 1 on one knee, reaching to the ground. 2 pulls something loose, hand closed. 3 puts it in the bag at the hip. 4 standing up. |
| `t1-fall{0-4}.png` | 320x256 | 5 | New | Mail shirt. 0 struck, bent back. 1 knees buckle. 2 falling forward on one arm. 3 hits the ground. 4 lying on the side, eyes closed (this frame stays). |
| `t1-rise{0-3}.png` | 320x256 | 4 | New | Mail shirt. Follows `fall`. 0 pushes up on both arms. 1 on one knee, head down. 2 half up, hand on the knee. 3 standing. |
| `t1-dodge{0-4}.png` | 320x256 | 5 | New | Mail shirt. Low roll to the right. 0 crouches. 1 dives, hands down. 2 rolled up in a ball. 3 comes out on one knee. 4 standing, ready. |
| `t1-kick{0-3}.png` | 320x256 | 4 | New | Mail shirt. 0 weight on the back leg, knee drawn up. 1 leg stretched out to the right at waist height. 2 leg pulled back. 3 both feet down. |
| `t1-cast{0-5}.png` | 320x256 | 6 | New | Mail shirt. 0 hands together at the chest. 1 hands drawn back to the left hip. 2 arms raised. 3 both palms thrust to the right. 4 holds it, leaning in. 5 arms down. **No light or magic drawn**; the game adds it. |
| `t1-build{0-5}.png` | 320x256 | 6 | New | Mail shirt. Holds a wooden-handled iron hammer in all six. 0 hammer at the hip. 1 raised to the shoulder. 2 raised over the head. 3 halfway down. 4 strikes at knee height in front. 5 bounces back. |
| `t1-gather{0-4}.png` | 320x256 | 5 | New | Mail shirt. 0 bends down. 1 on one knee, reaching to the ground. 2 pulls something loose, hand closed. 3 puts it in the bag at the hip. 4 standing up. |
| `t2-fall{0-4}.png` | 320x256 | 5 | New | Reinforced mail. 0 struck, bent back. 1 knees buckle. 2 falling forward on one arm. 3 hits the ground. 4 lying on the side, eyes closed (this frame stays). |
| `t2-rise{0-3}.png` | 320x256 | 4 | New | Reinforced mail. Follows `fall`. 0 pushes up on both arms. 1 on one knee, head down. 2 half up, hand on the knee. 3 standing. |
| `t2-dodge{0-4}.png` | 320x256 | 5 | New | Reinforced mail. Low roll to the right. 0 crouches. 1 dives, hands down. 2 rolled up in a ball. 3 comes out on one knee. 4 standing, ready. |
| `t2-kick{0-3}.png` | 320x256 | 4 | New | Reinforced mail. 0 weight on the back leg, knee drawn up. 1 leg stretched out to the right at waist height. 2 leg pulled back. 3 both feet down. |
| `t2-cast{0-5}.png` | 320x256 | 6 | New | Reinforced mail. 0 hands together at the chest. 1 hands drawn back to the left hip. 2 arms raised. 3 both palms thrust to the right. 4 holds it, leaning in. 5 arms down. **No light or magic drawn**; the game adds it. |
| `t2-build{0-5}.png` | 320x256 | 6 | New | Reinforced mail. Holds a wooden-handled iron hammer in all six. 0 hammer at the hip. 1 raised to the shoulder. 2 raised over the head. 3 halfway down. 4 strikes at knee height in front. 5 bounces back. |
| `t2-gather{0-4}.png` | 320x256 | 5 | New | Reinforced mail. 0 bends down. 1 on one knee, reaching to the ground. 2 pulls something loose, hand closed. 3 puts it in the bag at the hip. 4 standing up. |
| `t3-fall{0-4}.png` | 320x256 | 5 | New | Steel plate. 0 struck, bent back. 1 knees buckle. 2 falling forward on one arm. 3 hits the ground. 4 lying on the side, eyes closed (this frame stays). |
| `t3-rise{0-3}.png` | 320x256 | 4 | New | Steel plate. Follows `fall`. 0 pushes up on both arms. 1 on one knee, head down. 2 half up, hand on the knee. 3 standing. |
| `t3-dodge{0-4}.png` | 320x256 | 5 | New | Steel plate. Low roll to the right. 0 crouches. 1 dives, hands down. 2 rolled up in a ball. 3 comes out on one knee. 4 standing, ready. |
| `t3-kick{0-3}.png` | 320x256 | 4 | New | Steel plate. 0 weight on the back leg, knee drawn up. 1 leg stretched out to the right at waist height. 2 leg pulled back. 3 both feet down. |
| `t3-cast{0-5}.png` | 320x256 | 6 | New | Steel plate. 0 hands together at the chest. 1 hands drawn back to the left hip. 2 arms raised. 3 both palms thrust to the right. 4 holds it, leaning in. 5 arms down. **No light or magic drawn**; the game adds it. |
| `t3-build{0-5}.png` | 320x256 | 6 | New | Steel plate. Holds a wooden-handled iron hammer in all six. 0 hammer at the hip. 1 raised to the shoulder. 2 raised over the head. 3 halfway down. 4 strikes at knee height in front. 5 bounces back. |
| `t3-gather{0-4}.png` | 320x256 | 5 | New | Steel plate. 0 bends down. 1 on one knee, reaching to the ground. 2 pulls something loose, hand closed. 3 puts it in the bag at the hip. 4 standing up. |

### D2. Villagers walking

The villagers walk with 3 frames: step, passing, step. The second passing frame is missing, so they limp. Folder: `client/public/sprites/npc-variants/`. Attach frames 0 to 2 of the same villager and direction. One file each, 64x80, feet 4 px above the bottom edge, 72 px tall at most. Looks: 0 grey-haired woman in a red dress, 1 bearded man in green, 2 dark-haired woman in blue with a brown apron, 3 brown-haired youth in a grey cloak. Directions: n back, e right, s front, w left.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `npc-variants/0_n_3.png` | 64x80 | 1 | New | Look 0, from behind: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/0_e_3.png` | 64x80 | 1 | New | Look 0, walking right: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/0_s_3.png` | 64x80 | 1 | New | Look 0, from the front: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/0_w_3.png` | 64x80 | 1 | New | Look 0, walking left: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/1_n_3.png` | 64x80 | 1 | New | Look 1, from behind: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/1_e_3.png` | 64x80 | 1 | New | Look 1, walking right: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/1_s_3.png` | 64x80 | 1 | New | Look 1, from the front: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/1_w_3.png` | 64x80 | 1 | New | Look 1, walking left: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/2_n_3.png` | 64x80 | 1 | New | Look 2, from behind: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/2_e_3.png` | 64x80 | 1 | New | Look 2, walking right: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/2_s_3.png` | 64x80 | 1 | New | Look 2, from the front: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/2_w_3.png` | 64x80 | 1 | New | Look 2, walking left: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/3_n_3.png` | 64x80 | 1 | New | Look 3, from behind: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/3_e_3.png` | 64x80 | 1 | New | Look 3, walking right: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/3_s_3.png` | 64x80 | 1 | New | Look 3, from the front: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |
| `npc-variants/3_w_3.png` | 64x80 | 1 | New | Look 3, walking left: legs passing each other, the **other** foot lifted than in frame 1, arms swung the other way. |

### E1. Boats

Seen **straight from above**, bow pointing **right**. The hull is exactly the finished boat (attach it: `rowboat.png` and so on), the same in every frame. Folder: `client/public/sprites/boats/`. Centred on the canvas. No water is drawn in the boat pictures.

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `boats/rowboatRow{0-3}.png` | 80x72 | 4 | New | The 80x38 rowboat in the middle, two oars out over the sides. 0 oars forward, blades out of the water. 1 blades dip in, slanted forward. 2 oars straight out. 3 oars swept back. |
| `boats/fishingBoatSail{0-3}.png` | 104x46 | 4 | New | Only the sail moves: its curve runs from front to back in four steps. Nets and barrels stay still. |
| `boats/riverBargeMove{0-3}.png` | 158x82 | 4 | New | The 158x58 barge in the middle. Two long poles, one on each side, push in turn: 0 left forward, 1 left back, 2 right forward, 3 right back. |
| `boats/seaShipSail{0-3}.png` | 198x96 | 4 | New | Only the sails and the pennant move, filling and slackening in four steps. Ropes and deck stay still. |
| `boats/pirateShipSail{0-3}.png` | 198x96 | 4 | New | The same movement with the pirate ship's dark sails. |
| `boats/rowboatSink{0-3}.png` | 80x38 | 4 | New | One time only. 0 half full of water. 1 tipped to one side. 2 keel up. 3 two oars and a plank floating. |
| `boats/fishingBoatSink{0-3}.png` | 104x46 | 4 | New | One time only. 0 deck awash at the stern, a hole in the side. 1 stern under, planks loose. 2 only bow and mast tops above water. 3 a few floating planks and a barrel. |
| `boats/riverBargeSink{0-3}.png` | 158x58 | 4 | New | One time only. 0 deck awash at the stern, a hole in the side. 1 stern under, planks loose. 2 only bow and mast tops above water. 3 a few floating planks and a barrel. |
| `boats/seaShipSink{0-3}.png` | 198x96 | 4 | New | One time only. 0 deck awash at the stern, a hole in the side. 1 stern under, planks loose. 2 only bow and mast tops above water. 3 a few floating planks and a barrel. |
| `boats/pirateShipSink{0-3}.png` | 198x96 | 4 | New | One time only. 0 deck awash at the stern, a hole in the side. 1 stern under, planks loose. 2 only bow and mast tops above water. 3 a few floating planks and a barrel. |
| `boats/boatWake{0-3}.png` | 128x64 | 4 | New | The trail behind a boat moving right: a V of white foam, open to the left, its point in the middle of the right edge. The foam breaks up and moves to the left. Half see-through is allowed here. |

### E2. Smoke

| File | Size px | Frames | Status | What to draw, frame by frame |
|---|---|---|---|---|
| `chimneySmoke{0-5}.png` | 64x96 | 6 | New | Thin wood smoke from a chimney; its foot is at the bottom centre. Two or three soft grey-white puffs that rise, widen and drift right; loops without a jump. Half see-through is allowed. No chimney drawn. |

## 4. Do not make these

These were checked and are good: the walks and attacks of the archer, militia, wolf, goblin, goblin crossbowman, bandits, orc, ogre, skeleton, dark shaman, giant spider, half-latch and trader wagons; the work movements of the lumberjack, farmer, miners, artisan, builder, hunter and forager; rabbit, crow, frog, campfire, torch, lantern and smithy; the hero's weapon and tool movements; farm animals; all spell and hit effects; the seven town folk's walks and attacks; and every mini game.
