// Scripted test: recruiting from towns. A discovered town lists volunteers (more the better it likes the clan);
// nothing is taken until someone of the clan is at its walls; hiring charges gold, soldiers follow the hero, are
// paid every dawn and leave after two unpaid days, can be promoted with experience, and survive a save.
// Own private server. Run: `node town-recruit-test.mjs`.
import WebSocket from "ws";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 20633);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(SERVER_DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "256", COLONY_WORLD_SEED: process.env.COLONY_WORLD_SEED ?? "20261110", COLONY_SAVE_DIR: mkdtempSync(path.join(tmpdir(), "townr-")) };
const proc = spawn(process.execPath, [TSX, "src/index.ts"], { cwd: SERVER_DIR, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
proc.stdout.on("data", (d) => (log += d));
proc.stderr.on("data", (d) => (log += d));
const kill = () => {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill("SIGKILL");
  } catch {
    /* already gone */
  }
};

try {
  for (let i = 0; i < 900; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/saves`)).ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let welcome, snap;
  let events = [];
  let towns;
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot") snap = { ...snap, ...m };
    else if (m.type === "event") events.push(m.text);
    else if (m.type === "towns") towns = m;
    for (const w of waiters.slice()) if (w.pred(m)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(m));
  });
  await new Promise((r) => ws.on("open", r));
  while (!welcome || !snap) await sleep(50);
  const send = (m) => ws.send(JSON.stringify(m));
  const hook = (op, data = {}) =>
    new Promise((resolve, reject) => {
      waiters.push({ pred: (m) => m.type === "testHookResult" && m.op === op, resolve });
      send({ type: "testHook", op, ...data });
      setTimeout(() => reject(new Error(`timeout on ${op}`)), 30000);
    });
  send({ type: "join" });
  await hook("ignorePlayers", { value: true });
  await sleep(500);
  const ts = welcome.tileSize;
  const me = () => snap.players.find((p) => p.id === welcome.id) ?? snap.players[0];
  const HOUSE = 13;
  const TT = { Empty: 0, KnightPost: 5, MilitiaPost: 32, ConstructionSite: 59, Stables: 71 };
  const ask = async (msg = { type: "towns" }) => {
    towns = undefined;
    events = [];
    send(msg);
    for (let i = 0; i < 50 && !towns; i++) await sleep(100);
    await sleep(200);
    return towns;
  };
  const stamped = await hook("stampSite", { template: "thornwick", dx: 45, search: 60 });
  const human = stamped.site?.faction === "human" ? stamped.site : null;
  const sites = (await hook("sitesState")).sites;
  const site = human ?? sites.find((s) => s.faction === "human");
  result(!!site, `a human town to test with (${site?.name})`);
  await hook("siteSet", { siteId: site.id, fields: {} });
  await hook("sightSite", { siteId: site.id });
  await hook("setStock", { stock: { gold: 1000 } });
  await hook("diploSet", { siteId: site.id, relation: 0 });

  let t = await ask();
  const mine = () => towns.towns.find((x) => x.num === site.num);
  result(!!mine(), "the discovered town is listed");
  // Q4.9: the land decides a town's troop line, and only the Vale Riders go militia, spearman, knight, cavalry: hence the fixed seed.
  result(mine().line === "riders", `its troop line has knights and riders (${mine().line})`);
  const kinds = () => mine().offers.map((o) => o.kind);
  result(kinds().includes("villager") && kinds().includes("militia") && !kinds().includes("knight"), `neutral: villagers and militia only (${kinds().join(",")})`);
  result(/walls/.test(mine().reason), `far away: says to go there (${mine().reason})`);
  const militia = () => mine().offers.find((o) => o.kind === "militia");
  await ask({ type: "townHire", num: site.num, slot: militia().slot });
  result(towns.soldiers.length === 0 && towns.gold === 1000, "far away: nobody joins, nothing charged");

  await hook("teleportPlayer", { x: (site.x0 - 2 + 0.5) * ts, y: (site.keepY + 0.5) * ts });
  await sleep(300);
  await ask();
  result(mine().reason === "", `at the walls: can recruit (${mine().reason})`);
  const before = militia().slot;
  await ask({ type: "townHire", num: site.num, slot: before });
  result(towns.soldiers.length === 1 && towns.soldiers[0].kind === "militia", "a militiaman joins");
  result(towns.gold === 980, `20 gold charged (${towns.gold})`);
  result(!mine().offers.some((o) => o.slot === before), "that volunteer is gone from the list");
  await sleep(300);
  const unit = () => snap.colonists.find((c) => c.id === towns.soldiers[0].id);
  result(!!unit() && Math.hypot(unit().x - me().x, unit().y - me().y) < 6 * ts, "they stand by the hero");
  const people = () => snap.colonists.filter((c) => c.kind === "villager").length;
  const nVillagers = people();
  await ask({ type: "townHire", num: site.num, slot: mine().offers.find((o) => o.kind === "villager").slot });
  await sleep(400);
  result(people() === nVillagers + 1, `a villager settles (${nVillagers} -> ${people()})`);

  await hook("diploSet", { siteId: site.id, relation: 100 });
  await ask();
  // Q4.9: which kinds depends on the town's own troop line; every line has better ones than militia at allied.
  result(kinds().some((k) => ["spearman", "pikeman", "archer", "knight", "cavalry"].includes(k)), `the better the standing, the better the volunteers (${mine().tier})`);

  const id = towns.soldiers[0].id;
  await ask({ type: "townPromote", id, to: "spearman" });
  result(towns.soldiers[0].kind === "militia", "no promotion without the experience");
  await hook("soldierLevel", { id, xp: 100000 });
  // Q3.3: buildings train, they do not gate hiring: each promotion needs the clan's own finished building.
  const bx = Math.floor(me().x / ts) + 3, by = Math.floor(me().y / ts) + 3;
  const promote = async (to) => {
    await ask({ type: "townPromote", id, to });
    return { kind: towns.soldiers[0].kind, why: events.join("|"), blocked: towns.soldiers[0].promotions.find((x) => x.to === to)?.blocked ?? "" };
  };
  const build = (tile, n) => hook("setTileRaw", { tx: bx + n, ty: by, tile });
  let r = await promote("spearman");
  result(r.kind === "militia" && /Militia Camp/.test(r.why) && /Militia Camp/.test(r.blocked), `spearman refused without a Militia Camp (${r.why})`);
  r = await promote("archer");
  result(r.kind === "militia" && /Archery Range/.test(r.why), `archer refused without an Archery Range (${r.why})`);
  await build(TT.ConstructionSite, 0);
  r = await promote("spearman");
  result(r.kind === "militia", "an unfinished Militia Camp does not count");
  await build(TT.MilitiaPost, 0);
  r = await promote("spearman");
  result(r.kind === "spearman" && towns.soldiers[0].id === id, `promoted to spearman with a Militia Camp (${r.kind})`);
  r = await promote("knight");
  result(r.kind === "spearman" && /Knight Post/.test(r.why), `knight refused without a Knight Post (${r.why})`);
  await build(TT.KnightPost, 1);
  r = await promote("knight");
  result(r.kind === "knight", `promoted to knight with a Knight Post (${r.kind})`);
  r = await promote("cavalry");
  result(r.kind === "knight" && /Stables/.test(r.why), `cavalry refused without Stables (${r.why})`);
  await build(TT.Stables, 2);
  r = await promote("cavalry");
  result(r.kind === "cavalry", `promoted to cavalry with Stables (${r.kind})`);

  send({ type: "saveGame", slot: "slot1" });
  await sleep(3000);
  send({ type: "loadGame", slot: "slot1" });
  await sleep(6000);
  await ask();
  result(towns.soldiers.length === 1 && towns.soldiers[0].id === id && towns.soldiers[0].kind === "cavalry", "the hired soldier survives save and load");
  // Q4.2: twenty may follow, so everyone hired here falls in; hired soldiers take no bed, and any can be dismissed.
  const population = () => snap.stats?.population ?? snap.population;
  await hook("teleportPlayer", { x: (site.x0 - 2 + 0.5) * ts, y: (site.keepY + 0.5) * ts });
  await sleep(400);
  // Six of the clan's own already follow.
  const own = [];
  for (let i = 0; i < 6; i++) own.push((await hook("spawnSoldier", { kind: "militia", x: me().x, y: me().y })).id);
  send({ type: "follow", unitIds: own.filter(Boolean), on: true });
  await sleep(300);
  const before7 = population();
  await hook("setStock", { stock: { gold: 2000 } });
  await ask();
  for (const o of mine().offers.filter((x) => x.kind !== "villager")) await ask({ type: "townHire", num: site.num, slot: o.slot });
  await sleep(500);
  const mineNow = () => towns.soldiers.map((s) => snap.colonists.find((c) => c.id === s.id)).filter(Boolean);
  const following = mineNow().filter((c) => c.follow).length;
  result(towns.soldiers.length >= 4 && following === towns.soldiers.length, `room in the party: ${towns.soldiers.length} hired, all follow (${following})`);
  result(population() <= before7, `hired soldiers take no bed (population ${before7} -> ${population()})`);
  result(towns.foodPerDay > 0, `upkeep shown: food ${towns.foodPerDay} a day`);
  // Q3.2: no party cap. Hire through new volunteer periods (every 3 days) past the old limit (8 + 4 per Town Center
  // level): nobody is refused for a full party.
  const oldCap = 8 + 4 * snap.townCenters.reduce((n, t) => n + t.level, 0);
  for (let k = 0; k < 8 && towns.soldiers.length <= oldCap; k++) {
    const { cycleTick } = await hook("fastForward", { ticks: 0 });
    await hook("setCycleTick", { tick: cycleTick + 3 * 11240 });
    await hook("setStock", { stock: { gold: 100000 } });
    await ask();
    for (const o of mine().offers.filter((x) => x.kind !== "villager")) await ask({ type: "townHire", num: site.num, slot: o.slot });
  }
  await ask();
  result(towns.soldiers.length > oldCap && towns.cap === undefined && !mine().offers.some((o) => /party/i.test(o.blocked ?? "")),
    `hired past the old party cap: ${towns.soldiers.length} > ${oldCap}, no "party is full"`);
  for (const s of towns.soldiers.filter((x) => x.id !== id)) await ask({ type: "townDismiss", id: s.id });
  await sleep(400);
  result(towns.soldiers.length === 1 && towns.soldiers[0].id === id, "dismissed soldiers leave");
  await hook("killColonists", { kind: "militia" });
  await hook("setStock", { stock: { gold: 950 } });
  await ask();
  await hook("townAway", { id, away: true });
  await hook("townWages");
  await ask();
  result(towns.soldiers.length === 1 && towns.gold < 980 - 30, `a soldier off the map at dawn still counts and is paid (${towns.soldiers.length})`);
  await hook("townAway", { id, away: false });
  await hook("townWages");
  await ask();
  result(towns.soldiers[0].unpaid === 0 && towns.gold < 980 - 30, `wages taken at dawn (${towns.gold})`);
  await hook("setStock", { stock: { gold: 0 } });
  await hook("townWages");
  await ask();
  result(towns.soldiers[0]?.unpaid === 1, "first unpaid day is a warning");
  await hook("townWages");
  await ask();
  await sleep(300);
  result(towns.soldiers.length === 0 && !snap.colonists.some((c) => c.id === id), "the second unpaid day they leave");
  // ---- trade: live prices at the walls, price paid, remembered prices away, caravan route ----
  await hook("teleportPlayer", { x: (site.x0 - 2 + 0.5) * ts, y: (site.keepY + 0.5) * ts });
  await sleep(400);
  await hook("setStock", { stock: { gold: 500, grain: 0 } });
  await hook("diploSet", { siteId: site.id, stock: { grain: 20 } });
  await ask();
  const grain = () => mine().market.prices.find((p) => p.good === "grain");
  const held = () => towns.holdings.find((h) => h.good === "grain");
result(mine().market.live && grain().stock === 20 && grain().buy > grain().sell, `live market at the walls: grain ${grain().buy}/${grain().sell}, holds ${grain().stock}`);
  // Never more for a good than the gold shop asks for it (per unit), or gold would buy gold.
  const shop = { wood: 1, rock: 1.6, iron: 1.6, clothes: 8, tools: 10 };
  const loops = mine().market.prices.filter((p) => shop[p.good] !== undefined && p.sell >= shop[p.good]);
  result(loops.length === 0, `no gold-shop loop (${loops.map((p) => `${p.good} ${p.sell}`).join(", ")})`);
  const dear = grain().buy;
  send({ type: "tradeWithSite", tileX: mine().x, tileY: mine().y, good: "grain", qty: 10, side: "buy" });
  await sleep(300);
  await ask();
  result(held().have === 10 && held().paid > 0 && grain().stock === 10 && grain().buy > dear, `bought 10: paid ${held()?.paid} each, price rose ${dear} -> ${grain().buy}`);
  const seenBuy = grain().buy;
  await hook("teleportPlayer", { x: (site.x0 - 40) * ts, y: (site.keepY + 0.5) * ts });
  await hook("diploSet", { siteId: site.id, stock: { grain: 0 } });
  await sleep(400);
  await ask();
  result(!mine().market.live && grain().buy === seenBuy, `away: still shows the price last seen (${grain().buy})`);
  const tc = snap.townCenters[0];
  await hook("wagonPost", { tx: tc.x + 5, ty: tc.y, level: 1, auto: false });
  await ask();
  const van = () => towns.caravans[0];
  result(!!van() && van().destinations.length > 0, `the trading post's caravan is listed (${van()?.status}, ${van()?.destinations.length} destinations)`);
  if (van()) {
    send({ type: "wagonCommand", tileX: van().x, tileY: van().y, cmd: "route", dest: van().destinations[0].id, value: "wood" });
    await sleep(300);
    await ask();
    result(van().good === "wood" && van().dest === van().destinations[0].id, `route kept: ${van().good} to ${van().destinations[0].name}`);
  }
  const kept = JSON.stringify([held(), van()?.good, van()?.dest]);
  send({ type: "saveGame", slot: "slot2" });
  await sleep(3000);
  send({ type: "loadGame", slot: "slot2" });
  await sleep(6000);
  await ask();
  result(JSON.stringify([held(), van()?.good, van()?.dest]) === kept && !!mine().market && grain().buy === seenBuy, "price ledger, price paid and route survive save and load");
  ws.close();
} catch (err) {
  result(false, `${err.message}\n${log.slice(-2000)}`);
} finally {
  kill();
  process.exit(fails ? 1 : 0);
}
