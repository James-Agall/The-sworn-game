// Scripted test: village loose ends (LOOSE-ENDS-2026-11-30.md). The testHook "village" ops `join` and `leave` run the
// existing join-a-fight (village.ts joinHeroFight) and leave-the-colony (village.ts leaveColony) behaviour on demand,
// so they can be triggered by hand (server/village-hook.mjs) and in tests:
//   J  `join`: the named villager nearest the hero becomes militia with a callUp (its old job kept), rallied on the
//      hero, for VILLAGE.JOIN_SECONDS; the chronicle says it took up a spear; a helper socket's `hero: "other"` rallies
//      a villager on the first socket's hero; bad ids answer an error
//   L  `leave`: the villager is gone, the broadcast toast and the chronicle say so, the crier holds it as today's
//      "leaving" news and calls it at dusk (alone: "<name> has left the colony"; with other news: "... left us <name>");
//      a bad id answers an error
// Needs a fresh private server with test hooks (the runner gives one): `npm test -- village-hooks`.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
const TICK_RATE = 20;
const JOIN_SECONDS = 45;
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, events: [], hook: new Map() };
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") c.welcome = m;
    else if (m.type === "snapshot") c.snap = m;
    else if (m.type === "event") c.events.push(m);
    else if (m.type === "testHookResult") c.hook.set(m.op, m);
  });
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.call = async (op, args = {}) => {
    c.hook.delete(op);
    c.send({ type: "testHook", op, ...args });
    for (let i = 0; i < 3000 && !c.hook.has(op); i++) await sleep(10);
    return c.hook.get(op);
  };
  c.ready = async () => {
    await new Promise((r) => c.ws.on("open", r));
    while (!c.welcome || !c.snap) await sleep(20);
  };
  return c;
}

const a = client();
await a.ready();
a.send({ type: "pause" });
await a.call("setRaids", { enabled: false });
const heroId = a.welcome.id;
let v = await a.call("village", { name: true });
result(v.named.length >= 3, `setup: ${v.named.length} named villagers at the start`);
const ids0 = new Set(v.named.map((n) => n.id));

// ---- J: join ----
v = await a.call("village", { join: {} });
const j = v.joined;
result(!!j && !j.error && j.kind === "militia" && !!j.callUp && j.callUp.kind !== "militia", `J: a villager takes up a spear (${j?.name}: militia, back to ${j?.callUp?.kind} later)`);
const joinedRow = v.named.find((n) => n.id === j?.id);
result(!!joinedRow && joinedRow.kind === "militia" && typeof joinedRow.joinDay === "number", "J: the named list shows it as militia with today's joinDay");
const tick = (await a.call("setCycleTick", { tick: (await a.call("raidState")).cycleTick })).cycleTick;
result(j && j.callUp.untilTick - tick === JOIN_SECONDS * TICK_RATE, `J: called up for ${JOIN_SECONDS} s`);
result(j && j.hero === heroId, "J: rallied on the sender's hero by default");
let chron = (await a.call("chronicle")).entries;
result(chron.some((e) => e.kind === "village" && e.text.includes(j?.name) && e.text.includes("took up a spear")), "J: the chronicle says they took up a spear beside the hero");
v = await a.call("village", { join: { id: "nobody" } });
result(!!v.joined?.error, `J: an unknown id answers an error ("${v.joined?.error}")`);
v = await a.call("village", { join: { hero: "other" } });
result(v.joined?.error === "No such hero", "J: hero \"other\" with nobody else on the server answers an error");
// A helper socket (as server/village-hook.mjs is) aims at the first socket's hero.
const b = client();
await b.ready();
v = await b.call("village", { join: { hero: "other" } });
result(!!v.joined && !v.joined.error && v.joined.hero === heroId && v.joined.id !== j?.id && v.joined.kind === "militia", `J: from a helper socket, hero "other" rallies ${v.joined?.name} on the first socket's hero`);
b.ws.close();

// ---- L: leave ----
v = await a.call("village", {});
const leaver = v.named.find((n) => n.kind !== "militia");
const ev0 = a.events.length;
v = await a.call("village", { leave: { id: leaver?.id } });
result(v.left?.id === leaver?.id && !v.named.some((n) => n.id === leaver?.id), `L: ${leaver?.name} leaves the colony`);
await sleep(200);
result(a.events.slice(ev0).some((e) => e.text === `${leaver?.name} has left the colony`), "L: the toast says so");
chron = (await a.call("chronicle")).entries;
result(chron.some((e) => e.kind === "village" && e.text.includes(leaver?.name) && e.text.includes("has left the colony")), "L: the chronicle says so");
result(v.crier?.news?.some((n) => n.kind === "leaving" && n.subject === leaver?.name), "L: the crier holds it as today's leaving news");
v = await a.call("village", { leave: { id: "nobody" } });
result(!!v.left?.error, `L: an unknown id answers an error ("${v.left?.error}")`);
result(v.named.length === ids0.size - 1, `L: one fewer named villager (${v.named.length} of ${ids0.size})`);
// Dusk: the crier calls the day's news.
const rs = await a.call("raidState");
const day = rs.dayTicks + rs.nightTicks;
await a.call("setCycleTick", { tick: Math.floor(rs.cycleTick / day) * day + rs.dayTicks - 2 * TICK_RATE });
const ev1 = a.events.length;
const calledOut = (t) => t.includes(`left us ${leaver?.name}`) || t.includes(`${leaver?.name} has left the colony`);
let digest;
for (let i = 0; i < 20 && !digest; i++) {
  await a.call("fastForward", { ticks: 10 * TICK_RATE });
  await sleep(50);
  digest = a.events.slice(ev1).find((e) => e.category === "crier" && calledOut(e.text));
}
result(!!digest, `L: at dusk the crier calls "${digest?.text}"${digest ? "" : ` (crier heard: ${a.events.slice(ev1).filter((e) => e.category === "crier").map((e) => e.text).join(" / ") || "nothing"})`}`);
chron = (await a.call("chronicle")).entries;
result(chron.some((e) => e.kind === "crier" && calledOut(e.text)), "L: and the crier's call is in the chronicle");

a.ws.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
