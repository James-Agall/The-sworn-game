// Scripted test: crafting plan step 1, farm crews. A Barn keeps one full-time farmer (BARN_FULLTIME_FARMERS); at
// planting / harvest (enough open till / sow / harvest jobs) free villagers with farming on are called in to the
// growing zones, builders beyond HARVEST_KEEP_BUILDERS leave the sites, 2 stay; a villager with farming off is never
// called; a farmer with nothing to do walks home (its house, else the Barn) and waits there.
// Needs a private server with test hooks: `npm test -- farm-crew` (the runner boots one and sets PORT).
import WebSocket from "ws";

const PORT = process.env.PORT;
if (!PORT) throw new Error("PORT not set: run through `npm test -- farm-crew`");
const T = { Empty: 0, Wall: 1, BarnPost: 16 };
const TILE = 32;
const KEEP = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};

const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, tab: null, hook: new Map() };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") c.welcome = m;
  else if (m.type === "snapshot") c.snap = m;
  else if (m.type === "workTab") c.tab = m.tab;
  else if (m.type === "testHookResult") c.hook.set(m.op, m);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => {
  c.hook.delete(op);
  send({ type: "testHook", op, ...args });
  for (let i = 0; i < 3000 && !c.hook.has(op); i++) await sleep(10);
  return c.hook.get(op);
};
const rect = (x0, y0, x1, y1) => {
  const out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(x, y);
  return out;
};
const ws = () => hook("workState");
const setWork = async (ids, work, priority) => {
  c.tab = null;
  send({ type: "workSet", ids, work, priority });
  await hook("fastForward", { ticks: 1 });
  for (let i = 0; i < 300 && !c.tab; i++) await sleep(10);
};
const runUntil = async (done, maxTicks, step = 20) => {
  let s = await ws();
  for (let t = 0; t < maxTicks && !done(s); t += step) {
    if ((await hook("respawnState"))?.isNight) await hook("setCycleTick", { tick: 0 });
    await hook("fastForward", { ticks: step });
    s = await ws();
  }
  return s;
};
const villagerJobs = (s, type) => s.people.filter((p) => p.kind === "villager" && s.jobs[p.id] === type);

await new Promise((r) => c.ws.on("open", r));
while (!c.welcome || !c.snap) await sleep(20);
send({ type: "pause" });
await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
await hook("setInstantBuild", { enabled: true });
await hook("setCycleTick", { tick: 0 });
await hook("setStock", { stock: { wood: 2000, rock: 2000, grain: 500 } });

const tc = (await hook("constructionState")).townCenters[0];
const O = { x: tc.x + 4, y: tc.y - 8 };
for (let y = O.y; y < O.y + 18; y++) for (let x = O.x; x < O.x + 24; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
await hook("teleportPlayer", { x: (O.x + 12) * TILE + 16, y: (O.y + 17) * TILE + 16 });
await hook("peopleState", { spawn: 7 });

// 1. A Barn takes one full-time farmer.
const barn = { x: O.x + 20, y: O.y + 14 };
await hook("teleportPlayer", { x: (barn.x - 1) * TILE + 16, y: (barn.y + 1) * TILE + 16 });
send({ type: "setTile", tileX: barn.x, tileY: barn.y, tile: T.BarnPost });
let s = await runUntil((q) => q.people.some((p) => p.kind === "farmer"), 200, 10);
await hook("fastForward", { ticks: 60 });
s = await ws();
const farmers = s.people.filter((p) => p.kind === "farmer" && p.postX === barn.x && p.postY === barn.y);
result(farmers.length === 1, `Barn crew: ${farmers.length} full-time farmer (want 1)`);
const farmer = farmers[0];

// 2. Before the harvest: villagers busy on many building sites; one villager has farming off.
const vills = s.people.filter((p) => p.kind === "villager" && !p.child).map((p) => p.id);
const noFarm = vills[0];
await setWork([noFarm], "farming", 0);
await hook("setInstantBuild", { enabled: false });
send({ type: "placeStructure", tile: T.Wall, tiles: rect(O.x + 1, O.y + 16, O.x + 14, O.y + 16) });
await hook("fastForward", { ticks: 1 });
s = await runUntil((q) => villagerJobs(q, "building").length >= 4, 600, 10);
const before = villagerJobs(s, "building").length;
result(before >= 4, `before planting: ${before} villagers on building sites`);

// 3. Planting: a large growing zone (untilled: till jobs). Builders beyond KEEP are called to the zone, KEEP stay;
// the villager with farming off is never called.
send({ type: "zoneEdit", op: "paint", kind: "growing", crop: "wheat", tiles: rect(O.x + 1, O.y + 1, O.x + 8, O.y + 6) });
await hook("fastForward", { ticks: 1 });
let sawNoFarm = false;
s = await runUntil((q) => {
  if (q.jobs[noFarm] === "farming") sawNoFarm = true;
  return villagerJobs(q, "building").length <= KEEP && villagerJobs(q, "farming").length >= 3;
}, 400, 10);
const building = villagerJobs(s, "building").length;
const farming = villagerJobs(s, "farming").length;
result(building === KEEP && farming >= 3, `planting rush: ${building} villagers keep building (want ${KEEP}), ${farming} called to the zone`);
// Hold it a while: the split stays while the rush lasts, and the farming-off villager never farms.
let farmerAway = false;
for (let i = 0; i < 30; i++) {
  await hook("fastForward", { ticks: 20 });
  const q = await ws();
  if (q.jobs[noFarm] === "farming") sawNoFarm = true;
  const p = q.people.find((x) => x.id === farmer?.id);
  if (p && Math.floor(p.x / TILE) <= O.x + 10) farmerAway = true;
}
result(farmerAway, `the Barn's farmer works the zone too`);
result(!sawNoFarm, `farming off is respected: that villager was never called in`);

// 4. Quiet time: the zone is removed; the farmer has nothing to do and walks back to the Barn (no house of its own).
send({ type: "zoneEdit", op: "erase", tiles: rect(O.x + 1, O.y + 1, O.x + 8, O.y + 6) });
await hook("fastForward", { ticks: 1 });
const near = (p) => p && Math.max(Math.abs(Math.floor(p.x / TILE) - barn.x), Math.abs(Math.floor(p.y / TILE) - barn.y)) <= 1;
s = await runUntil((q) => near(q.people.find((p) => p.id === farmer?.id)), 1500, 50);
const f = s.people.find((p) => p.id === farmer?.id);
result(near(f), `idle farmer waits at the Barn: at ${f ? `${Math.floor(f.x / TILE)},${Math.floor(f.y / TILE)}` : "?"}, barn ${barn.x},${barn.y}`);

// 5. Work comes back: the farmer leaves the Barn for the new zone (villagers' farming off: the farmer's own work).
await setWork(vills, "farming", 0);
send({ type: "zoneEdit", op: "paint", kind: "growing", crop: "wheat", tiles: rect(O.x + 1, O.y + 1, O.x + 3, O.y + 2) });
await hook("fastForward", { ticks: 1 });
s = await runUntil((q) => {
  const p = q.people.find((x) => x.id === farmer?.id);
  return p && Math.floor(p.x / TILE) <= O.x + 6;
}, 1500, 50);
const f2 = s.people.find((p) => p.id === farmer?.id);
result(f2 && Math.floor(f2.x / TILE) <= O.x + 6, `farmer returns to work when it appears: at ${f2 ? Math.floor(f2.x / TILE) : "?"}`);

c.ws.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
