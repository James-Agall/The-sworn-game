#!/usr/bin/env node
// Big-army speed scene (QUEUE-2026-12-19 Q0.1). Measurement only: boots a private headless server, builds the same busy
// world every run, lets it run ~60 s of real simulation and prints the server step time (avg / p95 / max ms).
// Run it at the end of every phase and put the numbers in the phase's last commit:  node scripts/speed-scene.mjs
//
// The scene is REGENERATED each run, not committed as a save fixture (a 128x128 world save is megabytes; this is one small script):
//   - world: COLONY_WORLD_SIZE=128 and a fixed COLONY_WORLD_SEED, so the map and Town Center are identical every run.
//   - town: ~38 typical buildings (houses, farm plots, lumberjack posts, hunter huts, barn, church, builders, smith, market,
//     tavern, tailor) stamped with setTileRaw on free tiles in rings round the Town Center (seeded shuffle, SPEED_SEED),
//     and ~50 villagers (the spawnVillagers test hook; the sim gives them jobs).
//   - army: 120 soldiers by the spawnSoldier hook (Q3.13's day-30 target: ~10% knights, the rest militia / spearmen / archers
//     in thirds): 30 standing as posts round the town, 60 as one regiment marching to and fro between two points
//     (drilling), 30 idle in the yard. 20 s in, 8 orcs arrive and fight the nearest soldiers (the skirmish).
// Env: SPEED_PORT (31000-31999, default 31417), SPEED_SECONDS (default 60), SPEED_SEED (default 1).
// Windows-safe cleanup: the server and the tsx process above it are ended by pid (taskkill /T on Windows).
import WebSocket from "ws";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_DIR = path.join(ROOT, "server");
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const PORT = Number(process.env.SPEED_PORT ?? 31417);
if (!(PORT >= 31000 && PORT <= 31999)) throw new Error("SPEED_PORT must be in 31000-31999 (never 8080 / 5173)");
const SECONDS = Number(process.env.SPEED_SECONDS ?? 60);
const SEED = Number(process.env.SPEED_SEED ?? 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);

const saveDir = mkdtempSync(path.join(tmpdir(), "speed-scene-"));
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "128", COLONY_WORLD_SEED: "20261223", COLONY_SAVE_DIR: saveDir };
const proc = spawn(process.execPath, [TSX, "src/index.ts"], { cwd: SERVER_DIR, env, stdio: "ignore", windowsHide: true });
const killServer = () => {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(proc.pid, "SIGKILL");
  } catch {
    /* already gone */
  }
};

async function main() {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/saves`)).ok) break;
    } catch {
      /* not up yet */
    }
    if (i > 900) throw new Error("server never came up");
    await sleep(100);
  }
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const waiters = [];
  let welcome = null;
  let snap = null;
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot") snap = m;
    for (const w of waiters.slice()) {
      if (w.pred(m)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(m);
      }
    }
  });
  await new Promise((r) => ws.on("open", r));
  while (!welcome || !snap) await sleep(20);
  const send = (m) => ws.send(JSON.stringify(m));
  const hook = (op, data = {}) =>
    new Promise((resolve, reject) => {
      waiters.push({ pred: (m) => m.type === "testHookResult" && m.op === op, resolve });
      send({ type: "testHook", op, ...data });
      setTimeout(() => reject(new Error(`timeout ${op}`)), 60000);
    });
  send({ type: "join" });
  await sleep(500);
  const ts = welcome.tileSize;
  const tc = snap.townCenters[0];
  await hook("setRaids", { enabled: false });

  // Town: buildings on free tiles in rings round the Town Center, in a seeded order.
  const T = { FarmPlot: 4, LumberjackPost: 3, House: 13, BarnPost: 16, ChurchPost: 20, TailorShop: 25, Blacksmith: 26, Market: 28, Tavern: 31, HunterHut: 50, BuildersGuild: 58 };
  const plan = [...Array(14).fill("House"), ...Array(10).fill("FarmPlot"), "LumberjackPost", "LumberjackPost", "LumberjackPost", "HunterHut", "HunterHut", "BarnPost", "ChurchPost", "Blacksmith", "Market", "Tavern", "TailorShop", "BuildersGuild", "BuildersGuild"];
  const ring = [];
  for (let r = 4; r <= 18; r += 2) for (let a = 0; a < r * 4; a++) ring.push({ x: Math.round(tc.x + Math.cos((a / (r * 4)) * Math.PI * 2) * r), y: Math.round(tc.y + Math.sin((a / (r * 4)) * Math.PI * 2) * r) });
  for (let i = ring.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ring[i], ring[j]] = [ring[j], ring[i]];
  }
  let ri = 0;
  let built = 0;
  for (const name of plan) {
    while (ri < ring.length) {
      const f = ring[ri++];
      if ((await hook("getTile", { tx: f.x, ty: f.y })).tile === 0) {
        await hook("setTileRaw", { tx: f.x, ty: f.y, tile: T[name] });
        built++;
        break;
      }
    }
  }
  await hook("spawnVillagers", { count: 41 });

  // Army: 120 soldiers, spawned by the hook on walkable tiles (null on a blocked tile: try another).
  const groups = { posts: [], drill: [], yard: [] };
  const spawnAt = async (kind, cx, cy, spread) => {
    for (let t = 0; t < 40; t++) {
      const x = (cx + (rand() - 0.5) * 2 * spread + 0.5) * ts;
      const y = (cy + (rand() - 0.5) * 2 * spread + 0.5) * ts;
      const r = await hook("spawnSoldier", { kind, x, y });
      if (r.id) return r.id;
    }
    return null;
  };
  for (let i = 0; i < 120; i++) {
    const kind = i % 10 === 0 ? "knight" : ["archer", "militia", "spearman"][i % 3];
    const g = i < 30 ? "posts" : i < 90 ? "drill" : "yard";
    const id = g === "posts" ? await spawnAt(kind, tc.x, tc.y, 14) : g === "drill" ? await spawnAt(kind, tc.x - 14, tc.y + 10, 5) : await spawnAt(kind, tc.x + 6, tc.y + 6, 3);
    if (id) groups[g].push(id);
  }
  const soldiers = groups.posts.length + groups.drill.length + groups.yard.length;
  const orderDrill = (toEast) =>
    send({ type: "regimentOrder", unitIds: groups.drill, order: { kind: "move", x: (tc.x + (toEast ? 12 : -14)) * ts, y: (tc.y + 10) * ts, facing: toEast ? 0 : Math.PI, width: 20 } });
  let leg = 0;
  orderDrill(true);
  await sleep(2000);
  await hook("tickStats", { reset: true });

  const t0 = Date.now();
  let skirmished = false;
  while (Date.now() - t0 < SECONDS * 1000) {
    await sleep(500);
    const s = (Date.now() - t0) / 1000;
    if (Math.floor(s / 12) > leg) {
      leg = Math.floor(s / 12);
      orderDrill(leg % 2 === 0);
    }
    if (!skirmished && s >= 20) {
      skirmished = true;
      for (let k = 0; k < 8; k++) await hook("spawnMob", { kind: "orc", tx: tc.x + 16 + (k % 4), ty: tc.y + 4 + Math.floor(k / 4) * 2 });
    }
  }
  const s = await hook("tickStats");
  const byKind = {};
  for (const c of snap.colonists) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
  const top = Object.entries(s.systems).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(", ");
  console.log(`speed-scene: ${SECONDS}s sim, world 128, buildings ${built}, soldiers ${soldiers}/120, colonists ${snap.colonists.length}, mobs ${s.mobs}`);
  console.log(`speed-scene: step avg=${s.avgMs.toFixed(2)}ms p95=${s.p95Ms.toFixed(2)}ms max=${s.maxMs.toFixed(2)}ms samples=${s.samples} rss=${s.rssMb}MB`);
  console.log(`speed-scene: top systems (avg ms/tick): ${top}`);
  console.log(`speed-scene: colonists ${JSON.stringify(byKind)}`);
  ws.close();
}
try {
  await main();
} finally {
  killServer();
  await sleep(300);
  try {
    rmSync(saveDir, { recursive: true, force: true });
  } catch {
    /* temp dir; leave it */
  }
}
// The hook timeouts would keep the process up.
process.exit(0);
