// Scripted test: combat bodies and lines - separation, melee engagement slots, line leash + return to
// slot, a mob passing a house attacks it, heading-relative raid formations, and tick time with ~150 mobs.
// Needs a private server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir>
// (any world size; the tick measurement is meant for the default 160x160).
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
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
const T = { Empty: 0, House: 13 };

const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, hook: new Map() };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") c.welcome = m;
  else if (m.type === "snapshot") c.snap = m;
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
const body = () => hook("bodyState");

await new Promise((r) => c.ws.on("open", r));
while (!c.welcome || !c.snap) await sleep(20);
const W = c.welcome.worldTilesX;
const myId = c.welcome.id;
const TCT = { x: Math.floor(W / 2), y: Math.floor(W / 2) };
send({ type: "pause" });
await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
await hook("setCycleTick", { tick: 0 });

// A cleared 21x21 arena well west of the Town Center.
const A = { x: TCT.x - 26, y: TCT.y };
for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: T.Empty });
await hook("setTileRaw", { tx: A.x, ty: A.y, tile: T.Empty });
const px = (tx) => tx * TILE + TILE / 2;
// World-gen guardians (a ruin's skeletons, a camp's bandits) can stand in or near the arena: a dormant one
// woke on the leash knight and killed it. Clear every mob within 16 tiles first.
for (const m of (await hook("raidState")).mobs) {
  if (Math.hypot(m.x - px(A.x), m.y - px(A.y)) <= 16 * TILE) await hook("damageMob", { mobId: m.id, amount: 1e6 });
}

// 1. Separation: two knights spawned on one point end at least a body apart.
const k1 = (await hook("spawnSoldier", { kind: "knight", x: px(A.x - 6), y: px(A.y - 6) })).id;
const k2 = (await hook("spawnSoldier", { kind: "knight", x: px(A.x - 6), y: px(A.y - 6) })).id;
await ff(5);
let bs = await body();
const [b1, b2] = [k1, k2].map((id) => bs.colonists.find((u) => u.id === id));
const sep = Math.hypot(b1.x - b2.x, b1.y - b2.y);
result(sep >= 13, `two knights spawned on one point separate (${sep.toFixed(1)} px apart, bodies 2 x 7)`);
await hook("killColonists", { kind: "knight" });

// 2. Engagement slots: five goblins on one player take distinct ring slots around it.
await hook("ignorePlayers", { value: false });
await hook("teleportPlayer", { x: px(A.x + 4), y: px(A.y + 4) });
const gob = [];
const gobRange = new Map(); // scale pass: a goblin's melee reach grows with its rolled size (tiles)
for (let i = 0; i < 5; i++) {
  const g = await hook("spawnMob", { kind: "goblin", tx: A.x + 7, ty: A.y + 4 });
  gob.push(g.id);
  gobRange.set(g.id, g.range);
}
await ff(80);
bs = await body();
const P = { x: px(A.x + 4), y: px(A.y + 4) };
const onMe = bs.slots.filter(([, s]) => s.key === `p:${myId}`);
const slotIdx = new Set(onMe.map(([, s]) => s.slot));
const gm = bs.mobs.filter((m) => gob.includes(m.id));
let minPair = Infinity;
for (let i = 0; i < gm.length; i++) for (let j = i + 1; j < gm.length; j++) minPair = Math.min(minPair, Math.hypot(gm[i].x - gm[j].x, gm[i].y - gm[j].y));
const angles = gm.map((m) => Math.atan2(m.y - P.y, m.x - P.x)).sort((a, b) => a - b);
let maxGap = 0;
for (let i = 0; i < angles.length; i++) maxGap = Math.max(maxGap, ((angles[(i + 1) % angles.length] - angles[i]) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI);
const spread = 360 - (maxGap * 180) / Math.PI;
const inRange = gm.filter((m) => Math.hypot(m.x - P.x, m.y - P.y) <= TILE * (gobRange.get(m.id) ?? 0.8) + 0.5).length;
if (process.env.DEBUG) for (const m of gm) info(`slot-goblin ${m.id.slice(0, 6)} at ${(m.x - P.x).toFixed(1)},${(m.y - P.y).toFixed(1)} from me (d ${Math.hypot(m.x - P.x, m.y - P.y).toFixed(1)}), target ${m.targetType} ${m.targetId?.slice(0, 6)}, slot ${JSON.stringify(bs.slots.find(([id]) => id === m.id)?.[1])}`);
result(onMe.length === 5 && slotIdx.size === 5 && minPair >= 13 && spread >= 120 && inRange === 5,
  `5 goblins on one player: ${slotIdx.size} distinct slots, ${inRange} in strike range, closest pair ${minPair.toFixed(1)} px, angular spread ${spread.toFixed(0)} deg`);
for (const id of gob) await hook("damageMob", { mobId: id, amount: 999 });
await hook("ignorePlayers", { value: true });
await hook("teleportPlayer", { x: px(TCT.x), y: px(TCT.y + 2) });

// 3. Line leash: a knight (normal stance, leash 4 tiles) fights a goblin near its slot, never strays
// past the leash, and walks back onto its slot afterwards.
const R = { x: px(A.x - 4), y: px(A.y + 6) };
const kn = (await hook("spawnSoldier", { kind: "knight", x: R.x, y: R.y, stance: "normal" })).id;
const g1 = (await hook("spawnMob", { kind: "goblin", tx: A.x - 1, ty: A.y + 6 })).id;
let maxOut = 0;
let fought = false;
for (let i = 0; i < 30; i++) {
  await ff(10);
  bs = await body();
  const k = bs.colonists.find((u) => u.id === kn);
  const g = bs.mobs.find((m) => m.id === g1);
  if (process.env.DEBUG) info(`leash ${i}: knight ${k ? `${k.x.toFixed(0)},${k.y.toFixed(0)} ${k.state} hp ${k.hp} -> ${k.targetMobId?.slice(0, 6)}` : "gone"}; goblin ${g ? `${g.x.toFixed(0)},${g.y.toFixed(0)} hp ${g.hp} ${g.id.slice(0, 6)}` : "dead"}; near: ${bs.mobs.filter((m) => Math.hypot(m.x - R.x, m.y - R.y) < 200).map((m) => `${m.kind}:${m.id.slice(0, 6)}`).join(" ")}`);
  if (!k) {
    if (process.env.DEBUG) info(`leash ${i}: knight gone; mobs within 8 tiles of the slot: ${bs.mobs.filter((m) => Math.hypot(m.x - R.x, m.y - R.y) < 8 * TILE).map((m) => `${m.kind}:${m.id.slice(0, 6)}@${m.x.toFixed(0)},${m.y.toFixed(0)} ${m.targetType}`).join(" ")}`);
    break;
  }
  if (k.state === "attacking") fought = true;
  maxOut = Math.max(maxOut, Math.hypot(k.x - R.x, k.y - R.y) / TILE);
}
const kEnd = bs.colonists.find((u) => u.id === kn);
const gAlive = bs.mobs.some((m) => m.id === g1);
result(fought && !gAlive && maxOut <= 4.5 && kEnd && Math.hypot(kEnd.x - R.x, kEnd.y - R.y) <= 3,
  `knight fought (${fought}), goblin dead (${!gAlive}), furthest ${maxOut.toFixed(2)} tiles from slot (leash 4), back on slot: ${kEnd ? Math.hypot(kEnd.x - R.x, kEnd.y - R.y).toFixed(1) : "dead"} px (${kEnd?.state})`);
await hook("killColonists", { kind: "knight" });

// 4. A mob heading for the Town Center attacks a house it passes (no guard / player near).
// The rule is for a mob heading for a Town Center. A random world can put unowned world-gen buildings nearer the
// spawn point than the Town Center (a goblin then walks to those instead, away from the house): a probe goblin finds
// them and they are cleared until a goblin spawned there heads for the Town Center; then the real one is spawned.
for (let i = 0; i < 40; i++) {
  const probe = (await hook("spawnMob", { kind: "goblin", tx: A.x - 8, ty: A.y - 8 })).id;
  await ff(5);
  const pm = (await body()).mobs.find((m) => m.id === probe);
  await hook("damageMob", { mobId: probe, amount: 999 });
  if (pm?.targetType !== "building") break;
  const [bx, by] = pm.targetId.split(",").map(Number);
  info(`a goblin from the spawn point targets world building ${pm.targetId}: clearing it`);
  await hook("setTileRaw", { tx: bx, ty: by, tile: T.Empty });
  await ff(25);
}
// A random world can still put a building nearer the route than the house, or a world-gen guardian near
// the goblin (it dies or turns on a colonist): clear what diverted it and run the pass again.
const house = { x: A.x - 2, y: A.y - 6 };
const houseKey = `${house.x},${house.y}`;
let g2a, g2b, hp;
for (let attempt = 0; attempt < 40; attempt++) {
  const g2 = (await hook("spawnMob", { kind: "goblin", tx: A.x - 8, ty: A.y - 8 })).id;
  await ff(5);
  bs = await body();
  g2a = bs.mobs.find((m) => m.id === g2);
  info(`goblin's first target: ${g2a?.targetType} ${g2a?.targetId}`);
  await hook("setTileRaw", { tx: house.x, ty: house.y, tile: T.House });
  await ff(200);
  bs = await body();
  g2b = bs.mobs.find((m) => m.id === g2);
  const hs = await hook("buildingState");
  hp = new Map(hs.buildingHp).get(houseKey); // present only once damaged
  await hook("damageMob", { mobId: g2, amount: 999 });
  if (g2a?.targetType === "townCenter" && g2b?.targetType === "building" && g2b?.targetId === houseKey && typeof hp === "number") break;
  if (g2b?.targetType === "building" && g2b.targetId !== houseKey) {
    const [bx, by] = g2b.targetId.split(",").map(Number);
    info(`the goblin turned on world building ${g2b.targetId} instead: clearing it`);
    await hook("setTileRaw", { tx: bx, ty: by, tile: T.Empty });
  }
  await hook("setTileRaw", { tx: house.x, ty: house.y, tile: T.Empty });
  await ff(25);
}
result(g2a?.targetType === "townCenter" && g2b?.targetType === "building" && g2b?.targetId === houseKey && typeof hp === "number",
  `goblin passing a house turns on it: target ${g2b?.targetType} ${g2b?.targetId}, house hp ${hp ?? "undamaged"}`);

// 5. Raid formations: followers hold heading-relative slots; ranged in rows behind the melee.
await hook("setRaids", { enabled: true });
await hook("holdRaidAggro", { value: true });
let st = await hook("raidState");
const DAY = st.dayTicks;
const CYCLE = st.dayTicks + st.nightTicks;
const MID = Math.floor(DAY / 2);
await hook("setCycleTick", { tick: 20 * CYCLE + MID - 2 });
await ff(5);
// Village life phase 4: a raid's size scales with the colony's population and tier, so this near-empty test colony
// draws only one to three small groups; top tonight's raid up (spawnRaidNow) until five groups are waiting.
for (let i = 0; i < 6 && (await hook("raidState")).groups.length < 5; i++) await hook("spawnRaidNow", { dayIndex: 20 });
await hook("setCycleTick", { tick: 20 * CYCLE + DAY - 1 });
await ff(240);
let ok = 0;
let total = 0;
let rankBad = 0;
let rotated = 0;
// Sampled every 30 ticks until at least 30 follower slots have been judged (3 samples minimum, 30 at most): a random
// world leaves a sample with only a few free slots to judge, so a fixed small sample is not a stable verdict. 10 at
// most still left a raid marching through forest with 2 slots judged in 10 samples, about 1 run in 15 (Q1.9).
for (let sample = 0; sample < 30 && (sample < 3 || total < 30); sample++) {
if (sample) await ff(30);
st = await hook("raidState");
for (const g of st.groups) {
  if (g.state !== "marching" || g.engagedTick !== null || g.headingX === null) continue;
  const leader = st.mobs.find((m) => m.id === g.leaderId);
  if (!leader) continue;
  if (Math.abs(g.headingX) < 0.9) rotated++;
  const fx = g.headingX;
  const fy = g.headingY;
  for (const [id, off] of g.offsets) {
    const m = st.mobs.find((x) => x.id === id && x.groupId === g.id);
    if (!m) continue;
    const ex = leader.x - fy * off.x - fx * off.y;
    const ey = leader.y + fx * off.x - fy * off.y;
    // A slot on a blocked tile (tree, rock, water) or off the map cannot be held: the follower stands as
    // near as it can, so it says nothing about the formation code.
    const stx = Math.floor(ex / 32);
    const sty = Math.floor(ey / 32);
    // A follower's body also pushes off an obstacle next to its slot: judge only slots with open ground all round.
    let open = stx >= 1 && sty >= 1 && stx < W - 1 && sty < c.welcome.worldTilesY - 1;
    for (let dy = -1; dy <= 1 && open; dy++) for (let dx = -1; dx <= 1 && open; dx++) if (c.welcome.tiles[(sty + dy) * W + stx + dx] !== T.Empty) open = false;
    if (!open) continue;
    total++;
    // The slot swings with the smoothed heading: a rank `off.y` px back trails it by about a third of that on a turn.
    if (Math.hypot(m.x - ex, m.y - ey) <= 24 + 0.35 * off.y) ok++;
    if (process.env.DEBUG) info(`group ${g.id.slice(0, 6)} ${g.faction ?? ""} ${m.kind} at ${m.x.toFixed(0)},${m.y.toFixed(0)} off ${Math.hypot(m.x - ex, m.y - ey).toFixed(0)} px (row ${off.row}, offset ${off.x.toFixed(0)},${off.y.toFixed(0)}; leader ${leader.kind} ${leader.x.toFixed(0)},${leader.y.toFixed(0)}; heading ${fx.toFixed(2)},${fy.toFixed(2)})`);
  }
  const rowOf = (pred) => g.offsets.filter(([id]) => pred(st.mobs.find((x) => x.id === id))).map(([, o]) => o.row);
  const ranged = rowOf((m) => m && ["goblinCrossbow", "banditArcher", "darkShaman"].includes(m.kind));
  // The catapult (siege, 2026-10-27, after this check was written) is not melee: it is a rear-rank engine
  // (isRearRole) and shares the rear rows with the shooters in member order (cavalry-siege R). Counted as melee it
  // failed the check whenever it drew a later rear row than an archer (Q1.9).
  const melee = rowOf((m) => m && !["goblinCrossbow", "banditArcher", "darkShaman", "catapult"].includes(m.kind));
  if (ranged.length && melee.length && Math.min(...ranged) < Math.max(...melee)) rankBad++;
}
}
result(total >= 8 && ok / total >= 0.7 && rankBad === 0,
  `marching followers on their heading-relative slots: ${ok}/${total} within slot tolerance (24 px + a third of the rank depth; ${rotated} groups heading off the x axis); ranged behind melee in every group (${rankBad} bad)`);

// 6. Tick time with ~150 mobs on the live loop (unpaused): marching, then broken up near the colony.
await hook("setRaids", { enabled: true });
send({ type: "pause" }); // toggles back to running
await sleep(300);
const raidAt = async (day) => {
  await hook("setCycleTick", { tick: day * CYCLE + MID - 3 });
  await sleep(600);
};
await raidAt(20);
await raidAt(40);
await hook("ignorePlayers", { value: false });
st = await hook("raidState");
info(`perf: ${st.mobs.length} mobs, ${st.groups.length} groups, world ${W}x${W}`);
await hook("setCycleTick", { tick: 40 * CYCLE + DAY - 2 });
await sleep(400);
await hook("tickStats", { reset: true });
const avgs = [];
for (let i = 0; i < 6; i++) {
  await sleep(5000);
  const s = await hook("tickStats", { reset: true });
  const rs = await hook("raidState");
  const engaging = rs.groups.filter((g) => g.engagedTick !== null).length;
  avgs.push(s.avgMs);
  info(`t+${(i + 1) * 5}s: ${s.mobs} mobs, ${s.groups} groups (${engaging} releasing rows); tick avg ${s.avgMs.toFixed(2)} ms, p95 ${s.p95Ms.toFixed(2)}, max ${s.maxMs.toFixed(2)}`);
}
// Worst case: every remaining group hit at once, so all of them release their rows together.
for (const g of (await hook("raidState")).groups) await hook("damageMob", { mobId: g.memberIds[0], amount: 1 });
await hook("tickStats", { reset: true });
for (let i = 0; i < 2; i++) {
  await sleep(5000);
  const s = await hook("tickStats", { reset: true });
  avgs.push(s.avgMs);
  info(`all broken up t+${(i + 1) * 5}s: ${s.mobs} mobs, ${s.groups} groups; tick avg ${s.avgMs.toFixed(2)} ms, p95 ${s.p95Ms.toFixed(2)}, max ${s.maxMs.toFixed(2)}`);
}
const overall = avgs.reduce((a, b) => a + b, 0) / avgs.length;
// Budget, not a benchmark: the tick budget is 50 ms; the 5 ms target of the perf phase flickers with machine load
// (3.7 - 7.2 ms for identical runs). 10 ms still catches an O(n^2) regression with ~300 mobs.
result(overall < 10, `tick avg over the 40 s storm ${overall.toFixed(2)} ms (budget < 10)`);

console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
c.ws.close();
process.exit(fails === 0 ? 0 : 1);
