// Scripted test: who may talk to the server (server/src/access.ts, 2026-12-16). Boots its own private servers.
//   1. default: listens on this computer only; another website's page is refused; the normal game page connects
//   2. open to guests: a guest needs the password, plays, but cannot load, save, restart or stop the server
//   3. an open server with no password set makes one up and prints it
// A guest is simulated with a Host header that is not a local name (what a tunnel to this computer sends).
import WebSocket from "ws";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { homedir, networkInterfaces, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT_A ?? 18951);
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(SERVER_DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

async function withServer(env, run) {
  const dir = mkdtempSync(path.join(tmpdir(), "colony-access-"));
  const clean = { ...process.env };
  delete clean.COLONY_HOST; delete clean.SWORN_PASSWORD; delete clean.SWORN_ORIGINS;
  const proc = spawn(process.execPath, [TSX, "src/index.ts"], {
    cwd: SERVER_DIR, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
    detached: process.platform !== "win32", // its own process group: tsx starts the server as a child, and both must go
    env: { ...clean, PORT: String(PORT), COLONY_WORLD_SIZE: "80", COLONY_SAVE_DIR: dir, SWORN_LLM_MODE: "off", ...env },
  });
  const s = { log: "", dir };
  proc.stdout.on("data", (d) => (s.log += d));
  proc.stderr.on("data", (d) => (s.log += d));
  try {
    for (let i = 0; i < 600 && !s.log.includes("[access]"); i++) await sleep(100);
    await run(s);
  } finally {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else try { process.kill(-proc.pid, "SIGKILL"); } catch { /* already gone */ }
    await sleep(500);
  }
}
// Plain request with any Host / Origin (fetch forbids setting them).
const get = (p, { headers = {}, method = "GET", host = "127.0.0.1" } = {}) => new Promise((resolve) => {
  const req = http.request({ host, port: PORT, path: p, method, headers, timeout: 3000 }, (res) => {
    let body = "";
    res.on("data", (d) => (body += d));
    res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
  });
  req.on("timeout", () => req.destroy(new Error("timeout")));
  req.on("error", (e) => resolve({ status: 0, body: String(e), headers: {} }));
  req.end();
});
function open({ query = "", headers = {} } = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/${query}`, { headers });
    const c = { ws, status: 101, got: [], send: (m) => ws.send(JSON.stringify(m)), count: (t) => c.got.filter((m) => m.type === t).length };
    ws.on("message", (raw) => c.got.push(JSON.parse(raw)));
    ws.on("unexpected-response", (_q, res) => { c.status = res.statusCode; resolve(c); ws.terminate(); });
    ws.on("error", () => resolve(c));
    ws.on("open", async () => { for (let i = 0; i < 100 && !c.count("welcome"); i++) await sleep(50); resolve(c); });
  });
}
const GUEST = { Host: "match.example" };
const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal)?.address;

// ---- 1. default ----
await withServer({}, async (s) => {
  result(/\[access\] this computer only/.test(s.log), "default server says it is for this computer only");
  for (const origin of ["http://localhost:5173", "http://127.0.0.1:4000", undefined]) {
    const c = await open({ headers: origin ? { Origin: origin } : {} });
    result(c.count("welcome") === 1, `the game connects from ${origin ?? "a program on this computer"}`);
    c.ws.close();
  }
  for (const origin of ["https://example.com", "http://localhost.example.com", "null", "file://"]) {
    const c = await open({ headers: { Origin: origin } });
    result(c.status === 403 && c.count("welcome") === 0, `a page from ${origin} is refused (${c.status})`);
  }
  const rebound = await open({ headers: { Host: "evil.example:80", Origin: "http://evil.example" } });
  result(rebound.status === 403, `a website whose name points at this computer is refused (${rebound.status})`);
  const saves = await get("/saves", { headers: { Origin: "http://localhost:5173" } });
  result(saves.status === 200 && saves.headers["access-control-allow-origin"] === "http://localhost:5173", "the menu can read the save list");
  const foreign = await get("/saves", { headers: { Origin: "https://example.com" } });
  result(foreign.status === 403 && !foreign.headers["access-control-allow-origin"], `another website cannot read the save list (${foreign.status})`);
  const quit = await get("/quit", { method: "POST", headers: { "X-Colony-Quit": "1", Origin: "https://example.com" } });
  result(quit.status === 403, "another website cannot stop the server");
  if (lan) result((await get("/match", { host: lan })).status === 0, "nothing answers on the network address");
});

// ---- 2. open to guests ----
await withServer({ COLONY_HOST: "0.0.0.0", SWORN_PASSWORD: "correct horse" }, async (s) => {
  result(/open to guests/.test(s.log) && !s.log.includes("correct horse"), "an open server says so without printing the chosen password");
  if (lan) {
    result((await get("/match", { host: lan })).status === 401, "the network address asks for the password");
    result((await get("/match?password=correct%20horse", { host: lan })).status === 200, "and answers with the right one");
  }
  const none = await open({ headers: GUEST });
  const bad = await open({ query: "?password=wrong", headers: GUEST });
  result(none.status === 401 && bad.status === 401, `no password and a wrong one are refused (${none.status}, ${bad.status})`);
  const broken = await new Promise((resolve) => {
    const sock = net.connect(PORT, "127.0.0.1", () => sock.write("GET // HTTP/1.1\r\nHost: match.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"));
    sock.once("data", (d) => { resolve(String(d).split("\r\n")[0]); sock.destroy(); });
    sock.once("error", () => resolve("closed"));
    sock.once("close", () => resolve("closed"));
  });
  result(/ 400 /.test(broken) && (await get("/match?password=correct%20horse", { headers: GUEST })).status === 200, `an address that is none is refused and the server lives on (${broken})`);
  const forwarded = await open({ headers: { "X-Forwarded-For": "203.0.113.5" } });
  result(forwarded.status === 401, `passed on by a proxy under a local name: a guest all the same (${forwarded.status})`);
  const host = await open();
  const guest = await open({ query: "?password=correct%20horse", headers: GUEST });
  result(guest.count("welcome") === 1 && host.count("welcome") === 1, "a guest with the password and the host both get in");
  guest.send({ type: "restart", worldSize: 64 });
  guest.send({ type: "saveGame", slot: "slot1" });
  guest.send({ type: "loadGame", slot: "slot1" });
  await sleep(1500);
  result(guest.count("welcome") === 1 && host.count("welcome") === 1 && guest.count("saveResult") === 0 && !readdirSync(s.dir).includes("slot1.json"), "a guest cannot restart, save or load");
  result(guest.got.some((m) => m.type === "event" && /Only the host/.test(m.text)), "and is told why");
  result((await get("/saves", { headers: GUEST })).status === 403, "a guest cannot list the saves");
  result((await get("/log", { headers: GUEST })).status === 403, "a guest cannot read the server log");
  const log = JSON.parse((await get("/log")).body);
  result(log.lines.some((l) => /server listening/.test(l)) && !log.lines.some((l) => l.includes(homedir())), "the host can, without the home folder in it");
  result((await get("/quit", { method: "POST", headers: { ...GUEST, "X-Colony-Quit": "1" } })).status === 403, "a guest cannot stop the server");
  const welcomes = host.count("welcome");
  host.send({ type: "saveGame", slot: "slot1" });
  await sleep(1500);
  result(host.got.some((m) => m.type === "saveResult" && m.ok), "the host can save");
  guest.send({ type: "listSaves" }); host.send({ type: "listSaves" });
  await sleep(700);
  const list = (c) => c.got.findLast((m) => m.type === "saveList")?.saves;
  result(list(guest)?.length === 0 && list(host)?.length === 1, "a guest's settings window opens without the host's saves");
  // A big world is being made: only the host may stop it.
  host.send({ type: "restart", worldSize: 512 });
  for (let i = 0; i < 50 && !host.count("loadProgress"); i++) await sleep(20);
  guest.send({ type: "cancelLoad" });
  for (let i = 0; i < 600 && host.count("welcome") === welcomes; i++) await sleep(100);
  result(!host.got.some((m) => m.type === "loadProgress" && m.stage === "cancelled") && host.count("welcome") > welcomes, "a guest cannot stop the host's new world");
  // Messages that are none: they may cost the sender the connection, never the server.
  for (const junk of ["null", "7", '"x"', "[]", "{", '{"type":"setTile"}', '{"type":"chat","text":{}}', '{"type":"setTile","tileX":{},"tileY":null,"tile":"x"}', "x".repeat(5 * 1024 * 1024)]) {
    const bad = await open({ query: "?password=correct%20horse", headers: GUEST });
    bad.ws.on("error", () => {});
    bad.ws.send(junk);
    await sleep(300);
    bad.ws.close();
  }
  const alive = await get("/match?password=correct%20horse", { headers: GUEST }).catch(() => null);
  result(alive?.status === 200 && host.ws.readyState === 1, "broken and oversized messages from a guest do not stop the server");
  for (let i = 0; i < 12; i++) await get("/match?password=x", { headers: GUEST });
  result((await get("/match?password=correct%20horse", { headers: GUEST })).status === 429, "guessing is stopped after 10 wrong passwords");
  result((await open()).count("welcome") === 1, "which does not lock the host out");
  host.ws.close(); guest.ws.close();
});

// ---- 3. made-up password ----
await withServer({ COLONY_HOST: "0.0.0.0" }, async (s) => {
  const code = /match password: (\S+)/.exec(s.log)?.[1] ?? "";
  result(code.length === 10, "an open server without a password makes one up and prints it");
  const guest = await open({ query: `?password=${code}`, headers: GUEST });
  result(guest.count("welcome") === 1, "and it works");
  guest.ws.close();
});

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
