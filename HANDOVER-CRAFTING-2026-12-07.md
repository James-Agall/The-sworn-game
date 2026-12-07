# Handover: crafter spine and Stonehearth-style crafting (2026-12-07)

Owner: James. Read `HANDOVER-CODEX.md` section 3 (hard rules) first; they all still apply. This file says what to build, who
builds which part, and what must not be touched. Queue entry: `QUEUE-CHANGES-2026-12-06.md` Q7. Nothing in this plan is built yet.

## 1. Goal
1. Every item in the progression tree is made by a crafter (a station's worker, or the hero working that station). No
   hand-crafting from the build panel remains.
2. The crafting system works more like Stonehearth: work orders, crafter levels that unlock recipes and perks, quality,
   a visible "made by / opens next" chain.
3. The chokepoints stay exactly as they are (Kiln -> Bloomery -> Blacksmith). Do not add a second Kiln worker or a second route.
4. No player may ever be locked out of gameplay. `scripts/progression-audit.mts` (new, passes today) must keep passing.

## 2. Decisions already made by James
- Two new crafter buildings: **Carpenter's Shop** (profession `carpenter`) and **Mason's Yard** (profession `mason`).
- Food and seeds move to crafters too (Mill: gruel and seed sorting; Forager's Hut: dried herbs; Brewery: hop cuttings).
- Starter kit stays; it must cover every tool-gated first building (see 4).
- Chokepoints stay as they are.
- Early-game scythe and shears are made by the Mason (stone versions). A Blacksmith iron version can come later.
- You can pick which villager staffs a crafter (Stonehearth-style); auto-assign still works.
- Keep N orders are clamped to the output cap. Profession XP stays separate per profession.
- **Crafters need their own trade tool** (decided 2026-12-07, "thats the most realistic"): a station only works while its tool
  is in store (not consumed; one in store serves every worker there). Mason's Yard: stone pick. Carpenter's Shop:
  carpenter's tools (the kit holds one; extras come from the Blacksmith so no station needs a tool only it can make, R2).
  Blacksmith, Mill, Bakery, Clay Pit already work this way (anvil + hammer and tongs, millstone, clay oven, shovel).
  Extended to EVERY artisan station in section 4b, and a better-grade tool is faster. The hero working a station also needs the tool in store.
- No old-save migration. Keep save/load of the CURRENT format working.
- The old per-tile hand craft menu goes; the hero can still work a station himself (see rule R1).

## 3. Rules for this work
- R1 (anti soft-lock): a solo hero with no villagers must be able to craft every recipe by standing at its station
  (`server/src/herolife.ts` `handlePersonalCraft` already maps `stationRecipes(tile)`). Keep that path working for every new recipe.
- R2: a station never needs an item that only it can make (no self-dependency). Run `npx tsx scripts/progression-audit.mts`
  after every progression change; exit code must be 0.
- R3: a recipe's output cap stops it flooding the stockpile (1 for one-off tools).
- R4: numbers below are guesses; keep them as named constants.
- R5: git: one worktree and one branch per agent (see 6). Never `git add -A`; add explicit paths. Never push unless James says "push".
  Do not stage the six old test files listed in `HANDOVER-CODEX.md` section 3 rule 3.
- R6: tests: targeted only (`npm test -- <name>`), private ports, scratch `COLONY_SAVE_DIR`, `npm run smoke` at the end.
  Never touch :8080 or :5173 (James's live game). Kill stray test servers by PID (ports 31000-31050) when a run times out.

## 4. Starter kit (new)
Today: `stoneAxe, stonePick, hoe, wateringCan, wheatSeeds 8`. New:
`stoneAxe 1, stonePick 1, stoneKnife 1, woodenShovel 1, woodenPlow 1, carpenterTools 1, hoe 1, wateringCan 1, wheatSeeds 8`
(carpenter's tools are the Carpenter's Shop's trade tool, so day 1 is not blocked).
Why: tools are not consumed, a tool in store opens its building for good. These are the tools that gate the first buildings:
stone axe (Lumberjack, House, Charcoal Burner, Chicken Coop, furniture, Carpenter's Shop), stone pick (Quarry, Mine, Mason's
Yard), stone knife (Hunter's Hut), wooden shovel (Clay Pit), wooden plow (Barn). Tests that craft these by hand need updating.
Everything beyond the kit (carpenter's tools, millstone, bellows, props, vent, pump, lamps, clay oven, scythe, shears, etc.)
comes from a crafter.

## 4b. Trade tools for EVERY artisan station (James, 2026-12-07)
James chose: every artisan station needs its own trade tool, and a better-grade tool makes the station faster (no wear).
A station only works while its tool is in store (any grade; not consumed; one serves every worker there). The best grade in
store sets a speed bonus (`TRADE_TOOL_SPEED_BY_GRADE`: Poor 0, Good +10%, Fine +20%; additive with the worker tier bonus).
The hero working a station needs the tool in store too (rule R1). Stations in bold already work this way.

| Station | Trade tool | Made by | New item? |
|---|---|---|---|
| **Lumberjack, Charcoal Burner** | stone axe | Mason | no |
| **Quarry, Mine** | stone pick | Mason | no |
| **Hunter's Hut** | stone knife | Mason | no |
| **Barn (fields)** | wooden plow | Carpenter | no |
| **Clay Pit** | wooden shovel | Carpenter | no |
| **Mill** | millstone | Mason | no |
| **Bakery** | clay oven | Kiln | no |
| **Blacksmith** | anvil + hammer and tongs | Bloomery | no |
| **Stamp Mill** | carpenter's tools | Carpenter (extras: Blacksmith) | no |
| **Salt Works** | clay pots (2) | Kiln | no |
| Carpenter's Shop | carpenter's tools (in the kit) | Blacksmith for extras | no |
| Mason's Yard | stone pick (in the kit) | Mason | no |
| Livestock Barn, Dairy | milk pail | Carpenter | no |
| Sheep Pen, Wool Farm, Tailor Shop | shears | Mason | no |
| Cotton Farm (and crop zones) | scythe | Mason | no |
| Chicken Coop, Pig Sty, Pasture, Pig Pasture | pitchfork | Carpenter | **new** |
| Bloomery | smelter's tools (rake and ladle) | Carpenter (wood + rock) | **new** |
| Kiln | potter's tools (paddle and trimming tools) | Carpenter (wood) | **new** |
| Brewery | brewing vat | Carpenter | **new** |
| Smokehouse | smoking racks | Carpenter | **new** |
| Forager's Hut | foraging basket | Carpenter | **new** |
| Luxury Workshop (jeweler) | jeweler's tools | Blacksmith (bronze) | **new** |
| Glassworks | blowpipe | Blacksmith | **new** |
| Mint | coin dies | Blacksmith | **new** |
| Tavern | 4+ tableware (plates and cups) | Kiln | no |

Nine new items: pitchfork, smelter's tools, potter's tools, brewing vat, smoking racks, foraging basket, jeweler's tools,
blowpipe, coin dies. Rules: (a) no tool is made by the station it opens or by anything downstream of that station (R2);
the Kiln's and Bloomery's tools come from the Carpenter (wood and rock only), so the chokepoints stay exactly as they are;
(b) the audit must prove each tool reachable from the starter kit and each station reachable by a solo hero.

## 5. Work packages

### Package A: crafter data (shared + server). OWNER: Codex (first)
1. `shared/src/progression.ts`: add `CarpentersShop` and `MasonsYard` tile types (also `shared/src/protocol.ts` enum), professions
   `carpenter` / `mason`, labels, `buildings` gates (Carpenter: stone axe; Mason: stone pick), `stations` entries.
2. Move every `station: "hand"` recipe to a crafter:
   - Carpenter: wooden shovel, wooden plow, hoe, watering can, carpenter's tools, milk pail, timber props, bellows, air vent, bucket pump.
   - Mason: stone axe, stone pick, stone knife, millstone, scythe, shears (stone versions, early game).
   - Blacksmith: miner's lamps, carpenter's tools (extras; the kit holds the first), and later iron scythe and shears.
   - Kiln: clay oven. Mill: gruel, wheat seed, hemp seed. Forager's Hut: dried herbs. Brewery: hop cuttings.
3. Blacksmith loop back: iron axe, iron pick (the mining one is `ironPick` already, so call the new one `ironAxe`) and iron
   shovel, kept in store like `bronzeTools`; about +35% to woodcutters, miners and diggers; combined bonus with bronze tools
   capped near +45% (`server/src/progression.ts` near the `BRONZE_TOOL_SPEED` use, line ~235).
4. Build costs: Carpenter's Shop about 20 wood; Mason's Yard about 20 wood + 10 rock (`shared/src/buildings.ts`,
   `server/src/construction.ts`).
5. Starter kit as in section 4 (`PROGRESSION.starterKit`). Add the trade-tool rule for EVERY station in the 4b table: a new
   `tradeTools: Partial<Record<TileType, ItemId[]>>` table in `shared/src/progression.ts`; a station works only while all its
   tools are in store (checked where workers and the hero start a recipe; the idle reason says "needs a pitchfork"). Add the
   nine new items with recipes at the makers in 4b. Add `TRADE_TOOL_SPEED_BY_GRADE` and apply the best grade in store to the
   station's speed (`server/src/progression.ts`, next to the worker tier bonus). The audit must confirm every tool is reachable.
6. Extend `scripts/progression-audit.mts` with "every recipe's station is reachable by a solo hero" (R1) and keep exit 0.
7. Tests: update `pottery`, `industry-extra`, `economy-goods`, `progression` suites; add `crafter-spine`.

### Package B: work orders and crafter growth (shared + server). OWNER: Codex, after A
Stonehearth gives each crafter an order list and levels that unlock recipes and perks. We do:
1. **Work orders per station:** each recipe row gets a mode: Auto (today: the worker picks the first ready recipe under its
   cap), Make N (one-off quantity), Keep N in stock (maintain). Saved per station. New shared type `StationOrder`
   `{ recipeId, mode: "auto" | "make" | "keep", amount }` and snapshot field `stationOrders` on building snapshots.
2. **Order priority:** the order list is worked top to bottom; the player can reorder.
3. **XP per item crafted** (today XP is one point a second at work), scaled by recipe tier, so the crafter feels like it levels
   by crafting. Level table stays `WORKER_XP_LEVELS`.
4. **Perks by level** per profession (data table `CRAFTER_PERKS`): for example Smith L3: Fine chance +15%; Carpenter L2: waste
   one less wood on 1 in 5 crafts; Baker L2: bread; Potter L2: crucible (exists). Perks are small, visible, listed in the UI.
5. **Quality:** chance of a better grade grows with crafter level (reuses grades and `gradeBonus`).
6. **Status reasons:** every idle station says why ("waiting for 3 clay", "recipe needs level 2"). Reuses `stationIdleReason`
   (`server/src/progression.ts`).
7. Protocol: new client message `setStationOrder { tile, recipeId, mode, amount }`; add to `shared/src/protocol.ts` and the
   server router in `server/src/index.ts`. Tests: a new `station-orders` suite.

### Package C: client UI and art. OWNER: Codex, after B (it can build the visuals against the stub below while A and B are in progress)
Files: `client/src/**`, art files, `SPRITES.md`, `MANUAL-TESTS.md`. Once B has landed, replace the stub with the real shared types.
1. **Build menu entries** for Carpenter's Shop and Mason's Yard (`client/src/tools.ts`), tooltip text, cost label.
2. **Sprites** for both buildings in the painted house style (see the `sprite-making` skill, `SPRITES.md`, `HANDOVER-ART-COMPLETION.md`).
   New art must be optional with a fallback (rule 9 in `HANDOVER-CODEX.md`): reuse an existing workshop look until the art is done.
3. **Station panel with orders** (parchment style like the other panels): recipe list with state (ready, waiting for X, locked
   until level N), the three modes (Auto / Make N / Keep N), reorder buttons, the crafter's name, level, XP bar and perks.
4. **Progression panel: "Made by" and "Next opens"** on every item and building, computed from `PROGRESSION` in the client only
   (no server change): for an item, the recipes that output it and their station; for a building, which items and buildings
   it needs and what it unlocks.
5. **Icons for the nine new items** in section 4b (pitchfork, smelter's tools, potter's tools, brewing vat, smoking racks, foraging
   basket, jeweler's tools, blowpipe, coin dies): find how existing item icons are drawn and loaded (look at the stone axe,
   carpenter's tools and anvil icons in `client/src` and `SPRITES.md`), match their size and painted style (use the
   `sprite-making` skill), and keep them optional with a fallback so a missing icon never aborts `Assets.load`. Item ids will be
   `pitchfork, smelterTools, potterTools, brewingVat, smokingRacks, foragingBasket, jewelerTools, blowpipe, coinDies`
   (Claude adds them to `shared/src/progression.ts`; until then key the icons by these names).
6. **Checklist** in `MANUAL-TESTS.md` for James: build both crafters; watch a tool get made; set a Keep N order; read an idle reason.

Stub until Package B lands (client-local only, do not put in shared): `type StationOrder = { recipeId: string; mode: "auto" | "make" | "keep"; amount: number }`.

### Package D: independent checks. OWNER: Claude (review only, after each of A, B and C)
- Run `scripts/progression-audit.mts`, `npm run smoke`, and the targeted suites; write results in section 8.
- Fresh-eyes review of each package. Claude does not fix findings; Codex does.

## 6. Who does what (James decided 2026-12-07: Codex does everything)
**Codex builds A, then B, then C, alone.** Branch and worktree: use the queue-wide ones from `HANDOVER-QUEUE-CODEX-2026-12-07.md` section 2 (`queue-2026-12`, `../tsg-queue`); this is step 7 of the build order.
Claude does NOT edit code in this work. Claude's role is review and checks only, so there is no merge risk:
1. After each package Codex appends a status entry in section 8 and commits (explicit paths, no push).
2. Claude then reviews that package (diff read, `npx tsx scripts/progression-audit.mts`, targeted suites, `npm run smoke`,
   and rule R1: a solo hero can craft every recipe) and writes findings in section 8. Codex fixes them before starting the next package.
3. Codex keeps the audit green (exit 0) at every commit.
4. Nobody pushes without James saying "push". Never touch the six old uncommitted test files (`HANDOVER-CODEX.md` section 3 rule 3).
This keeps the earlier "one agent edits the repo at a time" rule. Claude and Codex never write to the repo at the same time.

## 7. Questions still open (answer before building)
All earlier questions are answered (see sections 2 and 4b). Still open:
- Q-h. Exact grade bonus numbers (Good +10%, Fine +20% are starting guesses) and whether the bonus stacks with the worker tier
  bonus (assumed yes, additive, total capped at +60%).
- Q-i. Tavern's tool is 4+ tableware (assumed); say if James wants a separate item.

## 8. Status log (each agent appends; newest last)
- 2026-12-07 Claude: plan and handover written. `scripts/progression-audit.mts` added and passing: every building and level is
  reachable from today's starter kit. Chokepoints untouched.

- Package A: nine trade tools and iron upgrades have reachable makers. Hand axe starts the chain. The hero and workers check the tool in store. Good/Fine add 10/20 percentage points; iron gathering adds 35 points and combined gathering tools cap at 45%.
- Package B: saved per-station Auto, Make and Keep orders, priority, batch XP and material/grade perks. The station-orders check passed ownership, persistence, output caps, actual production and fulfilled orders.
- Package C: optional painted Carpenter and Mason workshops, nine tool icons and mallet, named staffing, XP, order controls and progression information. Agriculture and personal workstations passed with the new reusable tools. Progression reachability passed. Scratch client build and smoke (35 checks) passed. Manual visual review pending.
