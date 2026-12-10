// Scripted test: battle tactics step 5 (PLAN-local-llm-npcs.md Phase 4b): friendly AI groups - the player's own
// soldiers that have NOT been ordered - run tactics from the same library. Needs a private server: PORT=<free port>
// COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir>, default world size. Mob morale frozen; no language model.
//   FW the walls are manned: 4 militia posted right behind the wall (within 2 tiles of it), the same orcs outside:
//      nobody leaves the wall for a choke (no posts given); a militia put in a task force is never in a plan.
//   FG a real gate: the same 3-thick wall with a Gate in the gap, 6 militia 4 tiles behind it (not on the wall): a gate
//      is never a friendly choke - no post in, beside or beyond the gate (posts there kept it open), none past the wall.
// ONLY=FC,FA,FW picks scenarios.
//
//   FC hold the choke: 6 militia posted west of a 3-thick ridge of rock with a 1-tile gap, 10 orcs coming from the east
//      (outnumbered): the militia's regiment picks "hold_choke"; they stand in / behind the gap while their real
//      rally points (what is saved) stay where they were. Then the player orders 2 of them away: those 2 leave the
//      plan at once and walk to the order's point; the other 2 keep holding. Nobody is despawned.
//   FA target the archers: 3 cavalry posted in the open, 4 orcs + 3 goblin crossbows near: the cavalry picks
//      "target_archers"; a rider goes for a crossbow (its target is one), never further than the reach limit from
//      its post; its real rally point is unchanged.
import WebSocket from "ws";

// This test clears tiles and kills units: never against a live game. Default: a private port; 8080 / 5173 / 5175
// (the live game and its clients) are refused.
const PORT = Number(process.env.PORT ?? 31900);
if ([8080, 5173, 5175].includes(PORT)) {
  console.error(`Refusing PORT ${PORT}: this test wipes ground and kills units; run it from the repo root with 'npm test -- group-tactics' (a private server).`);
  process.exit(2);
}
const ONLY = new Set((process.env.ONLY ?? "FC,FA,FW,FG").split(","));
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
const tactics = () => hook("tacticsState");
const body = () => hook("bodyState");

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
const A = { x: TCT.x - 34, y: TCT.y };

async function clearArena() {
  for (let dy = -14; dy <= 14; dy++) for (let dx = -20; dx <= 20; dx++) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: 0 });
  await hook("setTileRaw", { tx: A.x, ty: A.y, tile: 0 });
  const bs = await body();
  for (const m of bs.mobs) {
    if (Math.abs(m.x - px(A.x)) <= 32 * TILE && Math.abs(m.y - px(A.y)) <= 28 * TILE) await hook("damageMob", { mobId: m.id, amount: 99999 });
  }
  for (const k of ["knight", "archer", "cavalry", "militia"]) await hook("killColonists", { kind: k });
  await ff(2);
}
const soldier = async (kind, tx, ty) => (await hook("spawnSoldier", { kind, x: px(tx), y: px(ty) })).id;
const mob = async (kind, tx, ty, reg) => (await hook("spawnMob", { kind, tx, ty, regimentId: reg })).id;
// The friendly group holding these units.
const groupOf = (ts, ids) => ts.friendly.find((g) => g.posts.some((p) => ids.includes(p.id))) ?? ts.friendly.find((g) => g.tactic && g.tactic !== "pitched") ?? ts.friendly.find((g) => g.tactic);
async function until(pred, max = 60) {
  let ts = await tactics();
  for (let i = 0; i < max && !pred(ts); i++) {
    await ff(5);
    ts = await tactics();
  }
  return ts;
}

// ---------------------------------------------------------------- FC: hold the choke, then a player order
if (ONLY.has("FC")) {
  await clearArena();
  for (let dy = -14; dy <= 14; dy++) for (let dx = -1; dx <= 1; dx++) if (dy !== 0) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: 8 });
  await hook("setTileRaw", { tx: A.x, ty: A.y, tile: 0 });
  const ids = [];
  // 6 (not 4): with 4, deaths in the fight sometimes ended the plan (under 3) before the order part.
  for (let i = 0; i < 6; i++) ids.push(await soldier("militia", A.x - 5, A.y - 3 + i));
  await ff(2);
  const before = new Map((await body()).colonists.filter((u) => ids.includes(u.id)).map((u) => [u.id, { x: u.rallyX, y: u.rallyY }]));
  for (let i = 0; i < 10; i++) await mob("orc", A.x + 3 + (i % 2), A.y - 5 + i, "rRaid");
  let ts = await until((t) => groupOf(t, ids)?.tactic === "hold_choke", 40);
  const g = groupOf(ts, ids);
  info(`FC: group ${JSON.stringify(g)}; events ${JSON.stringify(ts.events.filter((e) => e.regiment === g?.id))}`);
  result(g?.tactic === "hold_choke" && g.posts.length === 6, `FC: 6 militia outnumbered by 10 orcs beside a gap: hold the choke (${g?.tactic}, ${g?.posts.length} posts)`);
  result(!!g && g.posts.every((p) => p.x / TILE - (A.x + 0.5) >= -4 && p.x / TILE - (A.x + 0.5) <= 2 && Math.abs(p.y / TILE - (A.y + 0.5)) <= 1.5), `FC: every post is in / just behind the gap (${g?.posts.map((p) => `${(p.x / TILE - A.x).toFixed(1)},${(p.y / TILE - A.y).toFixed(1)}`).join(" ")})`);
  await ff(80);
  let bs = await body();
  const mine = bs.colonists.filter((u) => ids.includes(u.id));
  const atGap = mine.filter((u) => u.x / TILE >= A.x - 4 && u.x / TILE <= A.x + 2 && Math.abs(u.y / TILE - (A.y + 0.5)) <= 2).length;
  info(`FC: militia ${mine.map((u) => `${(u.x / TILE - A.x).toFixed(1)},${(u.y / TILE - A.y).toFixed(1)} ${u.state} rally ${(u.rallyX / TILE - A.x).toFixed(1)},${(u.rallyY / TILE - A.y).toFixed(1)}`).join(" | ")}`);
  result(atGap >= 3, `FC: the militia moved up to the gap (${atGap} of ${mine.length})`);
  result(mine.every((u) => before.get(u.id) && u.rallyX === before.get(u.id).x && u.rallyY === before.get(u.id).y), "FC: their real rally points (what is saved) are unchanged");
  // The player orders two of them away: they leave the plan at once.
  const away = mine.filter((u) => u.hp > 0).slice(0, 2).map((u) => u.id);
  send({ type: "regimentOrder", unitIds: away, order: { kind: "move", x: px(A.x - 12), y: px(A.y + 6), facing: 0 } });
  await sleep(150);
  await ff(2);
  ts = await tactics();
  const g2 = ts.friendly.find((x) => x.id === g?.id);
  const stillPosted = (g2?.posts ?? []).map((p) => p.id);
  result(away.length === 2 && away.every((id) => !stillPosted.includes(id)), `FC: the 2 ordered militia left the plan at once (posts now ${stillPosted.length})`);
  result(ids.filter((id) => !away.includes(id)).some((id) => stillPosted.includes(id)), "FC: the un-ordered ones keep holding");
  await ff(120);
  bs = await body();
  const moved = bs.colonists.filter((u) => away.includes(u.id));
  info(`FC: ordered militia ${moved.map((u) => `${(u.x / TILE - A.x).toFixed(1)},${(u.y / TILE - A.y).toFixed(1)}`).join(" ")}`);
  result(moved.length > 0 && moved.every((u) => u.x / TILE < A.x - 7), "FC: the ordered militia obeyed (walking to the order's point, away from the gap)");
  result(bs.colonists.filter((u) => ids.includes(u.id)).every((u) => u.x / TILE > 1 && u.y / TILE > 1 && u.x / TILE < W - 2 && u.y / TILE < W - 2), "FC: no friendly unit walked off toward the map edge");
}

// ---------------------------------------------------------------- FW: militia posted on the wall stay there
if (ONLY.has("FW")) {
  await clearArena();
  for (let dy = -14; dy <= 14; dy++) for (let dx = -1; dx <= 1; dx++) if (dy !== 0) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: 1 });
  await hook("setTileRaw", { tx: A.x, ty: A.y, tile: 0 });
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await soldier("militia", A.x - 3, A.y - 2 + i));
  send({ type: "assignTaskForce", slot: 3, unitIds: [ids[4]] });
  await ff(2);
  const before = new Map((await body()).colonists.filter((u) => ids.includes(u.id)).map((u) => [u.id, { x: u.rallyX, y: u.rallyY }]));
  for (let i = 0; i < 10; i++) await mob("orc", A.x + 3 + (i % 2), A.y - 5 + i, "rFW");
  let posted = 0;
  let tf = false;
  let farthest = 0;
  for (let i = 0; i < 12; i++) {
    await ff(5);
    const ts = await tactics();
    for (const g of ts.friendly) for (const p of g.posts) if (ids.includes(p.id)) {
      posted++;
      if (p.id === ids[4]) tf = true;
    }
    for (const u of (await body()).colonists.filter((u) => ids.includes(u.id))) farthest = Math.max(farthest, Math.hypot(u.x - before.get(u.id).x, u.y - before.get(u.id).y) / TILE);
  }
  result(posted === 0, `FW: militia posted on the wall get no choke post (${posted} posts seen)`);
  result(!tf, "FW: a unit in a task force is never in a friendly plan");
  result(farthest <= 8, `FW: nobody wandered off the wall (${farthest.toFixed(1)} tiles at most)`);
}

// ---------------------------------------------------------------- FG: a real gate is never a friendly choke
if (ONLY.has("FG")) {
  await clearArena();
  for (let dy = -14; dy <= 14; dy++) for (let dx = -1; dx <= 1; dx++) if (dy !== 0) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: 1 });
  // The gap: open, a Gate in the middle of the wall's thickness, open.
  for (let dx = -1; dx <= 1; dx++) await hook("setTileRaw", { tx: A.x + dx, ty: A.y, tile: dx === 0 ? 70 : 0 });
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await soldier("militia", A.x - 5, A.y - 3 + i));
  await ff(2);
  for (let i = 0; i < 10; i++) await mob("orc", A.x + 3 + (i % 2), A.y - 5 + i, "rFG");
  let bad = [];
  let posts = 0;
  for (let i = 0; i < 12; i++) {
    await ff(5);
    const ts = await tactics();
    for (const g of ts.friendly) for (const p of g.posts) if (ids.includes(p.id)) {
      posts++;
      // In / beside the gate (x within 1 of the wall's west face) or beyond it.
      if (p.x / TILE >= A.x - 2) bad.push(`${(p.x / TILE - A.x).toFixed(1)},${(p.y / TILE - A.y).toFixed(1)}`);
    }
  }
  info(`FG: ${posts} posts seen; bad ${bad.join(" ")}; events ${JSON.stringify((await tactics()).events.filter((e) => e.regiment.startsWith("a:")).slice(-4))}`);
  result(bad.length === 0, `FG: no friendly post in, beside or beyond the gate (${bad.length} bad of ${posts})`);
}

// ---------------------------------------------------------------- FA: target the archers
if (ONLY.has("FA")) {
  await clearArena();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await soldier("cavalry", A.x - 4, A.y - 1 + i));
  await ff(2);
  const before = new Map((await body()).colonists.filter((u) => ids.includes(u.id)).map((u) => [u.id, { x: u.rallyX, y: u.rallyY }]));
  for (let i = 0; i < 4; i++) await mob("orc", A.x + 1, A.y - 2 + i, "rFA");
  const xbows = [];
  for (let i = 0; i < 3; i++) xbows.push(await mob("goblinCrossbow", A.x + 3, A.y - 1 + i, "rFA"));
  // The cavalry's own group (an earlier scenario's infantry group may still be listed).
  const cav = (t) => t.friendly.find((g) => g.id.endsWith(":cavalry"));
  let ts = await until((t) => cav(t)?.tactic, 40);
  const g = cav(ts);
  info(`FA: group ${JSON.stringify(g)}; events ${JSON.stringify(ts.events.filter((e) => e.regiment === g?.id))}`);
  result(g?.tactic === "target_archers", `FA: 3 cavalry vs orcs with 3 crossbows: target the archers (${g?.tactic})`);
  let hunted = false;
  let farthest = 0;
  for (let i = 0; i < 30; i++) {
    await ff(5);
    const bs = await body();
    for (const u of bs.colonists.filter((u) => ids.includes(u.id))) {
      if (u.targetMobId && xbows.includes(u.targetMobId)) hunted = true;
      farthest = Math.max(farthest, Math.hypot(u.x - before.get(u.id).x, u.y - before.get(u.id).y) / TILE);
    }
  }
  const bs = await body();
  result(hunted, "FA: a rider went for a crossbow");
  result(farthest <= 12 + 6, `FA: no rider strayed far from its post (${farthest.toFixed(1)} tiles at most; reach 12 + leash)`);
  result(bs.colonists.filter((u) => ids.includes(u.id)).every((u) => u.rallyX === before.get(u.id).x && u.rallyY === before.get(u.id).y), "FA: real rally points unchanged");
}

console.log(fails === 0 ? `\nALL PASS [${el()}]` : `\n${fails} FAIL(S) [${el()}]`);
c.ws.close();
process.exit(fails === 0 ? 0 : 1);
