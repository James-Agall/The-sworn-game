# Worker shops, phases A and B (2026-12-04)

Branch `worker-shops` (off `play-build` b663f15c). Plan: `~/docs/colony2d/PLAN-worker-shops.md` (decisions 1-6 are
James's; the "to settle" items are decided below). Phase B (visitors, shelf controls, the store panel, haggling,
per-worker stock, tavern lodging) is at the end; play-build d5fe055c (NPC talk v2) was merged in first.

## What was built

- **Every worker has a store** (`shared/src/shops.ts`: 17 trades). Each trade has what it SELLS (its output goods), what
  it BUYS (its inputs), a **ware of the day** (an item, once a game day) and **specials** that rotate every 3 game days
  (2 shown; some only for a keeper whose opinion of you is high enough). Trades: smith, tailor, weaver, farmer,
  shepherd, hunter, brewer, baker, miller, woodcutter, carpenter, mason, miner, herbalist, beekeeper, cooper, potter
  (tanning folds into the hunter: hides / furs).
  - Buildings map to trades (`SHOP_TRADE_BY_TILE`): Blacksmith / Bloomery smith, Tailor shop tailor, Bakery baker, Mill
    miller, Tavern / Brewery brewer, Hunter hut / Smokehouse hunter, Lumberjack / Charcoal burner woodcutter, Builders
    guild carpenter, Sheep pen / Livestock barn / Dairy shepherd, Kiln / Clay pit potter, Barn / Chicken coop / Pig sty
    farmer, Quarry mason, Iron mine / Stamp mill miner, Forager hut herbalist, Salt works / Cellar cooper.
  - Settlement villagers keep the store of their trade (the trade they already introduce themselves with:
    `SHOP_TRADE_BY_VILLAGER`, all 12 villager trades).
  - Market / Trading Post: the **merchant** keeps the town-hall style trade (every good, hall prices), unchanged.
- **Settlement stores are live** (`server/src/shops.ts`). Talk to the worker (a forge's smith or a bakery / tailor /
  tavern / workplace keeper indoors, or a villager about town) -> **"Let me see your wares."** -> the store page in the
  conversation: the shelf with their price and the town hall's price side by side, what they buy (and at what), the
  ware and specials, your gold and pack. Choices: Buy 1 / Buy 5 of each good, Sell 5 / Sell all of each good they buy
  that you carry, buy the ware / a special (greyed with the reason: no gold, no pack room, sold out, kept for friends).
  - Bought goods go into the hero's **pack** (carry weight); sold goods come out of it (fish sells as meat). The pack
    now also carries **wool, cloth and tools** (weights 0.5 / 0.5 / 1; deposit / eat / gift / drop work as for the rest).
  - Ware and special **items** go to the clan's stores (like loot from caches); a **gear** special (the smith's fine
    blade, a steel helmet) goes into the hero's gear pack (40 items).
  - Gold is the clan's (as hall trade); it goes into the settlement's purse; selling is limited by that purse.
  - Every trade raises the **settlement relation** exactly like hall trade (`gainRelation`, +1 per 20 gold, same daily
    cap) and gives Trading experience. Refused when Wary / Hostile / up in arms.
  - **Workers trade by day**; at night they are shut ("come back in the morning"), except the tavern keeper (brewer).
- **Opinion** (per clan per keeper, 0-100, saved with the settlement in `SiteDiplo.shops`): +1 per 10 gold traded with
  that person (at most +5 a day), +2 for buying a ware or special. Shown on the store page ("a stranger", "warming to
  you", "friendly", "a firm friend").
- **The colony's own stores exist** (phase A; phase B below adds the buyers and shelf settings): an own workplace of a mapped kind shows a store line on its
  building panel ("Ada's store: 15 tools at 8 gold. No buyers yet: visitors will come.") and `BuildingInfo.store`
  (trade, keeper, shelf, buys, buyers 0). `sellFromColonyStore(tx, ty, good, qty, priceFactor)` is the sale phase B's
  visitors will call: goods leave the stockpile, gold comes in. The hero never buys from own workers (own folk have no
  store choice; they keep taking from the stockpile free).
- **Own-people trade is goods -> gold**: a trader wagon delivering to one of your own Town Centers sells to your own
  people through `ownPeopleSale` (shops.ts): the cargo is used up there, the gold (50% of base value x the wagon's
  profit factor, as before) comes home; nothing is stocked anywhere. (The old code already did not stock the goods;
  it is now one named rule shared with phase B.)
- **Guide**: "Clans, settlements and trade" -> "Trade, wagons and quests" explains worker stores, prices, opinion,
  night, the shared pool, own stores without buyers and own-people wagon sales.

## Decisions on the "to settle" items

- **The town hall pools the workers' output.** A settlement has one pool (`SiteState.stock`, as before); every worker's
  shelf is that pool for their trade's goods, and the hall sells from it too. So a raided town has less on every
  shelf, the hall's included. The pool's **dawn output** (`settlementDawnOutput`, called from
  `diplomacy.ts settlementsDawn`) is now the workers' real output: **x0.5** when the settlement was attacked or
  besieged in the last game day, grain and fruit **x0.5 in winter** (seasons on), and crafted goods only from their
  inputs in the pool (each tool uses 2 iron, each cloth 2 wool: Ironhold's daily tool now costs it 2 iron).
- **Prices** (worker inside the hall's spread). Hall buy B and sell S are the old formulas (tier, today's volume). A
  worker sells at `B - (0.35 + p) x (B - S)` and buys at `S + (0.25 + p) x (B - S)`; p = personal share =
  0.08 x opinion/100 + 0.02 per Trading level above 1, capped at 0.14. The shares never reach 1, so **nobody in a
  settlement ever buys a good for more than anyone there sells it** (hall vs worker, worker vs worker: no profit loop,
  checked for every good at every tier in the test).
  - At Neutral, grain (base 2): hall 2.80 buy / 1.20 sell; worker 2.24 / 1.60 (hall asks 25% more, pays 25% less);
    best opinion + skill 2.02 / 1.82.
  - At Allied the hall's own spread is narrow (1.96 / 1.56), so a worker's edge shrinks with it (1.82 / 1.66). The plan's
    "20-30% cheaper" holds at Neutral; at Friendly and above the hall is already near-fair, so direct savings are
    smaller (deliberate: a bigger gap there would make buy-low / sell-high loops).
  - Wares / specials: list price x the tier discount (Neutral 1, Friendly 0.85, Allied 0.7, Vassal 0.65) x (1 - p).
    Examples: smith's bronze tools 45, iron pickaxe 60, fine blade (steel sword) 150 at opinion 30+; farmer's rare
    seeds 50 for 2 (25 each; the hall's seed stall asks 30 each), saffron bulbs at opinion 30+.
- **Limits**: 20 units per good per direction per worker per day, AND the settlement's existing 40 per good per
  direction per day counts across the hall and all its workers (the day-volume price step is shared too, so splitting a
  purchase across sellers saves nothing). Ware once a day, each special once per 3-day rotation.
- **Haggling**: built in phase B (below); code decides, NPC talk v2 does not.
- **Store UI**: phase A used a conversation page; phase B replaced it with the store panel (below).

# Phase B (2026-12-04)

## What was built

- **Store panel** (`client/src/storePanel.ts`, message `store` / `storeAct`). One parchment panel for: a settlement
  worker's store (opened by "Let me see your wares."; the conversation stays open beside it with "Haggle over the
  prices."), another clan's store (building panel -> **Store**) and your own store's shelf (building panel -> **Store**).
  Rows: goods and items with stock, price, a quantity field and Buy / Sell; the ware of the day ("Today: ...") and the
  specials ("★ ...") are highlighted, greyed with the reason when locked. The phase A 1 / 5 buttons are gone.
- **Haggling** (`shops.ts haggle`): once per keeper per game day. Chance = 0.25 + 0.08 per Speech level above 1 + 0.05
  per Trading level above 1 + 0.3 x opinion / 100, capped at 0.85. Won: +0.05 personal share with that keeper until
  tomorrow (worst case still no profit loop: 0.35 + 0.14 + 0.05 and 0.25 + 0.14 + 0.05 add up to 0.98 < 1). Lost: their
  opinion -2. Speech experience either way. The code decides; the NPC talk v2 model is not asked.
- **Per-worker stock**: each settlement keeper has their own shelf (`SiteState.shelves`, by name): up to 25 of each good
  they sell, refilled from the settlement's pool at the first look of a game day, **empty for the day after the town
  was attacked or besieged**. What they sell is min(shelf, pool), and every sale comes off both, so the hall's pool
  stays the one truth.
- **Your own stores' shelves** (`shops.ts` store configs, saved top-level `shops.configs`): per store, each good / item
  of its trade **for sale or not**, a **keep-in-stock reserve** (defaults: grain 60, meat 40, fruit 40, wood 80, stone 60,
  iron 40, wool 20, cloth 20, tools 20, items 4; weapons and armour are never on a shelf) and a **price setting**: Cheap
  (x0.85 gold, x1.6 sale chance), Fair (x1), Dear (x1.3 gold, x0.45 sale chance). The shelf is the stockpile above the
  reserve; items = the trade's ware / special items (a brewer: ale, hop cuttings; a baker: bread, flatbread, starter ...;
  no gear). Panel ledger: buyers today, gold today, the last 5 sales. Your hero never buys from your own stores.
- **Visitors** (`server/src/visitors.ts`): every 10 s per clan one decision. Sources: standing settlements within 120
  tiles of a Town Center at Neutral+ (not up in arms, not besieged). Cap per clan = 1 + the sources' weights (Neutral 1,
  Friendly 1.5, Allied 2, Vassal 2.5, rounded down) + 1 for a road within 3 tiles of the Town Center + 2 during a
  festival / market day + 1 for a level 2+ tavern with food and ale; **hard cap 10**. Chance to send one per decision
  0.35. None at night, at dusk or while a raid is on. A visitor is an ordinary peaceful mob (villager art; a travelling
  trader, 1 in 4, uses the herald's gold-tinted art and has a bigger purse: 60-120 gold vs 15-40) that **sets out from
  its home settlement** (the yard post nearest your colony, by its gates; traders come from their origin town too),
  **walks all the way** on the native path search (the same BFS the wagons use: shortest walkable route, roads are not
  weighted), visits up to 3 stores, browses 4 s at each (each row on the shelf: 0.5 x the price setting's speed to buy
  1-4, x3 for a trader, within its purse), then **walks home** and only vanishes there; a toast says what it spent.
  Long legs (home <-> colony) are planned once and cached for the day (128 entries at most); store-to-store legs use
  the path cache; at most one replan a second. A trip too long for the daylight left (straight line x 1.3, both ways,
  plus shopping) makes it book a tavern room; with no room free it does not set out. At dusk anyone still shopping
  heads home (or to its room). A visitor lost for a day and a half vanishes only when no player is within 32 tiles. It
  belongs to its home settlement (killing one is an attack on that settlement, unchanged).
- **Gates**: visitors move as friendly movers. The clan's gates on **auto** open for a visitor from a settlement at
  Neutral or better, or a travelling trader, exactly as for the clan's own people (`combat.ts friendlyNearGate`); gates
  locked open stay open; a gate the player set to **closed** keeps them out: the visitor waits 8 s at it, then gives up
  and walks home without buying.
- **Other clans' heroes** buy at your stores (and you at theirs) from the building panel's Store: within 6 tiles, by
  day, keeper posted; their gold to your treasury, goods into their pack, items into their stores.
- **Tavern lodging**: a visitor who comes from further than 70 tiles, or arrives after 55% of the day, books a room at
  one of your taverns when it sets out (best tavern first; **rooms = 2 x tavern level**); none free and late: it does
  not come; none free and far: it shops and goes home before dusk. Lodgers are records, not bodies. At each dawn a
  lodger pays **once per night**: room 4 / 6 / 9 gold by tavern level, a meal +3 (bread, else 1 meat, else 2 grain, only
  above their reserves) and a mug of ale off the tavern's own shelf (its price setting and reserve). Stay: 1 night, +1
  at level 2+, +1 with food and ale in stock (max 3). When the stay is over it comes out of the tavern, shops at up to 3
  stores and walks home. Goods are only ever taken, never added. Saved top-level `shops.lodgers`; visitors on the road
  ride on their mobs (`Mob.visitor`).

## Numbers measured

- `server/shops-test.mjs` X: 10 visitors (the hard cap) walking and shopping for 1200 ticks (one game minute), plus the
  per-clan decision loop: **about 16-28 µs per tick** in-process (runs vary) (one run; small 160 map; pathing is the real mob path
  code). Decisions run once per 10 s per clan; lodgers cost nothing between dawns.

## Code map (phase B)

- `shared/src/shops.ts` — phase B tuning (shelf, reserves, price settings, haggle, visitors, lodging), `ownShelfEntries`.
- `server/src/shops.ts` — worker store view (`StoreView`), per-worker shelf, haggle, own store configs / shelf / sales,
  foreign purchases, `handleStoreAct`.
- `server/src/visitors.ts` — visitors and lodgers; `sim.ts` runs `updateVisitors` once a tick and drives visitor mobs
  (before the streaming freeze; `abstract.ts` never parks them).
- `client/src/storePanel.ts` + `client/index.html` (`#store-panel`, building panel Store row) + `main.ts` wiring.
- `server/src/herolife.ts` — `activeShopTalk`, the `shopHaggle` action; `server/src/saves.ts` — `shops` save field.

## Weak spots

- Visitors take the shortest walkable route (BFS, like wagons): roads are used when they are the short way, not
  sought out. Travelling traders start from a settlement, not the map edge.
- Visitors entering the tavern for the night leave the map there (the lodger is a record until morning).
- The store panel and visitors were not checked in a browser by me.
- Visitors can be hit by a careless sword swing (they belong to their settlement: that is an attack on it).
- Per-tick cost was measured in-process on an empty test map, not in a full live game.

## Browser checklist for James (new game, near a settlement)

1. Walk to a settlement by day. Talk to a villager about town (not the merchant at the market) -> **"Let me see your
   wares."**: the **store panel** opens on the left, the talk stays open with **"Haggle over the prices."**
2. Buy a few of something with the quantity field: gold drops, the goods are in your pack (hero sheet), the town hall's
   stock of it dropped too.
3. Carry something they buy (iron ore for a smith): Sell -> gold up, pack down, a better price than the hall's.
4. Haggle: the result line says whether they gave way; the prices change if so; the button greys until tomorrow.
5. Enter the forge: the smith's ware of the day ("Today: ...") and highlighted specials ("★ ..."); one kept for friends
   is greyed with the opinion needed.
6. Come back at night: shut ("come back in the morning"); the tavern keeper still trades.
7. Your colony: click a workplace with a worker posted (Blacksmith, Bakery, Tavern ...) -> **Store**: tick goods for sale,
   set keep-in-stock, choose Cheap / Fair / Dear. Make sure some stock is above the reserve.
8. With a Neutral+ settlement within ~120 tiles, wait by day: blue villagers (gold-tinted traders) come out of that
   settlement's gate, walk all the way to your stores, then walk back and vanish only at their home; a toast "A visitor
   from ... spent N gold"; the Store panel's ledger lists the sales.
8b. Wall your colony with a gate on **auto**: it opens for them as they come and go. Set it to **closed**: an arriving
   visitor stops at it, waits a few seconds and walks home.
9. Build a Tavern, post a keeper, keep some ale, meat or grain above reserve. Late in the day a visitor heads into the
   tavern; next dawn the toast "Lodgers at your tavern paid N gold"; in the morning they come out, shop and leave.
10. Untick everything for sale: no more visitors come.
11. Guide -> Clans, settlements and trade -> Trade: the new paragraphs read well.
