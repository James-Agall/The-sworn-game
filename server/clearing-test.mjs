// The "clear" order (src/clearing.ts): troops put out a camp's fire and clear a walled camp from the inside, carry the
// loot, prisoners and freed villagers home, keep them through another order, and lose them when they all fall.
// Needs a private server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir> (npm test does that).
import WebSocket from "ws";
import assert from "node:assert/strict";

const TILE = 32, CAMP = 174, CAVE = 175, RUIN = 176, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket(`ws://localhost:${process.env.PORT ?? 8080}`), hooks = new Map(), events = [];
let welcome, snap = {};
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") welcome = m;
  else if (m.type === "snapshot") snap = { ...snap, ...m };
  else if (m.type === "event") events.push(m.text);
  else if (m.type === "testHookResult") hooks.set(m.op, m);
});
const send = (m) => ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => { hooks.delete(op); send({ type: "testHook", op, ...args }); for (let i = 0; i < 3000 && !hooks.has(op); i++) await sleep(10); return hooks.get(op); };
await new Promise((r) => ws.on("open", r));
while (!welcome || !snap.players) await sleep(20);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("setCycleTick", { tick: 0 });
const run = (ticks) => hook("fastForward", { ticks }), look = () => hook("clearings"), px = (t) => (t + 0.5) * TILE;
const mid = Math.floor(welcome.worldTilesX / 2), home = { x: mid, y: mid };
for (let y = -4; y <= 40; y++) await Promise.all(Array.from({ length: 13 }, (_, i) => hook("setTileRaw", { tx: mid + 20 + i, ty: mid - 6 + y, tile: 0 })));
const troop = async (n, x, y, level = 5) => { const ids = []; for (let i = 0; i < n; i++) ids.push((await hook("spawnSoldier", { kind: "knight", x: px(x + (i % 3)), y: px(y + Math.floor(i / 3)), level, gear: 3 })).id); return ids; };
const clear = (unitIds, tx, ty) => send({ type: "regimentOrder", unitIds, order: { kind: "clear", tileX: tx, tileY: ty } });
const until = async (what, ok, ticks = 12000) => { for (let t = 0; t < ticks; t += 40) { await run(40); const r = await look(); if (ok(r)) return r; } assert.fail(`${what}: ${JSON.stringify(await look()).slice(0, 900)}\n${events.slice(-12).join("\n")}`); };

// ---- a camp with a fire ----
const camp = { x: mid + 25, y: mid + 26 };
let men = await troop(6, mid + 23, mid);
await hook("hearthState", { createLegacy: true, tx: camp.x, ty: camp.y });
let before = await look();
clear(men, camp.x, camp.y);
let r = await until("breaks the camp", (r) => r.list[0]?.stage === "home");
assert.ok(r.list[0].goods.gold > 0, "the plunder is with the troops");
assert.equal(r.stock.gold, before.stock.gold, "not in the stores yet");
assert.equal(r.list[0].freed.length, 2, "two freed villagers walk with them");
assert.equal(r.people, before.people, "who are not townsfolk yet");
console.log("PASS a camp's fire: loot and captives go with the troops");

// Another order midway: they keep it.
send({ type: "regimentOrder", unitIds: men, order: { kind: "move", x: px(camp.x), y: px(camp.y - 8) } });
await run(200);
r = await look();
assert.ok(r.list[0]?.held && r.list[0].goods.gold > 0, "another order: they keep what they carry");
send({ type: "regimentOrder", unitIds: men, order: { kind: "retreat" } });
r = await until("comes home", (r) => !r.list.length);
assert.ok(r.stock.gold > before.stock.gold, "the plunder is in the stores");
assert.equal(r.people, before.people + 2, "the freed villagers join the town");
assert.ok(events.some((t) => /home from the bandit camp with .*2 rescued villagers/.test(t)), "and we are told");
console.log("PASS kept through another order, handed over at home");

// ---- a camp with an inside ----
const gate = { x: mid + 26, y: mid + 28 };
await hook("setTileRaw", { tx: gate.x, ty: gate.y, tile: CAMP });
men = await troop(12, mid + 23, mid + 2, 10);
before = await look();
clear(men, gate.x, gate.y);
r = await until("goes in", (r) => r.list[0]?.stage === "inside");
const went = (await look()).tick;
await run(20);
assert.ok((await look()).inside > 0, "out of sight inside");
r = await until("clears it", (r) => r.list[0]?.stage === "home");
assert.ok(r.list[0].freed.length > 0 && r.bound > 0, `freed villagers and prisoners come out (${r.list[0].freed.length}, ${r.bound})`);
assert.ok(r.list[0].goods.gold >= 40, "with the camp's gold");
assert.ok(!events.some((t) => /locked/.test(t)), "no coffer is left behind");
if (r.list[0].relics) console.log("     (a relic from the locked coffer)");
console.log(`     (${Math.round(((await look()).tick - went) / 20)} s, ${r.list[0].units.length} of 12 left)`);
// Saved with them.
const saved = r.list[0];
assert.deepEqual(r.saved[0], saved, "the save keeps it all");
await hook("clearings", { reload: true });
r = await until("comes home", (r) => !r.list.length);
assert.equal(r.bound, 0, "the prisoners are handed over");
assert.ok(r.held > before.held, "and kept by the town");
assert.ok(r.people > before.people && r.stock.gold > before.stock.gold, "villagers and gold are home");
console.log("PASS a walled camp: fought inside, loot, prisoners and villagers brought home");

// A cave and a ruin the same way.
let relics = 0;
for (const [name, tile, x] of [["cave", CAVE, mid + 23], ["ruin", RUIN, mid + 30]]) {
  const at = { x, y: mid + 14 };
  await hook("setTileRaw", { tx: at.x, ty: at.y, tile });
  const band = await troop(24, mid + 23, mid + 2, 10);
  before = await look();
  events.length = 0;
  clear(band, at.x, at.y);
  r = await until(`clears the ${name}`, (r) => r.list[0]?.stage === "home");
  relics += r.list[0].relics ?? 0;
  const goods = Object.values(r.list[0].goods).reduce((a, b) => a + b, 0);
  assert.ok(goods > 0, `the ${name}'s goods are with the troops`);
  r = await until("comes home", (r) => !r.list.length);
  assert.ok(events.some((t) => t.includes(`home from the ${name === "cave" ? "cavern" : "ancient ruins"}`)), "and brought home");
  await run(40);
  clear(band, at.x, at.y);
  await run(10);
  assert.ok(events.some((t) => /nothing to clear/i.test(t)), `nothing is left in the ${name}`);
  for (const id of band) await hook("damageColonist", { id, amount: 1e6 });
  console.log(`PASS a ${name}: cleared and emptied (${goods} goods)`);
}
assert.ok(relics > 0, "the locked coffers' relics too");

// Nothing left there.
events.length = 0;
clear(men, gate.x, gate.y);
await run(10);
assert.ok(events.some((t) => /nothing to clear/i.test(t)), "a cleared camp is refused");
console.log("PASS a cleared place is refused");

// ---- all fall ----
const gate2 = { x: mid + 22, y: mid + 30 };
await hook("setTileRaw", { tx: gate2.x, ty: gate2.y, tile: CAMP });
const few = [(await hook("spawnSoldier", { kind: "militia", x: px(gate2.x), y: px(gate2.y - 5), level: 1 })).id];
before = await look();
clear(few, gate2.x, gate2.y);
r = await until("one man is lost", (r) => !r.list.length);
assert.equal(r.bound, 0);
assert.equal(r.stock.gold, before.stock.gold, "nothing is brought home");
assert.ok(events.some((t) => /None of the troops|driven out/.test(t)), "and we are told");
console.log("PASS too few: lost with what they carried");
ws.close();
