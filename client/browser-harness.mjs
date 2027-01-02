// Shared set-up for the browser checks (client/*-smoke.mjs, like esc-smoke.mjs): builds the client once (or reuses the
// build in SWORN_DIST), boots a private server (scratch COLONY_SAVE_DIR, COLONY_TEST_HOOKS=1) on the given port,
// serves the build on port+1 and opens a headless Chromium at the given size on a fresh Creative game (?server= points
// the page at the private port). Not a test itself. Env: SWORN_WORLD_SIZE / SWORN_WORLD_SEED (default 160 / 42), PW_MODULE_FROM (package.json whose node_modules has
// playwright), PW_CHROME (chromium binary). Never use 8080 / 5173 / 5175.
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, rmSync, createReadStream, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".webp": "image/webp", ".woff2": "font/woff2" };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portFree = (p) => new Promise((res) => { const s = net.createServer(); s.once("error", () => res(false)); s.listen(p, () => s.close(() => res(true))); });

export async function startBrowserGame({ port, width = 1280, height = 800, shotDir }) {
  const webPort = port + 1, SIZE = process.env.SWORN_WORLD_SIZE ?? "160";
  if ([8080, 5173, 5175].includes(port) || [8080, 5173, 5175].includes(webPort)) throw new Error("reserved port");
  for (const p of [port, webPort]) if (!(await portFree(p))) throw new Error(`port ${p} busy`);
  const temps = [];
  let dist = process.env.SWORN_DIST;
  if (!dist) {
    dist = mkdtempSync(path.join(os.tmpdir(), "sworn-dist-")); temps.push(dist);
    execFileSync(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--outDir", dist, "--emptyOutDir", "--logLevel", "warn"], { cwd: path.join(ROOT, "client"), stdio: "inherit" });
  }
  const saveDir = mkdtempSync(path.join(os.tmpdir(), "sworn-browser-saves-")); temps.push(saveDir);
  const tsx = [path.join(ROOT, "server/node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
  const server = spawn(process.execPath, [tsx, path.join(ROOT, "server/src/index.ts")], {
    cwd: path.join(ROOT, "server"),
    env: { SWORN_COACH: "0", ...process.env, PORT: String(port), COLONY_SAVE_DIR: saveDir, COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: SIZE, COLONY_WORLD_SEED: process.env.SWORN_WORLD_SEED ?? "42", COLONY_HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"], detached: true,
  });
  let serverLog = "";
  server.stdout.on("data", (d) => (serverLog += d));
  server.stderr.on("data", (d) => (serverLog += d));
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("server did not start\n" + serverLog)), 120000);
    const iv = setInterval(() => { if (serverLog.includes("listening")) { clearTimeout(t); clearInterval(iv); res(); } }, 200);
  });
  const web = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const file = path.join(dist, url === "/" ? "index.html" : url);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => web.listen(webPort, "127.0.0.1", r));
  let browser;
  const close = async () => {
    try { await browser?.close(); } catch {}
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
      else process.kill(-server.pid, "SIGKILL");
    } catch {}
    try { web.close(); } catch {}
    for (const t of temps) try { rmSync(t, { recursive: true, force: true }); } catch {}
  };
  process.on("exit", () => { try { if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} });

  const PW_FROM = process.env.PW_MODULE_FROM ?? "C:/Users/maxim/projects/auto-loan/package.json";
  const CHROME = process.env.PW_CHROME ?? path.join(os.homedir(), "AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe");
  const { chromium } = createRequire(PW_FROM)("playwright");
  browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width, height } });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e.message)));
  await page.addInitScript((size) => {
    try { localStorage.setItem("sworn.mapSize", size); } catch {}
    const Native = window.WebSocket;
    window.__sent = [];
    window.__recv = {};
    window.WebSocket = class extends Native {
      constructor(...a) {
        super(...a);
        window.__ws = this;
        const send = this.send.bind(this);
        this.send = (data) => {
          try { const m = JSON.parse(data); if (m.type !== "input" && m.type !== "viewport" && m.type !== "requestChunks") window.__sent.push(m); } catch {}
          return send(data);
        };
        this.addEventListener("message", (ev) => {
          if (typeof ev.data !== "string") return;
          let m; try { m = JSON.parse(ev.data); } catch { return; }
          if (m.type === "testHookResult") window.__recv["hook_" + m.op] = m;
          else if (m.cycleProgress !== undefined) window.__snap = { ...window.__snap, ...m }; // a snapshot leaves out what has not changed
        });
      }
    };
  }, SIZE);
  const send = (msg) => page.evaluate((m) => window.__ws.send(JSON.stringify(m)), msg);
  const hook = async (op, extra = {}) => {
    await page.evaluate((op) => { delete window.__recv["hook_" + op]; }, op);
    await send({ type: "testHook", op, ...extra });
    await page.waitForFunction((op) => window.__recv["hook_" + op], op, { timeout: 45000 });
    return page.evaluate((op) => window.__recv["hook_" + op], op);
  };
  await page.goto(`http://127.0.0.1:${webPort}/?mode=${process.env.SWORN_MODE ?? "creative"}&server=${encodeURIComponent(`ws://127.0.0.1:${port}`)}`);
  await page.locator("#menu-start").click();
  await page.locator("#menu-mode").selectOption(process.env.SWORN_MODE ?? "creative");
  await page.locator("#menu-new-go").click();
  await page.waitForFunction(() => window.__ws && window.__ws.readyState === 1, null, { timeout: 120000 });
  await page.waitForFunction(() => { const l = document.getElementById("loading-screen"); const t = document.body.innerText; return (!l || l.hidden || getComputedStyle(l).display === "none") && !/Forging a new world/.test(t); }, null, { timeout: 180000 });
  await sleep(4000);
  // F1: strategy mode stops the day for a player alone; the checks work with it running (SWORN_PLAN_PAUSE=1: as in the game).
  if (process.env.SWORN_PLAN_PAUSE !== "1") await hook("planPause", { on: false });
  const results = [];
  const check = (ok, what) => { results.push({ ok: !!ok, what }); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
  const shot = async (name) => { const f = path.join(shotDir, name); await page.screenshot({ path: f }); console.log("screenshot " + f); return f; };
  const visible = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const cs = getComputedStyle(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden"; }, sel);
  // finish({ exit: false }) closes this game and returns the number of failed checks (a test with several games exits itself).
  const finish = async ({ exit = true } = {}) => {
    check(pageErrors.length === 0, `no page errors ${pageErrors.slice(0, 3).join(" | ")}`);
    await close();
    const bad = results.filter((r) => !r.ok).length;
    console.log(bad ? `${bad} FAILED` : "all passed");
    if (exit) process.exit(bad ? 1 : 0);
    return bad;
  };
  return { page, send, hook, check, shot, visible, finish, close, sleep };
}
