// Phase speed record: server step time on a COPY of slot1 (the real file is only read). Usage: node scripts/speed-slot1.mjs <repo> [save]
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const ROOT = process.argv[2];
const require = createRequire(path.join(ROOT, "server", "package.json"));
const WebSocket = require("ws");
const SERVER = path.join(ROOT, "server");
const TSX = [path.join(SERVER, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "node_modules/tsx/dist/cli.mjs")].find(existsSync);
const PORT = 31990;
const dir = mkdtempSync(path.join(tmpdir(), "step-slot1-"));
copyFileSync(process.argv[3] ?? "C:/Users/maxim/sworn-saves/slot1.json", path.join(dir, "slot1.json"));
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: dir, COLONY_AUTOSAVE: "0" };
const proc = spawn(process.execPath, [TSX, "src/index.ts"], { cwd: SERVER, env, stdio: "ignore", windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let ws;
  for (let i = 0; i < 120; i++) {
    try { ws = new WebSocket(`ws://localhost:${PORT}/?delta=1`); await new Promise((ok, no) => { ws.on("open", ok); ws.on("error", no); }); break; } catch { ws = null; await sleep(500); }
  }
  const waiters = [];
  ws.on("message", (raw) => { const m = JSON.parse(raw); for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); } });
  const send = (m) => ws.send(JSON.stringify(m));
  const wait = (pred, ms = 180000) => new Promise((resolve, reject) => { waiters.push({ pred, resolve }); setTimeout(() => reject(new Error("timeout")), ms); });
  const hook = (op, data = {}) => { const p = wait((m) => m.type === "testHookResult" && m.op === op); send({ type: "testHook", op, ...data }); return p; };
  send({ type: "join" });
  await sleep(2000);
  const t0 = Date.now();
  send({ type: "loadGame", slot: "slot1" });
  await wait((m) => m.type === "event" && /Game loaded/.test(m.text ?? ""));
  console.log(`load ${Date.now() - t0} ms`);
  await sleep(3000);
  await hook("tickStats", { reset: true });
  await sleep(60000);
  const s = await hook("tickStats");
  console.log(`slot1 copy, 60 s: samples=${s.samples} avg=${s.avgMs.toFixed(2)}ms p95=${s.p95Ms.toFixed(2)}ms max=${s.maxMs.toFixed(2)}ms mobs=${s.mobs}`);
  ws.close();
} finally {
  proc.kill();
  await sleep(1000);
  rmSync(dir, { recursive: true, force: true });
}
