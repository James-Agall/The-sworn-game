# Crafting rework (agreed with James, 2026-12-10)

Reference: Stonehearth "Carpenter Crafting Orders" window. Keep the game's own parchment style, not Stonehearth's.

## Step 1: militia gear, farm crews, stone axe
- Tier 1 militia take whatever is in stock: weapon only, armour only, both or neither (today both are required, else
  unarmed). Cancel / death / disband return exactly what was taken. Higher levels and other soldiers still need the full set.
- Each barn keeps a small full-time crew (start: 1 farmer per barn, named constant). At planting and harvest, free
  villagers are called in automatically to growing zones. Building carries on during harvest: 1-2 free villagers stay on
  building sites when there are any. Respect work priorities a player set to off.
- A farmer with nothing to do walks home (their house; else the barn) and waits there, returning when work appears.
- Stone axe: still knappable by hand, and also a Mason's Yard recipe so villagers can make it.

## Step 2: crafting window and shared orders
- The Craft button (Shift+C) opens one window with a tab per crafter (every workshop type with recipes), grouped Craft /
  Metal / Food. Unbuilt workshops: greyed, saying what building them needs. Clicking a workshop in the world opens its tab.
- Left: search box and an item icon grid grouped by category (greyed = cannot make yet). Right: card with description,
  ingredients have / need, the trade tool needed, Make N and Keep N buttons. Bottom: workshop and level requirement.
  Views: Recipes and Orders (reorder, cancel, progress, why stuck). Show crafter count and level per tab. Game keeps running.
- Orders are ONE list per trade, shared by all workshops of that type; carry existing per-building orders over.
- Crafters keep auto-crafting; player orders take priority. An order blocked on materials does not stop other work.

## Step 3: four gear tiers, carpenter weapons, tailor armour
| Tier | Material | Made by | Damage dealt | Damage taken |
|---|---|---|---|---|
| 1 | wooden spear / leather (from hides) | Carpenter / Tailor | +10% | -10% |
| 2 | bronze | Blacksmith (anvil 1) | +20% | -15% |
| 3 | iron | Blacksmith (anvil 2) | +40% | -30% |
| 4 | steel (best forge) | Blacksmith (anvil 3) | +70% | -45% |
Metal gear keeps today's strength and today's forge requirement. Troop levels still need the same METALS as today
(militia level 1: any tier 1 or 2; level 2: iron; level 3: steel). Convert stored and worn gear in existing saves
(old 1 -> 2, 2 -> 3, 3 -> 4). First weapons deliberately no longer need Kiln -> Bloomery -> Blacksmith; nothing else
about that chain changes. `scripts/progression-audit.mts` must stay green.

## Step 4: furniture upgrades houses
- Carpenters make bed, table, chair, chest, shelf. Upgrading consumes them and they appear inside the house.
- House -> level 2: 2 beds, 1 table, 2 chairs, 10 wood, 10 rock. Level 2 -> 3: 1 bed, 1 chest, 1 shelf, 40 wood,
  20 rock, 2 clothes. Missing pieces are listed with a button that orders them from the carpenters.
- Already-upgraded houses stay as they are.

## Step 5: craft at the blocks
- The hero crafts only by going inside a workshop and using its crafting block (the window then offers "Make it myself").
  Every workshop type with recipes needs a usable block. Exception: the stone axe by hand anywhere.
- Rule: a solo hero must still be able to make every recipe.

## Rules
One branch per work stream; explicit paths when staging; no push; never touch ports 8080/5173, ~/colony2d-live or
~/sworn-saves. Tests: `npm test -- <name>` from the repo root, `npm run smoke`, tsc in server/ and client/.
Ask James before updating the live game.

## Status
(append per step)
- 2026-12-10 step 5 (branch craft-step5-2026-12): the hero crafts only inside a workshop, beside its crafting block
  (server: herolife.ts personalStation is the interior workstation only; outside, beside the building, is refused with
  "go inside your <workshop> and use its <block>", shared/src/workplaces.ts craftWhere / craftBlockOf). The stone axe is
  the only hand recipe and stays knappable anywhere. Cooking too: inside an own hall / house / tavern / bakery /
  smokehouse, at its hearth or oven (cooking.ts). Forager's Hut joins STATION_SKILL (foraging) so the hero can dry herbs:
  every recipe now has a hero workshop. A workshop's ground floor without its block (an edit, a cleared prop: no path
  does this today) gets it back on free reachable floor (interiors.ts withCraftBlock). The block's batch list gains
  "Crafting window (recipes and orders)"; the window's "Make it myself" is enabled only while inside that trade's
  workshop, else greyed with where to go. The batch list stays the full list (forge tiers, artisan, story rows are not in
  the window). Test hook `interior {atBlock}`. Tests: craft-blocks (new: every recipe at every workshop / level /
  layout, removed block, refusals, stone axe, cooking); gear-tiers, player-workstations, smoke, farming-regression moved
  the hero inside.
- 2026-12-10 step 4 (branch furniture-2026-12): Carpenter recipes bed / table / chair / chest / shelf (wood only; new
  `Recipe.orderOnly`: made only for a Make / Keep order, never auto-crafted; crafting window group "Furniture", icons are
  the interior sprites). `HOUSE_UPGRADE_FURNITURE` (shared progression.ts): level 2 takes 2 beds, a table, 2 chairs
  (HOUSE_UPGRADE_COSTS[0] now 10 wood + 10 rock), level 3 a bed, a chest, a shelf (40 wood, 20 rock, 2 clothes; the 4
  roof tiles are still only kept). Taken at placement; missing pieces refuse the upgrade with a message. Building panel:
  each piece with have / need / on order and an Order button (a Make order on the Carpenter's list via `setTradeOrder`),
  plus a note when there is no Carpenter's Shop, no tool or nobody posted. The pieces used up are kept per house
  (`houseFurniture`, saved) and set inside it along the walls (interiors.ts); houses upgraded earlier have none and look
  as before. Not required under unlock-all / creative (the older suites). Nothing AI-driven upgrades houses (checked: only
  the player's Upgrade button / House-on-House placement; home lots build new houses only). Test `house-furniture`
  (new); pottery / economy-goods / upgrades-church / houses-barns-castles updated for the new cost.
- 2026-12-10 step 3 (branch gear-tiers-2026-12): EQUIP_TIERS 3 -> 4 (shared/src/protocol.ts). Tier 1 wooden spear
  (Carpenter's Shop: 3 wood, stone axe kept, cap 8) and leather armour (Tailor Shop: 3 hides, cap 6), new ItemIds whose
  output goes straight into the armoury stock tier 1 (server/src/progression.ts GEAR_ITEMS: their item count IS that
  stock, so caps, orders and the window work); crafting-window group "Weapons and armour" (Recipe.category "arms").
  Multipliers +10/20/40/70% and -10/15/30/45%. Blacksmith forges level + 1 (bronze 2, iron 3, steel 4), same costs, same
  smith levels. Troops need the same metals (TROOP_LEVEL_GEAR_TIER [2,3,4]); basic militia take T2 then T1 per slot.
  Loot / drops stay bronze-steel (weights [0, .5, .35, .15], drops tier 2); companions and recruits start at T2.
  Saves write `gearTiers: 4`; older saves load with stock, worn, in-training and companion gear shifted up one, once
  (forge queues are not saved, so nothing ordered needed converting). Hero pack items keep their own tier 1-3 (bronze /
  iron / steel) = stock tier + 1 (deposit / take); the hero cannot withdraw tier 1. Tier-1 leather units show the base
  sprite with a brown ring (the tier art is bronze / iron / steel). Test: gear-tiers (new); updated older suites that
  assumed bronze = tier 1.
- 2026-12-10 step 2 (branch craft-window-2026-12): crafting window `client/src/craftWindow.ts` (+ `.css`): Craft button /
  Shift+C / workbench / clicking a workshop (and a "Crafting orders" button in its building panel) open it; tab per trade
  grouped Craft / Metal / Food with crafter count and best level (unbuilt greyed, tooltip says what building one needs);
  Recipes view (search, icon grid by the new `Recipe.category`, lettered chip when an icon is missing, card with
  have/need, trade tool, Make N / Keep N, "Make it myself" = the existing heroCraft path); Orders view (move up/down,
  cancel, progress bar, status saying why stuck); footer with workshop and level requirement. Server: `progress.tradeOrders`
  (one list per workshop type per clan, saved; old per-building `orders` merged in on load: Make adds up, Keep takes the
  largest, auto / finished rows dropped); orders before auto-crafting, blocked ones skipped, units in progress at any
  workshop count so several workshops never over-produce; a finished Make order leaves the list; new `setTradeOrder`
  message (old `setStationOrder` maps to it); progression snapshot gains `trades`. Changed behaviour: "Make 0" now
  cancels (it used to switch a recipe off at that building). Tests: `trade-orders` (new), `station-orders` (updated).
  Screens: `docs/screens/craft-window-{recipes,orders,unbuilt}.png` (1366x768). The old Crafting page in the
  Progression book is still there.
- 2026-12-10 step 1 built (branch craft-step1-2026-12, not merged). Militia: tier 1 trainees take a T1 weapon and / or
  T1 armour on their own; Training stores the tiers taken; cancel, death in training and disbanding hand back exactly
  those (test militia-gear). Stone axe: hand recipe kept, plus a Mason's Yard recipe (needs the wooden mallet, cap 1,
  so the hand recipe also stops at 1 in store) (test stone-axe-mason). Farms: BARN_FULLTIME_FARMERS = 1 at every Barn
  level; old fields keep their level's room (BARN_FARMERS_BY_LEVEL x FIELDS_PER_FARMER) while staffed; while a clan
  has CROP_RUSH_MIN_JOBS (4) open till / sow / harvest zone jobs, free villagers with farming on are called in and
  builders beyond HARVEST_KEEP_BUILDERS (2) leave their sites; an idle farmer walks to its house, else the Barn
  (test farm-crew). Existing saves keep any extra farmers they already have.
  Findings: before this, a Barn staffed 2 / 3 / 4 farmers by level. Free villagers could already farm zones, but every
  untrained villager has priority 3 for every job, so the nearest job won, and a builder kept its site until the build
  was done. Old Farm Plot / Hemp Field plots have no planting or harvest jobs: they sow and harvest on timers
  (economy.ts updateFarmPlots) once a staffed Barn in range takes them, and the farmer's visit is only for show. No
  new farming system was added for them.
