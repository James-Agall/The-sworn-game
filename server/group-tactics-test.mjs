// Scripted test: battle tactics step 1 (PLAN-local-llm-npcs.md Phase 4b): group model + code utility picker +
// pitched / rally / withdraw. Needs a private server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch
// dir>, default world size. Pauses the world and works in two cleared arenas well west of the Town Center, 40 tiles
// apart (two separate fights: no army clustering). Morale frozen, so no morale rout gets in the way; no language
// model anywhere (the picker is code).
//
//   Two AI groups fight at the same time: A, a band of 8 orcs (a regiment of free mobs), and B, a raid group of 8 orcs.
//   A vs 3 knights (winning): picks "pitched" (or, since step 2, "flank") at contact. Then 4 of its orcs are killed (50%, still not losing
//     badly): it re-plans to "rally" - its members break off to a rally point behind them (further from the
//     knights), gather ("tacticDone rally") and pick again (not rally: once only).
//   B vs 8 knights (a fight it loses): "pitched" / "flank" at contact. Then 4 are killed (50%, ratio far under 0.5):
//     "withdraw" - a rear guard (1 orc) keeps fighting while the other 3 walk away; no rout event, no toast; the
//     withdrawing raiders leave by the map edge (despawn).
import WebSocket from "ws";

// This test clears tiles and kills units: never against a live game. Default: a private port; 8080 / 5173 / 5175
// (the live game and its clients) are refused.
const PORT = Number(process.env.PORT ?? 31900);
if ([8080, 5173, 5175].includes(PORT)) {
  console.error(`Refusing PORT ${PORT}: this test wipes ground and kills units; run it from the repo root with 'npm test -- group-tactics' (a private server).`);
  process.exit(2);
}
const t0 = Date.now();
const el = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} [${el()}] ${msg}`);
};
const info = (msg) => console.log(`INFO [${el()}] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32;

const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, hook: new Map(), events: [] };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") c.welcome = m;
  else if (m.type === "snapshot") c.snap = m;
  else if (m.type === "event") c.events.push(m);
  else if (m.type === "testHookResult") c.hook.set(m.op, m);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => {
  c.hook.delete(op);
  send({ type: "testHook", op, ...args });
  for (let i = 0; i < 3000 && !c.hook.has(op); i++) await sleep(10);
  return c.hook.get(op);
};
const ff = (ticks) => hook("fastForward", { ticks });
const tactics = () => hook("tacticsState");

await new Promise((r) => c.ws.on("open", r));
while (!c.welcome || !c.snap) await sleep(20);
const W = c.welcome.worldTilesX;
const TCT = { x: Math.floor(W / 2), y: Math.floor(W / 2) };
send({ type: "pause" });
await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
await hook("setCycleTick", { tick: 0 });
await hook("tacticsConfig", { freezeMorale: true });
const px = (tx) => tx * TILE + TILE / 2;

const A = { x: TCT.x - 34, y: TCT.y + 20 };
const B = { x: TCT.x - 34, y: TCT.y - 20 };
for (const P of [A, B]) {
  for (let dy = -12; dy <= 12; dy++) for (let dx = -20; dx <= 20; dx++) send({ type: "testHook", op: "setTileRaw", tx: P.x + dx, ty: P.y + dy, tile: 0 });
}
await hook("setTileRaw", { tx: A.x, ty: A.y, tile: 0 });
const bs = await hook("bodyState");
for (const m of bs.mobs) {
  for (const P of [A, B]) if (Math.abs(m.x - px(P.x)) <= 30 * TILE && Math.abs(m.y - px(P.y)) <= 24 * TILE) await hook("damageMob", { mobId: m.id, amount: 99999 });
}
for (const k of ["knight", "archer"]) await hook("killColonists", { kind: k });
await ff(2);

for (let i = 0; i < 3; i++) await hook("spawnSoldier", { kind: "knight", x: px(A.x - 2), y: px(A.y - 1 + i), stance: "defensive" });
for (let i = 0; i < 8; i++) await hook("spawnSoldier", { kind: "knight", x: px(B.x - 2), y: px(B.y - 4 + i), stance: "defensive" });
await ff(2);
const gA = { id: "bandA" };
for (let i = 0; i < 8; i++) await hook("spawnMob", { kind: "orc", tx: A.x + 4 + (i % 2), ty: A.y - 3 + Math.floor(i / 2) * 2, regimentId: gA.id });
const gB = await hook("spawnRaidGroup", { kinds: Array(8).fill("orc"), tx: B.x + 4, ty: B.y - 2 });
const reg = (ts, g) => ts.regiments.find((r) => r.id === g.id);
const alive = (ts, g) => ts.mobs.filter((m) => m.regiment === g.id);
const evs = (ts, g, type) => ts.events.filter((e) => e.regiment === g.id && e.type === type);
const meanDist = (ms, P) => (ms.length ? ms.reduce((s, m) => s + Math.hypot(m.x - px(P.x - 2), m.y - px(P.y)), 0) / ms.length / TILE : NaN);

// Contact: both regiments see their knights (a finite ratio).
let ts = await tactics();
for (let i = 0; i < 40 && (reg(ts, gA)?.ratio == null || reg(ts, gB)?.ratio == null); i++) {
  await ff(5);
  ts = await tactics();
}
ts = await tactics();
info(`contact: A ${JSON.stringify(reg(ts, gA))}; B ${JSON.stringify(reg(ts, gB))}`);
// Step 2: a band of 6+ against a line may pick "flank" (a pitched fight with a flank group) instead.
result(["pitched", "flank"].includes(reg(ts, gA)?.tactic) && evs(ts, gA, "tactic").some((e) => /^(pitched|flank)/.test(e.detail)), `A (8 orcs vs 3 knights): a straight fight (pitched / flank) at contact (${evs(ts, gA, "tactic").map((e) => e.detail).join(" | ")})`);
result(["pitched", "flank"].includes(reg(ts, gB)?.tactic), `B (8 orcs vs 8 knights): a straight fight (pitched / flank) at contact (${reg(ts, gB)?.tactic})`);

// ---- A: kill 4 now (its rally is checked below), B: withdraw, cut down to 4 of 8 at once (some may still be in formation: the withdrawal takes them too).
const startD = meanDist(alive(ts, gA).slice(-4), A);
for (const g of [gA, gB]) for (const m of alive(ts, g).slice(0, alive(ts, g).length - 4)) await hook("damageMob", { mobId: m.id, amount: 99999 });
await ff(22);
ts = await tactics();
const rA = reg(ts, gA);
const rB = reg(ts, gB);
info(`B after losses: ${JSON.stringify(rB)}; events ${JSON.stringify(ts.events.filter((e) => e.regiment === gB.id))}`);
result(rB?.tactic === "withdraw", `B: 4 of 8 lost, ratio ${rB?.ratio?.toFixed(2)}: withdraw (${rB?.tactic})`);
result(rB?.rearGuard?.length === 1 && rB?.planIds?.length === 4, `B: a rear guard of 1 covers the other 3 (rear ${rB?.rearGuard?.length}, plan ${rB?.planIds?.length})`);
const rear = rB?.rearGuard?.[0];
const bodyIds = (rB?.planIds ?? []).filter((id) => id !== rear);
const mainB = (t) => alive(t, gB).filter((m) => bodyIds.includes(m.id));
const mainD0 = meanDist(mainB(ts), B);
await ff(40);
ts = await tactics();
const rearMob = alive(ts, gB).find((m) => m.id === rear);
const mainD = meanDist(mainB(ts), B);
info(`B: rear ${rearMob ? `${meanDist([rearMob], B).toFixed(1)} tiles, target ${rearMob.targetType}` : "dead"}; main ${mainD0.toFixed(1)} -> ${mainD.toFixed(1)} tiles; ${ts.mobs.filter((m) => m.regiment === gB.id).map((m) => m.groupId ? "G" : "-").join("")}`);
result(mainD > mainD0 + 2, `B: the main body walks away from the knights (${mainD0.toFixed(1)} -> ${mainD.toFixed(1)} tiles)`);
result(!rearMob || meanDist([rearMob], B) < mainD, `B: the rear guard stays nearer the knights (${rearMob ? meanDist([rearMob], B).toFixed(1) : "fell"}) than the main body (${mainD.toFixed(1)})`);
result(evs(ts, gB, "rout").length === 0 && !c.events.some((e) => e.text === "The raiders break and flee!"), "B: a withdrawal, not a rout (no rout event, no flee toast)");

// ---- A: rally (as picked 1 s after its losses).
info(`A after losses: ${JSON.stringify(rA)}; events ${JSON.stringify(ts.events.filter((e) => e.regiment === gA.id))}`);
result(rA?.tactic === "rally" && rA.rallied && !!rA.point, `A: 4 of 8 lost, ratio ${rA?.ratio?.toFixed(2)}: rally (${rA?.tactic})`);
const pointD = rA?.point ? Math.hypot(rA.point.x - px(A.x - 2), rA.point.y - px(A.y)) / TILE : 0;
result(pointD > startD + 3, `A: the rally point lies behind the group (${pointD.toFixed(1)} tiles from the knights; the orcs ${startD.toFixed(1)})`);
let doneAt = null;
let gatheredD = meanDist(alive(ts, gA), A);
for (let i = 0; i < 80 && doneAt === null; i++) {
  if (evs(ts, gA, "tacticDone").some((e) => e.detail === "rally")) doneAt = evs(ts, gA, "tacticDone").find((e) => e.detail === "rally").tick;
  else {
    await ff(5);
    ts = await tactics();
    gatheredD = Math.max(gatheredD, meanDist(alive(ts, gA), A));
  }
}
info(`A after rally: ${JSON.stringify(reg(ts, gA))}, orcs ${alive(ts, gA).map((m) => `${(m.x / TILE - A.x).toFixed(1)},${(m.y / TILE - A.y).toFixed(1)} ${m.targetType}`).join(" ")}`);
// Gathered = most of them within 2.5 tiles of the point (rally.ts), so their mean distance from the knights reaches
// the point's less that tolerance: the old fixed "+2 tiles" sat ~0.1 tile from what the rally guarantees (flaky).
result(doneAt !== null && gatheredD > startD + 1 && gatheredD >= pointD - 2.5 - 1, `A: the orcs pulled back to the rally point and gathered (point ${pointD.toFixed(1)}; ${startD.toFixed(1)} -> up to ${gatheredD?.toFixed(1)} tiles from the knights; done at tick ${doneAt})`);
await ff(25);
ts = await tactics();
result(reg(ts, gA)?.rallied === true && reg(ts, gA)?.tactic !== "rally", `A: after regrouping it picks again, not rally (${reg(ts, gA)?.tactic ?? "none: out of contact"})`);

// ---- B: the withdrawing raiders leave the map.
let gone = false;
for (let i = 0; i < 70 && !gone; i++) {
  await ff(40);
  ts = await tactics();
  gone = bodyIds.length > 0 && bodyIds.every((id) => !ts.mobs.some((m) => m.id === id));
}
const desp = evs(ts, gB, "despawn").length;
result(gone && desp >= 3, `B: the withdrawing raiders left by the map edge (${desp} despawned, main body ${gone ? "gone" : "still here"})`);
result(evs(ts, gB, "rout").length === 0, "B: still no rout event");

console.log(fails === 0 ? `\nALL PASS [${el()}]` : `\n${fails} FAIL(S) [${el()}]`);
c.ws.close();
process.exit(fails === 0 ? 0 : 1);
