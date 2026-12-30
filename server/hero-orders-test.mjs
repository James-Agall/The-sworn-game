// The hero under orders in strategy mode (src/heroOrders.ts): walks to a spot and round a wall, goes at an enemy, hits
// back without chasing, stops, and is back under the keys in adventure mode.
// Needs a private server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir> (npm test does that).
import WebSocket from "ws";
import assert from "node:assert/strict";

const TILE = 32, WALL = 11, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket(`ws://localhost:${process.env.PORT ?? 8080}`), hooks = new Map(), events = [];
let welcome, snap;
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") welcome = m;
  else if (m.type === "snapshot") snap = m;
  else if (m.type === "event") events.push(m.text);
  else if (m.type === "testHookResult") hooks.set(m.op, m);
});
const send = (m) => ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => { hooks.delete(op); send({ type: "testHook", op, ...args }); for (let i = 0; i < 3000 && !hooks.has(op); i++) await sleep(10); return hooks.get(op); };
await new Promise((r) => ws.on("open", r));
while (!welcome || !snap) await sleep(20);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("setCycleTick", { tick: 0 });
const me = () => hook("heroOrder");
const run = (ticks) => hook("fastForward", { ticks });
const away = (dx = 0) => send({ type: "input", dx, dy: 0, away: true });
const c = { x: Math.floor(welcome.worldTilesX / 2) + 14, y: Math.floor(welcome.worldTilesX / 2) + 14 };
for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) await hook("setTileRaw", { tx: c.x + x, ty: c.y + y, tile: 0 });
const px = (t) => (t + 0.5) * TILE;
const home = async () => { send({ type: "input", dx: 0, dy: 0 }); await hook("teleportPlayer", { x: px(c.x), y: px(c.y) }); away(); };
const far = (a, x, y) => Math.hypot(a.x - x, a.y - y);

await home();
send({ type: "heroOrder", x: px(c.x + 6) + 5, y: px(c.y - 3) - 4 });
await run(80);
let p = await me();
assert.ok(far(p, px(c.x + 6) + 5, px(c.y - 3) - 4) < 12, `walks to the spot itself (${JSON.stringify(p)})`);
assert.equal(p.order, null, "and is done");
console.log("PASS walks to the spot");

await home();
for (let y = -4; y <= 4; y++) await hook("setTileRaw", { tx: c.x + 3, ty: c.y + y, tile: WALL });
send({ type: "heroOrder", x: px(c.x + 6), y: px(c.y) });
await run(20);
away(1); // the view is panned with D: no matter
await run(120);
p = await me();
assert.ok(far(p, px(c.x + 6), px(c.y)) < 12, `goes round a wall (${JSON.stringify(p)})`);
console.log("PASS goes round a wall");

await home();
send({ type: "heroOrder", x: px(c.x + 6), y: px(c.y) });
await run(10);
send({ type: "heroOrder" });
await run(2);
const held = await me();
await run(20);
p = await me();
assert.ok(far(p, held.x, held.y) < 1 && far(p, px(c.x), px(c.y)) > TILE / 2, "stops where they are");
send({ type: "heroOrder", x: px(c.x - 6), y: px(c.y) });
await run(5);
send({ type: "input", dx: 0, dy: 0 });
await run(3);
const keys = await me();
await run(20);
p = await me();
assert.ok(far(p, keys.x, keys.y) < 1 && p.order === null, "adventure mode: the order is dropped");
console.log("PASS stop, and the keys again");
for (let y = -4; y <= 4; y++) await hook("setTileRaw", { tx: c.x + 3, ty: c.y + y, tile: 0 });

await home();
const foe = await hook("spawnMob", { kind: "goblin", tx: c.x + 7, ty: c.y });
send({ type: "heroOrder", targetId: foe.id });
await run(400);
p = await me();
assert.ok(!snapMob(foe.id), `goes at the enemy and strikes (${JSON.stringify(p)})`);
assert.equal((await hook("heroOrder")).order, null, "the enemy is dead and the order done");
console.log("PASS goes at an enemy");

await home();
const near = await hook("spawnMob", { kind: "goblin", tx: c.x + 1, ty: c.y });
await run(300);
p = await me();
assert.ok(!snapMob(near.id), "left alone, hits back at the one who hurts them");
assert.ok(far(p, px(c.x), px(c.y)) < TILE, "from where they stand");
console.log("PASS hits back");
console.log("ALL PASS");
ws.close();
process.exit(0);
function snapMob(id) { return snap.mobs?.some((m) => m.id === id && m.hp > 0); }
