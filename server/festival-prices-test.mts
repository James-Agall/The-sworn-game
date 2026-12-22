// Q3.1: market-day traders (festivals.ts) must not out-earn plain carrying. Buy each good from the traders and sell it
// to a town at any standing / stock, or buy at a town and sell to the traders: the profit never beats the best
// town-to-town carrying margin for that good, and the traders never sell below the cheapest town price.
import { TRADE_BASE_PRICE, TRADE_BUY_MARKUP, TRADE_SELL_FACTOR } from "./src/constants.js";
import { batchGold } from "./src/diplomacy.js";
import { FESTIVAL, marketUnitPrice } from "../shared/src/festivals.js";
import type { RelationTier, TradeGood } from "../shared/src/protocol.js";

const tiers: RelationTier[] = ["neutral", "friendly", "allied", "vassal"];
const helds = [0, 25, 50, 100, 150, 200, 300];
const qtys = [1, 10, 30];
let failed = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failed++; console.error("FAIL " + msg); } };

const festBatch = (g: TradeGood, side: "buy" | "sell", qty: number) => {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += marketUnitPrice(TRADE_BASE_PRICE[g], side, i, TRADE_BUY_MARKUP, TRADE_SELL_FACTOR);
  return side === "buy" ? Math.ceil(sum) : Math.floor(sum);
};

for (const g of Object.keys(TRADE_BASE_PRICE) as TradeGood[]) {
  for (const qty of qtys.filter((q) => q <= FESTIVAL.MARKET_STOCK)) {
    let cheapestBuy = Infinity;
    let dearestSell = 0;
    for (const t of tiers) for (const h of helds) {
      cheapestBuy = Math.min(cheapestBuy, batchGold(g, "buy", t, h, qty));
      dearestSell = Math.max(dearestSell, batchGold(g, "sell", t, h, qty));
    }
    const carry = dearestSell - cheapestBuy; // normal carrying: cheapest town to dearest town
    const fromFestival = dearestSell - festBatch(g, "buy", qty); // buy at the festival, sell to the best town
    const toFestival = festBatch(g, "sell", qty) - cheapestBuy; // buy at the cheapest town, sell to the traders
    check(fromFestival <= carry, `${g} x${qty}: festival->town profit ${fromFestival} beats carrying ${carry}`);
    check(toFestival <= carry, `${g} x${qty}: town->festival profit ${toFestival} beats carrying ${carry}`);
    check(festBatch(g, "buy", qty) >= cheapestBuy, `${g} x${qty}: traders sell for ${festBatch(g, "buy", qty)}, below the cheapest town ${cheapestBuy}`);
    // a round trip with the traders alone never makes money
    check(festBatch(g, "sell", qty) <= festBatch(g, "buy", qty), `${g} x${qty}: buy-sell loop at the traders pays`);
  }
}
if (failed) process.exit(1);
console.log("festival-prices-test: ok");
