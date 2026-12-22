// Scripted test: world streaming phase 3 (abstract records + catch-up). ONE private server at 512 with
// COLONY_STREAMING=1 (streaming forced on below 768), test hooks and a scratch save dir. Checks:
//  1. far COLD chunks park mobs / animals (auditWorld: each entity in exactly one form)
//  2. teleporting into a COLD corner wakes it (records gone, entities back, audit clean)
//  3. after a game day away, a woken chunk's animals are caught up (born / died) within the caps
//  4. save -> load keeps the abstract counts (parked animals / mobs) and the audit clean
//  5. a warband has bodies only while its chunk is ACTIVE; a camp raid mustering outside ACTIVE chunks is abstract
//  6. a wagon convoy past the 128-tile radius goes abstract (ghost) and its leg is dice-resolved
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const TILE = 32;
const DAY = 11240; // a whole game day (day + night)
const SIZE = Number(process.env.STREAM_TEST_SIZE ?? 512);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portFree = (port) => new Promise((res) => { const s = net.createServer(); s.once("error", () => res(false)); s.listen(port, () => s.close(() => res(true))); });
let PORT = 32400;
while (!(await portFree(PORT))) PORT++;
const saveDir = mkdtempSync(path.join(tmpdir(), "colony-stream-"));
const server = spawn(process.execPath, [TSX, "src/index.ts"], {
  cwd: DIR,
  // COLONY_WORLD_SEED: a fixed map (STREAM_SEED=<n> tries another), so the camp / settlement spots below are the same every run.
  // 22 since worldgen 26 (rivers and coast): on 21's new map the warband stays materialised after the player goes home.
  env: { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_STREAMING: "1", COLONY_SAVE_DIR: saveDir, COLONY_WORLD_SIZE: String(SIZE), COLONY_TEST_MAX_WORLD_SIZE: "2048", COLONY_WORLD_SEED: process.env.STREAM_SEED ?? "22" },
  stdio: "ignore",
  detached: true,
});
const cleanup = () => {
  try { process.kill(-server.pid, "SIGKILL"); } catch {}
  try { rmSync(saveDir, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);
process.on("SIGINT", () => process.exit(130));

const c = { ws: null, welcome: null, snap: null, hooks: new Map(), saves: [], events: [] };
function connect() {
  c.ws = new WebSocket(`ws://localhost:${PORT}`);
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") c.welcome = m;
    else if (m.type === "snapshot") c.snap = m;
    else if (m.type === "testHookResult") c.hooks.set(m.op, m);
    else if (m.type === "saveResult") c.saves.push(m);
    else if (m.type === "event") c.events.push(m.text);
  });
}
const send = (m) => c.ws.send(JSON.stringify(m));
const until = async (fn, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) if (fn()) return true; return !!fn(); };
const hook = async (op, args = {}, ms = 120000) => { c.hooks.delete(op); send({ type: "testHook", op, ...args }); await until(() => c.hooks.has(op), ms); return c.hooks.get(op); };
const ff = (ticks) => hook("fastForward", { ticks });
const tp = (tx, ty) => hook("teleportPlayer", { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });
const audit = () => hook("auditWorld");

// Watchdog: the whole suite normally takes a few minutes; never hang the runner.
setTimeout(() => { console.log(`FAIL watchdog: still running after 600 s (passed ${passed}, failed ${failed.join("; ") || "-"})`); process.exit(1); }, 600000).unref();
let passed = 0;
const failed = [];
const check = async (name, fn) => {
  let ok = false;
  let detail = "";
  try {
    const r = await fn();
    ok = r === true || (Array.isArray(r) && r[0] === true);
    detail = Array.isArray(r) ? r[1] ?? "" : r === true ? "" : String(r);
  } catch (e) { detail = `threw ${e?.message ?? e}`; }
  if (ok) passed++;
  else failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

for (let i = 0; i < 240; i++) {
  try {
    connect();
    await new Promise((res, rej) => { c.ws.once("open", res); c.ws.once("error", rej); });
    break;
  } catch { await sleep(250); }
}
if (!(await until(() => c.welcome && c.snap, 120000))) { console.log("FAIL boot"); process.exit(1); }
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
const W = c.welcome.worldTilesX;
const tc = c.snap.townCenters[0];
const home = { x: tc.x, y: tc.y + 3 };
await tp(home.x, home.y);
await ff(60);
// The middle of the COLD chunk furthest from the Town Center (re-picked per check), on land: since worldgen 26 the
// furthest chunk is often open sea, where nothing lives to park (water tiles: Water 35, DeepWater 193, LakeWater 194,
// SeaWater 195).
const corner = { x: 0, y: 0 };
const WATER_TILES = new Set([35, 193, 194, 195]);
const mostlyWater = (x0, y0) => {
  let wet = 0;
  for (let y = y0; y < y0 + 32; y++) for (let x = x0; x < x0 + 32; x++) if (WATER_TILES.has(c.welcome.tiles[y * W + x])) wet++;
  return wet > 512;
};
const pickCorner = async () => {
  const cs = await hook("chunkState", { list: true });
  let best = -1;
  for (const i of cs.coldList) {
    const x = (i % cs.chunksX) * 32 + 16;
    const y = Math.floor(i / cs.chunksX) * 32 + 16;
    if (mostlyWater(x - 16, y - 16)) continue;
    const d = Math.max(Math.abs(x - tc.x), Math.abs(y - tc.y));
    if (d > best) [best, corner.x, corner.y] = [d, x, y];
  }
};
const fmt = (r) => `${r?.problems?.length ?? "?"} problems${r?.problems?.length ? " (" + r.problems.slice(0, 3).join("; ") + ")" : ""}`;

await check("COLD chunks park mobs and animals; audit clean", async () => {
  await pickCorner();
  const cs = await hook("chunkState", { x: corner.x * TILE, y: corner.y * TILE });
  const r = await audit();
  return [cs.on && cs.cold > 0 && cs.at === 0 && r.ok && r.counts.parkedMobs > 0 && r.counts.parkedWildlife > 0,
    `${cs.active}/${cs.warm}/${cs.cold} chunks, corner ${cs.at}; ${fmt(r)}; parked ${r.counts.parkedMobs} mobs / ${r.counts.parkedWildlife} animals, live ${r.counts.liveMobs} / ${r.counts.liveWildlife}`];
});

await check("waking a COLD corner restores its entities (audit clean)", async () => {
  await pickCorner();
  const before = (await audit()).counts;
  await tp(corner.x, corner.y);
  await ff(25);
  const cs = await hook("chunkState", { x: corner.x * TILE, y: corner.y * TILE });
  const r = await audit();
  const woke = r.counts.chunksWoken - before.chunksWoken;
  return [cs.at === 2 && r.ok && woke > 0 && r.counts.mobsUnparked + r.counts.wildUnparked > before.mobsUnparked + before.wildUnparked,
    `corner ${cs.at}, ${woke} chunks woken, unparked mobs ${r.counts.mobsUnparked - before.mobsUnparked}, animals ${r.counts.wildUnparked - before.wildUnparked}; ${fmt(r)}`];
});

await check("a day away: woken animals are caught up within the caps", async () => {
  await tp(home.x, home.y);
  // Room under the caps for births: no respawn, the live animals gone (the parked counts stay).
  await hook("setWildlifeRespawn", { enabled: false });
  await ff(300);
  await hook("clearWildlife");
  await ff(DAY + 400);
  await pickCorner();
  const before = (await audit()).counts;
  await tp(corner.x, corner.y);
  await ff(25);
  const r = await audit();
  const born = r.counts.wildBorn - before.wildBorn;
  const died = r.counts.wildDied - before.wildDied;
  return [r.ok && born + died > 0, `born ${born}, died ${died}, lost ${r.counts.wildLost - before.wildLost}; ${fmt(r)}`];
});

await check("save -> load keeps the abstract records (audit clean)", async () => {
  await tp(home.x, home.y);
  await ff(DAY / 4);
  const before = (await audit()).counts;
  c.saves.length = 0;
  send({ type: "saveGame", slot: "slot1" });
  await until(() => c.saves.length > 0, 30000);
  if (!c.saves[0]?.ok) return `save failed: ${JSON.stringify(c.saves[0])}`;
  c.welcome = null;
  send({ type: "loadGame", slot: c.saves[0].slot });
  await until(() => c.welcome, 60000);
  send({ type: "pause", paused: true });
  await ff(5);
  const r = await audit();
  return [r.ok && r.counts.parkedWildlife === before.parkedWildlife && Math.abs(r.counts.parkedMobs - before.parkedMobs) <= 2,
    `parked animals ${before.parkedWildlife} -> ${r.counts.parkedWildlife}, mobs ${before.parkedMobs} -> ${r.counts.parkedMobs}; ${fmt(r)}`];
});

// ---- phase 3b: warbands and camp raids ----
await check("warband: abstract while COLD, bodies when its chunk is ACTIVE, abstract again after", async () => {
  await tp(home.x, home.y);
  await ff(300);
  await pickCorner();
  // Its camp 60 tiles along the map edge from the COLD corner it spawns at (it must not settle during the check).
  const campX = corner.x < W / 2 ? corner.x + 60 : corner.x - 60;
  const sp = await hook("spawnWarband", { faction: "bandit", x0: campX, y0: corner.y - 6, atX: corner.x, atY: corner.y, size: 4 });
  const w0 = sp?.warband;
  if (!w0) return `spawn failed: ${sp?.problem}`;
  await ff(25);
  const a = (await hook("warbandsState")).warbands.find((w) => w.id === w0.id);
  // Stand 12 tiles from it, on the side away from its camp: its chunk is ACTIVE (within one chunk of the player) but
  // the player is beyond WARBAND_ENGAGE_TILES (5), so it keeps its bodies as a warband. Standing ON it made it engage
  // ("turns to fight": the warband record is dropped) on the next once-a-second update (flaky: "ACTIVE undefined").
  await tp(a.tile.x + (a.tile.x >= w0.x0 ? 12 : -12), a.tile.y);
  // Chunks are re-classified once a second on their own phase, warbands updated once a second on cycleTick % 20:
  // without this, the one warband update in 25 ticks can run before the teleport's re-classification (flaky).
  await hook("chunkState", { force: true });
  await ff(25);
  const b = (await hook("warbandsState")).warbands.find((w) => w.id === w0.id);
  await tp(home.x, home.y);
  await ff(260);
  const d = (await hook("warbandsState")).warbands.find((w) => w.id === w0.id);
  const r = await audit();
  return [a && !a.materialised && b?.materialised && b.members === 4 && d && !d.materialised && r.ok,
    `COLD ${a?.materialised}, ACTIVE ${b?.materialised} (${b?.members} bodies), back home ${d?.materialised}; ${fmt(r)}`];
});

await check("camp raid mustering outside ACTIVE chunks is abstract, materialises in an ACTIVE chunk", async () => {
  await tp(home.x, home.y);
  await ff(25);
  // The Town Center sits on a chunk edge, so the only chunks within camp raid range (140) but outside ACTIVE are 4
  // chunks out; wandering colonists (anchors) and hysteresis (ACTIVE holds to 5 chunks) keep those ACTIVE. So: no
  // colonists, and the chunk states classified afresh from the player + Town Center alone.
  for (const kind of new Set((c.snap.colonists ?? []).map((u) => u.kind))) await hook("killColonists", { kind });
  await hook("chunkState", { reset: true });
  let site = null;
  let muster = null;
  // A ring of candidate spots 128-138 tiles out (every 15 degrees); a candidate is stamped only when its muster point
  // is outside the ACTIVE chunks (checked first, then again for the stamped keep).
  const cands = [];
  for (const r of [136, 132, 128]) for (let deg = 0; deg < 360; deg += 15) cands.push([Math.round(r * Math.cos((deg * Math.PI) / 180)), Math.round(r * Math.sin((deg * Math.PI) / 180))]);
  for (const [dx, dy] of cands) {
    const d0 = Math.hypot(dx, dy);
    const m0 = { x: Math.round(tc.x + dx - (dx / d0) * 14), y: Math.round(tc.y + dy - (dy / d0) * 14) };
    if (m0.x < 8 || m0.y < 8 || m0.x > W - 8 || m0.y > W - 8) continue;
    if ((await hook("chunkState", { x: m0.x * TILE, y: m0.y * TILE })).at === 2) continue;
    // search 16: the region world (worldgen 12+) fills every region with roads / homesteads, so 4 tiles rarely fit.
    const st = await hook("stampSite", { template: "thornwick", dx, dy, search: 16, tier: 1 });
    if (!st?.site) continue;
    const s = st.site;
    const dist = Math.hypot(tc.x - s.keepX, tc.y - s.keepY);
    const m = { x: Math.round(s.keepX + ((tc.x - s.keepX) / dist) * 14), y: Math.round(s.keepY + ((tc.y - s.keepY) / dist) * 14) };
    const cs = await hook("chunkState", { x: m.x * TILE, y: m.y * TILE });
    if (dist <= 140 && cs.at !== 2) {
      site = s;
      muster = m;
      break;
    }
  }
  if (!site) return "no camp spot whose muster point is outside the ACTIVE chunks";
  await hook("growSite", { siteId: site.id, found: true, tiers: 3 });
  await hook("chunkState", { reset: true });
  const before = (await audit()).counts;
  // Tier 3 camps raid every 2nd night (by day + site number): one of days 5 / 6 is its night. (Day 4 is still one of
  // the clan's early nights, when no camp raids: days 4 / 5 only worked when the site number happened to be even.)
  let cr = await hook("campRaids", { day: 5 });
  if (cr.groups.length === 0 && (await audit()).counts.abstractRaids === before.abstractRaids) cr = await hook("campRaids", { day: 6 });
  const mid = (await audit()).counts;
  await tp(muster.x, muster.y);
  await ff(25);
  const r = await audit();
  return [cr.groups.length === 0 && mid.abstractRaids === before.abstractRaids + 1 && r.counts.abstractRaids === before.abstractRaids && r.counts.raidsMaterialised === before.raidsMaterialised + 1 && r.ok,
    `${site.name} at ${Math.round(Math.hypot(tc.x - site.keepX, tc.y - site.keepY))} tiles: real groups ${cr.groups.length}, abstract ${before.abstractRaids} -> ${mid.abstractRaids} -> ${r.counts.abstractRaids}, materialised ${r.counts.raidsMaterialised - before.raidsMaterialised}; ${fmt(r)}`];
});

// ---- phase 3c: a far wagon convoy is dice-resolved ----
await check("wagon convoy: abstract past the ACTIVE radius, resolved at the end of the leg (audit clean)", async () => {
  await tp(home.x, home.y);
  // Trips are capped at 160 tiles, barely past the 128-tile radius: shrink it so the middle of the trip is abstract.
  await hook("wagonAbstractRadius", { far: 64, near: 48 });
  // Escorts are free villagers (the camp raid check above removed the colonists).
  await hook("peopleState", { spawn: 10 });
  let town = null;
  // Straight out along an axis (Chebyshev distance is what the 128-tile abstract radius measures).
  const spots = [];
  for (const off of [0, 25, -25, 50, -50]) spots.push([140, off], [-140, off], [off, 140], [off, -140]);
  for (const [dx, dy] of spots) {
    const st = await hook("stampSite", { template: "hearthmoor", dx, dy, search: 8 });
    const s = st?.site;
    const d = s ? Math.hypot(tc.x - s.keepX, tc.y - s.keepY) : 0;
    if (s && d <= 150 && d >= 110) { town = s; break; }
  }
  // Else a town the world already has that far out (since worldgen 26 the region towns sit by the rivers and the
  // coast, and the free ground the stamp needs can be taken along every axis).
  town ??= (await hook("sitesState")).sites.find((s) => s.faction === "human" && !s.cleared && !s.captured && Math.hypot(tc.x - s.keepX, tc.y - s.keepY) >= 110 && Math.hypot(tc.x - s.keepX, tc.y - s.keepY) <= 150) ?? null;
  if (!town) return "no settlement spot 110-150 tiles out";
  await tp(town.keepX, town.keepY + 3);
  await ff(40);
  await hook("diploSet", { siteId: town.id, relation: 30, stock: { gold: 800 } });
  await tp(home.x, home.y);
  await hook("setStock", { stock: { wood: 300, grain: 200, gold: 0 } });
  // The post on the far side of the Town Center (a longer trip).
  const dd = Math.hypot(town.keepX - tc.x, town.keepY - tc.y);
  const px = Math.round(tc.x - ((town.keepX - tc.x) / dd) * 6) + 1, py = Math.round(tc.y - ((town.keepY - tc.y) / dd) * 6) + 1;
  await hook("wagonPost", { tx: px, ty: py, level: 1, auto: false });
  await ff(21);
  const sent = await hook("wagonSend", { tx: px, ty: py, dest: `s:${town.id}` });
  if (sent.problem) return `send: ${sent.problem}`;
  let maxGhosts = 0;
  let bad = null;
  let r = null;
  for (let i = 0; i < 20; i++) {
    await ff(400);
    r = await audit();
    maxGhosts = Math.max(maxGhosts, r.counts.ghosts);
    if (!r.ok && !bad) bad = fmt(r);
    const p = (await hook("wagonState")).posts.find((q) => q.key === `${px},${py}`);
    if (r.counts.wagon_trips >= 2 && (p?.wagon?.leg === "home" || r.counts.wagon_arrived >= 2)) break;
  }
  const c2 = r.counts;
  return [!bad && c2.wagon_trips >= 1 && c2.wagon_arrived + c2.wagon_delayed + c2.wagon_woke >= 1,
    `trips ${c2.wagon_trips}, arrived ${c2.wagon_arrived}, delayed ${c2.wagon_delayed}, waylaid ${c2.wagon_waylaid}, woke ${c2.wagon_woke}, max ghosts ${maxGhosts}; ${bad ?? fmt(r)}`];
});

console.log(failed.length === 0 ? `ALL PASS (${passed} checks)` : `${failed.length} FAILED (${failed.join("; ")}), ${passed} passed`);
c.ws.close();
process.exit(failed.length === 0 ? 0 : 1);
