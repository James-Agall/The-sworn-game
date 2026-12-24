// Q4.5: the world pauses while nobody is connected. On the runner's own server (COLONY_TEST_HOOKS=1): two players, one
// leaves and the day goes on; both gone, it stands still; one comes back to the same moment and it runs again.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function connect() {
  const c = { ws: new WebSocket(`ws://localhost:${PORT}`), snap: null };
  c.ws.on("message", (raw) => { const m = JSON.parse(raw.toString()); if (m.type === "snapshot") c.snap = m; });
  await new Promise((r, no) => (c.ws.on("open", r), c.ws.on("error", no)));
  while (!c.snap) await sleep(10);
  return c;
}
const leave = async (c) => { c.ws.close(); await new Promise((r) => c.ws.on("close", r)); };
// The time of day, 0-1 (a day and night are about 9 minutes: 3 s is about 0.005).
const at = (c) => c.snap.cycleProgress;

const a = await connect(), b = await connect();
const t0 = at(a);
await sleep(1500);
const t1 = at(a), rate = (t1 - t0) / 1.5;
result(rate > 0, `with players the day goes on (${t0.toFixed(4)} -> ${t1.toFixed(4)})`);
await leave(b);
await sleep(1500);
const t2 = at(a);
result(t2 - t1 > rate, `one of two leaves: it still goes on (${t2.toFixed(4)})`);
await leave(a);
await sleep(3000);
const c = await connect();
const t3 = at(c);
result(t3 - t2 >= 0 && t3 - t2 < rate, `nobody connected for 3 s: the day stood still (${t2.toFixed(4)} -> ${t3.toFixed(4)}; running it would be ${(t2 + 3 * rate).toFixed(4)})`);
await sleep(1500);
result(at(c) - t3 > rate, `back again: it goes on (${at(c).toFixed(4)})`);
c.ws.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
