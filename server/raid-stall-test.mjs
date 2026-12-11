// Scripted test: a raid forced to depart at once (raidDepartNow) must not stand still near the colony for good.
// Needs COLONY_TEST_HOOKS=1 and a private server (npm test -- raid-stall).
// Scenarios, each with the hero at the Town Center: by day (the group holds passive until nightfall, then
// engages) and by night (it engages on arrival), with an open town and with a stone wall ring and a gate.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32;
const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcomes: 0, snap: null, snapCount: 0, hooks: [] };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") c.welcomes++;
  else if (m.type === "snapshot") {
    c.snap = m;
    c.snapCount++;
  } else if (m.type === "testHookResult") c.hooks.push(m);
  else if (m.type === "raidWarning") (c.warnings ??= []).push(m.warning);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const snaps = async (n) => {
  const start = c.snapCount;
  while (c.snapCount < start + n) await sleep(10);
};
const hook = async (op, args = {}) => {
  const before = c.hooks.length;
  send({ type: "testHook", op, ...args });
  const deadline = Date.now() + 20000;
  while (c.hooks.length === before) {
    if (Date.now() > deadline) throw new Error(`no testHookResult for ${op}: is COLONY_TEST_HOOKS=1 set?`);
    await sleep(5);
  }
  return c.hooks[c.hooks.length - 1];
};
const restart = async () => {
  const w = c.welcomes;
  send({ type: "restart", difficulty: "normal" });
  while (c.welcomes === w) await sleep(10);
  await snaps(2);
};

await new Promise((r) => c.ws.on("open", r));
while (!c.snap) await sleep(10);

async function trial(label, { night, walls }) {
  c.warnings = [];
  await restart();
  await hook("forceDeserterRoll", { value: false });
  let st = await hook("raidState");
  const { dayTicks: DAY, worldTiles: W } = st;
  const tcx = Math.floor(W / 2), tcy = Math.floor(W / 2);
  if (walls) {
    // A stone ring 7 tiles out with a gate on each side.
    const R = 7;
    for (let d = -R; d <= R; d++)
      for (const [x, y] of [[tcx + d, tcy - R], [tcx + d, tcy + R], [tcx - R, tcy + d], [tcx + R, tcy + d]])
        await hook("setTileRaw", { tx: x, ty: y, tile: d === 0 ? 70 : 11 });
  }
  // Outlying buildings outside the ring (diversion / siege targets).
  await hook("setTileRaw", { tx: tcx + 13, ty: tcy + 2, tile: 28 });
  await hook("setTileRaw", { tx: tcx - 13, ty: tcy - 2, tile: 26 });
  await hook("setTileRaw", { tx: tcx + 2, ty: tcy + 13, tile: 16 });
  const start = night ? DAY + 20 : Math.floor(DAY / 2) - 3;
  await hook("setCycleTick", { tick: start });
  await snaps(4);
  st = await hook("raidState");
  if (st.groups.length < 2) {
    await hook("spawnRaidNow", { dayIndex: 12 });
    st = await hook("raidState");
  }
  console.log(`  groups: ${st.groups.map((g) => `${g.id} n=${g.memberIds.length} horde=${g.isHorde} obj=${JSON.stringify(g.objective)} planned=${g.assaultPlanned}`).join(" | ")}`);
  await hook("raidDepartNow");
  const ids = new Set(st.groups.flatMap((g) => g.memberIds));
  result(ids.size > 0, `${label}: raid of ${ids.size} in ${st.groups.length} groups`);
  // Run until the group makes contact; then it must actually fight (members leave their group, get targets).
  const limit = (night ? 0 : DAY - start) + 3000;
  let contactTick = null;
  let stillSince = null;
  let last = null;
  let maxStill = 0;
  for (let t = 0; t < limit; t += 20) {
    await hook("fastForward", { ticks: 20 });
    st = await hook("raidState");
    const live = st.mobs.filter((m) => ids.has(m.id));
    if (live.length === 0) break;
    const grouped = st.groups.filter((g) => g.memberIds.some((id) => ids.has(id)));
    if (contactTick === null && grouped.every((g) => g.engagedTick !== null)) contactTick = st.cycleTick;
    const isNight = st.cycleTick % (DAY + st.nightTicks) >= DAY;
    // Stillness while it is night and nobody is fighting.
    const key = live.map((m) => `${Math.round(m.x)},${Math.round(m.y)}`).join(";");
    const fighting = live.some((m) => m.targetType);
    if (isNight && key === last && !fighting) {
      stillSince ??= st.cycleTick;
      maxStill = Math.max(maxStill, st.cycleTick - stillSince);
    } else stillSince = null;
    last = key;
    if (t % 400 === 0) console.log(`    t${st.cycleTick} ${isNight ? "night" : "day"} groups ${grouped.map((g) => `${g.id}:${g.state}/${g.engagedTick}`).join(",")} pos ${live.slice(0, 3).map((m) => `${(m.x / TILE - tcx).toFixed(0)},${(m.y / TILE - tcy).toFixed(0)}${m.passive ? "p" : ""}${m.targetType ? "T" : ""}`).join(" ")}`);
    if (contactTick !== null && st.cycleTick - contactTick > 600) break;
  }
  const live = st.mobs.filter((m) => ids.has(m.id));
  const near = live.map((m) => Math.hypot(m.x / TILE - tcx, m.y / TILE - tcy)).sort((a, b) => a - b)[0];
  console.log(`  ${label}: tick ${st.cycleTick}, contact ${contactTick}, alive ${live.length}, nearest ${near?.toFixed(1)} tiles, targets ${live.filter((m) => m.targetType).length}, grouped ${live.filter((m) => m.groupId).length}, maxStill ${maxStill}`);
  result(contactTick !== null, `${label}: the raid made contact`);
  if (!night && !walls) result(c.warnings.some((w) => w.waiting), `${label}: the banner says the raid is waiting for nightfall`);
  if (night) result(!c.warnings.some((w) => w.waiting), `${label}: no waiting banner at night`);
  result(maxStill < 400, `${label}: never stood still at night without fighting for 400+ ticks (max ${maxStill})`);
}

for (let i = 0; i < Number(process.env.ROUNDS ?? 1); i++) {
await trial("day, open town", { night: false, walls: false });
await trial("night, open town", { night: true, walls: false });
await trial("day, walls", { night: false, walls: true });
await trial("night, walls", { night: true, walls: true });
}

c.ws.close();
console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
