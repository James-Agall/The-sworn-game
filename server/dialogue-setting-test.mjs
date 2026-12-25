// Q5.2: the Local NPC dialogue setting is kept between launches; GET /dialogue says whether Ollama and the model are
// there; without Ollama a villager still talks in written lines. Private port and save folder.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import WebSocket from "ws";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = Number(process.env.PORT ?? 31983);
assert.notEqual(port, 8080);
const saves = mkdtempSync(path.join(tmpdir(), "sworn-dialogue-"));
const url = `http://127.0.0.1:${port}/dialogue`;
const set = (mode, headers = { "X-Colony-Quit": "1" }) => fetch(`${url}?mode=${mode}`, { method: "POST", headers });
let tags = { models: [{ name: "other:1b" }] };
const stub = createServer((_q, res) => res.end(JSON.stringify(tags)));
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const ollama = `http://127.0.0.1:${stub.address().port}`;
let proc, log = "";
async function boot() {
  const env = { ...process.env, PORT: String(port), COLONY_SAVE_DIR: saves, COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "80", COLONY_WORLD_SEED: "13", SWORN_LLM_URL: ollama };
  delete env.SWORN_LLM_MODE;
  proc = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: import.meta.dirname, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  for (const s of [proc.stdout, proc.stderr]) s.on("data", (d) => (log += d));
  for (let i = 0; i < 400; i++) { try { return await (await fetch(url)).json(); } catch { await sleep(50); } }
  throw Error("no server: " + log.slice(-1500));
}
const stop = async () => { const gone = new Promise((r) => proc.once("exit", r)); proc.kill(); await gone; };
try {
  let s = await boot();
  assert.deepEqual([s.mode, s.ollama, s.hasModel], ["off", true, false]);
  tags = { models: [{ name: s.model }] };
  assert.equal((await (await fetch(url)).json()).hasModel, true);
  console.log("PASS Ollama found, first without the model, then with it");
  assert.equal((await set("talk", {})).status, 403);
  assert.equal((await fetch(url, { method: "POST", headers: { "X-Colony-Quit": "1", Origin: "http://evil.example" } })).status, 403);
  assert.equal((await (await set("talk")).json()).mode, "talk");
  assert.equal(JSON.parse(readFileSync(path.join(saves, "options.json"), "utf8")).dialogue, "talk");
  await stop();
  s = await boot();
  assert.equal(s.mode, "talk");
  assert.deepEqual((await (await fetch(`http://127.0.0.1:${port}/saves`)).json()).saves, []);
  console.log("PASS the setting is kept after a restart, and its file is not taken for a save");

  stub.closeAllConnections(); await new Promise((r) => stub.close(r));
  s = await (await fetch(url)).json();
  assert.deepEqual([s.mode, s.ollama], ["talk", false]);
  const got = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.on("message", (raw) => got.push(JSON.parse(raw)));
  const wait = async (find) => { for (let i = 0; i < 500; i++) { const m = got.find(find); if (m) return m; await sleep(20); } throw Error("timed out: " + find + log.slice(-800)); };
  await wait((m) => m.type === "snapshot");
  const hook = async (op, args = {}) => { got.length = 0; ws.send(JSON.stringify({ type: "testHook", op, ...args })); return wait((m) => m.type === "testHookResult" && m.op === op); };
  await hook("setRaids", { enabled: false });
  await hook("homestead", { clearThreats: true });
  await hook("peopleState", { clear: true, spawn: 1 });
  const c = (await hook("village", { name: true })).named[0];
  const tc = (await hook("constructionState")).townCenters[0];
  const x = (tc.x + 4.5) * 32, y = (tc.y + 0.5) * 32;
  await hook("village", { place: { id: c.id, x, y } });
  await hook("teleportPlayer", { x, y: y + 32 });
  got.length = 0;
  ws.send(JSON.stringify({ type: "testHook", op: "heroLife", interact: true }));
  const line = (await wait((m) => m.type === "dialogue" && m.dialogue)).dialogue.text;
  assert.ok(line.length > 3, line);
  console.log(`PASS with Ollama stopped: not found, and the villager says "${line.slice(0, 60)}"`);
  ws.close();
} finally {
  await stop().catch(() => {});
  stub.close();
  rmSync(saves, { recursive: true, force: true });
}
process.exit(0);
