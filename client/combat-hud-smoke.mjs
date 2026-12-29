#!/usr/bin/env node
// Combat HUD (Phase B, 2026-11-27): browser check that an enemy wind-up telegraph and the stamina bar reach the client; saves screenshots.
// (scaffold copied from hotbar-smoke.mjs) Not part of `npm test`
// (the runner only picks up *-test.mjs): it needs Playwright + a Chromium from outside the repo, like client/esc-smoke.mjs.
//
//   node client/hotbar-smoke.mjs --out <scratch dir> [--port 31980] [--no-build]
//
// It builds the client (vite, --outDir <out>/dist, VITE_SERVER_URL baked to the private port), boots a private server
// (scratch COLONY_SAVE_DIR, COLONY_TEST_HOOKS=1, world 160, seed 42), serves the build on port+1 and checks in a
// Creative game: two rows (top: weapons | spells, always shown, dashed placeholders for missing weapons / unlearnt
// spells; bottom: the nine tools, Energy under it); the starter Iron Sword slot is lit; a weapon taken from the armoury gets a slot live and its Shift+5..9
// hotkey / a click wields it (equipItem, profile) with no other handler firing; 0 cycles; tool 1 unlights the weapon and
// picking a weapon puts the tool away; a bow with a shield worn is refused (server message, shield kept, tool kept);
// learnt spells appear in the hotbar (no standalone spell bar), a click / Shift+N / FN aims, Esc cancels only the aim and
// a second Esc readies the weapon, casting works with a tool armed; layout at 1280x800 and 1024x720 (no overlap with the
// hero bar / minimap / command bar, screenshots in <out>); no page errors.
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
const OUT = path.resolve(arg("out", mkdtempSync(path.join(os.tmpdir(), "combat-hud-smoke-"))));
const PORT = Number(arg("port", "31990"));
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
const saveDir = mkdtempSync(path.join(os.tmpdir(), "combat-hud-smoke-saves-"));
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
        if (ev.data.includes('"shoveFx"')) { const r = /"shoveFx":\{"id":(\d+),"result":"(\w+)","kind":"(\w+)"/.exec(ev.data); if (r) (window.__recv.shoves ??= []).push(r[2] + ":" + r[3]); }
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
// Game messages sent since mark n (the test hook polls are left out).
const sentSince = (n) => page.evaluate((n) => window.__sent.slice(n).filter((m) => m.type !== "testHook"), n);
const esc = async () => { await page.keyboard.press("Escape"); await sleep(250); };
const hero = async () => (await hook("heroState")).profile;
const until = async (pred, ms = 5000) => { const t = Date.now(); let p; while (Date.now() - t < ms) { p = await hero(); if (pred(p)) return p; await sleep(150); } return p; };
const waitUi = async (pred, ms = 4000) => { const t = Date.now(); let s; while (Date.now() - t < ms) { s = await ui(); if (pred(s)) return s; await sleep(100); } return s; };
const toasts = () => page.evaluate(() => [...document.querySelectorAll(".event-toast")].map((t) => t.textContent).join(" | "));
// The hotbar as drawn: weapon slots (aria labels, lit, dimmed, hotkey label), tool slots lit, spell buttons shown.
const ui = () => page.evaluate(() => {
  const vis = (e) => !!e && e.checkVisibility();
  const ws = [...document.querySelectorAll("#hero-hotbar .hh-weapons .hh-slot:not(.hh-ph)")];
  const ph = [...document.querySelectorAll("#hero-hotbar .hh-weapons .hh-slot.hh-ph")];
  const top = document.querySelector("#hero-hotbar > .hh-top"), bottom = document.querySelector("#hero-hotbar > .hh-bottom");
  const sb = document.getElementById("spell-bar");
  return {
    weapons: ws.map((s) => ({ label: s.getAttribute("aria-label"), on: s.classList.contains("on"), none: s.classList.contains("none"), kbd: s.querySelector("kbd")?.textContent ?? "", focusable: s.tabIndex === 0 })),
    toolOn: [...document.querySelectorAll("#hero-hotbar .hh-tools .hh-slot.on")].length,
    weaponPh: ph.map((s) => ({ kbd: s.querySelector("kbd")?.textContent ?? "", title: s.title, focusable: s.tabIndex >= 0, shown: vis(s) })),
    // Structure: root children order, what each row holds.
    order: [...document.getElementById("hero-hotbar").children].map((c) => c.className),
    topShown: vis(top), bottomShown: vis(bottom),
    topHasWeapons: !!top?.querySelector(".hh-weapons"), topHasSpells: !!top?.querySelector("#spell-bar"),
    bottomTools: bottom ? bottom.querySelectorAll(".hh-tools .hh-slot").length : 0,
    bottomHasOther: !!bottom?.querySelector(".hh-weapons, #spell-bar"),
    buildTool: document.querySelector("#toolbar .tool-btn.selected")?.textContent?.trim() ?? null,
    spellBarInHotbar: !!sb?.closest("#hero-hotbar .hh-slots"),
    spellBarVisible: vis(sb),
    spellBtns: [...document.querySelectorAll(".spell-btn")].map((b) => ({ inHotbar: !!b.closest("#hero-hotbar"), shown: vis(b), label: b.getAttribute("aria-label"), disabled: b.disabled, title: b.title, kbd: b.querySelector("kbd")?.textContent ?? "", aiming: b.classList.contains("aiming"), cd: b.querySelector(".spell-cd")?.style.height ?? "" })),
    cursor: document.querySelector("canvas")?.style.cursor ?? "",
  };
});
// Learnt spells shown (unlearnt slots are disabled placeholders).
const shownSpells = (s) => s.spellBtns.filter((b) => b.shown && !b.disabled);
const spellPh = (s) => s.spellBtns.filter((b) => b.shown && b.disabled);
const twoRows = (s) => s.topShown && s.bottomShown && s.topHasWeapons && s.topHasSpells && s.bottomTools === 9 && !s.bottomHasOther &&
  JSON.stringify(s.order) === JSON.stringify(["hh-hint", "hh-slots hh-top", "hh-slots hh-bottom", "hh-energy"]);
const rect = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);
const overlap = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
async function layout(tag) {
  const vp = page.viewportSize();
  const topR = await rect("#hero-hotbar .hh-top"), botR = await rect("#hero-hotbar .hh-bottom"), energy = await rect("#hero-hotbar .hh-energy");
  const slots = topR && botR ? { l: Math.min(topR.l, botR.l), t: topR.t, r: Math.max(topR.r, botR.r), b: botR.b } : null;
  check(topR && botR && topR.b <= botR.t + 0.5 && Math.abs((topR.l + topR.r) / 2 - (botR.l + botR.r) / 2) < 2,
    `${tag} ${vp.width}x${vp.height}: two rows, the top one above the tools row, both centred (${JSON.stringify({ topR, botR })})`);
  const others = { "hero bar": await rect("#hero-bar"), minimap: await rect("#minimap-frame"), "command bar": await rect("#command-bar"), stockpile: await rect("#economy-panel:not(.collapsed)"), "stockpile tab": await rect("#economy-panel-toggle"), "build tab": await rect("#build-panel-toggle"), header: await rect("#colony-header"), controls: await rect("#control-buttons"), goal: await rect("#goal-tracker"), "combat guide": await rect("#combat-guide") };
  const whole = slots && energy ? { ...slots, t: Math.min(slots.t, (await rect("#hero-hotbar .hh-hint"))?.t ?? slots.t), b: energy.b } : slots;
  const hits = Object.entries(others).filter(([, r]) => overlap(whole, r)).map(([k]) => k);
  check(slots && slots.l >= 0 && slots.r <= vp.width && slots.t >= 0, `${tag} ${vp.width}x${vp.height}: the hotbar is on screen (${JSON.stringify(slots)})`);
  check(hits.length === 0, `${tag} ${vp.width}x${vp.height}: the hotbar covers nothing (${hits.join(", ") || "no overlap"}; ${JSON.stringify(others)})`);
  check(energy && slots && energy.t >= slots.b - 0.5, `${tag} ${vp.width}x${vp.height}: the Energy row sits under the tools row (${JSON.stringify(energy)})`);
  await page.screenshot({ path: path.join(OUT, `${tag}-${vp.width}x${vp.height}.png`) });
}
async function bothSizes(tag) {
  for (const [w, h] of [[1280, 800], [1024, 720]]) { await page.setViewportSize({ width: w, height: h }); await sleep(400); await layout(tag); }
  await page.setViewportSize({ width: 1280, height: 800 }); await sleep(300);
}
// Click the i-th weapon slot.
const clickWeapon = async (i) => { await page.locator("#hero-hotbar .hh-weapons .hh-slot").nth(i).click(); await sleep(300); };
// Weapon slots follow the client's order: id order of (wielded + pack) player weapons.
const order = (p) => [p.equipment.weapon, ...p.inventory].filter((i) => i && i.slot === "weapon" && ["sword", "axe", "spear", "bow"].includes(i.kind)).sort((a, b) => (a.id < b.id ? -1 : 1));

await page.goto(`http://127.0.0.1:${WEB_PORT}/?mode=creative`);
await page.locator("#menu-start").click();
await page.locator("#menu-mode").selectOption("creative");
await page.locator("#menu-new-go").click();
await page.waitForFunction(() => window.__ws && window.__ws.readyState === 1, null, { timeout: 120000 });
await page.waitForFunction(() => { const l = document.getElementById("loading-screen"); const t = document.body.innerText; return (!l || l.hidden || getComputedStyle(l).display === "none") && !/Forging a new world/.test(t); }, null, { timeout: 180000 });
await sleep(4000);
await page.mouse.move(640, 300);


// ---- combat HUD: ground telegraph of an ogre slam + the stamina bar ------------------------------------------------
await hook("setRaids", { enabled: false }).catch(() => {});
await hook("ignorePlayers", { value: false }).catch(() => {});
const here = await hook("teleportPlayer", { x: 80 * 32 + 16, y: 80 * 32 + 16 });
const px = here.x, py = here.y;
check(typeof px === "number", `hero placed at (${px},${py})`);
const tx = Math.floor(px / 32), ty = Math.floor(py / 32);
await sleep(1500);
const foes = [await hook("spawnMob", { kind: "ogre", tx: tx + 4, ty }), await hook("spawnMob", { kind: "banditArcher", tx: tx - 4, ty: ty + 2 })];
// spend stamina with swings (press / release messages, as the client sends them) and sample the HUD meter + screenshots
let minW = 100, shots = 0;
for (let i = 0; i < 40; i++) {
  if (i < 12) { await send({ type: "combat", action: "press", angle: 0 }); await send({ type: "combat", action: "release", angle: 0 }); }
  // The foes go before they beat the hero, who has a shove to show yet.
  if (i === 6) for (const f of foes) await hook("damageMob", { mobId: f.id, amount: 1e6 });
  await sleep(180);
  const w = await page.evaluate(() => parseFloat(document.getElementById("hb-stam")?.style.width ?? "100"));
  minW = Math.min(minW, w);
  if (i % 5 === 4 && shots < 6) await page.screenshot({ path: path.join(OUT, `combat-${String(shots++).padStart(2, "0")}.png`) });
}
check(minW < 100, `the HUD stamina meter dropped while swinging (min width ${minW}%)`);

// ---- shove (SHOVE-GUARDBREAK-2026-11-28.md): real right mouse + Space on a bandit pressed against the ogre ----------
await sleep(4000); // breath back
const open = await hook("teleportPlayer", { x: (tx - 10) * 32 + 16, y: (ty + 6) * 32 + 16 }); // open ground, away from the Town Hall
await sleep(1500);
await hook("spawnMob", { kind: "banditClubman", tx: Math.floor(open.x / 32) + 1, ty: Math.floor(open.y / 32) });
await sleep(150);
const hint = await page.evaluate(() => document.getElementById("combat-guide")?.textContent ?? "");
check(/Space: (shove|kick)/.test(hint), `the control strip teaches the shove (${hint})`);
await page.mouse.move(640 + 120, 400);
const sent0 = await mark();
await page.mouse.down({ button: "right" }); await sleep(120);
await page.keyboard.down("Space"); await sleep(30);
await page.screenshot({ path: path.join(OUT, "shove-press.png") }); // the predicted shove, drawn before the server answers
await page.keyboard.up("Space"); await sleep(200);
await page.screenshot({ path: path.join(OUT, "shove-hit.png") });
await sleep(400); await page.mouse.up({ button: "right" });
const sentShove = (await sentSince(sent0)).filter((m) => m.type === "combat").map((m) => m.action + (m.on === undefined ? "" : ":" + m.on));
check(sentShove.includes("guard:true") && sentShove.includes("press"), `guard + Space sent as guard then press (${sentShove.join(",")})`);
const shoves = await page.evaluate(() => window.__recv.shoves ?? []);
check(shoves.some((r) => /^(push|slam|interrupt|break|bounce)/.test(r)), `the server shoved (${[...new Set(shoves)].join(", ")})`);
check(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(" | ")})`);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed; screenshots in ${OUT}`);
await browser.close(); cleanup();
process.exit(results.every((r) => r.ok) ? 0 : 1);
