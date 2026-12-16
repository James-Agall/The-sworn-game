#!/usr/bin/env node
// Frame-rate check in a real Chrome, uncapped (vsync off), on a PRIVATE server and client: never the live ports or saves.
//   node scripts/perf-fps.mjs [checkout dir] [soldiers]
// Builds that checkout's client into a temp folder, creates a new world through the menu, then measures 10 s of frames
// in the starting town, again with a crowd of soldiers beside it, and with that crowd on the march. 100 fps means frames of 10 ms or less. Where the
// PERF_PROFILE=1 also lists the functions that cost most in the crowd (ms per second of play).
// browser or screen caps the rate (see the blank-page figure), read busyMsPerFrame: main-thread time used per frame.
import WebSocket from "ws";
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(process.argv[2] ?? HERE);
const CROWD = Number(process.argv[3] ?? 600);
const SERVER_PORT = Number(process.env.PERF_PORT ?? 31801), PAGE_PORT = SERVER_PORT + 1, DEBUG_PORT = SERVER_PORT + 2;
if ([SERVER_PORT, PAGE_PORT, DEBUG_PORT].some((p) => [8080, 5173, 5175].includes(p))) throw new Error("refusing a reserved port");
const CHROME = process.env.CHROME ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const modules = [path.join(ROOT, "node_modules"), path.join(HERE, "node_modules")].find((p) => existsSync(path.join(p, "vite")));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The client build, saves and browser profile are removed on exit; screenshots are kept.
const made = [];
const temp = (name) => { const dir = mkdtempSync(path.join(tmpdir(), name)); if (!name.includes("shot")) made.push(dir); return dir; };
process.on("exit", () => { for (const dir of made) try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });

const dist = temp("perf-dist-");
const build = spawnSync(process.execPath, [path.join(modules, "vite/bin/vite.js"), "build", "--outDir", dist, "--emptyOutDir", ...(process.env.PERF_PROFILE ? ["--minify", "false"] : [])], { cwd: path.join(ROOT, "client"), encoding: "utf8" });
if (build.status !== 0) throw new Error("client build failed\n" + build.stderr);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const pages = createServer((req, res) => {
  let file = path.join(dist, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(PAGE_PORT);

const server = spawn(process.execPath, [path.join(modules, "tsx/dist/cli.mjs"), "src/index.ts"], {
  cwd: path.join(ROOT, "server"), stdio: "ignore",
  env: { ...process.env, PORT: String(SERVER_PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SEED: "42", COLONY_SAVE_DIR: temp("perf-save-"), SWORN_LLM_MODE: "off" },
});
const chrome = spawn(CHROME, [
  ...(process.env.PERF_HEADED ? ["--start-maximized"] : ["--headless=new"]), `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${temp("perf-chrome-")}`, "--window-size=1920,1080",
  "--disable-gpu-vsync", "--disable-frame-rate-limit", "--use-angle=d3d11", "--force-high-performance-gpu", "--force_high_performance_gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--no-first-run", "about:blank",
], { stdio: "ignore" });
const killTree = (p) => { if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" }); else p.kill("SIGKILL"); };

async function until(what, fn, ms = 90000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { try { const v = await fn(); if (v) return v; } catch { /* not yet */ } }
  throw new Error("timed out waiting for " + what);
}

try {
  await until("the server", async () => (await fetch(`http://localhost:${SERVER_PORT}/saves`)).ok);
  const target = await until("Chrome", async () => (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((t) => t.type === "page"));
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
  await send("Runtime.enable");
  await send("Page.enable");
  const blank = await run(`new Promise((done) => { let n = 0; const end = performance.now() + 3000; const f = (t) => { n++; t < end ? requestAnimationFrame(f) : done(Math.round(n / 3)); }; requestAnimationFrame(f); })`);
  console.log("blank page (the harness ceiling): " + blank + " fps");
  await send("Page.navigate", { url: `http://localhost:${PAGE_PORT}/?server=ws://localhost:${SERVER_PORT}&perf=1` });
  await until("the menu", () => run(`!!document.getElementById('menu-start') && !document.getElementById('menu-start').disabled`));
  // The perf overlay appears once the game itself is running; then give chunks and art time to load.
  // The buttons can be there before they are wired up, so press New Game, then Create World, until it takes.
  const started = await until("the game to start", async () => {
    if (await run(`[...document.querySelectorAll('pre')].some((p) => p.textContent.startsWith('frame '))`)) return true;
    await run(`(() => { const go = document.getElementById('menu-new-go'); if (go?.offsetParent) go.click(); else document.getElementById('menu-start')?.click(); })()`);
    await sleep(2000);
    return false;
  }, 180000).catch(() => false);
  if (!started) {
    const shot = path.join(temp("perf-shot-"), "stuck.png");
    writeFileSync(shot, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
    throw new Error("the game never started; screenshot " + shot);
  }
  await sleep(20000);
  const picture = path.join(temp("perf-shot-"), "game.png");
  writeFileSync(picture, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
  console.log("screenshot: " + picture);

  await send("Performance.enable");
  const metrics = async () => Object.fromEntries((await send("Performance.getMetrics")).result.metrics.map((m) => [m.name, m.value]));
  const measure = async (label) => {
    const before = await metrics();
    const frames = await run(`new Promise((done) => { const g = []; let last = performance.now(); const end = last + 10000;
      const f = (t) => { g.push(t - last); last = t; t < end ? requestAnimationFrame(f) : done(g.slice(1)); }; requestAnimationFrame(f); })`);
    const after = await metrics();
    // Main-thread time actually used per frame, whatever the screen or browser caps the rate at.
    const perFrame = (k) => +(((after[k] - before[k]) * 1000) / frames.length).toFixed(2);
    const busy = { busyMsPerFrame: perFrame("TaskDuration"), scriptMsPerFrame: perFrame("ScriptDuration") };
    const s = [...frames].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    const r = { scene: label, fps: Math.round(1000 / avg), avgMs: +avg.toFixed(2), p95Ms: +at(0.95).toFixed(2), p99Ms: +at(0.99).toFixed(2), ...busy };
    console.log(JSON.stringify(r));
    const overlay = await run(`[...document.querySelectorAll('pre')].map((p) => p.textContent).find((t) => t.startsWith('frame ')) ?? ''`);
    console.log(overlay);
    return r;
  };
  console.log("gpu: " + await run(`(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`));
  await measure("town");

  const hooks = new WebSocket(`ws://localhost:${SERVER_PORT}`, { maxPayload: 256 * 1024 * 1024 });
  const waiting = [];
  let welcome, snap;
  hooks.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot" && m.townCenters) snap = m;
    else if (m.type === "testHookResult") waiting.shift()?.(m);
  });
  await new Promise((r) => hooks.on("open", r));
  await until("the world", () => welcome && snap);
  const hook = (op, data) => new Promise((resolve) => { waiting.push(resolve); hooks.send(JSON.stringify({ type: "testHook", op, ...data })); });
  await hook("setRaids", { enabled: false });
  const tc = snap.townCenters[0], ts = welcome.tileSize;
  let spawned = 0;
  const ids = [];
  for (let k = 0; spawned < CROWD && k < CROWD * 30; k++) {
    const r = await hook("spawnSoldier", { kind: k % 5 === 0 ? "archer" : "militia", x: (tc.x - 20 + (k % 40) + 0.5) * ts, y: (tc.y - 12 + (Math.floor(k / 40) % 30) + 0.5) * ts });
    if (r.id) { spawned++; ids.push(r.id); }
  }
  await sleep(8000);
  console.log("soldiers spawned: " + spawned);
  await measure("crowd");
  const crowdPicture = path.join(temp("perf-shot-"), "crowd.png");
  writeFileSync(crowdPicture, Buffer.from((await send("Page.captureScreenshot")).result.data, "base64"));
  console.log("screenshot: " + crowdPicture);
  // The same soldiers walking across the view: what moves and changes places costs the most to draw.
  hooks.send(JSON.stringify({ type: "join" }));
  hooks.send(JSON.stringify({ type: "regimentOrder", unitIds: ids, order: { kind: "move", x: (tc.x + 12) * ts, y: (tc.y + 8) * ts, facing: 0, width: 30 } }));
  await sleep(1500);
  await measure("march");
  if (process.env.PERF_PROFILE) {
    await send("Profiler.enable");
    await send("Profiler.setSamplingInterval", { interval: 250 });
    await send("Profiler.start");
    await sleep(8000);
    const { profile } = (await send("Profiler.stop")).result;
    const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map();
    for (const n of profile.nodes) for (const k of n.children ?? []) parent.set(k, n.id);
    const self = new Map(), total = new Map(), name = (id) => { const f = nodes.get(id).callFrame; return `${f.functionName || "(anonymous)"}:${f.lineNumber + 1}`; };
    profile.samples.forEach((id, i) => {
      const ms = profile.timeDeltas[i] / 8000, seen = new Set();
      self.set(name(id), (self.get(name(id)) ?? 0) + ms);
      for (let k = id; k; k = parent.get(k)) if (!seen.has(name(k))) { seen.add(name(k)); total.set(name(k), (total.get(name(k)) ?? 0) + ms); }
    });
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `  ${v.toFixed(1).padStart(6)} ${k}`).join("\n");
    console.log("ms per second, own time:\n" + top(self, 35) + "\nwith what it calls:\n" + top(total, 60));
  }
  console.log("page errors: " + (errors.length ? errors.slice(0, 5).join(" | ") : "none"));
  hooks.close();
  cdp.close();
} finally {
  killTree(chrome);
  killTree(server);
  pages.close();
}
process.exit(0);
