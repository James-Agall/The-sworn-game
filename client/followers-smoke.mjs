#!/usr/bin/env node
// Companions 2026-11-29 (COMPANIONS-2026-11-29.md): browser check of "Follow me". In a Creative game (raids off) three
// soldiers and a Keep hero stand beside the hero; a box drag selects them, the adventure command bar's "Follow me"
// makes them follow (the button then reads "Stop following"), the hero walks east and they keep up behind it, stop
// when it stops; the hero sheet's hero tab shows the toggle. Screenshots (1280x800) in <out>.
// Not part of `npm test`: it needs Playwright + a Chromium from outside the repo.
//   node client/followers-smoke.mjs --out <scratch dir> [--port 32470] [--no-build]
// Env: PW_MODULE_FROM (package.json whose node_modules has playwright), PW_CHROME (chromium binary).
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, createReadStream, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", mkdtempSync(path.join(os.tmpdir(), "followers-smoke-"))));
const PORT = Number(arg("port", "32470"));
const WEB_PORT = PORT + 1;
const SKIP_BUILD = args.includes("--no-build");
const PW_FROM = process.env.PW_MODULE_FROM ?? "/home/james/projects/auto-loan-ff-release/package.json";
const CHROME = process.env.PW_CHROME ??
  "/tmp/claude-1000/-home-james/e750a2dc-86fa-43ba-992d-dfa7a0e3a701/scratchpad/pw-browsers/chromium-1234/chrome-linux64/chrome";
if ([8080, 5173, 5175].includes(PORT) || [8080, 5173, 5175].includes(WEB_PORT)) throw new Error("reserved port");
mkdirSync(OUT, { recursive: true });

const portFree = (p) => new Promise((res) => { const s = net.createServer(); s.once("error", () => res(false)); s.listen(p, () => s.close(() => res(true))); });
for (const p of [PORT, WEB_PORT]) if (!(await portFree(p))) throw new Error(`port ${p} busy`);

const DIST = path.join(OUT, "dist");
if (!SKIP_BUILD) {
  execFileSync(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--outDir", DIST, "--emptyOutDir", "--logLevel", "warn"], {
    cwd: path.join(ROOT, "client"), stdio: "inherit", env: { ...process.env, VITE_SERVER_URL: `ws://localhost:${PORT}` },
  });
}

// --- private server -------------------------------------------------------------------------------------------
const saveDir = mkdtempSync(path.join(os.tmpdir(), "followers-smoke-saves-"));
const tsx = [path.join(ROOT, "server/node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const server = spawn(process.execPath, [tsx, path.join(ROOT, "server/src/index.ts")], {
  cwd: path.join(ROOT, "server"),
  env: { ...process.env, PORT: String(PORT), COLONY_SAVE_DIR: saveDir, COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "160", COLONY_WORLD_SEED: "42", COLONY_HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"], detached: true,
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error("server did not start\n" + serverLog)), 120000);
  const iv = setInterval(() => { if (serverLog.includes("listening")) { clearTimeout(t); clearInterval(iv); res(); } }, 200);
});

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".webp": "image/webp", ".woff2": "font/woff2" };
const web = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIST, url === "/" ? "index.html" : url);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(WEB_PORT, "127.0.0.1", r));
const cleanup = () => {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-server.pid, "SIGKILL");
  } catch {}
  try { web.close(); } catch {}
};
process.on("exit", cleanup);

// --- browser ----------------------------------------------------------------------------------------------------
const { chromium } = createRequire(PW_FROM)("playwright");
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e.message)));
await page.addInitScript(() => {
  try { localStorage.setItem("sworn.mapSize", "160"); } catch {}
  const Native = window.WebSocket;
  window.__sent = [];
  window.__recv = { tileUpdates: [] };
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
        if (m.type === "tileUpdate") window.__recv.tileUpdates.push([m.tileX, m.tileY, m.tile]);
        if (m.type === "testHookResult") window.__recv["hook_" + m.op] = m;
        if (m.life) window.__lastBubbles = m.life.villageBubbles ?? [];
      });
    }
  };
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (ok, what) => { results.push({ ok: !!ok, what }); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const send = (msg) => page.evaluate((m) => window.__ws.send(JSON.stringify(m)), msg);
const hook = async (op, extra = {}) => {
  await page.evaluate((op) => { delete window.__recv["hook_" + op]; }, op);
  await send({ type: "testHook", op, ...extra });
  await page.waitForFunction((op) => window.__recv["hook_" + op], op, { timeout: 15000 });
  return page.evaluate((op) => window.__recv["hook_" + op], op);
};
const mark = () => page.evaluate(() => window.__sent.length);
const sentSince = (n) => page.evaluate((n) => window.__sent.slice(n).filter((m) => m.type !== "testHook"), n);
const esc = async () => { await page.keyboard.press("Escape"); await sleep(250); };
const hero = async () => (await hook("heroState")).profile;
const until = async (pred, ms = 5000) => { const t = Date.now(); let p; while (Date.now() - t < ms) { p = await hero(); if (pred(p)) return p; await sleep(150); } return p; };
const toasts = () => page.evaluate(() => [...document.querySelectorAll(".event-toast")].map((t) => t.textContent).join(" | "));
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const visible = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

await page.goto(`http://127.0.0.1:${WEB_PORT}/?mode=creative`);
await page.locator("#menu-start").click();
await page.locator("#menu-mode").selectOption("creative");
await page.locator("#menu-new-go").click();
await page.waitForFunction(() => window.__ws && window.__ws.readyState === 1, null, { timeout: 120000 });
await page.waitForFunction(() => { const l = document.getElementById("loading-screen"); const t = document.body.innerText; return (!l || l.hidden || getComputedStyle(l).display === "none") && !/Forging a new world/.test(t); }, null, { timeout: 180000 });
await sleep(4000);
await hook("setRaids", { enabled: false });
await hook("heroLife", { needs: false, pack: {} });
const tc = (await hook("constructionState")).townCenters?.[0];
check(!!tc, `a Town Center (${JSON.stringify(tc)})`);
const px = (t) => t * 32 + 16;
const hx = px(tc.x - 6), hy = px(tc.y + 6);
await hook("teleportPlayer", { x: hx, y: hy });
const ids = [];
for (const [i, kind] of ["knight", "archer", "spearman"].entries()) ids.push((await hook("spawnSoldier", { kind, x: hx + 96 + i * 24, y: hy })).id);
const heroSpawn = await hook("spawnHero", { heroClass: "champion", x: hx + 96 + 3 * 24, y: hy });
check(ids.every(Boolean), `three soldiers spawned beside the hero (${ids.join(", ")})`);
await page.mouse.move(640, 200);
await sleep(1500);
// Box-select them (they stand about 3-4 tiles right of the hero; the camera is centred on the hero).
await page.mouse.move(640 + 150, 400 - 70);
await page.mouse.down();
await page.mouse.move(640 + 440, 400 + 70, { steps: 8 });
await page.mouse.up();
await sleep(1500);
const followBtn = page.locator('#command-bar [data-party="followMe"]');
check(await followBtn.isVisible(), "the adventure command bar shows Follow me");
const barBox = await page.locator("#command-bar").boundingBox(), hotBox = await page.locator("#hero-hotbar").boundingBox();
check(barBox && hotBox && (barBox.x >= hotBox.x + hotBox.width - 1 || barBox.y + barBox.height <= hotBox.y + 1), `the command bar sits beside / above the hotbar, not under it (bar x ${Math.round(barBox?.x)}, hotbar right ${Math.round((hotBox?.x ?? 0) + (hotBox?.width ?? 0))})`);
await shot("1-selected-party");
await followBtn.click();
await sleep(800);
let f = await hook("followers", {});
check(f.followers.length >= 3, `Follow me: ${f.followers.length} follow the hero (${f.followers.map((x) => x.kind).join(", ")})`);
await sleep(600);
check(/Stop following/.test(await followBtn.innerText()), `the button now reads "${(await followBtn.innerText()).replace(/\s+/g, " ").trim()}"`);
// Walk east for 2.5 s, then stop.
await page.mouse.move(640, 650);
await page.keyboard.down("d");
await sleep(1200);
await shot("2-walking-with-followers");
await sleep(1300);
await page.keyboard.up("d");
await sleep(2500);
f = await hook("followers", {});
const dists = f.followers.map((x) => Math.hypot(x.x - f.hero.x, x.y - f.hero.y) / 32);
check(f.hero.x > hx + 5 * 32 && dists.every((d) => d < 4), `after walking ${((f.hero.x - hx) / 32).toFixed(1)} tiles east they are with the hero (${dists.map((d) => d.toFixed(1)).join(", ")} tiles)`);
check(f.followers.every((x) => x.x < f.hero.x + 8), "nobody is ahead of the hero (it walked east)");
await shot("3-stopped-with-followers");
const before = JSON.stringify(f.followers.map((x) => [Math.round(x.x), Math.round(x.y)]));
await sleep(1500);
f = await hook("followers", {});
check(JSON.stringify(f.followers.map((x) => [Math.round(x.x), Math.round(x.y)])) === before, "standing still, they stand still");
// The hero sheet: the Keep hero's tab has the toggle.
if (heroSpawn?.id) {
  await page.keyboard.press("Backquote");
  await sleep(800);
  const tabBtn = page.locator("#hero-modal button", { hasText: /Lv \d/ }).first();
  if (await tabBtn.count()) {
    await tabBtn.click();
    await sleep(600);
    const toggle = page.locator("#hero-modal .hs-follow");
    check(await toggle.count() === 1, `the hero tab has a follow toggle ("${(await toggle.count()) ? await toggle.innerText() : ""}")`);
    await page.locator("#hero-modal").screenshot({ path: path.join(OUT, "4-hero-sheet-toggle.png") });
  } else check(false, "the hero sheet lists the Keep hero");
  await esc();
}
check(pageErrors.length === 0, `no page errors (${JSON.stringify(pageErrors)})`);
await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
writeFileSync(path.join(OUT, "result.json"), JSON.stringify({ when: new Date().toISOString(), results, pageErrors }, null, 1));
writeFileSync(path.join(OUT, "server.log"), serverLog);
console.log(`followers-smoke: ${results.length - failed.length}/${results.length} passed (out ${OUT})`);
console.log(failed.length ? "FAIL" : "PASS");
process.exit(failed.length ? 1 : 0);
