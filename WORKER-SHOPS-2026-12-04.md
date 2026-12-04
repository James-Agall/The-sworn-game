# Worker shops, phase A (2026-12-04)

Branch `worker-shops` (off `play-build` b663f15c). Plan: `~/docs/colony2d/PLAN-worker-shops.md` (decisions 1-6 are
James's; the "to settle" items are decided below). Phase B (visitors who buy from your own workers) is not built.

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
- **The colony's own stores exist, no buyers yet**: an own workplace of a mapped kind shows a store line on its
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
- **Haggling** via the NPC talk v2 conversation: later; code decides the price.
- **Store UI**: the store is a conversation page (text + choices), no new panel or art. Quantities are fixed buttons
  (1 / 5 to buy, 5 / all to sell).

## Code map

- `shared/src/shops.ts` — trades, offers, tile / villager mapping, tuning, price helpers, special rotation.
- `server/src/shops.ts` — settlement stores (page, buy, sell, offers, opinion), dawn output, colony stores, own-people sale.
- `server/src/herolife.ts` — 3 small hooks: import, the "Let me see your wares." choice on the start node, the
  `shop*` actions delegated to `shopChoice`.
- `server/src/diplomacy.ts` — `priceTierOf` / `discountOf` exported; dawn output through `settlementDawnOutput`.
- `server/src/wagons.ts` — internal delivery through `ownPeopleSale`.
- `server/src/construction.ts` — `store` + a store line on own workplace panels.
- `shared/src/herolife.ts` — pack goods + wool / cloth / tools; dialogue actions `shop`, `shopBuy`, `shopSell`, `shopOffer`.
- `shared/src/protocol.ts` — `BuildingInfo.store`; `server/src/types.ts` — `SiteDiplo.shops` / `ShopTally`.
- Test: `server/shops-test.mjs` (in-process, no ports).

## Left for phase B

Visitors (passing traders, nearby villagers, other clans' players) who buy from your workers' shelves via
`sellFromColonyStore`; an own store's own shelf separate from the stockpile (today the shelf is the stockpile above a
20 reserve); per-person stock for settlement workers (today the pool); haggling in typed talk; a store panel with free
quantities; workers needing to be at their exact work tile (today: by day, anywhere in town).

## Browser checklist for James (new game, near a settlement)

1. Walk to a settlement by day. Talk to a villager about town (not the merchant at the market): the menu has
   **"Let me see your wares."** The page names their trade, their opinion of you, their prices next to the town hall's.
2. **Buy 5** of something they sell: the gold drops, the goods appear in your **pack** (Pack panel / hero sheet), the
   toast says "Bought ... (relation +...)". Open the Elder's trade: the hall's stock of that good dropped by 5.
3. Carry something a worker buys (e.g. iron ore for the smith): **Sell 5** -> gold up, pack down; the price beat the
   hall's.
4. Enter the forge: talk to the smith -> wares. Buy the ware of the day (it lands in your stores); the button then says
   "Sold out today". A special marked "for friends" is greyed until their opinion is high enough.
5. Come back at night: the store is shut ("come back in the morning"); the tavern keeper still trades.
6. Your own colony: click one of your workplaces with a worker posted (Blacksmith, Bakery, Lumberjack ...): the panel
   lists "<name>'s store: ... No buyers yet". Talking to your own workers has no wares choice.
7. Guide -> Clans, settlements and trade -> Trade: the new paragraphs read well.
