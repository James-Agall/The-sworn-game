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
  const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
  const scratch = mkdtempSync(path.join(tmpdir(), "shops-test-"));
  const child = spawn(process.execPath, [TSX, fileURLToPath(import.meta.url)], {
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
  const TD = await import("./src/today.ts");
  const bt = await import("./src/buildingTemplates.ts");
  const stt = await import("./src/settlementTemplates.ts");
  const { state, mobs, hearths, gates, players, colonists } = await import("./src/state.ts");
  const { markTileRegistryStale } = await import("./src/chunks.ts");
  const SI = await import("./src/sites.ts");
  const { clearOwners, tileIndex } = await import("./src/tiles.ts");
  const { GAME_DAY_TICKS, DAY_TICKS } = await import("./src/constants.ts");
  const { heroProfileOf } = await import("./src/heroes.ts");
  const { itemCount } = await import("./src/items.ts");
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
  const SHS0 = await import("./src/shops.ts");
  const sv = () => sent.filter((m) => m.type === "store").at(-1)?.view;
  const storeAct = (act, key, qty) => { SHS0.handleStoreAct(player, { store: "w", act, key, qty }); return sv(); };
  const rowOf = (v, key) => v?.rows.find((r) => r.key === key);

  // ---- P ---- prices (pure formula over the hall's own prices).
  const loops = [];
  const markup = [];
  for (const tier of ["neutral", "friendly", "allied", "vassal"]) {
    for (const g of TRADE_GOODS) {
      // A town with plenty, where its gold-shop ceiling does not bite and the plain spread shows.
      const hb = DI.unitPrice(g, "buy", tier, 200), hs = DI.unitPrice(g, "sell", tier, 200);
      const best = SH.SHOP_PERSONAL_MAX + SH.SHOP_HAGGLE_SHARE;
      const wbMin = SH.shopUnitFromHall(hb, hs, "buy", best), wsMax = SH.shopUnitFromHall(hb, hs, "sell", best);
      const wb0 = SH.shopUnitFromHall(hb, hs, "buy", 0), ws0 = SH.shopUnitFromHall(hb, hs, "sell", 0);
      if (!(wbMin > wsMax && wbMin >= hs && hb >= wsMax && wb0 < hb && ws0 > hs)) loops.push(`${tier} ${g}: hall ${hb.toFixed(2)}/${hs.toFixed(2)} worker ${wbMin.toFixed(2)}/${wsMax.toFixed(2)}`);
      if (tier === "neutral") markup.push([hb / wb0, ws0 / hs]);
    }
  }
  result(loops.length === 0, `P at every tier the worker sits inside the hall's spread, even at the best opinion, skill and a won haggle: no profit loop (${loops.slice(0, 3).join("; ")})`);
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
  let v = sv();
  result(v?.id === "w" && rowOf(v, "grain")?.buy < DI.unitPrice("grain", "buy", "neutral", 0) && rowOf(v, "tools")?.sell > 0 && /town hall/i.test(v.lines.join(" ")) && d.choices.some((c) => /Haggle/.test(c.label)), `V the store panel opens beside the talk: ${v?.rows.map((r) => `${r.label} ${r.buy ?? r.sell}`).join(", ")} (page: ${d?.choices.map((c) => c.label).join(" / ")})`);
  let expect = 0;
  for (let i = 0; i < 5; i++) expect += SHS.shopUnitPrice(s, 0, "grain", "buy", 0, i);
  expect = Math.ceil(expect);
  const hall = DI.unitPrice("grain", "buy", "neutral", 0);
  const rel0 = SI.relationOf(0, s.id);
  v = storeAct("buy", "grain", 5);
  const paid = 500 - state.stock.gold;
  result(life.pack.grain === 5 && s.stock.grain === 25 && state.stock.grain === 0 && paid === expect && paid < hall * 5, `V bought 5 grain into the pack for ${paid} gold (hall would be ${Math.ceil(hall * 5)}): pool ${s.stock.grain}, pack ${life.pack.grain}, stockpile ${state.stock.grain}`);
  const t1 = s.diplo[0].shops[farmerName];
  result(t1.opinion > 0 && SI.relationOf(0, s.id) > rel0 && s.stock.gold === 300 + paid, `V opinion ${t1.opinion}, relation ${rel0} -> ${SI.relationOf(0, s.id).toFixed(2)}, the gold went to the town's purse`);
  life.pack.tools = 5;
  const gold1 = state.stock.gold;
  const sellUnit = SHS.shopUnitPrice(s, 0, "tools", "sell", SH.personalShare(t1.opinion, 1));
  v = storeAct("sell", "tools", 5);
  const got = state.stock.gold - gold1;
  result(!life.pack.tools && s.stock.tools >= 5 && got >= Math.floor(sellUnit * 5) - 1 && got >= Math.floor(DI.unitPrice("tools", "sell", "neutral", 0) * 5), `V sold 5 tools from the pack for ${got} gold (hall would pay ${Math.floor(DI.unitPrice("tools", "sell", "neutral", 0) * 5)}): ${v?.result}`);
  s.stock.grain = 100;
  life.pack = {};
  for (let i = 0; i < 6; i++) v = storeAct("buy", "grain", 5);
  const capped = rowOf(v, "grain");
  result(t1.bought.grain === SH.SHOP_DAILY_CAP_PER_GOOD && capped?.buyLeft === 0 && !!capped.disabled, `V ${SH.SHOP_DAILY_CAP_PER_GOOD} a day per good from one worker (bought ${t1.bought.grain}; "${capped?.disabled}")`);
  result(s.shelves[farmerName].goods.grain <= SH.SHOP_SHELF_MAX && SHS0.workerShelf(s, farmerName, "farmer", "grain") <= s.stock.grain, `K his own shelf (${SHS0.workerShelf(s, farmerName, "farmer", "grain")} grain, at most ${SH.SHOP_SHELF_MAX}) never exceeds the town's pool (${s.stock.grain})`);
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
    result(why === "" && !!rowOf(sv(), "tools")?.buy && !!rowOf(sv(), "iron")?.sell, `S the smith's store at the forge: ${sv()?.title}: ${sv()?.rows.map((r) => r.label).join(", ")}`);
    state.stock.gold = 1000;
    const ware = SH.SHOP_TRADES.smith.offers[0];
    const n0 = itemCount(ware.item);
    v = storeAct("offer", ware.id);
    result(itemCount(ware.item) === n0 + 1 && /in your stores/.test(v?.result ?? ""), `S the ware of the day: ${ware.label} into the stores (${v?.result})`);
    const again = rowOf(v, ware.id);
    result(again?.disabled === "Sold out today", `S once a day (${again?.disabled})`);
    // A special kept for friends: find a rotation that shows one.
    const day0 = TD.gameDay();
    let k = 0;
    while (k < 30 && !SH.specialsFor("smith", `${s.id}|${smithName}`, day0 + k).some((o) => o.opinion > 0)) k += SH.SHOP_SPECIAL_DAYS;
    state.cycleTick += k * GAME_DAY_TICKS;
    const special = SH.specialsFor("smith", `${s.id}|${smithName}`, TD.gameDay()).find((o) => o.opinion > 0);
    s.diplo[0].shops[smithName].opinion = 0;
    d = smithTalk();
    const locked = rowOf(sv(), special?.id);
    result(!!special && /Kept for friends/.test(locked?.disabled ?? ""), `S ${special?.label} is kept for friends (${locked?.disabled})`);
    s.diplo[0].shops[smithName].opinion = 100;
    d = smithTalk();
    const inv0 = heroProfileOf(player).inventory.length;
    const items0 = special?.item ? itemCount(special.item) : 0;
    const gold0 = state.stock.gold;
    const full = SH.offerPrice(special, 1, 0);
    v = storeAct("offer", special.id);
    const ok = special.gear ? heroProfileOf(player).inventory.length === inv0 + 1 : itemCount(special.item) === items0 + (special.n ?? 1);
    result(ok && gold0 - state.stock.gold < full, `S a friend buys ${special.label} for ${gold0 - state.stock.gold} gold (list ${full}): ${v?.result}`);
    // Night: the forge is shut.
    const dayStart = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS;
    state.cycleTick = dayStart + DAY_TICKS + 50;
    d = smithTalk();
    result(/Shut for the night/.test(d?.text ?? "") && sv()?.rows.every((r) => r.buyLeft === 0 && r.sellLeft === 0), `S at night the forge is shut: ${sv()?.reason}`);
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
  const { calendarNow } = await import("./src/today.ts");
  const c0 = state.cycleTick;
  const seasonsOff0 = state.seasonsOff;
  state.seasonsOff = false;
  for (let i = 0; i < 40 && calendarNow().season !== 3; i++) state.cycleTick += GAME_DAY_TICKS;
  const winter = calendarNow().season === 3 ? SHS.settlementDawnOutput(s, "grain", 20) : -1;
  state.cycleTick = c0;
  state.seasonsOff = seasonsOff0;
  result(winter === 10, `O crops in winter: grain 20 -> ${winter}`);

  // ---- H ---- haggling (code decides; once per keeper per day).
  {
    state.cycleTick = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS + 100; // morning
    player.x = farmer.x; player.y = farmer.y + 16;
    HL.startTalk(player, { role: "villager", name: farmerName, d: 0, site: s, mob: farmer });
    choose(last(), /see your wares/);
    const tf = s.diplo[0].shops[farmerName];
    const p0 = rowOf(sv(), "fruit")?.buy;
    // Q7.6: haggling in words, typed to the keeper, is a roll.
    {
      const rnd0 = Math.random, { llm } = await import("./src/llm/client.ts"), mode0 = llm.getMode;
      tf.haggleDay = undefined; tf.haggle = 0; llm.getMode = () => "talk"; Math.random = () => 0;
      await HL.handleTypedTalk(player, "That is too dear. Take a little off for a friend?");
      Math.random = rnd0; llm.getMode = mode0;
      result(tf.haggle === SH.SHOP_HAGGLE_SHARE && /gives way/.test(last()?.text ?? ""), `H a haggle by talk: ${last()?.text}`);
      result(SH.haggleChance(1, 1, 0) < SH.haggleChance(2, 1, 50) && SH.haggleChance(9, 9, 100) === SH.SHOP_HAGGLE_MAX_CHANCE, "H words win more often with Speech and a good opinion");
      tf.haggleDay = undefined; tf.haggle = 0;
    }
    // Q7b.34: the haggling is a mini game; asking opens it, its outcome is handed to agreeHaggle.
    const ref = { role: "villager", siteId: s.id, name: farmerName, mobId: farmer.id }, width = SH.haggleWidth(HL.skillLevel(life, "speech"), HL.skillLevel(life, "trading"));
    const mg = await import("./src/minigames/index.ts");
    storeAct("haggle");
    const ask = sent.filter((m) => m.type === "miniGame" && m.op === "ask").at(-1);
    result(!!ask, "H Haggle in the store opens the mini game");
    mg.handleMiniGame(player, { op: "open", tx: ask.tx, ty: ask.ty }, 1000);
    const offer = sent.filter((m) => m.type === "miniGame").at(-1);
    result(JSON.stringify(offer).includes("haggling"), "H the game offered is the haggling with this keeper");
    const { botRound, MINI_GAMES } = await import("../shared/src/minigames/index.ts");
    mg.handleMiniGame(player, { op: "start", game: "haggling", tx: ask.tx, ty: ask.ty }, 1000);
    const cfg = sent.filter((m) => m.type === "miniGame" && m.op === "round").at(-1)?.cfg, played = botRound(MINI_GAMES.haggling, cfg, 1);
    mg.handleMiniGame(player, { op: "finish", end: played.t, log: JSON.parse(JSON.stringify(played.log)) }, 1000 + played.t * 40);
    const done = sent.filter((m) => m.type === "miniGame").at(-1);
    result(done.op === "result" && tf.haggle > 0 && /gives way/.test(done.text), `H a round of haggling played to its end holds for the day: ${done.text ?? done.why}`);
    tf.haggle = 0;
    tf.haggleDay = -1;
    let said = SHS0.agreeHaggle(player, ref, 1);
    const p1 = rowOf(storeAct("refresh"), "fruit")?.buy;
    result(tf.haggle === Math.round(width * 1000) / 1000 && p1 <= p0 && /gives way/.test(said), `H the best deal: fruit ${p0} -> ${p1} for the rest of the day (${said})`);
    const op0 = tf.opinion;
    said = SHS0.agreeHaggle(player, ref, 1);
    result(/Already agreed|Not again/.test(said) && tf.opinion === op0 && !!storeAct("refresh").haggle?.disabled, `H once a day per keeper: ${said}`);
    state.cycleTick += GAME_DAY_TICKS;
    tf.opinion = 10;
    said = SHS0.agreeHaggle(player, ref, null);
    result(tf.haggle === 0 && tf.opinion === 10 - SH.SHOP_HAGGLE_SOUR && /bristles/.test(said), `H talks that fall through sour their opinion a little (10 -> ${tf.opinion})`);
    result(SH.haggleWidth(1, 1) === SH.SHOP_HAGGLE_BASE && SH.haggleWidth(99, 99) === SH.SHOP_HAGGLE_SHARE && SH.haggleWidth(2, 1) > SH.haggleWidth(1, 1), `H up to ${SH.SHOP_HAGGLE_BASE} off for a stranger to haggling, wider with Speech and Trading, at most ${SH.SHOP_HAGGLE_SHARE}`);
    // Per-worker stock: after an attack the keeper's shelf is empty for the day, the pool is not.
    state.cycleTick += GAME_DAY_TICKS;
    s.hostileUntilTick = state.cycleTick;
    s.stock.grain = 80;
    result(SHS0.workerShelf(s, farmerName, "farmer", "grain") === 0 && s.stock.grain === 80, "K a raided keeper's shelf is empty the next day (the pool keeps its 80 grain)");
    s.hostileUntilTick = undefined;
    HL.closeTalk(player);
  }

  // ---- C ---- the colony's own store (shelf settings).
  const rndReal = Math.random;
  const TC = { x: s.keepX + 42, y: s.keepY + 42, level: 1, hp: 500, clan: 0 };
  state.townCenters.length = 0;
  state.townCenters.push(TC);
  const tx = TC.x + 3, ty = TC.y;
  const vx = TC.x - 3;
  state.tiles[tileIndex(tx, ty)] = TileType.Blacksmith;
  state.tiles[tileIndex(vx, ty)] = TileType.Tavern;
  markTileRegistryStale();
  state.cycleTick = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS + 100;
  state.stock.tools = 35; state.stock.gold = 100;
  let st = SHS.colonyStoreAt(tx, ty);
  result(st?.trade === "smith" && st.keeper === null && st.buyers === 0, `C an own forge with nobody posted: a shut store (${SHS.colonyStoreLine(st)})`);
  colonists.set("sh-smith", { id: "sh-smith", kind: "villager", clan: 0, hp: 10, maxHp: 10, x: tx * 32, y: ty * 32, postX: tx, postY: ty, person: { name: "Ada", homeX: -1, homeY: -1 } });
  colonists.set("sh-brewer", { id: "sh-brewer", kind: "villager", clan: 0, hp: 10, maxHp: 10, x: vx * 32, y: ty * 32, postX: vx, postY: ty, person: { name: "Hob", homeX: -1, homeY: -1 } });
  st = SHS.colonyStoreAt(tx, ty);
  const row = st?.shelf.find((r) => r.key === "tools");
  result(st?.keeper === "Ada" && row?.qty === 35 - SH.SHOP_DEFAULT_RESERVE.tools, `C Ada's store, default reserve ${SH.SHOP_DEFAULT_RESERVE.tools} tools: ${SHS.colonyStoreLine(st)}`);
  SHS.configureStore(tx, ty, "tools", false);
  result(SHS.sellFromColonyStore(tx, ty, "tools", 5).qty === 0 && state.stock.tools === 35, "C a good taken off sale: nobody can buy it");
  SHS.configureStore(tx, ty, "tools", true, "dear", 30);
  const dear = SHS.colonyStoreAt(tx, ty).shelf.find((r) => r.key === "tools");
  result(dear.qty === 5 && dear.price === Math.round(8 * SH.STORE_PRICES.dear.gold * 100) / 100, `C reserve 30 and Dear prices: ${dear.qty} on the shelf at ${dear.price}`);
  const sale = SHS.sellFromColonyStore(tx, ty, "tools", 40);
  result(sale.qty === 5 && state.stock.tools === 30 && state.stock.gold === 100 + sale.gold && sale.gold === Math.floor(5 * dear.price), `C a buyer takes only what is above the reserve (${sale.qty} tools for ${sale.gold} gold): stockpile keeps ${state.stock.tools}`);
  SHS.configureStore(tx, ty, "tools", true, "fair", 20);
  {
    const cv = SHS.colonyStoreView(player, tx, ty);
    result(cv?.own === true && cv.rows.every((r) => r.buyLeft === 0) && cv.rows.some((r) => r.key === "tools" && r.reserve === 20 && r.forSale), `C your own store's panel manages the shelf, never sells to you (${cv?.rows.map((r) => r.label).join(", ")})`);
  }
  const before = JSON.stringify(state.stock);
  const cargo = { wood: 30, grain: 20 };
  const g = SHS.ownPeopleSale(cargo, 70, 1.1);
  result(g === Math.floor(70 * 0.5 * 1.1) && Object.keys(cargo).length === 0 && JSON.stringify(state.stock) === before, `C own people buy a wagon's cargo: ${g} gold, the cargo used up, no stock added anywhere`);

  // ---- B ---- visitors walk in, buy, walk home.
  const VIS = await import("./src/visitors.ts");
  const { addItem } = await import("./src/items.ts");
  const { TICK_RATE } = await import("@colony/shared/protocol");
  setRel(30);
  state.stock.tools = 60; state.stock.gold = 0; state.stock.meat = 50;
  addItem("ale", 40);
  const goods0 = { ...state.stock }, ale0 = itemCount("ale");
  const walk = (m, maxTicks = TICK_RATE * 400) => {
    let t = 0;
    while (mobs.has(m.id) && t < maxTicks) { VIS.updateVisitor(m, 1 / TICK_RATE); state.cycleTick++; t++; }
    return t;
  };
  Math.random = () => 0.1;
  const v1 = VIS.spawnVisitor(0, TC, undefined, { trader: true });
  Math.random = rndReal;
  result(!!v1 && v1.passive && v1.visitor.stores.includes(`${tx},${ty}`), `B a travelling trader from ${v1?.visitor.fromName} comes for ${v1?.visitor.stores.join(" / ")} (budget ${v1?.visitor.budget})`);
  Math.random = () => 0.1;
  const took = walk(v1);
  Math.random = rndReal;
  result(!mobs.has(v1.id) && v1.visitor.spent > 0 && state.stock.gold === v1.visitor.spent && state.stock.tools < 60 && state.stock.tools >= SH.SHOP_DEFAULT_RESERVE.tools, `B walked in, bought and went home in ${(took / TICK_RATE).toFixed(0)} s: spent ${v1.visitor.spent} gold, tools 60 -> ${state.stock.tools}`);
  SHS.configureStore(tx, ty, "tools", false);
  SHS.configureStore(vx, ty, "ale", false);
  Math.random = () => 0.1;
  const none = VIS.spawnVisitor(0, TC);
  Math.random = rndReal;
  result(none === null && SHS.storeShelf(tx, ty).entries.length === 0, "B with nothing marked for sale (forge tools, tavern ale) nobody comes");
  SHS.configureStore(tx, ty, "tools", true);
  SHS.configureStore(vx, ty, "ale", true);

  // ---- G ---- visitors really travel: from home, on foot, through the clan's gates.
  {
    const CB = await import("./src/combat.ts");
    const DIP = await import("./src/diplomacy.ts");
    const wallX = TC.x - 8;
    for (let y = 0; y < state.WORLD_TILES_Y; y++) state.tiles[tileIndex(wallX, y)] = TileType.Wall;
    const gi = tileIndex(wallX, TC.y);
    state.tiles[gi] = TileType.Gate;
    markTileRegistryStale();
    state.gateTilesDirty = true;
    CB.updateGates();
    state.cycleTick = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS + 100;
    const toolsBeforeG = state.stock.tools;
    state.stock.tools = 200;
    const go = (m, until, maxTicks = TICK_RATE * 300) => {
      let t = 0, maxStep = 0, opened = false, crossed = false;
      while (mobs.has(m.id) && t < maxTicks && !until(m)) {
        const x0 = m.x, y0 = m.y;
        VIS.updateVisitor(m, 1 / TICK_RATE);
        CB.updateGates();
        maxStep = Math.max(maxStep, Math.hypot(m.x - x0, m.y - y0));
        opened ||= CB.gateAt(gi).open;
        crossed ||= m.x / 32 > wallX + 0.5;
        state.cycleTick++; t++;
      }
      return { t, maxStep, opened, crossed };
    };
    Math.random = () => 0.1;
    const w1 = VIS.spawnVisitor(0, TC);
    Math.random = rndReal;
    const sx = Math.floor(w1.x / 32), sy = Math.floor(w1.y / 32);
    const home = VIS.homeTile(s, TC);
    result(DIP.tilesToWalls(s, sx, sy) <= 1 && sx === home.x && sy === home.y, `G a visitor sets out from its home settlement (${sx},${sy}, at ${s.name}'s yard post nearest you), ${Math.round(Math.hypot(sx - TC.x, sy - TC.y))} tiles from your Town Center`);
    Math.random = () => 0.1;
    const r1 = go(w1, (m) => m.visitor.leg === "browse");
    Math.random = rndReal;
    const walked = Math.hypot(w1.x / 32 - sx, w1.y / 32 - sy);
    result(w1.visitor.leg === "browse" && r1.maxStep < 32 && walked > 40 && r1.crossed, `G it arrives on foot: ${walked.toFixed(0)} tiles in ${(r1.t / TICK_RATE).toFixed(0)} s, never more than ${r1.maxStep.toFixed(1)} px a tick`);
    result(r1.opened, "G the clan's gate on auto opened for the welcome visitor");
    mobs.delete(w1.id);
    // A gate the player closes in front of it: it waits, gives up and walks home.
    Math.random = () => 0.1;
    const w2 = VIS.spawnVisitor(0, TC);
    Math.random = rndReal;
    const h2 = { x: w2.x, y: w2.y };
    Math.random = () => 0.1;
    go(w2, (m) => Math.hypot(m.x / 32 - wallX, m.y / 32 - TC.y) <= 4);
    Math.random = rndReal;
    CB.gateAt(gi).lock = "closed";
    CB.gateAt(gi).open = false;
    const r2 = go(w2, (m) => !!m.visitor.gaveUp);
    result(!!w2.visitor.gaveUp && r2.t <= (SH.VISITOR_GATE_WAIT_SECONDS + 5) * TICK_RATE && !r2.crossed && w2.visitor.spent === 0 && !CB.gateAt(gi).open, `G a gate the player closed keeps it out: it reached the gate, waited and gave up after ${(r2.t / TICK_RATE).toFixed(0)} s (wait ${SH.VISITOR_GATE_WAIT_SECONDS} s)`);
    let lastX = w2.x, lastY = w2.y;
    let t3 = 0;
    while (mobs.has(w2.id) && t3 < TICK_RATE * 300) { lastX = w2.x; lastY = w2.y; VIS.updateVisitor(w2, 1 / TICK_RATE); CB.updateGates(); state.cycleTick++; t3++; }
    result(!mobs.has(w2.id) && Math.hypot(lastX - h2.x, lastY - h2.y) <= 48, `G it walked home and only vanished there (last seen ${(Math.hypot(lastX - h2.x, lastY - h2.y) / 32).toFixed(1)} tiles from home)`);
    state.stock.tools = toolsBeforeG; // the test's own top-up for this section, not a sale
    for (let y = 0; y < state.WORLD_TILES_Y; y++) state.tiles[tileIndex(wallX, y)] = TileType.Empty;
    markTileRegistryStale();
    state.gateTilesDirty = true;
    CB.updateGates();
  }

  // ---- T ---- the tavern: late visitors take a room, pay at dawn once per night.
  const dayT = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS;
  state.cycleTick = dayT + Math.floor(DAY_TICKS * 0.6);
  Math.random = () => 0.1;
  const late = [VIS.spawnVisitor(0, TC), VIS.spawnVisitor(0, TC), VIS.spawnVisitor(0, TC)];
  for (const m of late) if (m) walk(m);
  Math.random = rndReal;
  const lodged = VIS.lodgersOf(0);
  result(late[0]?.visitor.wantsRoom && lodged.length === SH.LODGING_ROOMS_PER_LEVEL && late[2] === null, `T late visitors take the ${SH.LODGING_ROOMS_PER_LEVEL} rooms of a level-1 tavern; a third finds none and does not come (${lodged.length} lodged)`);
  const goldL = state.stock.gold;
  state.cycleTick = dayT + GAME_DAY_TICKS + 10;
  VIS.lodgersDawn();
  const paid1 = state.stock.gold - goldL;
  const perNight = SH.LODGING_GOLD[0] + SH.MEAL_GOLD + 5;
  VIS.lodgersDawn();
  result(paid1 === lodged.length * perNight && state.stock.gold - goldL === paid1, `T dawn: ${lodged.length} lodgers pay ${paid1} gold (room ${SH.LODGING_GOLD[0]} + meal ${SH.MEAL_GOLD} + ale 5 each), and only once per night`);
  const savedL = JSON.parse(JSON.stringify(VIS.lodgersForSave()));
  VIS.restoreVisitors([]);
  VIS.restoreVisitors(savedL);
  result(VIS.lodgersOf(0).length === lodged.length && VIS.lodgersOf(0)[0].nights === savedL[0].nights, `T save / load mid-stay keeps ${VIS.lodgersOf(0).length} lodgers (${savedL[0].nights} night(s) left)`);
  const gold2 = state.stock.gold;
  state.cycleTick += GAME_DAY_TICKS;
  VIS.lodgersDawn();
  const woke = [...mobs.values()].filter((m) => m.visitor && m.visitor.clan === 0);
  result(state.stock.gold - gold2 === lodged.length * perNight && VIS.lodgersOf(0).length === 0 && woke.length === lodged.length, `T after the loaded stay: the next night paid once more, ${woke.length} lodgers come out to shop`);
  for (const m of woke) walk(m);
  const added = Object.keys(goods0).filter((k) => k !== "gold" && (state.stock[k] ?? 0) > (goods0[k] ?? 0));
  result(added.length === 0 && itemCount("ale") <= ale0 && state.stock.meat < 50, `T no stock was added anywhere (meals ate meat 50 -> ${state.stock.meat}, ale ${ale0} -> ${itemCount("ale")})`);

  // ---- X ---- cost: visitors at the hard cap.
  state.cycleTick = Math.floor(state.cycleTick / GAME_DAY_TICKS) * GAME_DAY_TICKS + 100;
  state.stock.tools = 5000;
  Math.random = () => 0.1;
  const crowd = [];
  for (let i = 0; i < SH.VISITOR_HARD_CAP; i++) { const m = VIS.spawnVisitor(0, TC); if (m) crowd.push(m); }
  Math.random = rndReal;
  const T = TICK_RATE * 60;
  const t0 = performance.now();
  for (let i = 0; i < T; i++) {
    VIS.updateVisitors();
    for (const m of crowd) if (mobs.has(m.id)) VIS.updateVisitor(m, 1 / TICK_RATE);
    state.cycleTick++;
  }
  const perTick = ((performance.now() - t0) / T) * 1000;
  result(crowd.length === SH.VISITOR_HARD_CAP && perTick < 500, `X ${crowd.length} visitors (the hard cap) for ${T} ticks: ${perTick.toFixed(1)} µs per tick (decisions every ${SH.VISITOR_DECIDE_SECONDS} s)`);
  for (const m of crowd) mobs.delete(m.id);
  VIS.restoreVisitors([]);

  // ---- F ---- another clan's hero buys at your store.
  {
    const { clans, makeClan, tileClan } = await import("./src/state.ts");
    const clanB = makeClan(1, "Clan B", 0x335577);
    clans.push(clanB);
    const bx = TC.x + 6;
    state.tiles[tileIndex(bx, ty)] = TileType.Blacksmith;
    tileClan.set(tileIndex(bx, ty), 1);
    clanB.stock.tools = 50;
    colonists.set("sh-b", { id: "sh-b", kind: "villager", clan: 1, hp: 10, maxHp: 10, x: bx * 32, y: ty * 32, postX: bx, postY: ty, person: { name: "Bera", homeX: -1, homeY: -1 } });
    player.x = (bx + 0.5) * 32; player.y = (ty + 2.5) * 32;
    life.pack = {};
    state.stock.gold = 500;
    const fv = SHS.colonyStoreView(player, bx, ty);
    const txt = SHS.foreignStoreBuy(player, bx, ty, "tools", 5);
    const cost = 500 - state.stock.gold;
    result(fv?.own === false && (rowOf(fv, "tools")?.buyLeft ?? 0) > 0 && life.pack.tools === 5 && cost === 40 && clanB.stock.gold === 40 && clanB.stock.tools === 45, `F another clan's hero buys at Bera's forge: "${txt}" (their stock 50 -> ${clanB.stock.tools}, their gold +${clanB.stock.gold})`);
    colonists.delete("sh-b");
    tileClan.delete(tileIndex(bx, ty));
    clans.pop();
  }
  colonists.delete("sh-smith");
  colonists.delete("sh-brewer");

  // ---- L ---- save / load.
  const op = SHS.shopOpinion(s, 0, farmerName);
  const saved = JSON.parse(JSON.stringify(SI.sitesForSave()));
  SI.restoreSites(saved);
  const s2 = [...(await import("./src/state.ts")).sites.values()].find((x) => x.id === s.id);
  result(op > 0 && SHS.shopOpinion(s2, 0, farmerName) === op, `L save / load keeps the farmer's opinion of you (${op})`);

  console.log(fails ? `${fails} FAILED` : "ALL PASS");
  process.exit(fails ? 1 : 0);
}
