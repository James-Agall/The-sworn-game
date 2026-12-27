#!/usr/bin/env node
// Phase 7b: the mini games in the real game: the offer (E: server/mini-reach-test.mts), a round played with real keys and mouse, the
// world paused meanwhile, the result. Browser check (client/browser-harness.mjs); not in `npm test`.
//   node node_modules/tsx/dist/cli.mjs client/minigames-smoke.mjs --out <screenshot dir> [--port 31943]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { TileType as T } from "../shared/src/protocol.ts";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "mini-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31943")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
try {
  await page.evaluate(() => window.__ws.addEventListener("message", (e) => { if (typeof e.data === "string" && e.data.includes('"miniGame"')) { const m = JSON.parse(e.data); if (m.type === "miniGame") (window.__mini ??= []).push(m); } }));
  // Where the day's clock stands, from the world's own snapshots.
  await page.evaluate(() => window.__ws.addEventListener("message", (e) => { const c = typeof e.data === "string" && /"cycleProgress":([\d.e-]+)/.exec(e.data); if (c) window.__clock = Number(c[1]); }));
  const clock = async (ms) => { const a = await page.evaluate(() => window.__clock); await sleep(ms); return (await page.evaluate(() => window.__clock)) - a; };
  await hook("setRaids", { enabled: false });
  let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
  if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
  const tc = tcs[0], batch = (l) => page.evaluate((all) => { for (const m of all) window.__ws.send(JSON.stringify(m)); }, l);
  const raw = [];
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if (Math.max(Math.abs(x), Math.abs(y)) > 3) raw.push({ type: "testHook", op: "setTileRaw", tx: tc.x + x, ty: tc.y + y, tile: T.Empty });
  for (let i = 0; i < raw.length; i += 60) { await batch(raw.slice(i, i + 60)); await sleep(120); }
  const canvasAt = async (x, y) => { const b = await page.locator("#mini-game canvas").boundingBox(); return [b.x + (x / 640) * b.width, b.y + (y / 380) * b.height]; };
  const text = () => page.evaluate(() => document.querySelector("#mini-game")?.innerText ?? "");
  const games = [
    ["archery", T.ArcherPost, 6, 6, async () => { const [x, y] = await canvasAt(320, 170); await page.mouse.move(x, y); await page.mouse.down(); await sleep(1300); await page.mouse.up(); await sleep(500); }],
    ["wagers", T.Tavern, -7, 6, async () => { await page.keyboard.press("2"); await sleep(700); }],
    ["felling", T.LumberjackPost, -7, -7, async () => { const [x, y] = await canvasAt(440, 185); await page.mouse.click(x, y); for (let i = 0; i < 6; i++) { await sleep(800); await page.keyboard.press(" "); } }],
    ["bells", T.ChurchPost, 6, -7, async () => { await sleep(11000); }],
  ];
  for (const [id, tile, dx, dy, play] of games) {
    const x = tc.x + dx, y = tc.y + dy;
    await hook("teleportPlayer", { x: (x + 0.5) * 32, y: (y + 2.2) * 32 });
    await batch([{ type: "setTile", tileX: x, tileY: y, tile }]);
    await sleep(1200);
    await page.evaluate(() => { window.__mini = []; });
    await page.keyboard.press("e");
    await sleep(900);
    let how = "E";
    if (!(await g.visible("#mini-game"))) { how = "the panel's message"; await batch([{ type: "miniGame", op: "open", tx: x, ty: y }]); await sleep(600); }
    check(await g.visible("#mini-game"), `${id}: the offer opens (${how})`);
    await shot(`${id}-offer.png`);
    const tab = page.locator("#mini-game .mini-tabs button", { hasText: { archery: "rcher", wagers: "ice", bells: "ell", felling: "ell" }[id] });
    if (await tab.count()) await tab.first().click();
    const start = page.locator("#mini-game .mini-main");
    check(await start.isEnabled(), `${id}: it can start (${(await text()).split("\n").slice(-6).join(" / ")})`);
    if (!(await start.isEnabled())) { await page.keyboard.press("Escape"); continue; }
    await start.click();
    await page.waitForSelector("#mini-game canvas", { timeout: 5000 });
    check(/world waits/.test(await text()), `${id}: alone, the world waits`);
    await sleep(600);
    const stood = await clock(1500);
    check(stood === 0, `${id}: the day's clock stands still in the round (${stood})`);
    await play();
    await shot(`${id}-round.png`);
    await page.getByRole("button", { name: "Finish now" }).click();
    await sleep(900);
    const got = await page.evaluate(() => window.__mini.map((m) => m.op));
    check(got.includes("result"), `${id}: the server pays the round: ${got.join(", ")}`);
    await shot(`${id}-result.png`);
    await page.keyboard.press("Escape");
    await sleep(300);
    check(!(await g.visible("#mini-game")), `${id}: Escape closes it`);
    const ran = await clock(1500);
    check(ran !== 0, `${id}: and runs again after it (${ran})`);
  }
} catch (e) { check(false, String(e).slice(0, 400)); }
await g.finish();
