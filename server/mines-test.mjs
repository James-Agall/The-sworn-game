// Scripted test: layered mines (2026-11-19; ROADMAP "Layered mines — landed", before it "Deep mines — landed"). Needs a
// private server with COLONY_TEST_HOOKS=1, a scratch COLONY_SAVE_DIR, instant build, W80 and NOT COLONY_UNLOCK_ALL
// (scripts/run-tests.mjs gives all of that: `npm test -- mines`). Checks: world gen makes no deposit veins and puts iron
// ore near the start (mining rework 2026-11-26); only the Quarry and the Mine are buildable (the old Coal / Copper / Tin
// mines are inert legacy); the Quarry only on plain rock (ore and cave rock refused, with a message); a Mine needs a
// Quarry and an iron ore outcrop (rock, bare ground and the retired deposit tiles refused; the ore is given back when
// it is demolished); each level of a Mine is a layer: a new layer breaks into a nest
// (danger by layer: more, stronger monsters deeper), must be cleared before it produces; level 1 digs copper, tin and
// limestone; the Bloomery (one furnace: the Foundry is retired) casts the bronze anvil and hammer & tongs, so a Blacksmith
// needs no iron (not even to build); its level is the
// anvil tier (a tier-1 anvil forges the bronze pickaxe, not the iron one; panel text); level 2 needs the bronze pickaxe
// and digs iron ore and coal; level 3 the iron pickaxe (+ vent, pump) and digs gold and lead; inside, the old mine head
// on a level leads down to the next and the mat back up; the hero fights per layer (bites, kills, loot, cleared), a
// fallen hero is put outside; soldiers clear the shallowest infested layer; re-infestation by layer at dawn (a miner
// killed; the foreman; guards; odds); hazards; mineral nodes inside (the hero mines one ore of the level's pool, a
// day to grow back, never while infested, the level's pickaxe, full-pack safe); the Quarry is unchanged apart from
// its stone-only rock nodes; save / load keeps every layer and the nodes' timers.
import WebSocket from "ws";

const ws = new WebSocket(`ws://localhost:${process.env.PORT ?? 8080}`);
const TILE = 32;
const T = {
  Empty: 0, IronOre: 7, Rock: 8, Mine: 9, Quarry: 10, Blacksmith: 26, Bloomery: 101, CaveRock: 177,
  CoalSeam: 149, CopperOre: 150, TinOre: 151, CoalMine: 152, CopperMine: 153, TinMine: 154, Foundry: 159,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const c = { welcome: null, snap: null, tiles: [], W: 0, events: [], chron: [], hooks: new Map(), saves: [], info: undefined, mobs: null, view: undefined };
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const send = (m) => ws.send(JSON.stringify(m));
const until = async (fn, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await fn()) return true;
  return !!(await fn());
};
const hook = async (op, args = {}) => {
  c.hooks.delete(op);
  send({ type: "testHook", op, ...args });
  await until(() => c.hooks.has(op), 5000);
  return c.hooks.get(op);
};
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") {
    c.welcome = m;
    c.snap = null;
    c.W = m.worldTilesX;
    c.tiles = [...m.tiles];
  } else if (m.type === "snapshot") c.snap = m;
  else if (m.type === "tileUpdate") c.tiles[m.tileY * c.W + m.tileX] = m.tile;
  else if (m.type === "event") c.events.push(m.text);
  else if (m.type === "chronicle") c.chron.push(...m.entries);
  else if (m.type === "testHookResult") c.hooks.set(m.op, m);
  else if (m.type === "saveResult") c.saves.push(m);
  else if (m.type === "buildingInfo") c.info = m.info;
  else if (m.type === "interiorMobs") c.mobs = m;
  else if (m.type === "interior") c.view = m.view;
});
await new Promise((res, rej) => { ws.once("open", res); ws.once("error", rej); });
await until(() => c.welcome && c.snap, 20000);
c.welcome = null;
send({ type: "restart", difficulty: "normal" });
await until(() => c.welcome && c.snap, 30000);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("setCycleTick", { tick: 20 * 10 });

const tileAt = (x, y) => c.tiles[y * c.W + x];
const raw = (x, y, tile) => hook("setTileRaw", { tx: x, ty: y, tile });
const ff = (ticks) => hook("fastForward", { ticks });
const tp = (tx, ty) => hook("teleportPlayer", { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });
const evSince = (n) => c.events.slice(n).join(" | ");
const place = async (x, y, tile, want = tile, tries = want === tile ? 6 : 1) => {
  await tp(x - 1, y - 1);
  for (let i = 0; i < tries && tileAt(x, y) !== want; i++) {
    send({ type: "setTile", tileX: x, tileY: y, tile });
    await until(() => tileAt(x, y) === want, 400);
    if (tileAt(x, y) !== want && tries > 1) await ff(10);
  }
};
const info = async (x, y) => {
  c.info = undefined;
  send({ type: "buildingInfo", tileX: x, tileY: y });
  await until(() => c.info !== undefined, 3000);
  return c.info;
};
const prog = (args = {}) => hook("progression", args);
const total = async (id) => (await prog()).items[id] ?? 0;
const stock = async () => (await hook("setStock", { stock: {} })).stock;
const setItems = (it, quality = 1) => prog({ items: it, quality });
const setExact = async (id, n) => setItems({ [id]: n - ((await prog()).items[id] ?? 0) });
const runUntil = async (done, rounds = 40, ticks = 40) => {
  for (let i = 0; i < rounds && !(await done()); i++) await ff(ticks);
  return done();
};
const mine = (m, args = {}) => hook("mine", { tx: m.x, ty: m.y, ...args });
const workersAt = async (m) => (await hook("workState", {})).people.filter((p) => p.postX === m.x && p.postY === m.y);
const staffed = (m, kind) => runUntil(async () => (await workersAt(m)).length > 0 && (!kind || c.snap.colonists.some((u) => u.kind === kind && u.postX === m.x && u.postY === m.y)), 40, 20);
const me = () => c.snap.players.find((p) => p.id === c.welcome.id);
const interior = (args = {}) => hook("interior", args);
const upgrade = async (m, xp) => {
  await prog({ xpAt: { x: m.x, y: m.y, xp } });
  const ev = c.events.length;
  send({ type: "upgradeBuilding", tileX: m.x, tileY: m.y });
  await sleep(300);
  await ff(25);
  return evSince(ev);
};
const heroAt = async () => {
  const d = await interior({});
  return { x: d.inside.x / TILE - 0.5, y: d.inside.y / TILE - 0.5 };
};
// The hero fights every monster of `layer` (placing them one by one beside it); true when that layer is cleared.
const fightLayer = async (m, layer) => {
  await mine(m, { roll: 0 });
  for (let guard = 0; guard < 120; guard++) {
    const M = await mine(m, { layer });
    if (!M.mine || M.mine.status !== "infested") break;
    const h = await heroAt();
    await mine(m, { layer, place: { i: 0, x: h.x + 0.9, y: h.y } });
    send({ type: "attack" });
    await sleep(30);
    await ff(11);
  }
  await mine(m, { roll: null });
  return (await mine(m, { layer })).mine?.status === "cleared";
};

// 0. world gen (a fresh W80 world): no deposit veins any more; iron ore (the one mineral tile) near the start
const count = (t) => c.tiles.filter((x) => x === t).length;
const tc = c.snap.townCenters[0];
let oreNear = 0;
for (let y = tc.y - 20; y <= tc.y + 20; y++) for (let x = tc.x - 20; x <= tc.x + 20; x++) if (tileAt(x, y) === T.IronOre && Math.hypot(x - tc.x, y - tc.y) <= 20) oreNear++;
result([T.CoalSeam, T.CopperOre, T.TinOre, 161, 162, 167].every((t) => count(t) === 0) && count(T.IronOre) > 0 && oreNear >= 2,
  `world gen: no deposit tiles (coal ${count(T.CoalSeam)}, copper ${count(T.CopperOre)}, tin ${count(T.TinOre)}), iron ore ${count(T.IronOre)}, ${oreNear} within 20 tiles of the start`);

const bx = tc.x + 6 + 24 < c.W - 2 ? tc.x + 6 : tc.x - 30;
const by = Math.max(6, Math.min(c.W - 20, tc.y + 4));
const B = { x: bx, y: by };
for (let y = B.y - 4; y <= B.y + 13; y++) for (let x = B.x - 4; x <= B.x + 22; x++) send({ type: "testHook", op: "setTileRaw", tx: x, ty: y, tile: T.Empty });
await hook("setStock", { stock: { wood: 3000, rock: 3000, iron: 200, grain: 800, meat: 80, fruit: 80, clothes: 20, tools: 20, gold: 100 } });
await hook("peopleState", { spawn: 14 });

// 1. gates: the Mine needs a Quarry; the old deposit mines are not buildable
// Since Q7 (2026-12-07) the fittings are workshop recipes (lamps at the Blacksmith, vent and pump at the Carpenter's),
// no longer hand crafts.
const s0 = (await prog()).snapshot;
result((s0.locked[T.Mine] ?? []).includes("a Quarry") && ["mineLamps", "mineVent", "minePump"].every((id) => !s0.crafts.some((r) => r.id === id)),
  `Mine locked behind a Quarry: ${JSON.stringify(s0.locked[T.Mine])}; fitting recipes at the workshops, not by hand`);
const OLD = { x: B.x + 1, y: B.y + 10 };
await raw(OLD.x, OLD.y, T.CoalSeam);
await place(OLD.x, OLD.y, T.CoalMine, T.CoalMine, 1);
result(tileAt(OLD.x, OLD.y) === T.CoalSeam, `the old Coal Mine is no longer placeable: tile ${tileAt(OLD.x, OLD.y)}`);
const Q = { x: B.x + 18, y: B.y + 10 };
// The Quarry only on plain grey rock: an ore outcrop or cave rock is refused, with a message saying why.
await raw(Q.x, Q.y, T.IronOre);
let ev = c.events.length;
await place(Q.x, Q.y, T.Quarry, T.Quarry, 1);
await until(() => c.events.length > ev, 1500);
result(tileAt(Q.x, Q.y) === T.IronOre && /ore outcrop: it takes a Mine, not a Quarry/.test(evSince(ev)), `Quarry refused on iron ore: ${evSince(ev)}`);
await raw(Q.x, Q.y, T.CaveRock);
ev = c.events.length;
await place(Q.x, Q.y, T.Quarry, T.Quarry, 1);
await until(() => c.events.length > ev, 1500);
result(tileAt(Q.x, Q.y) === T.CaveRock && /Cave rock cannot take a Quarry/.test(evSince(ev)), `Quarry refused on cave rock: ${evSince(ev)}`);
await raw(Q.x, Q.y, T.Rock);
await place(Q.x, Q.y, T.Quarry);
result(tileAt(Q.x, Q.y) === T.Quarry, "Quarry dug on rock");

// 2. a Mine only on an iron ore outcrop (bare ground, plain rock and a retired deposit tile are refused); the ore is
// given back when it is demolished
const MN = { x: B.x + 3, y: B.y + 3 };
ev = c.events.length;
await place(MN.x, MN.y, T.Mine, T.Mine, 1);
await until(() => c.events.length > ev, 1500);
result(tileAt(MN.x, MN.y) === T.Empty && /must be sunk on an ore outcrop/.test(evSince(ev)), `bare ground refused: ${evSince(ev)}`);
await raw(MN.x, MN.y, T.Rock);
ev = c.events.length;
await place(MN.x, MN.y, T.Mine, T.Mine, 1);
await until(() => c.events.length > ev, 1500);
result(tileAt(MN.x, MN.y) === T.Rock && /plain grey stone: it takes a Quarry/.test(evSince(ev)), `rock refused for a Mine: ${evSince(ev)}`);
await raw(MN.x, MN.y, T.CopperOre);
ev = c.events.length;
await place(MN.x, MN.y, T.Mine, T.Mine, 1);
await until(() => c.events.length > ev, 1500);
result(tileAt(MN.x, MN.y) === T.CopperOre && /ore outcrop/.test(evSince(ev)), `a retired copper deposit tile is refused: ${evSince(ev)}`);
await raw(MN.x, MN.y, T.IronOre);
await place(MN.x, MN.y, T.Mine);
result(tileAt(MN.x, MN.y) === T.Mine, "Mine sunk on iron ore");
await place(MN.x, MN.y, T.Empty, T.IronOre);
result(tileAt(MN.x, MN.y) === T.IronOre, `demolished, the iron ore is back: ${tileAt(MN.x, MN.y)}`);
await place(MN.x, MN.y, T.Mine);
await staffed(MN, "ironMiner");

// 3. level 1 opens with a nest of weak monsters: nothing dug until it is cleared
let M = await mine(MN, { sync: true });
const L1 = M.mine;
result(L1?.layered && L1.level === 1 && L1.status === "infested" && L1.mobs.length >= 2 && L1.mobs.length <= 3 && L1.mobs.every((m) => ["caveBat", "caveSpider"].includes(m.kind)) && L1.workMult === 0,
  `a new Mine's level 1 holds a weak nest: ${L1?.status} ${L1?.mobs.map((m) => `${m.kind}/${m.maxHp}`).join(", ")}, workMult ${L1?.workMult}`);
const cu0 = await total("copperOre");
await ff(300);
result((await total("copperOre")) === cu0, `an infested level yields nothing: copper ${cu0} -> ${await total("copperOre")}`);
const pi1 = await info(MN.x, MN.y);
result(pi1.mine?.status === "infested" && /Level 1 \(copper ore, tin ore, limestone\): Infested/.test(pi1.mine.lines[0]) && /open level 2 \(iron ore, coal\)/.test(pi1.mine.lines.join(" ")),
  `panel: ${JSON.stringify(pi1.mine?.lines)}`);
// The risk preview before digging deeper (2026-11-20): level 2's nest is certain, strong, 3-5 monsters; nests return.
const pv1 = pi1.mine?.preview;
result(pv1?.level === 2 && pv1.chance === 1 && pv1.risk === "certain" && pv1.danger === "Strong" && /3-5 cave spiders, skeletons, giant spiders/.test(pv1.lines[0])
  && /x1\.3/.test(pv1.lines[0]) && pv1.lines.some((l) => /return \(25% every 2 days\)/.test(l)) && pv1.lines.some((l) => /timber prop/.test(l)),
  `risk preview for level 2: ${JSON.stringify(pv1)}`);

// 4. enter: the Mine's level 1 (no way down yet); the hero clears it; loot is the level's ore
await tp(MN.x, MN.y + 1);
let I = await interior({ enter: { tx: MN.x, ty: MN.y } });
result(I.why === "" && I.inside?.templateId === "mine" && I.inside.variant === 0 && I.view?.mine?.layer === 1 && /level 1/.test(I.view.title)
  && !I.view.map.props.some((p) => p.prop === "mineShaft") && I.templateErrors.length === 0,
  `inside level 1: "${I.view?.title}" ${JSON.stringify(I.view?.mine)}, shaft ${I.view?.map.props.some((p) => p.prop === "mineShaft")}, errors ${I.templateErrors.length}`);
const loot0 = { cu: await total("copperOre"), sn: await total("tinOre"), lime: await total("limestone"), gold: (await stock()).gold };
const cleared1 = await fightLayer(MN, 1);
const loot1 = { cu: await total("copperOre"), sn: await total("tinOre"), lime: await total("limestone"), gold: (await stock()).gold };
result(cleared1 && /level 1 is cleared by you/.test(c.events.join(" | ")), `the hero cleared level 1: ${(await mine(MN)).mine?.status}`);
result(loot1.cu + loot1.sn + loot1.lime >= loot0.cu + loot0.sn + loot0.lime + 4 && loot1.gold >= loot0.gold + 20, `loot (level-1 ore, gold): ${JSON.stringify(loot0)} -> ${JSON.stringify(loot1)}`);
await interior({ exit: true });

// 5. level 1 digs copper, tin and limestone
await runUntil(async () => (await total("copperOre")) > loot1.cu && (await total("tinOre")) > loot1.sn && (await total("limestone")) > loot1.lime, 40, 40);
result((await total("copperOre")) > loot1.cu && (await total("tinOre")) > loot1.sn && (await total("limestone")) > loot1.lime && (await stock()).iron <= 200,
  `level 1 yields copper ${await total("copperOre")}, tin ${await total("tinOre")}, limestone ${await total("limestone")} (no iron: ${(await stock()).iron})`);

// 6. bronze work without iron: the Bloomery casts the bronze anvil and hammer & tongs; the Blacksmith needs a Bloomery
// and no iron; its level is the anvil tier: a tier-1 anvil forges the bronze pickaxe, not the iron one
await prog({ unlockAll: true });
const FO = { x: B.x + 8, y: B.y + 1 };
await place(FO.x, FO.y, T.Bloomery);
await prog({ unlockAll: false });
await staffed(FO, "artisan");
// Since Q7 (2026-12-07) the Bloomery works only with its trade tools (smelter's tools) in store.
await setItems({ bronze: 6, smelterTools: 1 });
await runUntil(async () => (await total("anvil")) >= 1 && (await total("smithTools")) >= 1, 40, 40);
result((await total("anvil")) === 1 && (await total("smithTools")) === 1, `the Bloomery cast a bronze anvil and hammer & tongs: anvil ${await total("anvil")}, tools ${await total("smithTools")}`);
const BS = { x: B.x + 12, y: B.y + 1 };
const sl = (await prog()).snapshot.locked[T.Blacksmith] ?? [];
const ironBS = (await stock()).iron;
await place(BS.x, BS.y, T.Blacksmith);
result(!sl.some((l) => /Iron|Foundry/.test(l)) && tileAt(BS.x, BS.y) === T.Blacksmith && (await stock()).iron === ironBS,
  `the Blacksmith needs no iron, not even to build (locks before: ${JSON.stringify(sl)}; iron ${ironBS} -> ${(await stock()).iron})`);
await staffed(BS, "artisan");
// (The Bloomery's own casts are at their caps, so the bronze waits for the smith.)
await setExact("bronzeTools", 1);
// Since the gear tiers (2026-12-10) the smith also forges tier-2 (bronze) weapons and armour from the same bronze:
// enough for those and the pickaxe.
await setExact("bronze", 30);
const bsInfo0 = await info(BS.x, BS.y);
await setExact("ironBloom", 5);
await runUntil(async () => (await total("bronzePick")) >= 1, 40, 40);
await ff(400);
const bsInfo = await info(BS.x, BS.y);
result((await total("bronzePick")) === 1 && (await total("ironPick")) === 0 && (await total("ironBloom")) === 5,
  `a tier-1 anvil forged the bronze pickaxe but not the iron one (${await total("ironPick")}; blooms kept ${await total("ironBloom")})`);
result((bsInfo.bonuses ?? []).some((l) => /Anvil tier 1 \(bronze/.test(l)) && (bsInfo0.progression ?? []).some((l) => /Level 2 needs: .*Iron bloom/.test(l)),
  `Blacksmith panel: ${JSON.stringify(bsInfo.bonuses)} ${JSON.stringify(bsInfo0.progression)}`);

// Crushed iron ore (Stamp Mill, shared/src/progression.ts) smelts at the Bloomery into blooms with half the charcoal
await hook("setStock", { stock: { iron: 0 } });
await setExact("ironBloom", 0);
for (const id of ["copperOre", "tinOre", "limestone", "coal"]) await setExact(id, 0);
await setExact("charcoal", 2);
await setExact("crushedIron", 4);
await runUntil(async () => (await total("ironBloom")) >= 2, 40, 40);
result((await total("ironBloom")) === 2 && (await total("crushedIron")) === 0 && (await total("charcoal")) === 0 && (await stock()).iron === 0,
  `crushed iron ore: 4 crushed + 2 charcoal -> ${await total("ironBloom")} blooms, no raw iron used (iron ${(await stock()).iron})`);
await setExact("ironBloom", 5);

// The Bloomery would smelt the level-2 iron ore and coal into blooms below: take it away (the Blacksmith stays unlocked).
await raw(FO.x, FO.y, T.Empty);

// 7. level 2 needs the bronze pickaxe; the new layer's nest is stronger; level 1 keeps digging
await setExact("bronzePick", 0);
await setItems({ timberProps: 6 });
let why = await upgrade(MN, 120);
result((await mine(MN)).mine.level === 1 && /Bronze pickaxe/.test(why), `level 2 refused without a bronze pickaxe: ${why}`);
await setExact("bronzePick", 1);
why = await upgrade(MN, 120);
M = await mine(MN, { sync: true, layer: 2 });
const L2 = M.mine;
result(L2?.level === 2 && L2.status === "infested" && L2.mobs.length >= 3 && L2.mobs.length <= 5 && L2.mobs.every((m) => ["caveSpider", "skeleton", "giantSpider"].includes(m.kind))
  && L2.layers[0].status !== "infested" && L2.workMult > 0,
  `level 2 opened: ${L2?.status} ${L2?.mobs.map((m) => `${m.kind}/${m.maxHp}`).join(", ")}; level 1 ${L2?.layers[0].status}, workMult ${L2?.workMult} ${why}`);
const skel2 = L2?.mobs.find((m) => m.kind === "skeleton" || m.kind === "caveSpider");
result(!!skel2 && skel2.maxHp > (skel2.kind === "skeleton" ? 50 : 20), `level-2 monsters are tougher: ${skel2?.kind} ${skel2?.maxHp} hp`);
const iron2 = (await stock()).iron;
const cu2 = await total("copperOre");
await runUntil(async () => (await total("copperOre")) > cu2, 30, 40);
result((await total("copperOre")) > cu2 && (await stock()).iron <= iron2, `level 1 still digs while level 2 is infested (iron ${iron2} -> ${(await stock()).iron})`);

// 8. inside: the old mine head on level 1 leads down; the mat of level 2 back up
await tp(MN.x, MN.y + 1);
I = await interior({ enter: { tx: MN.x, ty: MN.y } });
const shaft = I.view?.map.props.find((p) => p.prop === "mineShaft");
result(I.inside?.variant === 0 && !!shaft, `level 1 now has the way down at ${JSON.stringify(shaft)}`);
await ff(40);
c.mobs = null;
await interior({ at: { x: (shaft.x + 0.5) * TILE, y: (shaft.y + 0.5) * TILE } });
await ff(4);
I = await interior({});
await ff(6);
await until(() => c.mobs && c.mobs.mobs.length === L2.mobs.length, 2000);
result(I.inside?.variant === 1 && I.view?.mine?.layer === 2 && I.view.mine.status === "infested" && /level 2/.test(I.view.title) && c.mobs?.mobs.length === L2.mobs.length,
  `down the shaft: variant ${I.inside?.variant}, ${JSON.stringify(I.view?.mine)}, monsters sent ${c.mobs?.mobs.length}`);
// The monsters bite indoors.
let h = await heroAt();
await mine(MN, { layer: 2, place: { i: 0, x: h.x + 0.6, y: h.y } });
const hp0 = me().hp;
await ff(60);
await sleep(100);
result(me().hp < hp0, `a level-2 monster bit the hero: hp ${hp0} -> ${me().hp}`);
await mine(MN, { layer: 2, clear: true });
await mine(MN, { layer: 2, infest: ["skeleton"] });
const mat = I.view.map.exit;
await ff(40);
await interior({ at: { x: (mat.x + 0.5) * TILE, y: (mat.y + 0.5) * TILE } });
await ff(4);
I = await interior({});
result(I.inside?.variant === 0 && Math.hypot(I.inside.x / TILE - 0.5 - shaft.x, I.inside.y / TILE - 0.5 - shaft.y) <= 1.01,
  `the mat of level 2 leads back up beside the shaft: variant ${I.inside?.variant} at ${(I.inside?.x / TILE - 0.5).toFixed(1)},${(I.inside?.y / TILE - 0.5).toFixed(1)}`);
await interior({ exit: true });

// 9. soldiers clear the shallowest infested level; level 2 then digs iron ore and coal
await hook("spawnSoldier", { kind: "knight", x: (MN.x + 2) * TILE + 16, y: (MN.y + 2) * TILE + 16 });
await hook("spawnSoldier", { kind: "knight", x: (MN.x + 3) * TILE + 16, y: (MN.y + 2) * TILE + 16 });
const ainf = await info(MN.x, MN.y);
ev = c.events.length;
send({ type: "mineAssault", tileX: MN.x, tileY: MN.y });
await until(() => c.events.length > ev, 2000);
M = await mine(MN, { layer: 2 });
result(ainf.mine?.assault.soldiers === 2 && M.mine?.status === "cleared" && /cleared the Mine's level 2/.test(evSince(ev)), `soldiers cleared level 2: ${evSince(ev)}`);
await until(() => c.chron.some((e) => e.kind === "mine"), 1500);
const mineChron = c.chron.filter((e) => e.kind === "mine").pop();
result(/Your 2 soldiers cleared the Mine's level 2 \(\d+ monsters slain/.test(evSince(ev)) && /^Your 2 soldiers cleared the Mine's level 2/.test(mineChron?.text ?? "") && mineChron.x === MN.x && mineChron.y === MN.y,
  `the assault toasts and chronicles how many went and the result: toast "${evSince(ev)}", chronicle "${mineChron?.text}" at ${mineChron?.x},${mineChron?.y}`);
await hook("killColonists", { kind: "knight" });
const iron3 = (await stock()).iron;
const coal3 = await total("coal");
await runUntil(async () => (await stock()).iron > iron3 && (await total("coal")) > coal3, 40, 40);
result((await stock()).iron > iron3 && (await total("coal")) > coal3, `level 2 yields iron ore ${iron3} -> ${(await stock()).iron}, coal ${coal3} -> ${await total("coal")}`);

// 10. level 3 needs the iron pickaxe (+ vent, pump); the strongest nest; then gold and lead
await setItems({ mineVent: 1, minePump: 1 });
why = await upgrade(MN, 320);
result((await mine(MN)).mine.level === 2 && /Iron pickaxe/.test(why), `level 3 refused without an iron pickaxe: ${why}`);
await setItems({ ironPick: 1 });
why = await upgrade(MN, 320);
M = await mine(MN, { sync: true, layer: 3 });
const L3 = M.mine;
result(L3?.level === 3 && L3.status === "infested" && L3.mobs.length >= 5 && L3.mobs.length <= 7 && L3.mobs.every((m) => ["skeleton", "giantSpider", "caveSpider"].includes(m.kind)),
  `level 3 opened: ${L3?.mobs.map((m) => `${m.kind}/${m.maxHp}`).join(", ")} ${why}`);
const sk3 = L3?.mobs.find((m) => m.kind === "skeleton" || m.kind === "giantSpider");
const base = { skeleton: 50, giantSpider: 35 };
result(!!sk3 && sk3.maxHp === Math.round(base[sk3.kind] * 1.7), `level-3 monsters are the strongest (x1.7): ${sk3?.kind} ${sk3?.maxHp}`);
await mine(MN, { layer: 3, clear: true });
const g0 = await total("goldOre");
const pb0 = await total("leadOre");
await runUntil(async () => (await total("goldOre")) > g0 && (await total("leadOre")) > pb0, 50, 40);
result((await total("goldOre")) > g0 && (await total("leadOre")) > pb0, `level 3 yields gold ore ${await total("goldOre")}, lead ore ${await total("leadOre")}`);
const pi3 = await info(MN.x, MN.y);
result(pi3.mine.lines.filter((l) => /^Level [123] \(/.test(l)).length === 3, `panel lists the three levels: ${JSON.stringify(pi3.mine.lines)}`);

// 10b. the risk preview is gone at the bottom (level 3)
result(!pi3.mine.preview, `no preview below level 3: ${JSON.stringify(pi3.mine.preview)}`);

// 10c. the hero digs at the ore face of the layer it is on (2026-11-20): the layer's resources, the layer's pickaxe,
// the miners' caps; never on an infested layer or a closed Mine; an unpropped shaft may cave in on the hero
await hook("heroLife", { needs: false, energy: 100 });
for (const l of [1, 2, 3]) await mine(MN, { layer: l, set: { status: "clear" } });
await mine(MN, { set: { closedDay: -1, unpropped: false } });
await setExact("stonePick", 1);
await setExact("copperOre", 10);
await setItems({ timberProps: 4 });
await tp(MN.x, MN.y + 1);
I = await interior({ enter: { tx: MN.x, ty: MN.y } });
const face1 = I.view.map.props.find((p) => p.prop === "oreFace");
const standAt = (q) => interior({ at: { x: (q.x + 0.5) * TILE, y: (q.y + 1.5) * TILE } });
const heroCraft = async (recipe) => {
  const n = c.events.length;
  send({ type: "heroCraft", recipe });
  await until(() => c.events.length > n, 1500);
  return evSince(n);
};
await standAt(face1);
let said = await heroCraft("mine:1:copperOre");
const cuA = await total("copperOre");
ev = c.events.length;
await ff(20 * 20 + 40);
await until(() => /Dig copper ore complete/.test(evSince(ev)), 1500);
result(/working/.test(said) && /Dig copper ore complete: \+2/.test(evSince(ev)) && (await total("copperOre")) >= cuA + 2,
  `the hero dug copper ore at the level-1 face: "${said}" -> "${evSince(ev)}" copper ${cuA} -> ${await total("copperOre")}`);
await setExact("copperOre", 60);
said = await heroCraft("mine:1:copperOre");
result(/cap is 60/.test(said), `the hero's dig stops at the miners' cap: "${said}"`);
said = await heroCraft("mine:1:coal");
result(!/working/.test(said), `level-1 face has no coal: "${said}"`);
// down to level 2: coal needs the bronze pickaxe in store
const shaft1 = I.view.map.props.find((p) => p.prop === "mineShaft");
await ff(40);
await interior({ at: { x: (shaft1.x + 0.5) * TILE, y: (shaft1.y + 0.5) * TILE } });
await ff(4);
I = await interior({});
const face2 = I.view.map.props.find((p) => p.prop === "oreFace");
await standAt(face2);
await setExact("coal", 5);
await setExact("bronzePick", 0);
said = await heroCraft("mine:2:coal");
result(I.inside?.variant === 1 && /Bronze pickaxe/.test(said), `level-2 coal needs a bronze pickaxe: "${said}"`);
await setExact("bronzePick", 1);
await mine(MN, { layer: 2, infest: ["caveBat"] });
said = await heroCraft("mine:2:coal");
result(/Clear the nest/.test(said), `no digging on an infested level: "${said}"`);
await mine(MN, { layer: 2, clear: true });
said = await heroCraft("mine:2:coal");
ev = c.events.length;
await ff(20 * 20 + 40);
await until(() => /Dig coal complete/.test(evSince(ev)), 1500);
result(/working/.test(said) && (await total("coal")) >= 7, `the hero dug coal on level 2: coal ${await total("coal")} (${evSince(ev)})`);
// an unpropped shaft caves in on the hero: hurt, batch lost, closed today
await setExact("timberProps", 0);
await mine(MN, { roll: 0 });
const coalB = await total("coal");
const hpB = me().hp;
said = await heroCraft("mine:2:coal");
ev = c.events.length;
await ff(20 * 20 + 40);
await until(() => /Cave-in/.test(evSince(ev)), 1500);
await sleep(100);
M = await mine(MN, { roll: null });
result(/Cave-in! .*you are hurt/.test(evSince(ev)) && me().hp < hpB && M.mine.closedDay === M.day && M.mine.closedWhy === "cave-in",
  `unpropped: the roof came down on the hero (hp ${hpB} -> ${me().hp}, closed ${M.mine.closedDay}/${M.day}): ${evSince(ev)}`);
// (The posted miners keep digging coal meanwhile, so the batch is judged by its message.)
result(!/Dig coal complete/.test(evSince(ev)), `the caved-in batch is lost (no "complete"; coal ${coalB} -> ${await total("coal")} by the miners)`);
said = await heroCraft("mine:2:coal");
result(/closed today/.test(said), `a closed Mine cannot be dug: "${said}"`);
await mine(MN, { set: { closedDay: -1, unpropped: false } });
await setItems({ timberProps: 4 });
// hazards on a hero only standing inside (not digging): unpropped shaft cave-in, bad air in the deep layer
await setExact("timberProps", 0);
await mine(MN, { roll: 0, set: { closedDay: -1, presenceReset: true } });
await mine(MN, { set: { heroHp: 2 } });
await sleep(100);
ev = c.events.length;
await ff(60);
await sleep(150);
M = await mine(MN, { roll: 0 });
result(/Cave-in! .*you are hurt and the Mine is closed today/.test(evSince(ev)) && me().hp >= 1 && me().hp < 2 && M.mine.closedDay === M.day && M.mine.closedWhy === "cave-in",
  `standing in an unpropped shaft: cave-in, hp never below 1 (${me().hp}), closed: ${evSince(ev)}`);
await mine(MN, { roll: 0, set: { closedDay: -1 } });
ev = c.events.length;
await ff(60);
await sleep(150);
M = await mine(MN, { roll: 0 });
result(M.mine.closedDay === -1 && !/Cave-in/.test(evSince(ev)), `no double hit the same day (closed ${M.mine.closedDay}, "${evSince(ev)}")`);
await mine(MN, { roll: 0, set: { closedDay: M.day, presenceReset: true } });
ev = c.events.length;
await ff(60);
await sleep(150);
result(!/Cave-in|Bad air/.test(evSince(ev)), `a closed Mine does not hurt a hero inside ("${evSince(ev)}")`);
await setExact("timberProps", 4);
await mine(MN, { roll: 0, set: { closedDay: -1, presenceReset: true } });
ev = c.events.length;
await ff(60);
await sleep(150);
result(!/Cave-in|Bad air/.test(evSince(ev)), `a propped shaft is safe to stand in ("${evSince(ev)}")`);
// the deep layer without an Air vent: bad air hurts a hero standing there (the Mine stays open)
await mine(MN, { layer: 3, set: { status: "clear" } });
I = await interior({});
const shaft2 = I.view.map.props.find((p) => p.prop === "mineShaft");
await interior({ at: { x: (shaft2.x + 0.5) * TILE, y: (shaft2.y + 0.5) * TILE } });
await ff(4);
I = await interior({});
await setExact("mineVent", 0);
await mine(MN, { roll: 0, set: { closedDay: -1, presenceReset: true } });
const maxHpA = me().maxHp;
await mine(MN, { set: { heroHp: maxHpA } });
await sleep(100);
ev = c.events.length;
await ff(60);
await sleep(150);
M = await mine(MN, { roll: 0 });
result(Math.abs(me().hp - maxHpA * 0.85) < 0.5, `bad air hurts 15% of max HP, less than a cave-in's 25% (hp ${maxHpA} -> ${me().hp})`);
result(I.inside?.variant === 2 && /Bad air!/.test(evSince(ev)) && M.mine.closedDay === -1, `deep layer, no vent: bad air hurts the hero inside, Mine stays open (v${I.inside?.variant}: ${evSince(ev)})`);
await mine(MN, { roll: null, set: { closedDay: -1 } });
await setItems({ mineVent: 1, timberProps: 4 });
await interior({ exit: true });
await mine(MN, { roll: 0, set: { presenceReset: true } });
await setExact("timberProps", 0);
ev = c.events.length;
await ff(60);
await sleep(150);
result(!/Cave-in|Bad air/.test(evSince(ev)), `a hero outside is not hurt ("${evSince(ev)}")`);
await mine(MN, { roll: null, set: { closedDay: -1 } });
await setItems({ timberProps: 4 });
// outside, the Mine is not a workstation (E at its door still enters it)
await tp(MN.x, MN.y + 1);
said = await heroCraft("mine:1:copperOre");
result(!/working/.test(said), `no digging from outside: "${said}"`);

// 10d. mineral nodes (mining rework 2026-11-26): every Mine level holds 3-5 "Mineral outcrop" nodes. E (interiorUse) at
// one mines ONE ore of the level's pool (the ore the node shows) into the stores (iron ore into the pack); the node is
// then worked out for one game day and grows back (a new ore of the pool); refused while the level is infested, without
// the level's pickaxe, and (iron ore) with a full pack, the node keeping its ore. (Rolls forced to 1 here: no nest
// returns while days are skipped.)
const POOL = { 1: ["copperOre", "tinOre", "limestone"], 2: ["iron", "coal"], 3: ["goldOre", "leadOre"] };
const ORES = ["copperOre", "tinOre", "limestone", "coal", "goldOre", "leadOre"];
for (const l of [1, 2, 3]) await mine(MN, { layer: l, set: { status: "clear" } });
await mine(MN, { roll: 1, set: { closedDay: -1, unpropped: false } });
await setItems({ timberProps: 4, mineVent: 1, minePump: 1 });
for (const id of ["stonePick", "bronzePick", "ironPick"]) await setExact(id, 1);
for (const id of ORES) await setExact(id, 0);
await hook("heroLife", { pack: {} });
const nodesOf = async (layer) => (await mine(MN, { layer })).mine.nodes;
const totals = async () => { const it = (await prog()).items; const o = Object.fromEntries(ORES.map((id) => [id, it[id] ?? 0])); o.iron = (await hook("heroLife", {})).life.pack.iron ?? 0; return o; };
// Stand on open floor beside the node, then E at it (the interiorUse message).
const useNode = async (q) => {
  const map = (await interior({})).view.map;
  const open = (x, y) => map.cells[y * map.w + x] === "." && !map.props.some((p) => p.x === x && p.y === y);
  const at = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => ({ x: q.x + dx, y: q.y + dy })).find((p) => open(p.x, p.y));
  await interior({ at: { x: (at.x + 0.5) * TILE, y: (at.y + 0.5) * TILE } });
  const n = c.events.length;
  send({ type: "interiorUse", x: q.x, y: q.y });
  await until(() => c.events.length > n, 1500);
  await sleep(60);
  return evSince(n);
};
const goDown = async () => {
  const sh = (await interior({})).view.map.props.find((p) => p.prop === "mineShaft");
  await ff(20);
  await interior({ at: { x: (sh.x + 0.5) * TILE, y: (sh.y + 0.5) * TILE } });
  await ff(4);
  return interior({});
};
await tp(MN.x, MN.y + 1);
I = await interior({ enter: { tx: MN.x, ty: MN.y } });
let N1 = await nodesOf(1);
const n1 = N1[0];
result(I.inside?.variant === 0 && N1.length >= 3 && N1.length <= 5 && N1.every((q) => q.prop === "mineralNode" && POOL[1].includes(q.ore) && q.left === 0)
  && !I.view.map.props.some((p) => p.prop === "rockBlock") && N1.every((q) => I.view.furniture.some((f) => f.x === q.x && f.y === q.y && f.ore === q.ore && /outcrop/.test(f.label) && !f.empty)),
  `level 1 holds 3-5 mineral nodes of its pool, shown with their ore: ${JSON.stringify(N1.map((q) => q.ore))}`);
await mine(MN, { layer: 1, infest: ["caveBat"] });
let t0 = await totals();
said = await useNode(n1);
result(/clear the nest/.test(said) && (await nodesOf(1))[0].left === 0 && JSON.stringify(await totals()) === JSON.stringify(t0), `no mining while the level is infested: "${said}"`);
await mine(MN, { layer: 1, clear: true });
await setExact("stonePick", 0);
said = await useNode(n1);
result(/Stone pick in your stores/.test(said) && (await nodesOf(1))[0].left === 0, `level 1 needs the stone pick: "${said}"`);
await setExact("stonePick", 1);
t0 = await totals();
said = await useNode(n1);
let t1 = await totals();
N1 = await nodesOf(1);
let M10 = await mine(MN, { layer: 1 });
result(new RegExp(`Mined 1 ${({ copperOre: "copper ore", tinOre: "tin ore", limestone: "limestone" })[n1.ore]}`).test(said) && t1[n1.ore] === t0[n1.ore] + 1
  && ORES.concat("iron").every((id) => id === n1.ore || t1[id] === t0[id]) && N1[0].left === M10.mine.nodes[0].left && N1[0].left > M10.dayTicks - 5 && POOL[1].includes(N1[0].ore),
  `E at a ${n1.ore} node: exactly one ${n1.ore} (${JSON.stringify(t0)} -> ${JSON.stringify(t1)}), worked out for a day (${N1[0].left}/${M10.dayTicks} ticks): "${said}"`);
const f1 = (await interior({})).view.furniture.find((f) => f.x === n1.x && f.y === n1.y);
result(f1?.empty === true && /Worked out/.test(f1?.prompt ?? ""), `the view shows it worked out: ${JSON.stringify(f1)}`);
await ff(20);
t0 = await totals();
said = await useNode(n1);
result(/worked out/.test(said) && JSON.stringify(await totals()) === JSON.stringify(t0), `a worked-out node gives nothing: "${said}"`);
// A game day later it has grown back.
await hook("setCycleTick", { tick: M10.cycleTick + M10.dayTicks + 1 });
N1 = await nodesOf(1);
const regrown = N1[0].ore;
t0 = await totals();
said = await useNode(n1);
t1 = await totals();
result(N1[0].left === 0 && /Mined 1/.test(said) && t1[regrown] === t0[regrown] + 1, `after a game day it grows back (now ${regrown}) and mines again: "${said}"`);
// Level 2: the bronze pickaxe; iron ore is carried (a full pack leaves the node and its ore alone).
I = await goDown();
let N2 = await nodesOf(2);
result(I.inside?.variant === 1 && N2.length >= 3 && N2.length <= 5 && N2.every((q) => POOL[2].includes(q.ore)), `level 2 nodes: ${JSON.stringify(N2.map((q) => q.ore))}`);
await setExact("bronzePick", 0);
said = await useNode(N2[0]);
result(/Bronze pickaxe in your stores/.test(said) && (await nodesOf(2))[0].left === 0, `level 2 needs the bronze pickaxe: "${said}"`);
await setExact("bronzePick", 1);
// Make node 0 hold iron ore: mine it (whatever it holds) with the reroll forced to the pool's first ore (iron), skip a day.
let n2 = N2[0];
if (n2.ore !== "iron") {
  await mine(MN, { roll: 0 });
  t0 = await totals();
  said = await useNode(n2);
  t1 = await totals();
  result(/Mined 1 coal/.test(said) && t1.coal === t0.coal + 1 && t1.iron === t0.iron, `a coal node gives coal to the stores: "${said}"`);
  await mine(MN, { roll: 1 });
  const M20 = await mine(MN, { layer: 2 });
  await hook("setCycleTick", { tick: M20.cycleTick + M20.dayTicks + 1 });
  await ff(20);
  n2 = (await nodesOf(2))[0];
}
await hook("heroLife", { pack: { rock: 20 } });
said = await useNode(n2);
let N2b = await nodesOf(2);
result(n2.ore === "iron" && /pack is full/.test(said) && N2b[0].left === 0 && N2b[0].ore === "iron" && (await hook("heroLife", {})).life.pack.iron === undefined,
  `a full pack: nothing mined, the node keeps its iron ore: "${said}"`);
await hook("heroLife", { pack: {} });
said = await useNode(n2);
result(/Mined 1 iron ore \(carried\)/.test(said) && (await hook("heroLife", {})).life.pack.iron === 1 && (await nodesOf(2))[0].left > 0, `iron ore goes into the pack: "${said}"`);
// Level 3: gold or lead ore with the iron pickaxe.
await ff(20);
I = await goDown();
const N3 = await nodesOf(3);
t0 = await totals();
said = await useNode(N3[0]);
t1 = await totals();
result(I.inside?.variant === 2 && N3.length >= 3 && N3.length <= 5 && N3.every((q) => POOL[3].includes(q.ore)) && t1[N3[0].ore] === t0[N3[0].ore] + 1,
  `level 3 nodes (${JSON.stringify(N3.map((q) => q.ore))}) give gold / lead ore: "${said}"`);
await interior({ exit: true });
await mine(MN, { roll: null });
await hook("heroLife", { pack: {} });
for (const l of [1, 2, 3]) await mine(MN, { layer: l, set: { status: "clear" } });

// 11. a fallen hero is put back outside
await mine(MN, { layer: 1, infest: ["skeleton", "skeleton"] });
await hook("damagePlayer", { amount: me().hp - 3 });
await tp(MN.x, MN.y + 1);
I = await interior({ enter: { tx: MN.x, ty: MN.y } });
h = await heroAt();
await mine(MN, { layer: 1, place: { i: 0, x: h.x + 0.5, y: h.y }, wakeAll: true });
await ff(80);
I = await interior({});
await sleep(100);
result(I.inside === null && !me().dead, `fallen in the mine: back outside (inside ${JSON.stringify(I.inside)}, hp ${me().hp})`);
await mine(MN, { layer: 1, clear: true });

// 12. re-infestation by layer at dawn: level 1 never, level 3 at 40% (a miner killed); foreman, guards, odds
const day = M.day;
// One forced dawn rolls every level: keep levels 2 and 3 out of the level 1 roll (a nest there kills the miner).
for (const l of [2, 3]) await mine(MN, { layer: l, set: { rollDay: day + 100 } });
await staffed(MN);
await prog({ xpAt: { x: MN.x, y: MN.y, xp: 0 } });
M = await mine(MN, { layer: 1, roll: 0, set: { status: "clear", rollDay: day - 5, clearedDay: day - 10 }, dawn: true });
result(M.mine.status === "clear", `level 1 never re-infests: ${M.mine.status}`);
const minersBefore = (await workersAt(MN)).length;
ev = c.events.length;
M = await mine(MN, { layer: 3, roll: 0, set: { status: "clear", rollDay: day - 5, clearedDay: day - 10, propsDay: day + 100 }, dawn: true });
const minersAfter = (await workersAt(MN)).length;
result(M.mine.status === "infested" && minersAfter === minersBefore - 1 && /crawled back into the Mine's level 3: 1 miner killed/.test(evSince(ev)),
  `level 3 re-infested: miners ${minersBefore} -> ${minersAfter}: ${evSince(ev)}`);
await mine(MN, { layer: 3, clear: true });
await staffed(MN);
await prog({ xpAt: { x: MN.x, y: MN.y, xp: 700 } });
await setExact("mineLamps", 1);
await setExact("timberProps", 3);
M = await mine(MN, { layer: 3 });
const M2 = await mine(MN, { layer: 2 });
result(Math.abs(M.mine.chance - 0.4 * 0.5 * 0.6 * 0.5) < 1e-9 && Math.abs(M2.mine.chance - 0.25 * 0.5 * 0.6 * 0.5) < 1e-9,
  `odds by level (lit, propped, foreman): level 2 ${M2.mine.chance}, level 3 ${M.mine.chance}`);
await hook("spawnSoldier", { kind: "militia", x: (MN.x + 1) * TILE + 16, y: (MN.y + 2) * TILE + 16 });
M = await mine(MN, { layer: 3, roll: 0, set: { clearedDay: day - 10, rollDay: day - 5 }, dawn: true });
result(M.mine.status !== "infested" && M.mine.guarded, `guarded by a soldier: ${M.mine.status} guarded ${M.mine.guarded}`);
await hook("killColonists", { kind: "militia" });

// 13. hazards: props wear out -> cave-in, bad air without a vent, flood without a pump
await setExact("timberProps", 0);
ev = c.events.length;
M = await mine(MN, { roll: 0, set: { propsDay: day - 5, unpropped: false }, dawn: true });
result(M.mine.unpropped && M.mine.closedDay === M.day && M.mine.workMult === 0 && /Cave-in at the Mine/.test(evSince(ev)), `no props left: cave-in (${evSince(ev)})`);
await setExact("mineVent", 0);
M = await mine(MN, { roll: 0.99, set: { closedDay: -1 } });
result(M.mine.workMult === 0.5 && M.mine.info.lines.some((l) => /Bad air/.test(l)), `no air vent: bad air, x${M.mine.workMult}`);
await setExact("minePump", 0);
ev = c.events.length;
M = await mine(MN, { roll: 0, set: { closedDay: -1, propsDay: day + 100, unpropped: false }, dawn: true });
result(M.mine.closedWhy === "flood" && /flooded/.test(evSince(ev)), `no pump: flooded ${evSince(ev)}`);
await mine(MN, { roll: null, set: { closedDay: -1, unpropped: false } });
await setItems({ mineVent: 1, minePump: 1, timberProps: 4 });
for (const l of [1, 2, 3]) await mine(MN, { layer: l, set: { status: "clear" } });

// 14. the Quarry is unchanged: one interior (layout = depth), a surface adit never infested, digging deeper may be
await staffed(Q);
let QM = await mine(Q, { sync: true });
const qi = await info(Q.x, Q.y);
result(QM.mine && !QM.mine.layered && QM.mine.status === "clear" && /surface adit/.test(qi.mine?.lines.join(" ")), `Quarry level 1: ${QM.mine?.status} ${JSON.stringify(qi.mine?.lines)}`);
result(qi.mine?.preview?.level === 2 && qi.mine.preview.chance === 0.35 && qi.mine.preview.risk === "medium" && /nest medium \(35%\)/.test(qi.mine.preview.lines[0]),
  `Quarry risk preview: ${JSON.stringify(qi.mine?.preview)}`);
await mine(Q, { roll: 0 });
why = await upgrade(Q, 120);
QM = await mine(Q, { sync: true });
await mine(Q, { roll: null });
result(QM.mine.level === 2 && QM.mine.status === "infested" && QM.mine.mobs.every((m) => ["caveSpider", "caveBat", "skeleton"].includes(m.kind) && m.maxHp === { caveSpider: 20, caveBat: 10, skeleton: 50 }[m.kind]),
  `Quarry shaft as before: ${QM.mine.status} ${QM.mine.mobs.map((m) => `${m.kind}/${m.maxHp}`).join(", ")} ${why}`);
await tp(Q.x, Q.y + 1);
I = await interior({ enter: { tx: Q.x, ty: Q.y } });
result(I.inside?.variant === 1 && /quarry \(shaft\)/.test(I.view?.title ?? ""), `Quarry interior: v${I.inside?.variant} "${I.view?.title}"`);
// Mining rework: the Quarry is stone only: 3-5 "Rock outcrop" nodes (no mineral nodes) that give rock by hand.
const QN = (await mine(Q, {})).mine.nodes;
result(QN.length >= 3 && QN.length <= 5 && QN.every((q) => q.prop === "rockBlock" && q.ore === undefined) && !I.view.map.props.some((p) => p.prop === "mineralNode")
  && QN.every((q) => I.view.furniture.some((f) => f.x === q.x && f.y === q.y && f.label === "Rock outcrop")),
  `the Quarry holds ${QN.length} rock nodes and no mineral nodes`);
await hook("heroLife", { pack: {} });
said = await useNode(QN[0]);
result(/clear the nest/.test(said), `no chipping while the Quarry is infested: "${said}"`);
await mine(Q, { clear: true });
for (const id of ORES) await setExact(id, 0);
said = await useNode(QN[0]);
const qPack = (await hook("heroLife", {})).life.pack;
const qItems = (await prog()).items;
result(/Chipped 2 rock/.test(said) && qPack.rock === 2 && Object.keys(qPack).every((k) => k === "rock") && ORES.every((id) => (qItems[id] ?? 0) === 0) && (await mine(Q, {})).mine.nodes[0].left > 0,
  `a Quarry node gives stone only (pack ${JSON.stringify(qPack)}): "${said}"`);
await ff(20);
for (const id of ["stonePick", "bronzePick", "ironPick"]) await setExact(id, 0);
said = await useNode(QN[1]);
result(/need a pickaxe/.test(said), `chipping stone needs a pickaxe: "${said}"`);
for (const id of ["stonePick", "bronzePick", "ironPick"]) await setExact(id, 1);
await interior({ exit: true });
await hook("heroLife", { pack: {} });
// The Quarry's rock miners still quarry rock.
const rock0 = (await stock()).rock;
await runUntil(async () => (await stock()).rock > rock0, 40, 40);
result((await stock()).rock > rock0, `the Quarry's miners still make rock: ${rock0} -> ${(await stock()).rock}`);

// 15. save / load keeps every layer (status, monsters) and the ground
await mine(MN, { layer: 2, infest: ["caveSpider", "giantSpider"] });
const before = (await prog()).items;
const nodesBefore = [await nodesOf(1), await nodesOf(2), await nodesOf(3)];
send({ type: "saveGame", slot: "slot1" });
await until(() => c.saves.length > 0, 5000);
await mine(MN, { layer: 2, clear: true });
c.welcome = null;
send({ type: "loadGame", slot: "slot1" });
await until(() => c.welcome && c.snap, 15000);
await sleep(300);
M = await mine(MN, { layer: 2 });
const after = (await prog()).items;
result(M.mine?.layered && M.mine.level === 3 && M.mine.status === "infested" && M.mine.mobs.map((m) => m.kind).sort().join() === "caveSpider,giantSpider"
  && M.mine.mobs.find((m) => m.kind === "giantSpider")?.maxHp === Math.round(35 * 1.3) && M.mine.layers.length === 3 && tileAt(MN.x, MN.y) === T.Mine,
  `layers survive save/load: level ${M.mine?.level} ${JSON.stringify(M.mine?.layers)}`);
result(["bronzePick", "ironPick", "mineVent", "minePump"].every((id) => after[id] === before[id]), `items survive: ${JSON.stringify(after)}`);
const nodesAfter = [await nodesOf(1), await nodesOf(2), await nodesOf(3)];
// (ready is absolute: compare it, the ore and the place; `left` moves with the clock after the load.)
const nodeSig = (Ls) => JSON.stringify(Ls.map((L) => L.map((q) => [q.x, q.y, q.prop, q.ore, q.ready])));
result(nodesBefore.flat().some((q) => q.ready > 0) && nodeSig(nodesAfter) === nodeSig(nodesBefore),
  `mineral nodes (worked-out timers, ores) survive save/load: ${JSON.stringify(nodesAfter.map((L) => L.map((q) => `${q.x},${q.y}:${q.ore}@${q.ready}`)))} (before ${JSON.stringify(nodesBefore.map((L) => L.map((q) => `${q.x},${q.y}:${q.ore}@${q.ready}`)))})`);

console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
ws.close();
process.exit(fails === 0 ? 0 : 1);
