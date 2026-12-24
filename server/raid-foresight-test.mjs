// Q4.15: raid foresight (foresight.ts), on its own seeded server. The same day three times: no lookout (the raid is
// spotted at midday), one watchtower, three watchtowers. Each more spots it earlier; the warning's size and direction are
// the raid's own; no second raid comes at midday, also not once the first is beaten.
import WebSocket from "ws";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 22415), DIR = path.dirname(fileURLToPath(import.meta.url));
const TICK = 20, DAY = 562 * TICK, TOWER = 62, RAID_DAY = 6;
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const saves = mkdtempSync(path.join(tmpdir(), "raid-foresight-"));
const server = spawn(process.execPath, [path.join(DIR, "../node_modules/tsx/dist/cli.mjs"), "src/index.ts"], {
  cwd: DIR, stdio: "ignore", detached: process.platform !== "win32",
  env: { ...process.env, PORT: String(PORT), COLONY_WORLD_SIZE: "128", COLONY_WORLD_SEED: "4150", COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: saves },
});
let done = false;
const stop = () => {
  if (done) return;
  done = true;
  try { if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" }); else process.kill(-server.pid, "SIGKILL"); } catch {}
  try { rmSync(saves, { recursive: true, force: true }); } catch {}
};
process.on("exit", stop);

const c = { ws: null, snap: null, warnings: [], events: [], hook: new Map() };
for (let i = 0; i < 200; i++) {
  try {
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "snapshot") c.snap = m;
      else if (m.type === "raidWarning") c.warnings.push(m.warning);
      else if (m.type === "event") c.events.push(m.text);
      else if (m.type === "testHookResult") c.hook.set(m.op, m);
    });
    await new Promise((res, rej) => { ws.once("open", res); ws.once("error", rej); });
    c.ws = ws;
    break;
  } catch { await sleep(200); }
}
while (!c.snap) await sleep(20);
const send = (m) => c.ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => {
  c.hook.delete(op);
  send({ type: "testHook", op, ...args });
  for (let i = 0; i < 3000 && !c.hook.has(op); i++) await sleep(10);
  return c.hook.get(op);
};
send({ type: "pause", paused: true });
await hook("ignorePlayers", { value: true });
let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 64, ty: 64 })).townCenters;
const tc = tcs[0];
const towers = [[4, 0], [-4, 0], [0, 5]];

// The day with `n` watchtowers from just after dawn: when the raid is spotted, and what was said of it.
async function dayWith(n) {
  await hook("setRaids", { enabled: false });
  for (const m of c.snap.mobs) await hook("damageMob", { mobId: m.id, amount: 1e7 });
  for (let i = 0; i < 3; i++) await hook("setTileRaw", { tx: tc.x + towers[i][0], ty: tc.y + towers[i][1], tile: i < n ? TOWER : 0 });
  day++;
  await hook("setCycleTick", { tick: day * DAY + 10 * TICK });
  await hook("fastForward", { ticks: 2 });
  // Daylight follows the season, so midday is read on the day.
  const midday = Math.floor((await hook("raidState")).dayTicks / 2);
  await hook("holdRaidAggro", { value: true });
  c.warnings.length = c.events.length = 0;
  await hook("setRaids", { enabled: true });
  let st;
  for (let t = 0; t < midday + 10 * TICK; t += TICK) {
    await hook("fastForward", { ticks: TICK });
    st = await hook("raidState");
    if (st.groups.length) break;
  }
  await sleep(150);
  return { midday, early: midday - (st.cycleTick % DAY), at: st.cycleTick % DAY, groups: st.groups, warning: c.warnings[0], forecast: (await hook("raidState"), await fresh()).raidForecast, said: c.events.filter((e) => /spotted raiders/.test(e)) };
}
const fresh = async () => { c.snap = null; while (!c.snap) await sleep(10); return c.snap; };
let day = RAID_DAY;
const none = await dayWith(0);
result(none.groups.length > 0 && Math.abs(none.early) <= 2 * TICK && !none.said.length, `no watchtower: spotted at midday (${(none.at / TICK).toFixed(0)} s after dawn, midday ${(none.midday / TICK).toFixed(0)} s)`);
const one = await dayWith(1), three = await dayWith(3);
result(one.early > 30 * TICK && three.early > one.early + 60 * TICK, `one watchtower: ${(one.early / TICK).toFixed(0)} s before midday; three: ${(three.early / TICK).toFixed(0)} s before`);
result(one.said.length === 1 && three.said.length === 1, `it is called out: "${three.said[0]}"`);
const band = (n) => (n <= 6 ? "small" : n <= 14 ? "medium" : n <= 30 ? "large" : "huge");
for (const [name, r] of [["one", one], ["three", three]]) {
  const count = r.groups.reduce((n, g) => n + g.memberIds.length, 0), edges = [...new Set(r.groups.map((g) => g.edge).filter(Boolean))].sort();
  result(r.warning?.count === count && r.forecast?.band === band(count), `${name}: the size is the raid's (${r.warning?.count} of ${count}, ${r.forecast?.band})`);
  const letters = { north: "N", south: "S", east: "E", west: "W" };
  result(JSON.stringify([...(r.forecast?.edges ?? [])].sort()) === JSON.stringify(edges) && edges.some((e) => r.warning.dir.includes(letters[e])), `${name}: the direction is the raid's (${r.forecast?.edges} = ${edges}, seen to the ${r.warning?.dir})`);
  result(r.warning?.etaTicks > 0, `${name}: time left ${(r.warning?.etaTicks / TICK).toFixed(0)} s`);
}
// The early raid is beaten before midday: no other comes that day.
for (const g of three.groups) for (const id of g.memberIds) await hook("damageMob", { mobId: id, amount: 1e7 });
await hook("fastForward", { ticks: three.early + 5 * TICK });
const after = await hook("raidState");
result(after.cycleTick % DAY > three.midday && after.groups.length === 0, "beaten before midday: no second raid that day");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
c.ws.close();
stop();
process.exit(fails ? 1 : 0);
