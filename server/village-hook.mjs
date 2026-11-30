// Village loose ends (LOOSE-ENDS-2026-11-30.md): trigger the villagers' join-a-fight and leave-the-colony behaviour by
// hand on a dev server (testHook "village" `join` / `leave`). The server must run with COLONY_TEST_HOOKS=1 and a
// scratch COLONY_SAVE_DIR; open the game in the browser first: the helper aims at that hero (`hero: "other"`).
//   PORT=<server port> node village-hook.mjs list            named villagers: name, kind, trait, opinion
//   PORT=<server port> node village-hook.mjs join [name]     [name] or the villager nearest your hero takes up a spear
//                                                            beside you (militia for 45 s, then back to its job)
//   PORT=<server port> node village-hook.mjs leave [name]    [name] or the villager nearest your hero leaves the colony
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
const cmd = process.argv[2] ?? "list";
const name = process.argv.slice(3).join(" ") || undefined;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket(`ws://localhost:${PORT}`);
let welcome = null;
let reply = null;
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") welcome = m;
  else if (m.type === "testHookResult" && m.op === "village") reply = m;
});
await new Promise((r) => ws.on("open", r));
while (!welcome) await sleep(20);
const args = cmd === "join" ? { join: { name, hero: "other" } } : cmd === "leave" ? { leave: { name, hero: "other" } } : {};
ws.send(JSON.stringify({ type: "testHook", op: "village", name: true, ...args }));
for (let i = 0; i < 500 && !reply; i++) await sleep(10);
if (!reply) console.log("No answer: is the server running with COLONY_TEST_HOOKS=1 on this PORT?");
else if (cmd === "join") console.log(reply.joined?.error ?? `${reply.joined.name} takes up a spear beside your hero (militia until it goes back to ${reply.joined.callUp.kind})`);
else if (cmd === "leave") console.log(reply.left?.error ?? `${reply.left.name} (${reply.left.kind}) has left the colony; the crier calls it at dusk`);
else for (const n of reply.named) console.log(`${n.name.padEnd(16)} ${n.kind.padEnd(12)} ${n.trait.padEnd(7)} opinion ${n.opinion}`);
ws.close();
