// A town pays less for delivered goods than the Gold Shop asks for them, however well it likes you: buying to hand in never pays.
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
  for (const liking of [0, 100]) {
    for (let i = 0; liking && i < 10; i++) adjustRelation(0, town.id, liking);
    for (const good of TRADE_GOODS.filter((g) => GOLD_SHOP_PRICES[g])) {
      for (const g of TRADE_GOODS) town.stock[g] = g === good ? 0 : 100;
      quests.length = 0;
      const q = forcePostQuest(town.id, 0, "deliver");
      assert.ok(typeof q !== "string", String(q));
      assert.equal(q.good, good);
      const shop = (GOLD_SHOP_PRICES[good].cost / GOLD_SHOP_PRICES[good].amount) * q.qty!;
      assert.ok(q.reward < shop && q.reward > shop * 0.5, `${good}: pays ${q.reward}, costs ${shop}`);
      console.log(`PASS ${liking ? "a close friend" : "a stranger"} pays ${q.reward} gold for ${q.qty} ${good}, the Gold Shop asks ${shop}`);
    }
  }
});
process.exit(0);
