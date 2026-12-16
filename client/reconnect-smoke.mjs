// Browser check of the connection notice (client/src/connection.ts): node client/reconnect-smoke.mjs [screenshot dir]
// Builds the client into a temp folder, runs a private server behind a small relay that can be cut, and plays it in a
// headless Chrome: start a game, walk, cut the line, see the notice, restore it, be back in the same place; then restart
// the server and be sent to the menu instead of into its new world. Never the live ports or saves.
import WebSocket from "ws";
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv[2];
const BASE = Number(process.env.SMOKE_PORT ?? 31821), [SERVER, RELAY, PAGE, DEBUG] = [BASE, BASE + 1, BASE + 2, BASE + 3];
const CHROME = process.env.CHROME ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const made = [], procs = [];
const temp = (name) => { const d = mkdtempSync(path.join(tmpdir(), name)); made.push(d); return d; };
const killTree = (p) => { if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" }); else p.kill("SIGKILL"); };
process.on("exit", () => {
  for (const p of procs) killTree(p);
  for (const d of made) try { rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
});
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
async function until(what, fn, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { try { const v = await fn(); if (v) return v; } catch { /* not yet */ } }
  throw new Error("timed out waiting for " + what);
}

const dist = temp("reconnect-dist-"), saves = temp("reconnect-saves-");
const build = spawnSync(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--outDir", dist, "--emptyOutDir"], { cwd: path.join(ROOT, "client"), encoding: "utf8" });
if (build.status !== 0) throw new Error("client build failed\n" + build.stderr);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
createServer((req, res) => {
  let file = path.join(dist, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(PAGE, "127.0.0.1");

const startServer = async () => {
  const p = spawn(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), "src/index.ts"], {
    cwd: path.join(ROOT, "server"), stdio: "ignore", windowsHide: true,
    env: { ...process.env, PORT: String(SERVER), COLONY_WORLD_SIZE: "160", COLONY_WORLD_SEED: "42", COLONY_SAVE_DIR: saves, SWORN_LLM_MODE: "off" },
  });
  procs.push(p);
  await until("the server", async () => (await fetch(`http://127.0.0.1:${SERVER}/saves`)).ok);
  return p;
};
let up = true;
const lines = new Set();
net.createServer((from) => {
  if (!up) return from.destroy();
  const to = net.connect(SERVER, "127.0.0.1");
  for (const s of [from, to]) { lines.add(s); s.on("error", () => {}); s.on("close", () => { lines.delete(s); from.destroy(); to.destroy(); }); }
  from.pipe(to).pipe(from);
}).listen(RELAY, "127.0.0.1");
const cut = () => { up = false; for (const s of lines) s.destroy(); };

try {
  const server = await startServer();
  procs.push(spawn(CHROME, ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${temp("reconnect-chrome-")}`, "--window-size=1280,800", "--disable-background-timer-throttling"], { stdio: "ignore" }));
  const target = await until("Chrome", async () => (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find((t) => t.type === "page"));
  const cdp = new WebSocket(target.webSocketDebuggerUrl, { maxPayload: 64 * 1024 * 1024 });
  await new Promise((r) => cdp.on("open", r));
  const pending = new Map(), errors = [];
  let next = 1;
  cdp.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.id) pending.get(m.id)?.(m);
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve) => { const id = next++; pending.set(id, resolve); cdp.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const shot = async (name) => { if (SHOTS) writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from((await send("Page.captureScreenshot")).result.data, "base64")); };
  const notice = () => run(`document.getElementById('connection-lost').hidden ? '' : document.getElementById('connection-title').textContent`);
  await send("Runtime.enable");
  await send("Page.enable");
  // Reads what the server tells the page: how many welcomes, and where the hero is.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__t = { welcomes: 0, restarts: 0, id: null, me: null };
    const Native = WebSocket;
    window.WebSocket = class extends Native {
      constructor(...a) { super(...a); this.addEventListener('message', (e) => { const m = JSON.parse(e.data);
        if (m.type === 'welcome') { __t.welcomes++; __t.id = m.id; __t.me = null; }
        if (m.type === 'snapshot') { const p = (m.players ?? []).find((p) => p.id === __t.id); if (p) __t.me = { x: p.x, y: p.y }; } }); }
      send(d) { if (d.includes('"restart"')) __t.restarts++; super.send(d); }
    };` });
  const begin = async () => {
    await send("Page.navigate", { url: `http://localhost:${PAGE}/?server=ws://localhost:${RELAY}` });
    await until("the game", async () => {
      if (await run(`__t.welcomes > 1 && !!__t.me`)) return true;
      await run(`(() => { const go = document.getElementById('menu-new-go'); if (go?.offsetParent) go.click(); else document.getElementById('menu-start')?.click(); })()`);
      await sleep(1500);
    }, 120000);
  };
  await begin();
  await sleep(4000);
  // The character creator of a new game is closed first, else it takes the keys.
  await run(`document.querySelector('[id*=creator] button[class*=close], #character-creator .cc-confirm')?.click()`);
  const start = await run(`__t.me`);
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const [key, code, vk] of [["d", "KeyD", 68], ["s", "KeyS", 83], ["a", "KeyA", 65]]) {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
    await sleep(2000);
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await sleep(400);
    if (dist2(await run(`__t.me`), start) > 150) break;
  }
  const left = await run(`__t.me`), before = await run(`__t.welcomes`), restarts = await run(`__t.restarts`);
  result(dist2(left, start) > 100, `the hero walked ${Math.round(dist2(left, start))} px`);
  result((await notice()) === "", "no notice while connected");

  cut();
  await sleep(1500);
  result((await notice()) === "Connection lost", `cutting the line shows: "${await notice()}"`);
  await shot("1-lost");
  await sleep(4000);
  result((await notice()) === "Connection lost", "and it stays while the line is down");
  up = true;
  await until("the game to come back", async () => (await run(`__t.welcomes`)) > before && (await run(`!!__t.me`)), 20000);
  await sleep(1500);
  const back = await run(`__t.me`);
  result((await notice()) === "" && dist2(back, left) < 5, `back by itself, ${dist2(back, left).toFixed(1)} px from where the hero stood`);
  result((await run(`__t.restarts`)) === restarts, "coming back does not make a new world");
  await shot("2-back");

  const welcomes = await run(`__t.welcomes`);
  killTree(server);
  await sleep(1500);
  result((await notice()) === "Connection lost", "stopping the server shows the notice");
  await startServer();
  await until("the restart notice", async () => (await notice()) === "The game was restarted", 20000).catch(() => {});
  result((await notice()) === "The game was restarted", `a restarted server: "${await notice()}"`);
  await sleep(3000);
  result((await run(`__t.welcomes`)) === welcomes, "the page does not join the restarted server's new world");
  await shot("3-restarted");
  await run(`document.getElementById('connection-menu').click()`);
  await until("the menu", () => run(`!!document.getElementById('menu-start')?.offsetParent`), 20000);
  result(true, "Main Menu goes to the menu");
  result(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
} catch (err) {
  result(false, err.stack);
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
