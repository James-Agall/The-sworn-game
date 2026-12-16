#!/usr/bin/env node
// Village people 2026-11-29 (VILLAGE-PEOPLE-2026-11-29.md): browser check of a named villager's person card (trait,
// opinion bar + word, last reasons) and a villager request in the journal (new lead -> accepted, progress, track).
// Not part of `npm test` (the runner only picks up *-test.mjs): it needs Playwright + a Chromium from outside the repo.
//
//   node client/village-smoke.mjs --out <scratch dir> [--port 31960] [--no-build]
//
// Builds the client (vite, --outDir <out>/dist), boots a private server (scratch COLONY_SAVE_DIR, COLONY_TEST_HOOKS=1,
// world 160, seed 42), serves the build on port+1, starts a Creative game with real people rules (peopleState
// creative:false + 6 villagers), names them (village hook), gives one a rescue + a gift, posts a hunt request for
// another, then: the greeting bubble and "!" in the world, the person card's village section, the journal's new lead,
// accepting it from the journal, the active entry with progress. Screenshots (1280x800) in <out>.
// Env: PW_MODULE_FROM (package.json whose node_modules has playwright), PW_CHROME (chromium binary).
// pack and the armoury stock buttons and clears the selection; Esc leaves select mode first, then closes the sheet;
// a normal click still equips; no page errors. Screenshots (1280x800) in <out>.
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
const OUT = path.resolve(arg("out", mkdtempSync(path.join(os.tmpdir(), "village-smoke-"))));
const PORT = Number(arg("port", "31960"));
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
const saveDir = mkdtempSync(path.join(os.tmpdir(), "village-smoke-saves-"));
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
await page.mouse.move(640, 300);

// ---- setup: real people rules, six villagers next to the Town Center, named ----------------------------------------
await hook("setRaids", { enabled: false });
await hook("heroLife", { needs: false, pack: {} });
const tc = (await hook("constructionState")).townCenters?.[0];
check(!!tc, `the Creative colony has a Town Center (${JSON.stringify(tc)})`);
const px = (t) => t * 32 + 16;
await hook("peopleState", { creative: false, spawn: 6 });
let v = await hook("village", { name: true });
check(v.named.length >= 6 && new Set(v.named.map((n) => n.trait)).size === 4, `named villagers: ${v.named.map((n) => `${n.name} (${n.trait})`).join(", ")}`);
const [a, b] = v.named.filter((n) => n.kind === "villager");
check(!!a && !!b, "two free villagers to work with");
await hook("village", { opinion: { id: a.id, d: 12, text: "you saved them from a wolf" } });
await hook("village", { opinion: { id: a.id, d: 6, text: "you gave them 10 gold" } });
await hook("village", { opinion: { id: a.id, d: 5, text: "heard from Bram: you saved them from a wolf" } });
const [, , fr, rv] = v.named.filter((n) => n.kind === "villager");
await hook("village", { bond: { a: a.id, b: fr.id, d: 60 } });
await hook("village", { bond: { a: a.id, b: rv.id, d: -45 } });
await hook("village", { sweethearts: { a: a.id, b: fr.id } });
v = await hook("village", { post: { id: b.id, kind: "hunt" } });
check(v.posted && v.posted.kind === "hunt" && v.posted.status === "offered", `a hunt request is posted for ${b.name}`);
const hx = px(tc.x), hy = px(tc.y + 4);
await hook("teleportPlayer", { x: hx, y: hy });
// a within greeting range (bubble), b just outside it (its "!" shows; a bubble would cover it).
await hook("village", { place: { id: a.id, x: hx + 64, y: hy + 64 } });
await hook("village", { place: { id: b.id, x: hx - 96, y: hy + 64 } });
await page.mouse.move(1200, 300);
await hook("village", { greet: true });
// Greeting: the next village second puts a bubble over the villager beside the hero.
let bubbleSeen = false;
for (let i = 0; i < 20 && !bubbleSeen; i++) {
  await sleep(250);
  bubbleSeen = await page.evaluate(() => !!window.__lastBubbles?.length);
}
await shot("1-world-greeting-and-request-mark");
check(bubbleSeen, `a greeting bubble came with the hero snapshot (${JSON.stringify(await page.evaluate(() => window.__lastBubbles))})`);
check(pageErrors.length === 0, "the world draws the bubble and the \"!\" without page errors");

// ---- the person card: click the villager (camera centred on the hero) --------------------------------------------------
// (Not paused: the "PAUSED" banner sits over the middle of the screen and would take the click.)
await hook("village", { place: { id: a.id, x: hx + 64, y: hy } });
await sleep(600);
// The camera is centred on the hero: the villager is 64 world px to its right (about 154 screen px at this zoom).
let opened = false;
// (A press held for a frame: an instant click was not picked up headless.)
outer: for (const dy of [-8, 0, -16, 8, -24]) for (const dx of [154, 146, 162]) {
  await hook("village", { place: { id: a.id, x: hx + 64, y: hy } });
  await sleep(200);
  await page.mouse.move(640 + dx, 398 + dy);
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
  await sleep(450);
  if (await visible("#hero-modal")) await esc();
  if (await visible("#person-card")) { opened = true; break outer; }
}
check(opened, "a click on the villager opens its person card");
await page.waitForFunction(() => { const e = document.getElementById("pc-village"); return e && !e.hidden; }, null, { timeout: 8000 }).catch(() => {});
const card = await page.evaluate(() => document.getElementById("person-card")?.innerText ?? "");
check(/Courageous|Brave|Greedy|Devout|Gossip/.test(card) && /Friendly \(\+23\)|Friendly \(\+2[0-9]\)/.test(card), `card shows trait and opinion word: ${JSON.stringify(card)}`);
check(/\+12 you saved them from a wolf/.test(card) && /\+6 you gave them 10 gold/.test(card) && /heard from Bram/.test(card), "card lists the last 3 reasons");
check(card.includes(`Friends: ${fr.name}`) && card.includes(`Rivals: ${rv.name}`), `card lists friends and rivals (${fr.name} / ${rv.name})`);
check(card.includes(`Sweetheart: ${fr.name}`), `card shows the sweetheart (${fr.name})`);
await page.locator("#person-card").screenshot({ path: path.join(OUT, "2-person-card.png") });
await page.locator("#pc-village .pcv-link", { hasText: fr.name }).first().click();
await page.waitForFunction((n) => document.getElementById("pc-name")?.textContent === n && /Friends: /.test(document.getElementById("pc-village")?.innerText ?? ""), fr.name, { timeout: 8000 }).catch(() => {});
const card2 = await page.evaluate(() => document.getElementById("person-card")?.innerText ?? "");
check(card2.startsWith(fr.name) && card2.includes(`Friends: ${a.name}`), `clicking a friend opens their card, which lists ${a.name} back`);
await page.locator("#person-card").screenshot({ path: path.join(OUT, "2c-friend-card.png") });
await shot("2b-person-card-full");
await page.locator("#pc-close").click().catch(() => {});

// ---- the journal: new lead -> accept -> active ----------------------------------------------------------------------
await page.keyboard.press("j");
await page.waitForFunction(() => !document.getElementById("quest-panel")?.hidden, null, { timeout: 8000 });
await page.locator(".aj-filters button", { hasText: "New leads" }).click();
await page.waitForFunction(() => /drive off the beasts/.test(document.getElementById("adventure-journal")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => {});
let jt = await page.evaluate(() => document.getElementById("adventure-journal")?.innerText ?? "");
check(/drive off the beasts and raiders/.test(jt) && /Accept this favour/.test(jt) && /Decline politely/.test(jt), "the request is a new lead with Accept / Decline");
await page.locator("#quest-panel").screenshot({ path: path.join(OUT, "3-journal-new-lead.png") });
await page.locator(".aj-card button", { hasText: "Accept this favour" }).first().click();
await sleep(800);
v = await hook("village", {});
check(v.requests.some((r) => r.colonistId === b.id && r.status === "active"), "accepting from the journal makes it active");
await page.locator(".aj-filters button", { hasText: "Active" }).click();
await page.waitForFunction(() => /0\/3 killed/.test(document.getElementById("adventure-journal")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => {});
jt = await page.evaluate(() => document.getElementById("adventure-journal")?.innerText ?? "");
check(/In progress/.test(jt) && /0\/3 killed/.test(jt) && /Give up/.test(jt) && /Show on map/.test(jt), `the active entry shows progress: ${JSON.stringify(jt.slice(0, 300))}`);
await page.locator(".aj-card", { hasText: "drive off the beasts" }).locator("button", { hasText: "Track objective" }).click();
await sleep(800);
await page.locator("#quest-panel").screenshot({ path: path.join(OUT, "4-journal-active.png") });
await page.keyboard.press("j");
await sleep(500);
const tracker = await page.evaluate(() => document.getElementById("adventure-tracker")?.innerText ?? "");
check(/drive off the beasts/.test(tracker), `the tracker shows the request: ${JSON.stringify(tracker)}`);
await shot("5-tracked-request");

check(pageErrors.length === 0, `no page errors (${JSON.stringify(pageErrors)})`);
await browser.close();
cleanup();
const failed = results.filter((r) => !r.ok);
writeFileSync(path.join(OUT, "result.json"), JSON.stringify({ when: new Date().toISOString(), results, pageErrors }, null, 1));
writeFileSync(path.join(OUT, "server.log"), serverLog);
console.log(`village-smoke: ${results.length - failed.length}/${results.length} passed (out ${OUT})`);
console.log(failed.length ? "FAIL" : "PASS");
process.exit(failed.length ? 1 : 0);
