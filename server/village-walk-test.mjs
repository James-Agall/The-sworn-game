// Walk-and-talk favour: the villager leads to the spot, waits when the hero falls behind, and tells a story there.
// Needs a fresh private server with test hooks (the runner gives one): `npm test -- village-walk`.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

const ws = new WebSocket(`ws://localhost:${PORT}`);
const events = [], hooks = new Map();
let ready = false;
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "snapshot") ready = true;
  else if (m.type === "event") events.push(m);
  else if (m.type === "testHookResult") hooks.set(m.op, m);
});
await new Promise((r) => ws.on("open", r));
while (!ready) await sleep(20);
const call = async (op, args = {}) => {
  hooks.delete(op);
  ws.send(JSON.stringify({ type: "testHook", op, ...args }));
  for (let i = 0; i < 3000 && !hooks.has(op); i++) await sleep(10);
  return hooks.get(op);
};

await call("setRaids", { enabled: false });
await call("homestead", { clearThreats: true });
let v = await call("village", { name: true });
let posted;
for (const n of v.named) {
  v = await call("village", { post: { id: n.id, kind: "walk" } });
  if (typeof v.posted === "object") { posted = v.posted; break; }
}
result(!!posted, `a walk can be asked for (${posted ? posted.name : v.posted})`);
if (!posted) process.exit(1);
const spot = { x: (posted.tx + 0.5) * 32, y: (posted.ty + 0.5) * 32 };
const where = async () => (v = await call("village")).named.find((n) => n.id === posted.colonistId);
const dist = (a) => Math.hypot(a.x - spot.x, a.y - spot.y) / 32;
let c = await where();
const opinion0 = c.opinion;

await call("teleportPlayer", { x: spot.x + 40 * 32, y: spot.y });
await call("village", { accept: posted.id });
const far0 = dist(await where());
await sleep(1500);
c = await where();
result(Math.abs(dist(c) - far0) < 1, `waits while the hero is far away (${far0.toFixed(1)} -> ${dist(c).toFixed(1)} tiles from the spot)`);

await call("teleportPlayer", { x: c.x, y: c.y });
// Movement speed varies with terrain, so wait for progress rather than for a fixed time.
for (let i = 0; i < 20 && dist((c = await where())) >= far0 - 0.5; i++) await sleep(250);
result(dist(c) < far0 - 0.5, `sets off with the hero beside them (${far0.toFixed(1)} -> ${dist(c).toFixed(1)})`);

for (let i = 0; i < 80 && v.requests.some((r) => r.id === posted.id); i++) {
  await call("teleportPlayer", { x: c.x, y: c.y });
  await sleep(250);
  c = await where();
}
result(!v.requests.some((r) => r.id === posted.id), `the walk is completed at the spot (${dist(c).toFixed(1)} tiles)`);
result(c.opinion > opinion0, `their opinion rose (${opinion0} -> ${c.opinion})`);
result(events.some((e) => String(e.text).startsWith(`${posted.name} thinks better of you: you did what they asked`)), "a notice says why their opinion rose");
const story = events.find((e) => String(e.text).startsWith(`${posted.name}: "`));
result(!!story, `they told their story: ${story?.text ?? "(none)"}`);
ws.close();
process.exit(fails ? 1 : 0);
