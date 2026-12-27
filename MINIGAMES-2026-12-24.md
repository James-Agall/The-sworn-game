# Mini games (Phase 7b), 2026-12-24

Copied from the Claude Doc "Sworn work queue" (https://claude.ai/artifact/32yahhzgFrMBGNo4ZdeACC, Phase 7b, as read Dec 24). Branch minigames-2026-12-24, worktree the-sworn-game-minigames, from queue-2026-12-19 at f2d6dbaa. Not merged, pushed or deployed.

## How it is built
- shared/src/minigames: engine.ts (seeded rounds on a fixed step, input log, replay, bonus and falloff), parts.ts (rhythm, needle, heat, tracing, shaping), one file per game, index.ts (the list).
- client/src/minigames: overlay.ts (the window), draw.ts (shared drawings), one drawing per game, views.ts (the list).
- server/src/minigames: index.ts (sessions, pause, score check), rewards.ts (what each game needs and pays), save.ts (kept with the clan).
- Tests: server/mini-<game>-test.mts on the bench in server/mini-lab.mts; client/mini-views-test.mjs draws every game.

## Progress
- [x] Q7b.1 Mini game frame
- [x] Q7b.2 Tavern kitchen
- [x] Q7b.3 Tavern games
- [x] Q7b.4 Bakery
- [x] Q7b.5 Brewery
- [x] Q7b.6 Dairy
- [x] Q7b.7 Harvest and sowing
- [x] Q7b.8 Milking
- [x] Q7b.9 Shearing
- [x] Q7b.10 Truffle hunt
- [x] Q7b.11 Orchard
- [x] Q7b.12 Stables
- [x] Q7b.13 Felling
- [x] Q7b.14 Hunting
- [x] Q7b.15 Foraging
- [x] Q7b.16 Net hauling (2026-12-27, on queue-2026-12-19)
- [x] Q7b.17 Mining
- [x] Q7b.18 Quarry
- [x] Q7b.19 Panning
- [x] Q7b.20 Charcoal clamp
- [x] Q7b.21 Bloomery
- [x] Q7b.22 Forge
- [x] Q7b.23 Shaping
- [x] Q7b.24 Joinery
- [x] Q7b.25 Carving
- [x] Q7b.26 Tailoring
- [x] Q7b.27 Gem cutting
- [x] Q7b.28 Striking
- [x] Q7b.29 Training yard
- [x] Q7b.30 Archery Range
- [x] Q7b.31 Siege engines
- [x] Q7b.32 Gate watch
- [x] Q7b.33 Healer’s tent
- [x] Q7b.34 Haggling
- [x] Q7b.35 Bell ringing
- [x] Q7b.36 Festival games

## End of phase checks
- Full suite (325 files, four parts at once): green but for three tests that fail on the untouched base too: data-templates (save hashes), settlements (gate at night), wagons (wood at dawn). Three more slipped under load and passed when run alone (animals, creative, cavalry-siege). raid-morale fails now and then, on the base as well.
- Speed scene: avg 3.99 ms, p95 6.27 ms, max 41.45 ms (one spike; another session was busy on the machine). Before: 3.86 / 6.17 / 12.65.
- Played in a real browser: client/minigames-smoke.mjs. One review pass, its findings fixed.

## Left out, and why
- Q7b.16 Net hauling: skipped on the branch, for it needs the Dock (Q4c.1); built after the merge.
- Q7b.2: the dishes are the game's own, since visitors' meals (Q7.1) are not built; no second cook in co-op (a round belongs to one player).
- Q7b.3: no quest hooks among the rumours (Q7.11 is not built).
- Q7b.26 and Q7b.27: no dyed-cloth order from nobles (no dye vat) and no jewellery trade to rich towns (Q7.8 is not built).
- Q7b.10: truffles are sold through hunters' and farmers' stores.
- Q7b.29: the training yard only; there is no Hall of the Sworn.
- Q7b.31: ram and catapult; there is no ballista.
- Q7b.32: scouts and smugglers exist only inside the game, not as people walking up to the gate.
- Q7b.33: the medicine chest only; the camp tent waits for campaigns.
- Q7b.34: keepers' own stores; there is no Bazaar or Trading Post.
- Q7b.35: there is no faith, so a good peal pleases devout villagers instead; every seventh day and any festival counts as a holy day.
- Q7b.36: archery, strength, sparring, joust and harvest race; the fishing contest waits for Q7.4.

## The plan
Added Dec 21 by James: a mini game for each interesting work building, for depth like fishing. Q7b.1 builds the frame; the other 35 games reuse it. It comes after Phase 7, because the tavern kitchen needs Q7.1’s visitor meals and the fishing contest needs Q7.4. The playtests and the itch.io upload still come last.
Every mini game is optional. Villagers keep doing the job at today’s rate, and the hero playing lifts the result above that. Q7b.1 builds these rules in:
- A round lasts one to two minutes and starts with E at the building’s craft block (shared/src/workplaces.ts). A “Let the workers do it” button always sits beside Start.
- The score (0 to 100) maps to the grades that exist (Poor, Good, Fine in QUALITY_GRADES, shared/src/progression.ts) or to a yield bonus of at most +50%. A perfect round helps but is never needed.
- The hero’s skill in that work (the profession XP in server/src/work.ts) widens the timing windows, and playing earns that XP.
- The bonus falls off after a few rounds a day at one building, so it can’t be farmed (the same idea as the festival buy-low fix).
- The difficulty setting (Q6.4) sets window sizes, with a hold-to-assist option.
- The server checks each score against the round’s seed, so co-op (Q7.9) can’t fake one, and every game has a seeded test.
- The world pauses during a round in single player (James, Dec 21), so a raid can’t land mid-round. In co-op it keeps running, and a raid warning pulls the player out of the round.

### Q7b.1
Mini game frame (size L): one overlay in the craft window’s parchment style (client/src/craftWindow.ts) with shared parts (timing bar, rhythm track, mouse tracing, aim and power, sorting, shaping to an outline). The server sends a round seed, checks the score and pays the reward through the building’s own output

Done when: A test game runs from Start to reward in a seeded run; the +50% cap and the daily falloff hold

### Q7b.2
Tavern kitchen (L), Overcooked style: visitors’ orders come in as tickets with a patience timer. Fetch from the stores shelf, chop (hold E), cook at the hearth, plate and serve; burnt or late dishes cost reputation. Innkeeper villagers work beside you, and a co-op friend can take the other station. Pays gold per order plus tips; reputation raises the visitor cap and room bookings (server/src/visitors.ts). Dishes come from Q7.1 and give no buffs

Done when: A seeded evening serves 10 orders; good play earns more than the workers alone; reputation moves visitor numbers

### Q7b.3
Tavern games (M): dice and a card game against townsfolk for small gold stakes, a few wagers a night. Each opponent bluffs by their traits (shared/src/npcStats.ts). A win, or buying a round, gets a rumour: the next raid’s direction, a town’s prices or a quest hook (Q7.11)

Done when: Rumours come true in seeded runs; stakes stay capped

### Q7b.4
Bakery (S): knead to a rhythm, then pull each loaf from the oven when it’s golden (several loaves, each on its own clock). The grade sets the buff meal’s strength (Q7.1)

Done when: Grade changes the buff in a test

### Q7b.5
Brewery (S): keep the mash in a heat band with wood and bellows, then add hops at the right moment. Better ale sells higher at the Tavern; a bad batch sours

Done when: Ale grade follows the score

### Q7b.6
Dairy (S): cut the curd along a grid with the mouse and press it, then turn wheels on the cellar rack over the days; a well-turned wheel ages a grade up

Done when: A turned wheel ends a grade higher

### Q7b.7
Harvest and sowing (Barn and growing zones, M), Hay Day style (James, Dec 21): walk through the ripe field swinging the scythe, and every stalk the swing sweeps over falls at once, so a whole field goes down in seconds. Then walk the bare rows scattering seed by hand to replant them. Bonus grain comes from cutting cleanly and quickly with no stalks missed, and even sowing with no gaps gives a better next crop. Villagers still reap and sow the same fields without the hero

Done when: In a seeded field, the hero cuts and resows it faster than villagers; a clean, quick cut yields more grain; gaps left in sowing show as thin patches in the next crop

### Q7b.8
Milking (Livestock Barn, S): alternate keys in time; rushing drops the cow’s mood. More milk for the Dairy

Done when: Mood and milk follow the score

### Q7b.9
Shearing (Sheep Pen, S): trace round the fleece with the mouse without nicking the sheep. A whole fleece is Fine wool for the Tailor

Done when: A whole fleece gives Fine wool

### Q7b.10
Truffle hunt (Pig Sty, M): lead a pig into nearby woods, follow its snuffling (warmer, colder) and dig before it eats the find. Truffles are a new luxury good that rich towns pay well for

Done when: Truffles appear in seeded woods and sell at markets

### Q7b.11
Orchard (Orchard Lodge, S): shake branches and catch fruit in a basket, letting rotten fruit and wasps fall

Done when: Bonus fruit follows the score

### Q7b.12
Stables (M): break a wild horse by leaning against its bucking, then ride a ring-and-quintain course with a lance. Cavalry trained this way start with more XP; the course is also the joust (Q7b.36)

Done when: Trained cavalry carry the XP bonus

### Q7b.13
Felling (Lumberjack, S): cut the notch to choose where the tree falls, then chop in rhythm. A fall onto the cart path saves hauling; a fall onto a building or a person is a mishap. Bonus wood, which James wanted more of

Done when: Bonus wood and mishaps happen in a test

### Q7b.14
Hunting (Hunter’s Hut, M): read tracks, keep downwind of the wind arrow, creep close and take one clean shot. A clean kill gives a Fine hide and more meat; a wounded animal runs

Done when: Clean and wounded outcomes both show in a seeded hunt

### Q7b.15
Foraging (Forager’s Hut, S): pick herbs and mushrooms in a patch of undergrowth among look-alikes; a poisonous pick spoils the basket. Herbs feed the infirmary and the healer’s tent

Done when: Herbs from the game reach the infirmary

### Q7b.16
Net hauling (Dock, Q4c.1, S): pull the net in time with the swell. Hand and rod fishing keep Q7.4’s timing game

Done when: Net catches follow the score

### Q7b.17
Mining (Mine, M): strike weak spots by reading the cracks, follow the vein for bonus ore, and set a timber prop before the roof gives. Breaking into a nest starts the infestation fight on layer 2 and below (shared/src/mines.ts)

Done when: Bonus ore and a nest fight both show in a seeded mine

### Q7b.18
Quarry (S): read the grain, set wedges along a line and strike. A clean split gives bonus stone and a cut block for the Mason

Done when: A clean split gives the bonus

### Q7b.19
Panning (Stamp Mill, S): swirl the pan with the mouse and wash off the sand without losing the flakes. Bonus gold dust and washed tin

Done when: Bonus dust follows the score

### Q7b.20
Charcoal clamp (Charcoal Burner, S; James chose to keep it, Dec 21): cover the clamp with turf and read the smoke. Thick white means it’s charring, thin blue means it’s done, and a flame means plug a vent fast. More charcoal from the same wood

Done when: Good play gets more charcoal from the same wood in a seeded burn; an unplugged flame loses wood

### Q7b.21
Bloomery (M): pump the bellows to hold the heat by the flame’s colour, then hammer the slag out of the bloom. The blast furnace’s steel needs a tighter band

Done when: Bloom and steel grades follow the score

### Q7b.22
Forge (Blacksmith, M): heat to the right colour, strike the glowing marks on the beat and quench on time. Gear comes out Poor, Good or Fine; Fine steel still adds its tier bonus

Done when: Gear grade follows the score

### Q7b.23
Shaping (Kiln and Glassworks, M): at the Kiln, centre the clay on the wheel and pull the walls to an outline; at the Glassworks, blow (hold) and turn (mouse) the glass to an outline. Grades pots, tableware, bottles and panes

Done when: Both use one shaping part; grades follow the score

### Q7b.24
Joinery (Carpenter’s Shop, S): saw along the line in rhythm and fit the joint. Better furniture makes house upgrades more comfortable

Done when: Furniture grade follows the score

### Q7b.25
Carving (Mason’s Yard, S): tap the marked points of a block in order without cracking it. Fine statues and decor raise happiness

Done when: Fine decor raises happiness in a test

### Q7b.26
Tailoring (Tailor Shop, M): lay the pattern pieces on the cloth like a packing puzzle (less waste, more garments), then sew the seam in time. Fine clothes keep warmer in winter and sell higher; a noble’s order can ask for a colour mixed at the dye vat

Done when: Waste and grade follow the play; Fine coats beat the cold better

### Q7b.27
Gem cutting (Jewellers workshop, M): cut facets at chosen angles to bring out a gem’s sparkle. Fine jewellery sells to rich towns (Q7.8)

Done when: Price follows the sparkle score

### Q7b.28
Striking (Mint, S): line up the die and strike once. A clean strike makes Good or Fine coins (x1.25 or x1.5 gold, already in the code)

Done when: Coin grade follows the strike

### Q7b.29
Training yard (Militia Camp and Hall of the Sworn, M): spar with the sergeant: read the swing, parry and counter with the current combat (parry, shove, guardbreak). Soldiers who train with the hero that day get bonus XP

Done when: Bonus XP lands on that day’s trainees

### Q7b.30
Archery Range (S): shoot at the butts with wind and distance. Archers who train with the hero get bonus XP; the same game is the festival archery contest

Done when: Wind and distance change the hits

### Q7b.31
Siege engines (Siege Workshop and sieges, M): aim the catapult and ballista yourself during a siege (angle, power, wind), and fit the parts in the workshop for a faster build (server/src/siege.ts)

Done when: Hero shots hit in a seeded siege; the fitted build is faster

### Q7b.32
Gate watch (City Watch, M): at the gate, check visitors and caravans against a notice (a wanted face, banned goods, a forged seal) and let them in or turn them away. Catching a raid scout delays the raid; catching a smuggler brings a fine. Needs a new visitor kind, since scouts and smugglers don’t exist yet

Done when: A caught scout delays a seeded raid

### Q7b.33
Healer’s tent (infirmary and campaign camps, M): after a battle the wounded come in with timers; match the treatment (bandage, splint, herbs) to the wound. More treated troops survive. Builds on the infirmary’s herbs and Phase 4b’s camps

Done when: More troops survive with good play

### Q7b.34
Haggling (Bazaar, Trading Post and traders, S): offer and counter while watching the merchant’s mood, and walk away to bluff. It replaces the single roll in haggleChance (shared/src/shops.ts) for the hero; speech and trading levels widen the deal, and the price limits keep the no-profit-loop rule

Done when: No buy-and-sell loop makes a profit

### Q7b.35
Bell ringing (Church, S): ring the changes, a memory sequence that grows, on a holy day or at a festival. Good ringing raises happiness and faith

Done when: Happiness follows the score

### Q7b.36
Festival games (M): the archery, strength and sparring contests use the hero’s mini games (Q7b.29, Q7b.30) instead of stats and luck. Add jousting (Q7b.12), a fishing contest (Q7.4) and a harvest race (Q7b.7). Villagers keep scoring by stats. Prizes are the purse, renown and recruits

Done when: Each contest runs in a seeded festival

James’s choices for this phase are settled (Dec 21): the world pauses in single player, and the charcoal clamp game (Q7b.20) stays.
Skipped, because there’s little to decide or another game covers them: Mill (its flour grade shows through the Bakery game), Smokehouse and Salt Works (wait-and-watch; the Brewery’s heat game covers the idea), Clay Pit (plain digging), Chicken Coop (collecting eggs is already one press of E), Cellar (storage, no workers), Builders’ Guild (builders work many sites at once), Town Center and Keep (the court already gives petitions), Ward Stone (the bishop only keeps vigil), houses, and the retired Foundry, Hemp Field and pastures.
