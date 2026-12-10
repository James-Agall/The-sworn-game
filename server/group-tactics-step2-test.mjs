// Scripted test: battle tactics step 2 (PLAN-local-llm-npcs.md Phase 4b): flank, pincer, target the archers, hold
// the choke - one battle per tactic, each in a freshly cleared arena west of the Town Center. Needs a private
// server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir>, default world size. Morale frozen (no
// routs in the way). The picker is code: no language model anywhere. ONLY=FL,PI,TA,CH picks scenarios.
//
//   FL flank: 8 orcs vs a line of 5 knights: picks "flank"; once its front is engaged a flank group (2 orcs, a
//      detachment of the far wing) swings wide round the line's end while the rest stay engaged in front.
//   PI pincer: 12 orcs vs 4 knights: picks "pincer"; one wing swings round each end of the line (lateral offsets
//      on both sides), the centre holds back meanwhile, then closes in ("pincerClose").
//   TA target the archers: 6 orcs + 2 wolves vs 3 knights with 3 archers behind them: picks "target_archers";
//      the two wolves run past the line's end at the archers, and a wolf strikes an archer.
//   CH hold the choke: 4 orcs vs 6 knights (outnumbered) beside a 1-tile gap in a 3-thick wall: picks "hold_choke";
//      the orcs take posts in the gap / its mouth and hold there (none goes through to the knights' side).
import WebSocket from "ws";

// This test clears tiles and kills units: never against a live game. Default: a private port; 8080 / 5173 / 5175
// (the live game and its clients) are refused.
const PORT = Number(process.env.PORT ?? 31900);
if ([8080, 5173, 5175].includes(PORT)) {
  console.error(`Refusing PORT ${PORT}: this test wipes ground and kills units; run it from the repo root with 'npm test -- group-tactics' (a private server).`);
  process.exit(2);
}
const ONLY = new Set((process.env.ONLY ?? "FL,PI,TA,CH").split(","));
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
  const bs = await hook("bodyState");
  for (const m of bs.mobs) {
    if (Math.abs(m.x - px(A.x)) <= 32 * TILE && Math.abs(m.y - px(A.y)) <= 28 * TILE) await hook("damageMob", { mobId: m.id, amount: 99999 });
  }
  for (const k of ["knight", "archer"]) await hook("killColonists", { kind: k });
  await ff(2);
}
const knight = async (tx, ty, kind = "knight") => (await hook("spawnSoldier", { kind, x: px(tx), y: px(ty), stance: "defensive" })).id;
const mob = async (kind, tx, ty, reg) => (await hook("spawnMob", { kind, tx, ty, regimentId: reg })).id;
const regOf = (ts, id) => ts.regiments.find((r) => r.id === id);
const evs = (ts, id, type) => ts.events.filter((e) => e.regiment === id && e.type === type);
const mine = (ts, id) => ts.mobs.filter((m) => m.regiment === id);
// Waits (5-tick steps, up to `max` steps) until pred(ts) holds; returns the last state.
async function until(pred, max = 60) {
  let ts = await tactics();
  for (let i = 0; i < max && !pred(ts); i++) {
    await ff(5);
    ts = await tactics();
  }
  return ts;
}
const picked = (ts, id) => evs(ts, id, "tactic").map((e) => e.detail).join(" | ");

// ---------------------------------------------------------------- FL: flank
if (ONLY.has("FL")) {
  await clearArena();
  for (let i = 0; i < 5; i++) await knight(A.x - 2, A.y - 2 + i);
  for (let i = 0; i < 8; i++) await mob("orc", A.x + 4 + (i % 2), A.y - 2 + Math.floor(i / 2), "rFL");
  let ts = await until((t) => regOf(t, "rFL")?.tactic);
  result(regOf(ts, "rFL")?.tactic === "flank", `FL: 8 orcs vs a line of 5 knights pick flank (${picked(ts, "rFL")})`);
  let maxLat = 0;
  let pinned = false;
  for (let i = 0; i < 80; i++) {
    await ff(5);
    ts = await tactics();
    const fl = mine(ts, "rFL").filter((m) => m.tactic === "flank");
    for (const m of fl) maxLat = Math.max(maxLat, Math.abs(m.y / TILE - A.y));
    if (fl.length > 0 && mine(ts, "rFL").some((m) => m.tactic !== "flank" && m.targetType === "colonist")) pinned = true;
    if (maxLat >= 6 && pinned) break;
  }
  const sent = evs(ts, "rFL", "flank");
  info(`FL: flank events ${JSON.stringify(sent)}; max lateral ${maxLat.toFixed(1)}`);
  result(sent.length >= 1 && /^2 \(orc,orc\)/.test(sent[0].detail), `FL: a flank group of 2 (the far wing's detachment) went (${sent[0]?.detail ?? "none"})`);
  result(maxLat >= 6, `FL: the flank group swung wide round the line's end (${maxLat.toFixed(1)} tiles off-centre; line half-width 2)`);
  result(pinned, "FL: ...while the pinning group fought the knights in front");
}

// ---------------------------------------------------------------- PI: pincer
if (ONLY.has("PI")) {
  await clearArena();
  for (let i = 0; i < 4; i++) await knight(A.x - 2, A.y - 2 + i);
  for (let i = 0; i < 12; i++) await mob("orc", A.x + 5 + (i % 2), A.y - 6 + i, "rPI");
  let ts = await until((t) => regOf(t, "rPI")?.tactic);
  const r = regOf(ts, "rPI");
  result(r?.tactic === "pincer", `PI: 12 orcs vs 4 knights pick pincer (${picked(ts, "rPI")})`);
  const wings = evs(ts, "rPI", "pincerWing");
  result(wings.length === 2 && wings.some((e) => /side -1$/.test(e.detail)) && wings.some((e) => /side 1$/.test(e.detail)), `PI: a wing to each side (${wings.map((e) => e.detail).join(" | ")})`);
  const centreIds = r?.planIds ?? [];
  const x0 = Math.min(...mine(ts, "rPI").filter((m) => centreIds.includes(m.id)).map((m) => m.x / TILE - A.x));
  let north = 0, south = 0, centreMinX = Infinity, closedAt = null;
  for (let i = 0; i < 80 && closedAt === null; i++) {
    await ff(5);
    ts = await tactics();
    for (const m of mine(ts, "rPI")) {
      if (m.tactic === "flank") {
        north = Math.min(north, m.y / TILE - A.y);
        south = Math.max(south, m.y / TILE - A.y);
      } else if (centreIds.includes(m.id)) centreMinX = Math.min(centreMinX, m.x / TILE - A.x);
    }
    const close = evs(ts, "rPI", "pincerClose")[0];
    if (close) closedAt = close;
  }
  info(`PI: centre ${centreIds.length} from x ${x0.toFixed(1)}, nearest ${centreMinX.toFixed(1)}; wings north ${north.toFixed(1)} south ${south.toFixed(1)}; close ${JSON.stringify(closedAt)}`);
  result(north <= -4 && south >= 4, `PI: the wings swung out round both ends (north ${north.toFixed(1)}, south ${south.toFixed(1)} tiles; line -2..1)`);
  result(centreIds.length >= 5 && centreMinX >= x0 - 1.5, `PI: the centre (${centreIds.length}) held back while the wings went round (closest x ${centreMinX.toFixed(1)}, started ${x0.toFixed(1)})`);
  result(!!closedAt, `PI: then the centre closed in (${closedAt?.detail ?? "never"})`);
}

// ---------------------------------------------------------------- TA: target the archers
if (ONLY.has("TA")) {
  await clearArena();
  for (let i = 0; i < 3; i++) await knight(A.x - 2, A.y - 1 + i);
  for (let i = 0; i < 3; i++) await knight(A.x - 6, A.y - 1 + i, "archer");
  for (let i = 0; i < 6; i++) await mob("orc", A.x + 5 + (i % 2), A.y - 1 + Math.floor(i / 2), "rTA");
  for (let i = 0; i < 2; i++) await mob("wolf", A.x + 6, A.y + 3 + i, "rTA");
  let ts = await until((t) => regOf(t, "rTA")?.tactic);
  result(regOf(ts, "rTA")?.tactic === "target_archers", `TA: against 3 archers behind 3 knights, with 2 wolves: target the archers (${picked(ts, "rTA")})`);
  const run = evs(ts, "rTA", "targetArchers")[0];
  result(!!run && /^2 \(wolf,wolf\)/.test(run.detail), `TA: the wolves run at the archers (${run?.detail ?? "none"})`);
  ts = await until((t) => evs(t, "rTA", "flankStrike").length > 0, 120);
  const strike = evs(ts, "rTA", "flankStrike")[0];
  result(!!strike && /^wolf->archer/.test(strike.detail), `TA: a wolf struck an archer (${strike?.detail ?? "none"})`);
}

// ---------------------------------------------------------------- CH: hold the choke
if (ONLY.has("CH")) {
  await clearArena();
  // A north-south wall 3 thick (x = A.x-1..A.x+1) across the arena, with a 1-tile gap at A.y.
  for (let dy = -14; dy <= 14; dy++) for (let dx = -1; dx <= 1; dx++) if (dy !== 0) send({ type: "testHook", op: "setTileRaw", tx: A.x + dx, ty: A.y + dy, tile: 1 });
  await hook("setTileRaw", { tx: A.x, ty: A.y, tile: 0 });
  for (let i = 0; i < 6; i++) await knight(A.x - 3, A.y - 3 + i);
  for (let i = 0; i < 4; i++) await mob("orc", A.x + 4, A.y - 2 + i, "rCH");
  let ts = await until((t) => regOf(t, "rCH")?.tactic);
  const r = regOf(ts, "rCH");
  result(r?.tactic === "hold_choke", `CH: 4 orcs vs 6 knights beside a gap in a wall: hold the choke (${picked(ts, "rCH")})`);
  let crossed = false;
  let onPosts = 0;
  for (let i = 0; i < 40; i++) {
    await ff(5);
    ts = await tactics();
    const ms = mine(ts, "rCH");
    if (ms.some((m) => m.x / TILE < A.x - 1)) crossed = true;
    onPosts = Math.max(onPosts, ms.filter((m) => Math.abs(m.y / TILE - (A.y + 0.5)) <= 2 && m.x / TILE >= A.x - 1 && m.x / TILE <= A.x + 4).length);
  }
  info(`CH: ${JSON.stringify(regOf(ts, "rCH"))}; orcs ${mine(ts, "rCH").map((m) => `${(m.x / TILE - A.x).toFixed(1)},${(m.y / TILE - A.y).toFixed(1)}`).join(" ")}`);
  result(onPosts >= 3, `CH: the orcs took their posts in and just behind the gap (${onPosts} of 4)`);
  result(!crossed, "CH: none went through to the knights' side while holding");
}

console.log(fails === 0 ? `\nALL PASS [${el()}]` : `\n${fails} FAIL(S) [${el()}]`);
c.ws.close();
process.exit(fails === 0 ? 0 : 1);
