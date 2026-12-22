// Q3.9: the ledger behind the Towns window's "paid" average counts every real trade: a town worker's shop (buyGood /
// sellGood), a caravan's purchase (completeTrade) and a town-hall deal (handleTradeWithSite). Seeded, in-process:
// each trade runs for real, its gold and goods are read off the clan's purse and pack, and the ledger's average must
// equal total gold paid / total units bought.
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { colonists, sites, state } from "./src/state.js";
import { clanById } from "./src/clans.js";
import { batchGold, handleTradeWithSite, heldFor, tierOf } from "./src/diplomacy.js";
import { buyGood, sellGood } from "./src/shops.js";
import { completeTrade } from "./src/wagons.js";
import { lifeOf } from "./src/herolife.js";
import { paidFor } from "./src/townLedger.js";
import type { Colonist, Player, SiteState, TradingPostState } from "./src/types.js";

let seed = 777;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const site = {
  id: "t1", num: 1, name: "Testham", faction: "human", x0: 10, y0: 10, x1: 30, y1: 30,
  stock: { grain: 150, wood: 20, gold: 5000 },
} as unknown as SiteState;
sites.clear(); sites.set(site.id, site);
clanById(0).relations[site.num] = 80; // friendly: shops and caravans both trade
state.stock.gold = 5000; state.stock.grain = 0; state.stock.wood = 0;
const hero = { id: "hero", profileKey: "hero", clan: 0, x: 20 * TILE_SIZE, y: 20 * TILE_SIZE } as unknown as Player;
const clan = state.clan.id;
const pack = () => lifeOf(hero).pack.grain ?? 0;
const gold = () => state.stock.gold ?? 0;

let units = 0, paid = 0;
const bought = (n: number, g: number) => { units += n; paid += g; };
const ledger = () => paidFor(clan, "grain");
const avg = () => Math.round((paid / units) * 100) / 100;

// 1. A town worker's shop: the farmer sells grain into the pack.
const farmer = { role: "villager", name: "Farmer Ada", siteId: site.id };
const tally = { opinion: 0, day: 0, bought: {}, sold: {}, gain: 0, wares: {}, specials: {} } as never;
let g0 = gold(), p0 = pack();
buyGood(hero, farmer, site, "farmer", tally, "grain", 10);
assert.ok(pack() > p0, "the shop sold grain");
bought(pack() - p0, g0 - gold());
assert.equal(ledger(), avg(), "shop buy recorded");

// 2. A town-hall deal at the walls.
g0 = gold(); let s0 = state.stock.grain ?? 0;
assert.ok(handleTradeWithSite(hero, site, "grain", 20, "buy").ok, "hall deal went through");
bought((state.stock.grain ?? 0) - s0, g0 - gold());
assert.equal(ledger(), avg(), "hall buy recorded");

// 3. A caravan: sells wood at the town, spends half the takings on its most-stocked other good (grain).
const t = tierOf(clan, site), held = heldFor(site, "grain");
const post = { clan, level: 1 } as TradingPostState;
const w = { wagon: { level: 1, dest: `s:${site.id}`, destName: site.name, cargo: { wood: 40 }, value: 120, proceeds: {}, leg: "unload", route: [] } } as unknown as Colonist;
colonists.clear();
completeTrade(w, post);
const n = post.lastTrip?.bought.grain ?? 0;
assert.ok(n > 0, `the caravan bought grain (${JSON.stringify(post.lastTrip)})`);
bought(n, batchGold("grain", "buy", t, held, n));
assert.equal(ledger(), avg(), "caravan buy recorded");

// Selling grain back (shop and hall) keeps the average.
const before = ledger();
const baker = { role: "villager", name: "Baker Bo", siteId: site.id };
sellGood(hero, baker, site, tally, "grain", 5);
assert.ok(handleTradeWithSite(hero, site, "grain", 5, "sell").ok, "hall sale went through");
assert.equal(ledger(), before, "selling keeps the average");
console.log(`PASS ledger paid average ${ledger()} = ${units} units for ${paid} gold across shop, hall and caravan`);
