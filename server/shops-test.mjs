// Worker shops test, phase A (docs/colony2d/PLAN-worker-shops.md; WORKER-SHOPS-2026-12-04.md). No server boot, no
// ports: re-runs itself under tsx and drives the server modules in-process with a scratch COLONY_SAVE_DIR.
// Run from server/: `node shops-test.mjs` (or `npm test -- shops`).
//   D the pure data: every offer is a real item, every villager trade has a store, every trade sells or offers something
//   P prices: at every tier a worker sells cheaper than the hall (about a quarter at Neutral) and pays more, and nobody in
//     a settlement buys any good for more than anyone there sells it (no profit loop), even at the best opinion / skill
//   V a settlement villager (a farmer): "Let me see your wares." opens the store; buying puts the goods in the PACK and
//     takes them from the settlement's pool; selling empties the pack into the pool; gold, relation, opinion, daily cap
//   S the forge's smith indoors: his ware (once a day), a special kept for friends (opinion), shut at night
//   N the merchant and your own people keep no worker store; at night a villager refuses
//   O dawn output: half after a raid, crops half in winter, crafted goods only from inputs (used up)
//   C the colony's own store: shelf above the reserve, a sale turns goods into gold; own-people wagon sale stocks nothing
//   L save / load keeps the keeper's opinion
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));

if (process.env.SHOPS_TEST_INNER !== "1") {
  const TSX = [path.join(DIR, "node_modules/.bin/tsx"), path.join(DIR, "../node_modules/.bin/tsx")].find((p) => existsSync(p));
  const scratch = mkdtempSync(path.join(tmpdir(), "shops-test-"));
  const child = spawn(TSX, [fileURLToPath(import.meta.url)], {
    cwd: DIR,
    stdio: "inherit",
    env: {
      ...process.env, SHOPS_TEST_INNER: "1", COLONY_SAVE_DIR: path.join(scratch, "saves"), COLONY_TEST_HOOKS: "1",
      COLONY_BUILDING_USER_DIR: path.join(scratch, "buildings-user"), COLONY_SETTLEMENT_USER_DIR: path.join(scratch, "settlements-user"),
      COLONY_WORLD_SIZE: "160",
    },
  });
  child.on("exit", (code) => {
    rmSync(scratch, { recursive: true, force: true });
    process.exit(code ?? 1);
  });
} else {
  await inner();
}

async function inner() {
  let fails = 0;
  const result = (ok, msg) => {
    if (!ok) fails++;
    console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
  };
  const SH = await import("@colony/shared/shops");
  const { PROGRESSION } = await import("@colony/shared/progression");
  const { VILLAGER_TRADES, villagerTrade } = await import("@colony/shared/villagerTalk");
  const { TileType, TRADE_GOODS } = await import("@colony/shared/protocol");
  const NR = await import("@colony/shared/namedRoles");

  // ---- D ---- pure data.
  const badItems = [];
  for (const [id, def] of Object.entries(SH.SHOP_TRADES)) {
    for (const o of def.offers) if (o.item && !PROGRESSION.items[o.item]) badItems.push(`${id}:${o.item}`);
    if (def.offers.length < 2) badItems.push(`${id}: needs a ware and a special`);
  }
  result(badItems.length === 0, `D every ware / special is a real item (${badItems.join(", ")})`);
  result(VILLAGER_TRADES.every((t) => SH.SHOP_TRADE_BY_VILLAGER[t.id]), `D every villager trade keeps a store (${VILLAGER_TRADES.map((t) => t.id).join(", ")})`);
  result(Object.values(SH.SHOP_TRADES).some((d) => d.offers.some((o) => o.opinion > 0)) && Object.values(SH.SHOP_TRADES).every((d) => d.sells.length + d.buys.length > 0), "D every store trades goods; some offers are kept for friends");

  // ---- world ----
  const HL = await import("./src/herolife.ts");
  const SHS = await import("./src/shops.ts");
  const DI = await import("./src/diplomacy.ts");
  const bt = await import("./src/buildingTemplates.ts");
  const stt = await import("./src/settlementTemplates.ts");
  const { state, mobs, hearths, gates, players, colonists } = await import("./src/state.ts");
  const { markTileRegistryStale } = await import("./src/chunks.ts");
  const SI = await import("./src/sites.ts");
  const { clearOwners, tileIndex } = await import("./src/tiles.ts");
  const { GAME_DAY_TICKS, DAY_TICKS } = await import("./src/constants.ts");
  const { heroProfileOf } = await import("./src/heroes.ts");
  const { itemCount } = await import("./src/progression.ts");
  bt.loadBuildingTemplates();
  stt.loadSettlementTemplates();
  state.tiles.fill(TileType.Empty);
  markTileRegistryStale();
  mobs.clear(); hearths.clear(); clearOwners(); SI.clearSites(); gates.clear();
  const s = stt.stampSettlement(stt.settlementTemplateById("village-street"), 20, 20);
  s.awake = true; s.sighted = true;
  SI.spawnSiteWorkers(s);
  const setRel = (v) => SI.adjustRelation(0, s.id, v - SI.relationOf(0, s.id));
  setRel(0);
  state.cycleTick = 2 * GAME_DAY_TICKS + 100; // morning
  const sent = [];
  const player = { id: "sh", profileKey: "sh", clan: 0, dead: false, hp: 100, maxHp: 100, x: (s.keepX + 0.5) * 32, y: (s.keepY + 1.5) * 32, socket: { readyState: 1, OPEN: 1, send: (m) => sent.push(JSON.parse(m)) } };
  players.set(player.id, player);
  const life = HL.lifeOf(player);
  const last = () => sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
  const choose = (d, re) => {
    const i = d?.choices.findIndex((c) => re.test(c.label)) ?? -1;
    if (i < 0) return null;
    HL.handleDialogueChoice(player, i);
    return last();
  };

  // ---- P ---- prices (pure formula over the hall's own prices).
  const loops = [];
  const markup = [];
  for (const tier of ["neutral", "friendly", "allied", "vassal"]) {
    for (const g of TRADE_GOODS) {
      const hb = DI.unitPrice(g, "buy", tier, 0), hs = DI.unitPrice(g, "sell", tier, 0);
      const wbMin = SH.shopUnitFromHall(hb, hs, "buy", SH.SHOP_PERSONAL_MAX), wsMax = SH.shopUnitFromHall(hb, hs, "sell", SH.SHOP_PERSONAL_MAX);
      const wb0 = SH.shopUnitFromHall(hb, hs, "buy", 0), ws0 = SH.shopUnitFromHall(hb, hs, "sell", 0);
      if (!(wbMin > wsMax && wbMin >= hs && hb >= wsMax && wb0 < hb && ws0 > hs)) loops.push(`${tier} ${g}: hall ${hb.toFixed(2)}/${hs.toFixed(2)} worker ${wbMin.toFixed(2)}/${wsMax.toFixed(2)}`);
      if (tier === "neutral") markup.push([hb / wb0, ws0 / hs]);
    }
  }
  result(loops.length === 0, `P at every tier the worker sits inside the hall's spread, even at the best opinion and skill: no profit loop (${loops.slice(0, 3).join("; ")})`);
  result(markup.every(([b, sl]) => b > 1.2 && b < 1.3 && sl > 1.2 && sl < 1.35), `P at Neutral the hall asks ${markup[0][0].toFixed(2)}x the worker's price and pays ${(1 / markup[0][1]).toFixed(2)}x what the worker pays`);
  result(SH.personalShare(100, 4) === SH.SHOP_PERSONAL_MAX && SH.personalShare(0, 1) === 0 && SH.personalShare(50, 2) > 0, "P the personal share grows with opinion and Trading skill, capped");

  // ---- V ---- a settlement farmer outdoors.
  const proto = s.workers.map((id) => mobs.get(id)).find((m) => m && m.siteWorker === "farm" && m.id !== s.workers[0]) ?? mobs.get(s.workers[0]);
  let fid = "";
  for (let k = 0; k < 500 && !fid; k++) if (villagerTrade(NR.nameHash(`${s.id}:resident:farm:t${k}`)).id === "farmer") fid = `${s.id}:resident:farm:t${k}`;
  const farmer = { ...proto, id: fid, path: [] };
  mobs.set(fid, farmer);
  s.workers.push(fid);
  player.x = farmer.x; player.y = farmer.y + 16;
  const farmerName = NR.nameFor(fid);
  s.stock.grain = 30; s.stock.gold = 300;
  state.stock.gold = 500; state.stock.grain = 0;
  life.pack = {};
  HL.startTalk(player, { role: "villager", name: farmerName, d: 0, site: s, mob: farmer });
  let d = last();
  result(d?.choices.some((c) => c.label === "Let me see your wares."), `V a farmer offers his wares (${d?.choices.map((c) => c.label).join(" / ")})`);
  d = choose(d, /see your wares/);
  result(/Sells grain/.test(d?.text ?? "") && /town hall/.test(d.text) && /Buys tools/.test(d.text), `V the store page: ${d?.text.split("\n").slice(0, 3).join(" | ")}`);
  let expect = 0;
  for (let i = 0; i < 5; i++) expect += SHS.shopUnitPrice(s, 0, "grain", "buy", 0, i);
  expect = Math.ceil(expect);
  const hall = DI.unitPrice("grain", "buy", "neutral", 0);
  const rel0 = SI.relationOf(0, s.id);
  d = choose(d, /Buy 5 grain/);
  const paid = 500 - state.stock.gold;
  result(life.pack.grain === 5 && s.stock.grain === 25 && state.stock.grain === 0 && paid === expect && paid < hall * 5, `V bought 5 grain into the pack for ${paid} gold (hall would be ${Math.ceil(hall * 5)}): pool ${s.stock.grain}, pack ${life.pack.grain}, stockpile ${state.stock.grain}`);
  const t1 = s.diplo[0].shops[farmerName];
  result(t1.opinion > 0 && SI.relationOf(0, s.id) > rel0 && s.stock.gold === 300 + paid, `V opinion ${t1.opinion}, relation ${rel0} -> ${SI.relationOf(0, s.id).toFixed(2)}, the gold went to the town's purse`);
  life.pack.tools = 5;
  const gold1 = state.stock.gold;
  const sellUnit = SHS.shopUnitPrice(s, 0, "tools", "sell", SH.personalShare(t1.opinion, 1));
  HL.startTalk(player, { role: "villager", name: farmerName, d: 0, site: s, mob: farmer });
  d = choose(choose(last(), /see your wares/), /^Sell 5 tools/);
  const got = state.stock.gold - gold1;
  result(!life.pack.tools && s.stock.tools >= 5 && got >= Math.floor(sellUnit * 5) - 1 && got > DI.unitPrice("tools", "sell", "neutral", 0) * 5, `V sold 5 tools from the pack for ${got} gold (hall would pay ${Math.floor(DI.unitPrice("tools", "sell", "neutral", 0) * 5)}): ${d?.text.split("\n")[0]}`);
  s.stock.grain = 100;
  life.pack = {};
  for (let i = 0; i < 6; i++) choose(last(), /Buy 5 grain/);
  const capped = last().choices.find((c) => /Buy 5 grain/.test(c.label));
  result(t1.bought.grain === SH.SHOP_DAILY_CAP_PER_GOOD && !!capped?.disabled, `V ${SH.SHOP_DAILY_CAP_PER_GOOD} a day per good from one worker (bought ${t1.bought.grain}; "${capped?.disabled}")`);
  result(t1.gain <= SH.SHOP_OPINION_DAILY_CAP + 1e-9, `V opinion gain capped at ${SH.SHOP_OPINION_DAILY_CAP} a day (${t1.gain})`);

  // ---- S ---- the smith indoors.
  const IN = await import("./src/interiors.ts");
  let forge = null;
  for (let y = s.y0; y <= s.y1 && !forge; y++) for (let x = s.x0; x <= s.x1; x++) if (state.tiles[tileIndex(x, y)] === TileType.Blacksmith) { forge = { x, y }; break; }
  const smithName = NR.namedRoleName(s.id, "smith");
  if (!forge) result(false, "S the village has a forge");
  else {
    player.x = (forge.x + 0.5) * 32; player.y = (forge.y + 2.5) * 32;
    const why = IN.enterInterior(player, forge.x, forge.y);
    const inside = { key: player.interior.key, x: player.interior.x, y: player.interior.y, anchor: { x: forge.x, y: forge.y } };
    const smithTalk = () => { HL.startTalk(player, { role: "smith", name: smithName, d: 0, site: s, inside }); return choose(last(), /see your wares/); };
    d = smithTalk();
    result(why === "" && /Sells tools/.test(d?.text ?? "") && /Buys iron ore/.test(d.text), `S the smith's store at the forge: ${d?.text.split("\n").slice(1, 3).join(" | ")}`);
    state.stock.gold = 1000;
    const ware = SH.SHOP_TRADES.smith.offers[0];
    const n0 = itemCount(ware.item);
    d = choose(d, new RegExp(`^Buy ${ware.label}`));
    result(itemCount(ware.item) === n0 + 1 && /in your stores/.test(d?.text ?? ""), `S the ware of the day: ${ware.label} into the stores (${d?.text.split("\n")[0]})`);
    const again = d.choices.find((c) => c.label.startsWith(`Buy ${ware.label}`));
    result(again?.disabled === "Sold out today", `S once a day (${again?.disabled})`);
    // A special kept for friends: find a rotation that shows one.
    const day0 = DI.gameDay();
    let k = 0;
    while (k < 30 && !SH.specialsFor("smith", `${s.id}|${smithName}`, day0 + k).some((o) => o.opinion > 0)) k += SH.SHOP_SPECIAL_DAYS;
    state.cycleTick += k * GAME_DAY_TICKS;
    const special = SH.specialsFor("smith", `${s.id}|${smithName}`, DI.gameDay()).find((o) => o.opinion > 0);
    s.diplo[0].shops[smithName].opinion = 0;
    d = smithTalk();
    const locked = d?.choices.find((c) => c.label.startsWith(`Buy ${special?.label}`));
    result(!!special && /Kept for friends/.test(locked?.disabled ?? ""), `S ${special?.label} is kept for friends (${locked?.disabled})`);
    s.diplo[0].shops[smithName].opinion = 100;
    d = smithTalk();
    const inv0 = heroProfileOf(player).inventory.length;
    const items0 = special?.item ? itemCount(special.item) : 0;
    const gold0 = state.stock.gold;
    const full = SH.offerPrice(special, 1, 0);
    d = choose(d, new RegExp(`^Buy ${special.label.replace(/[()]/g, ".")}`));
    const ok = special.gear ? heroProfileOf(player).inventory.length === inv0 + 1 : itemCount(special.item) === items0 + (special.n ?? 1);
    result(ok && gold0 - state.stock.gold < full, `S a friend buys ${special.label} for ${gold0 - state.stock.gold} gold (list ${full}): ${d?.text.split("\n")[0]}`);
    // Night: the forge is shut.
    const dayStart = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS;
    state.cycleTick = dayStart + DAY_TICKS + 50;
    d = smithTalk();
    result(/Shut for the night/.test(d?.text ?? "") && !d.choices.some((c) => /^Buy/.test(c.label)), `S at night the forge is shut: ${d?.text.split("\n").at(-1)}`);
    HL.closeTalk(player);
    IN.exitInterior(player);
    // ---- N ----
    player.x = farmer.x; player.y = farmer.y + 16;
    HL.startTalk(player, { role: "villager", name: farmerName, d: 0, site: s, mob: farmer });
    d = choose(last(), /see your wares/);
    result(/Shut for the night/.test(d?.text ?? ""), `N at night the farmer refuses too`);
    state.cycleTick = dayStart + GAME_DAY_TICKS + 100;
  }
  result(SHS.shopTradeOf({ role: "trader", name: NR.namedRoleName(s.id, "trader"), siteId: s.id, inside: { anchor: { x: s.keepX, y: s.keepY } } }) === undefined
    && SHS.shopTradeOf({ role: "trader", name: NR.namedRoleName(s.id, "trader"), siteId: s.id, mobId: s.workers[0] }) === undefined
    && SHS.shopTradeOf({ role: "folk", name: "Ada" }) === undefined, "N the merchant keeps the hall's trade; your own people keep no store for you");

  // ---- O ---- dawn output.
  s.stock.iron = 3; s.stock.wool = 0;
  const tools = SHS.settlementDawnOutput(s, "tools", 2);
  const clothes = SHS.settlementDawnOutput(s, "clothes", 2);
  result(tools === 1 && s.stock.iron === 1 && clothes === 0, `O crafted goods need inputs: 2 tools planned, 3 iron -> ${tools} made (iron left ${s.stock.iron}); no wool -> ${clothes} cloth`);
  const calm = SHS.settlementDawnOutput(s, "meat", 6);
  s.hostileUntilTick = state.cycleTick;
  const raided = SHS.settlementDawnOutput(s, "meat", 6);
  s.hostileUntilTick = undefined;
  result(calm === 6 && raided === 3, `O after a raid the workshops make half: meat ${calm} -> ${raided}`);
  const { calendarNow } = await import("./src/calendar.ts");
  const c0 = state.cycleTick;
  const seasonsOff0 = state.seasonsOff;
  state.seasonsOff = false;
  for (let i = 0; i < 40 && calendarNow().season !== 3; i++) state.cycleTick += GAME_DAY_TICKS;
  const winter = calendarNow().season === 3 ? SHS.settlementDawnOutput(s, "grain", 20) : -1;
  state.cycleTick = c0;
  state.seasonsOff = seasonsOff0;
  result(winter === 10, `O crops in winter: grain 20 -> ${winter}`);

  // ---- C ---- the colony's own store.
  const tx = 120, ty = 120;
  state.tiles[tileIndex(tx, ty)] = TileType.Blacksmith;
  state.stock.tools = 35; state.stock.gold = 100;
  let st = SHS.colonyStoreAt(tx, ty);
  result(st?.trade === "smith" && st.keeper === null && st.buyers === 0, `C an own forge with nobody posted: a shut store (${SHS.colonyStoreLine(st)})`);
  colonists.set("sh-smith", { id: "sh-smith", kind: "villager", clan: 0, hp: 10, maxHp: 10, x: tx * 32, y: ty * 32, postX: tx, postY: ty, person: { name: "Ada", homeX: -1, homeY: -1 } });
  st = SHS.colonyStoreAt(tx, ty);
  const row = st?.shelf.find((r) => r.good === "tools");
  result(st?.keeper === "Ada" && row?.qty === 35 - SH.SHOP_OWN_RESERVE, `C Ada's store: ${SHS.colonyStoreLine(st)}`);
  const sale = SHS.sellFromColonyStore(tx, ty, "tools", 40);
  result(sale.qty === 15 && state.stock.tools === 20 && state.stock.gold === 100 + sale.gold && sale.gold === Math.floor(15 * row.price), `C a buyer takes the shelf (${sale.qty} tools for ${sale.gold} gold): stockpile keeps its reserve (${state.stock.tools}), goods became gold`);
  colonists.delete("sh-smith");
  const before = JSON.stringify(state.stock);
  const cargo = { wood: 30, grain: 20 };
  const g = SHS.ownPeopleSale(cargo, 70, 1.1);
  result(g === Math.floor(70 * 0.5 * 1.1) && Object.keys(cargo).length === 0 && JSON.stringify(state.stock) === before, `C own people buy a wagon's cargo: ${g} gold, the cargo used up, no stock added anywhere`);

  // ---- L ---- save / load.
  const op = SHS.shopOpinion(s, 0, farmerName);
  const saved = JSON.parse(JSON.stringify(SI.sitesForSave()));
  SI.restoreSites(saved);
  const s2 = [...(await import("./src/state.ts")).sites.values()].find((x) => x.id === s.id);
  result(op > 0 && SHS.shopOpinion(s2, 0, farmerName) === op, `L save / load keeps the farmer's opinion of you (${op})`);

  console.log(fails ? `${fails} FAILED` : "ALL PASS");
  process.exit(fails ? 1 : 0);
}
