// A town pays less for a delivered tool than the Gold Shop asks for one, however well it likes you: buying to hand in never pays.
import assert from "node:assert/strict";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, sites } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { GOLD_SHOP_PRICES } from "./src/constants.js";
import { TRADE_GOODS } from "@colony/shared/protocol";
import { forcePostQuest, quests } from "./src/quests.js";
import { adjustRelation } from "./src/sites.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const town = [...sites.values()].find((s) => s.template === "hearthmoor")!;
  assert.ok(town);
  for (const g of TRADE_GOODS) town.stock[g] = g === "tools" ? 0 : 100;
  const shop = GOLD_SHOP_PRICES.tools.cost / GOLD_SHOP_PRICES.tools.amount;
  for (const liking of [0, 100]) {
    if (liking) for (let i = 0; i < 10; i++) adjustRelation(0, town.id, liking);
    quests.length = 0;
    const q = forcePostQuest(town.id, 0, "deliver");
    assert.ok(typeof q !== "string", String(q));
    assert.equal(q.good, "tools");
    const each = q.reward / q.qty!;
    assert.ok(each < shop && each > shop * 0.5, `${each} a tool`);
    console.log(`PASS ${liking ? "a close friend" : "a stranger"} pays ${each} gold a tool, the Gold Shop asks ${shop}`);
  }
});
process.exit(0);
