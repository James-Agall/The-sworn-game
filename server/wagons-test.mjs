// Scripted test: forts phase E, trader wagons. Self-contained: boots its OWN 256x256 server with
// COLONY_TEST_HOOKS=1 on PORT (default 22160) and a temp COLONY_SAVE_DIR, kills its process group after.
// Run from server/: `node wagons-test.mjs`.
//   E spawn: a Lv1 post gets its wagon (120 HP) + 2 militia + 1 spearman; no civilian population used;
//     Lv2 -> 4 spearmen (220 HP), Lv3 -> 4 pikemen + 1 cavalry (400 HP)
//   T trip: auto-send picks the Friendly settlement, escorts follow (within 12 tiles), it trades at the
//     friendly sell prices (profit formula) and relation +2 + value, then comes home with the gold
//   A attack: a bandit goes for the wagon; the wagon destroyed on the way out -> cargo lost, relation -3,
//     a replacement after a day at a window, for its cost
//   S save / load keeps a wagon on the road (leg, destination, cargo) and its escort follows again
import WebSocket from "ws";
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 22160);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32;
const TICK = 20;
const DAY = TICK * 450;
const CYCLE = 11240;
const DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const saveDir = mkdtempSync(path.join(tmpdir(), "wagons-test-"));
const server = spawn(process.execPath, [TSX, "src/index.ts"], {
  cwd: DIR,
  // COLONY_WORLD_SEED: a fixed map (world-gen forts / ruins crowd a random 256 map: the settlement stamp below failed
  // on 2 of 3 random maps); WAGONS_SEED=<n> tries another.
  env: { ...process.env, PORT: String(PORT), COLONY_WORLD_SIZE: "256", COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: saveDir, COLONY_WORLD_SEED: process.env.WAGONS_SEED ?? "20261110" },
  stdio: "ignore",
  detached: true,
});
process.on("exit", () => {
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch {}
});

const c = { ws: null, snap: null, events: [], hook: new Map(), saves: [] };
function connect() {
  c.ws = new WebSocket(`ws://localhost:${PORT}`);
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "snapshot") c.snap = m;
    else if (m.type === "event") c.events.push(m.text);
    else if (m.type === "testHookResult") c.hook.set(m.op, m);
    else if (m.type === "saveResult") c.saves.push(m);
    else if (m.type === "caravanRoutes") c.routes = m.routes;
  });
}
const send = (m) => c.ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => {
  c.hook.delete(op);
  send({ type: "testHook", op, ...args });
  for (let i = 0; i < 6000 && !c.hook.has(op); i++) await sleep(10);
  return c.hook.get(op);
};
const ff = (ticks) => hook("fastForward", { ticks });
const tp = (tx, ty) => hook("teleportPlayer", { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });

for (let i = 0; i < 200; i++) {
  try {
    connect();
    await new Promise((res, rej) => {
      c.ws.once("open", res);
      c.ws.once("error", rej);
    });
    break;
  } catch {
    await sleep(250);
  }
}
while (!c.snap) await sleep(20);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
for (const kind of new Set((c.snap.colonists ?? []).map((u) => u.kind))) await hook("killColonists", { kind });
// Village life phase 4: escorts are free villagers taking up the post: give the colony enough of them.
await hook("peopleState", { spawn: 20 });
await hook("setCycleTick", { tick: TICK * 5 });

let st = null;
// The trade partner: since the region world (worldgen 12+, 182c4ec) a 256 map is region cities (human settlements)
// over most of its ground and no stamped human fort template fits anywhere (hearthmoor / ironhold / riverwatch need
// 25-39 tiles: "on another fort's grounds" at every spot). So: the nearest standing world-gen human settlement 40+
// tiles from the Town Center; failing that (an older generator), stamp a Hearthmoor on a ring 70-90 tiles out.
{
  const tc0 = c.snap.townCenters[0];
  const towns = (await hook("sitesState")).sites
    .filter((x) => x.faction === "human" && !x.cleared && !x.captured && !x.vassalOf && Math.hypot(x.keepX - tc0.x, x.keepY - tc0.y) >= 40)
    .sort((a, b) => Math.hypot(a.keepX - tc0.x, a.keepY - tc0.y) - Math.hypot(b.keepX - tc0.x, b.keepY - tc0.y));
  if (towns.length) st = { site: towns[0] };
}
const spots = [];
for (let dx = -90; dx <= 90; dx += 10) for (let dy = -90; dy <= 90; dy += 10) if (Math.hypot(dx, dy) >= 70 && Math.hypot(dx, dy) <= 90) spots.push([dx, dy]);
spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
for (const [dx, dy] of st?.site ? [] : spots) {
  st = await hook("stampSite", { template: "hearthmoor", dx, dy, search: 40 });
  if (st?.site) break;
}
const site = st?.site;
result(!!site, `trade partner ${site?.name ?? st?.problem}`);
if (!site) process.exit(1);
const sid = site.id;
await tp(site.keepX, site.keepY + 2);
await ff(40);
const tc = c.snap.townCenters[0];
await tp(tc.x, tc.y + 2);
await hook("diploSet", { siteId: sid, relation: 30, stock: { gold: 600, grain: 0, meat: 0, fruit: 0, wool: 0, wood: 0, rock: 0, iron: 0, clothes: 0, tools: 0 } });
const zero = { grain: 0, meat: 0, fruit: 0, wool: 0, rock: 0, iron: 0, clothes: 0, tools: 0 };
await hook("setStock", { stock: { ...zero, wood: 200, gold: 0 } });
await sleep(150);

// The map's wild mobs / camp guardians would ambush the test wagon: clear all but the settlement's own folk.
const clearMobs = async () => {
  const keep = new Set((await hook("sitesState")).sites.filter((x) => x.id === sid).flatMap((x) => x.alive.map((m) => m.id)));
  await sleep(100);
  for (const m of c.snap.mobs) if (!keep.has(m.id)) await hook("damageMob", { mobId: m.id, amount: 1e7 });
};
await clearMobs();

// ---- E: spawn by level ----
const pop0 = c.snap.population;
// A clear spot next to the Town Center for the post (all 4 neighbours walkable is not required).
// The trade point is the settlement's nearest edge to the post. A crowded map leaves one fit that can sit at the Town
// Center's doorstep (seed 20261110: bounds 4 tiles from the post, the wagon "unloaded" after 2 s, no escort samples), so
// the post goes 20 tiles out on the side of the Town Center away from the settlement: the trip is a real road.
const awayX = Math.sign(tc.x - (site.keepX)) || 1;
const awayY = Math.sign(tc.y - (site.keepY)) || 1;
const px = tc.x + 4 + 16 * awayX;
const py = tc.y + 4 * awayY + 4;
let r = await hook("wagonPost", { tx: px, ty: py, level: 1, auto: false });
await ff(TICK + 1);
const postState = async () => (await hook("wagonState")).posts.find((p) => p.key === `${px},${py}`);
let p = await postState();
const kinds = (q) => q.escorts.map((e) => e.kind).sort().join(",");
await sleep(150);
result(p?.wagon?.maxHp === 120 && kinds(p) === "militia,militia,spearman" && c.snap.population === pop0 - 3, `E Lv1: wagon ${p?.wagon?.maxHp} HP, escort [${p && kinds(p)}], population ${pop0} -> ${c.snap.population} (Q3.2: the 3 escorts were villagers; soldiers no longer count toward population)`);
const wagonSnap = c.snap.colonists.find((u) => u.kind === "wagon");
result(wagonSnap?.wagon?.level === 1 && wagonSnap.wagon.leg === "home" && wagonSnap.wagon.escorts === 3, `E snapshot wagon ${JSON.stringify(wagonSnap?.wagon)}`);
await hook("wagonPost", { tx: px, ty: py, level: 2 });
await ff(TICK + 1);
p = await postState();
const lv2 = p?.wagon?.maxHp === 220 && kinds(p) === "spearman,spearman,spearman,spearman";
await hook("wagonPost", { tx: px, ty: py, level: 3 });
await ff(TICK + 1);
p = await postState();
result(lv2 && p?.wagon?.maxHp === 400 && kinds(p) === "cavalry,pikeman,pikeman,pikeman,pikeman", `E Lv2 220 HP 4 spearmen: ${lv2}; Lv3: ${p?.wagon?.maxHp} HP [${p && kinds(p)}]`);
await hook("wagonPost", { tx: px, ty: py, level: 1 });
await ff(TICK + 1);

// ---- T: a trip to the Friendly settlement ----
await clearMobs();
await hook("setStock", { stock: { ...zero, wood: 200, gold: 0 } });
const theirs = (await hook("diploSet", { siteId: sid })).stock;
r = await hook("wagonSend", { tx: px, ty: py, dest: "auto" });
p = r.posts.find((q) => q.key === `${px},${py}`);
const cargo = p?.wagon?.cargo ?? {};
result(r.problem === "" && p.wagon.leg === "out" && p.wagon.dest === `s:${sid}` && (cargo.wood ?? 0) > 0 && p.wagon.value <= 80, `T leaves: problem "${r.problem}", leg ${p?.wagon?.leg}, dest ${p?.wagon?.dest}, cargo ${JSON.stringify(cargo)} value ${p?.wagon?.value}`);
let maxEscortGap = 0;
let samples = 0;
for (let i = 0; i < 80; i++) {
  await ff(TICK * 2);
  p = await postState();
  if (!p?.wagon) break;
  // i >= 2: the first sample is the join-up (escorts walk from wherever they stood, up to ~9 tiles off).
  if (p.wagon.leg === "out" && i >= 2) {
    samples++;
    for (const e of p.escorts) maxEscortGap = Math.max(maxEscortGap, Math.hypot(e.x - p.wagon.x, e.y - p.wagon.y) / TILE);
  }
  if (p.wagon.leg === "back") break;
}
result(p?.wagon?.leg === "back" && samples > 0 && maxEscortGap <= 12, `T escorts followed (max gap ${maxEscortGap.toFixed(1)} tiles over ${samples} samples), leg now ${p?.wagon?.leg}`);
// Friendly sell price: base x (1.8 - 1.3 x held/120) x (1 - 0.35 x 0.85), dearer the less they hold; level 1 profit x1.
const sold = p?.lastTrip?.sold ?? {};
let expect = 0;
for (const [g, n] of Object.entries(sold)) {
  const base = { wood: 1, rock: 1.5, iron: 1.8, grain: 2, meat: 3, fruit: 3, wool: 2, clothes: 6, tools: 8 }[g] ?? 0;
  let sum = 0;
  // A town counts what it makes itself as 150 more than it holds (TRADE_SPECIALTY_STOCK, diplomacy.ts heldFor). The partner is a
  // world-gen settlement, so its template (and what it makes) depends on the seed: Riverwatch makes wood, Hearthmoor does not.
  const made = { hearthmoor: ["grain", "fruit", "meat", "wool"], ironhold: ["iron", "rock", "tools", "grain", "meat"], riverwatch: ["grain", "wood", "iron", "fruit", "meat", "wool", "clothes"] }[site.template] ?? [];
  const held0 = Math.floor(theirs[g] ?? 0) + (made.includes(g) ? 150 : 0);
  for (let i = 0; i < n; i++) sum += Math.min(g === "wood" ? 0.95 : Infinity, base * (2.4 - 2 * Math.min(1, (held0 + i) / 200)) * (1 - 0.35 * 0.85));
  expect += Math.floor(sum);
}
const rel1 = (await hook("diploSet", { siteId: sid })).relation;
const wantRel = 30 + Math.min(6, 2 + expect / 20);
result(expect > 0 && p.lastTrip.gold === expect && Object.keys(p.lastTrip.bought).length === 0 && Math.abs(rel1 - wantRel) < 0.05, `T trade: sold ${JSON.stringify(sold)} for ${p?.lastTrip?.gold} gold (formula ${expect}), relation 30 -> ${rel1} (want ${wantRel.toFixed(2)})`);
const gold0 = (await hook("setStock", { stock: {} })).stock.gold;
for (let i = 0; i < 80 && p?.wagon?.leg !== "home"; i++) {
  await ff(TICK * 2);
  p = await postState();
}
const gold1 = (await hook("setStock", { stock: {} })).stock.gold;
// Q4.6: the strategy map's road and the trip's earnings are what reached the stores.
c.routes = null;
send({ type: "caravanRoutes" });
for (let i = 0; i < 200 && !c.routes; i++) await sleep(10);
const road = c.routes?.find((q) => q.x === px && q.y === py), trip = road?.trips.at(-1);
result(trip?.gold === gold1 - gold0 && trip.dest === site.name && road.earned === trip.gold && !trip.lost, `T earnings on the map match the stores: ${JSON.stringify(trip)}, stores +${gold1 - gold0}`);
const endOff = road ? Math.max(site.x0 - road.route.at(-2), road.route.at(-2) - site.x1, site.y0 - road.route.at(-1), road.route.at(-1) - site.y1) : Infinity;
result(road?.route.length >= 8 && Math.hypot(road.route[0] - px, road.route[1] - py) <= 3 && !(endOff > 5), `T the road on the map runs from the post to ${site.name} (${road?.route.length / 2} points)`);
result(p?.wagon?.leg === "home" && gold1 - gold0 === expect && c.events.some((e) => e.includes("Trader wagon is home")), `T home: leg ${p?.wagon?.leg}, gold ${gold0} -> ${gold1}`);

// ---- A: attacked on the way out, then destroyed ----
await clearMobs();
await hook("setStock", { stock: { ...zero, wood: 200 } });
r = await hook("wagonSend", { tx: px, ty: py, dest: `s:${sid}` });
await ff(TICK * 4);
p = await postState();
const w = p.wagon;
const bandit = await hook("spawnMob", { kind: "banditClubman", tx: Math.floor(w.x / TILE) + 7, ty: Math.floor(w.y / TILE) });
await ff(TICK);
p = await postState();
const targeted = p.attackers.includes(bandit.id);
await ff(TICK * 4);
p = await postState();
const fighting = p.escorts.some((e) => e.state === "attacking" || e.state === "chasing" || e.state === "returning");
result(targeted, `A bandit picks the wagon (attackers ${JSON.stringify(p.attackers)}), escort states ${p.escorts.map((e) => e.state).join(",")} ${fighting}`);
const relA = (await hook("diploSet", { siteId: sid })).relation;
let n = c.events.length;
await hook("damageColonist", { id: w.id, amount: 99999 });
await sleep(150);
p = await postState();
const relB = (await hook("diploSet", { siteId: sid })).relation;
const now = (await hook("wagonState")).cycleTick;
result(!p.wagon && Math.abs(relA - 3 - relB) < 0.01 && p.rebuildAtTick >= now + CYCLE - 5 && c.events.slice(n).some((e) => e.includes("plundered")), `A destroyed: relation ${relA} -> ${relB}, rebuild at ${p.rebuildAtTick} (now ${now}), "${c.events.slice(n).join(" | ")}"`);
// Next window after the rebuild time: dawn of the next cycle.
const dawn = Math.ceil(p.rebuildAtTick / CYCLE) * CYCLE;
await hook("setStock", { stock: { wood: 100 } });
await hook("setCycleTick", { tick: dawn - 2 });
await ff(4);
p = await postState();
const wood = (await hook("setStock", { stock: {} })).stock.wood;
// 20 wood for the wagon; since Q4b.5 the dawn also packs a little ammunition for the soldiers from the same wood.
result(!!p.wagon && p.wagon.leg === "home" && wood <= 80 && wood >= 75, `A replacement at dawn: wagon ${!!p.wagon}, wood 100 -> ${wood}`);

// ---- S: save / load with the wagon on the road ----
await hook("setStock", { stock: { ...zero, wood: 200 } });
r = await hook("wagonSend", { tx: px, ty: py, dest: `s:${sid}` });
await ff(TICK);
p = await postState();
const before = `${p.wagon.leg}|${p.wagon.dest}|${JSON.stringify(p.wagon.cargo)}`;
send({ type: "saveGame", slot: "slot1" });
for (let i = 0; i < 300 && c.saves.length < 1; i++) await sleep(20);
await hook("wagonRecall", { id: p.wagon.id });
send({ type: "loadGame", slot: "slot1" });
for (let i = 0; i < 300 && c.saves.length < 2; i++) await sleep(20);
await sleep(800);
await ff(1);
p = await postState();
const after = p?.wagon ? `${p.wagon.leg}|${p.wagon.dest}|${JSON.stringify(p.wagon.cargo)}` : "none";
await ff(TICK * 4);
p = await postState();
const gap = p?.wagon ? Math.max(...p.escorts.map((e) => Math.hypot(e.x - p.wagon.x, e.y - p.wagon.y) / TILE)) : 99;
result(c.saves[0]?.ok && c.saves[1]?.ok && after === before && gap <= 8, `S save / load: [${before}] -> [${after}], escort gap ${gap.toFixed(1)}`);

console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
