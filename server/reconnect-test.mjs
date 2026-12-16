// Scripted test: a dropped connection comes back as the same hero in the same place (server/src/rejoin.ts, 2026-12-16).
// Runs against the runner's server (COLONY_TEST_HOOKS=1).
import WebSocket from "ws";

const PORT = Number(process.env.PORT ?? 18961);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const token = () => Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");

async function join(query) {
  const ws = new WebSocket(`ws://localhost:${PORT}/?${query}`);
  const c = { ws, id: null, run: null, me: null, players: [], closed: false, send: (m) => ws.send(JSON.stringify(m)) };
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.type === "welcome") { c.id = m.id; c.run = m.run; }
    if (m.type === "snapshot") { c.players = m.players; c.me = m.players.find((p) => p.id === c.id) ?? c.me; c.clans = m.clans; c.clanId = m.clanId; }
  });
  ws.on("close", () => (c.closed = true));
  await new Promise((res, rej) => { ws.on("open", res); ws.on("error", rej); });
  for (let i = 0; i < 200 && !c.me; i++) await sleep(50);
  return c;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
async function walk(c, dx, dy, ms) {
  for (let t = 0; t < ms; t += 50) { c.send({ type: "input", dx, dy, seq: t / 50 + 1 }); await sleep(50); }
  c.send({ type: "input", dx: 0, dy: 0, seq: 9999 });
  await sleep(300);
}

const s1 = token();
const a = await join(`profile=hero-a&session=${s1}`);
const start = { ...a.me };
for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (dist(a.me, start) < 200) await walk(a, dx, dy, 2500);
const left = { ...a.me };
result(dist(left, start) > 150, `walked away from the start (${Math.round(dist(left, start))} px)`);
const match = await (await fetch(`http://localhost:${PORT}/match`)).json();
result(!!a.run && match.run === a.run, "the welcome and /match name the same server run");

a.ws.terminate();
await sleep(400);
const b = await join(`profile=hero-a&session=${s1}`);
result(dist(b.me, left) < 5, `dropped and back: ${dist(b.me, left).toFixed(1)} px from where they stood`);
result(b.players.length === 1, "only one hero in the world");

// The old line is still open on the server's side when the page comes back.
const c = await join(`profile=hero-a&session=${s1}`);
await sleep(300);
result(dist(c.me, left) < 5 && c.players.length === 1 && b.closed, "coming back before the old line is noticed replaces it");

const other = await join(`profile=hero-a&session=${token()}`);
result(dist(other.me, left) > 100, "another page of the same player starts at the town as before");
other.ws.close();
const thief = await (async () => { c.ws.terminate(); await sleep(300); return join(`profile=hero-b&session=${s1}`); })();
result(dist(thief.me, left) > 100, "the token does not work for another profile");
thief.ws.close();

// Coming back to a clan one founded: the same clan, not another new one.
const s2 = token();
const f = await join(`profile=hero-f&session=${s2}&clan=new`);
const clans = f.clans?.length ?? 1, clan = f.clanId;
f.ws.terminate();
await sleep(300);
const g = await join(`profile=hero-f&session=${s2}&clan=new`);
result(clans === 1 || (g.clans.length === clans && g.clanId === clan), `back in the same clan (${clan}, ${clans} clans)`);

// A new world forgets the places of the old one.
const s3 = token();
const h = await join(`profile=hero-h&session=${s3}`);
await walk(h, 1, 0, 2000);
await walk(h, 0, 1, 1500);
h.ws.terminate();
await sleep(300);
g.send({ type: "restart", worldSize: 80 });
await sleep(3000);
const i = await join(`profile=hero-h&session=${s3}`);
result(dist(i.me, g.me) < 250, `after a restart everyone starts at the town (${Math.round(dist(i.me, g.me))} px apart)`);
i.ws.close(); g.ws.close();

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
