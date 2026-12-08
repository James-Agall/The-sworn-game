// Everyday chores: sharing a meal and lending a hand, once a day each. Needs a private server with test hooks: `npm test -- village-chores`.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

const ws = new WebSocket(`ws://localhost:${PORT}`);
const messages = [], hooks = new Map();
let ready = false;
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  messages.push(m);
  if (m.type === "snapshot") ready = true;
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
const lastDialogue = () => messages.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
const choose = async (re) => {
  const i = lastDialogue()?.choices.findIndex((x) => re.test(x.label)) ?? -1;
  if (i < 0) return undefined;
  const n = messages.length;
  ws.send(JSON.stringify({ type: "dialogueChoice", choice: i }));
  for (let k = 0; k < 300 && !messages.slice(n).some((m) => m.type === "dialogue" && m.dialogue); k++) await sleep(10);
  return lastDialogue();
};

await call("setRaids", { enabled: false });
await call("homestead", { clearThreats: true });
await call("setStock", { stock: { grain: 20, fruit: 20, meat: 20 } });
const v = await call("village", { name: true });
const c = v.named.find((n) => !n.child) ?? v.named[0];
const tc = (await call("constructionState")).townCenters[0];
const hx = (tc.x + 4.5) * 32, hy = (tc.y + 0.5) * 32;
// Stand everyone else well away, so the interaction opens this one villager.
for (const [i, n] of v.named.entries()) await call("village", { place: { id: n.id, x: n.id === c.id ? hx : hx + (12 + i * 3) * 32, y: n.id === c.id ? hy : hy + (10 + i * 2) * 32 } });
await call("teleportPlayer", { x: hx, y: hy + 32 });
await call("heroLife", { interact: true });
await sleep(500);
const labels = () => (lastDialogue()?.choices ?? []).map((x) => x.label);
if (labels().some((l) => l === `Speak to ${c.name}.`)) { await choose(new RegExp(`^Speak to ${c.name}`)); await sleep(300); }
result(labels().includes("Share a meal.") && labels().includes("Lend a hand with their work."), `the choices are offered: ${labels().join(" | ")}`);
const before = (await call("village")).named.find((n) => n.id === c.id).opinion;
let d = await choose(/^Share a meal/);
result(/sit down together/.test(d?.text ?? ""), `meal: ${d?.text}`);
const after = (await call("village")).named.find((n) => n.id === c.id);
result(after.opinion > before && typeof after.mealDay === "number", `opinion ${before} -> ${after.opinion}, meal day stored`);
// The choices stay open after a reply; if not, speak to them again.
if (!labels().includes("Lend a hand with their work.")) { await call("heroLife", { interact: true }); await sleep(500); }
const o1 = (await call("village")).named.find((n) => n.id === c.id).opinion;
d = await choose(/^Lend a hand/);
result(/work beside them/.test(d?.text ?? ""), `help: ${d?.text}`);
const helped = (await call("village")).named.find((n) => n.id === c.id);
result(helped.opinion > o1 && typeof helped.helpDay === "number", `opinion ${o1} -> ${helped.opinion}, help day stored`);
ws.close();
process.exit(fails ? 1 : 0);
