// Scripted test: building from strategy view. In strategy view (setView) buildings reach as far as wall blueprints
// (40 tiles of the hero or a Town Center), outside that and in adventure view every refusal says why, and trees are
// not cleared from afar. Own private server. Run: `node strategy-build-test.mjs`.
import WebSocket from "ws";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 20632);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(SERVER_DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "256", COLONY_SAVE_DIR: mkdtempSync(path.join(tmpdir(), "sbuild-")) };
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
  let events = [];
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot") snap = { ...snap, ...m };
    else if (m.type === "event") events.push(m.text);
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
  await hook("setStock", { stock: { wood: 2000, rock: 2000, iron: 200 } });
  await hook("setInstantBuild", { enabled: true });
  const TREE = 2, WALL = 1;
  const hx = Math.floor(me().x / ts), hy = Math.floor(me().y / ts);
  const clear = async (tx, ty) => {
    for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) await hook("setTileRaw", { tx: tx + dx, ty: ty + dy, tile: 0 });
  };
  const send2 = async (msg) => {
    events = [];
    send(msg);
    await sleep(500);
  };
  const near = { tx: hx + 10, ty: hy + 10 }, far = { tx: hx + 70, ty: hy };
  await clear(near.tx, near.ty);
  await clear(far.tx, far.ty);
  await sleep(2100);

  await send2({ type: "setTile", tileX: near.tx, tileY: near.ty, tile: HOUSE });
  result((await hook("getTile", { tx: near.tx, ty: near.ty })).tile !== HOUSE, "adventure view: no house 10 tiles away");
  result(events.some((t) => /Too far: walk within 2 tiles/.test(t)), `adventure view: says why (${events.join(" | ")})`);

  send({ type: "setView", x: hx, y: hy, halfW: 30, halfH: 20, strategy: true });
  await sleep(300);
  await send2({ type: "setTile", tileX: near.tx, tileY: near.ty, tile: HOUSE });
  result((await hook("getTile", { tx: near.tx, ty: near.ty })).tile === HOUSE, "strategy view: house 10 tiles away goes up");

  await send2({ type: "setTile", tileX: far.tx, tileY: far.ty, tile: HOUSE });
  result((await hook("getTile", { tx: far.tx, ty: far.ty })).tile === 0, "strategy view: no house 70 tiles away");
  result(events.some((t) => /within 40 tiles/.test(t)), "strategy view: says why it is too far");

  await sleep(2100); // the same reason is told once every two seconds
  await send2({ type: "placeStructure", tile: WALL, tiles: [far.tx, far.ty] });
  result(events.some((t) => /within 40 tiles/.test(t)), "walls too far: says why");
  await send2({ type: "zoneEdit", op: "paint", kind: "stockpile", tiles: [far.tx, far.ty] });
  result(events.some((t) => /zones are/.test(t)), "zones too far: says why");

  await sleep(2100);
  await hook("setTileRaw", { tx: near.tx - 1, ty: near.ty, tile: TREE });
  await send2({ type: "setTile", tileX: near.tx - 1, tileY: near.ty, tile: 0 });
  result((await hook("getTile", { tx: near.tx - 1, ty: near.ty })).tile === TREE, "strategy view: a tree is not cleared from afar");

  await send2({ type: "setTile", tileX: near.tx, tileY: near.ty, tile: 0 });
  result((await hook("getTile", { tx: near.tx, ty: near.ty })).tile === 0, "strategy view: your own house can be demolished from afar");
  ws.close();
} catch (err) {
  result(false, `${err.message}\n${log.slice(-2000)}`);
} finally {
  kill();
  process.exit(fails ? 1 : 0);
}
