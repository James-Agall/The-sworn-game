// Scripted test: a hero caught inside a building (built over an edge of their body, or finished around them on a
// site they walked onto) is pushed out and can walk again. Own private server. Run: `node unstick-test.mjs`.
import WebSocket from "ws";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 20631);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(SERVER_DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "128", COLONY_SAVE_DIR: mkdtempSync(path.join(tmpdir(), "unstick-")) };
const proc = spawn(process.execPath, [TSX, "src/index.ts"], { cwd: SERVER_DIR, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
proc.stdout.on("data", (d) => (log += d));
proc.stderr.on("data", (d) => (log += d));
const kill = () => {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill("SIGKILL");
  } catch {
    /* already gone */
  }
};

try {
  for (let i = 0; i < 900; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/saves`)).ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let welcome, snap;
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot") snap = { ...snap, ...m };
    for (const w of waiters.slice()) if (w.pred(m)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(m));
  });
  await new Promise((r) => ws.on("open", r));
  while (!welcome || !snap) await sleep(50);
  const send = (m) => ws.send(JSON.stringify(m));
  const hook = (op, data = {}) =>
    new Promise((resolve, reject) => {
      waiters.push({ pred: (m) => m.type === "testHookResult" && m.op === op, resolve });
      send({ type: "testHook", op, ...data });
      setTimeout(() => reject(new Error(`timeout on ${op}`)), 30000);
    });
  send({ type: "join" });
  await hook("ignorePlayers", { value: true });
  await sleep(500);
  const ts = welcome.tileSize;
  const me = () => snap.players.find((p) => p.id === welcome.id) ?? snap.players[0];
  const HOUSE = 13;
  // A cleared 7x7 patch well away from the Town Center.
  const cx = Math.floor(me().x / ts) + 12, cy = Math.floor(me().y / ts) + 12;
  const clear = async () => {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) await hook("setTileRaw", { tx: cx + dx, ty: cy + dy, tile: 0 });
  };
  const walk = async (dx, dy) => {
    const from = { x: me().x, y: me().y };
    send({ type: "input", dx, dy });
    await sleep(500);
    send({ type: "input", dx: 0, dy: 0 });
    await sleep(150);
    return Math.hypot(me().x - from.x, me().y - from.y);
  };
  // Does the hero's body (half size 10) overlap tile (tx, ty)?
  const overlaps = (tx, ty) => me().x + 10 > tx * ts && me().x - 10 < (tx + 1) * ts && me().y + 10 > ty * ts && me().y - 10 < (ty + 1) * ts;

  await clear();
  await hook("teleportPlayer", { x: cx * ts - 5, y: (cy + 0.5) * ts });
  await hook("setTileRaw", { tx: cx, ty: cy, tile: HOUSE });
  await sleep(300);
  result(!overlaps(cx, cy), `built over the hero's edge: pushed clear (at ${Math.round(me().x)},${Math.round(me().y)})`);
  result((await walk(-1, 0)) > 8, "built over the hero's edge: can walk away");

  await clear();
  await hook("teleportPlayer", { x: (cx + 0.5) * ts, y: (cy + 0.5) * ts });
  await hook("setTileRaw", { tx: cx, ty: cy, tile: HOUSE });
  await sleep(300);
  result(!overlaps(cx, cy), "building finished around the hero: pushed out");
  result(Math.hypot(me().x - (cx + 0.5) * ts, me().y - (cy + 0.5) * ts) <= ts * 1.5, "pushed to the nearest free spot, not far off");

  await clear();
  await hook("teleportPlayer", { x: (cx + 0.5) * ts, y: (cy + 0.5) * ts });
  await sleep(300);
  result(Math.abs(me().x - (cx + 0.5) * ts) < 1 && Math.abs(me().y - (cy + 0.5) * ts) < 1, "on open ground the hero is left where they stand");
  ws.close();
} catch (err) {
  result(false, `${err.message}\n${log.slice(-2000)}`);
} finally {
  kill();
  process.exit(fails ? 1 : 0);
}
