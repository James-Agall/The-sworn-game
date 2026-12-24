#!/usr/bin/env node
// Q4b.1 the world map in the browser, on a Colossal world: opens from the strategy bar, names the region the host is in,
// shows known towns and camps, describes what is under the pointer, and closes with Escape without leaving the strategy
// view. Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/world-map-smoke.mjs --out <screenshot dir> [--port 32028]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "2048";
process.env.SWORN_WORLD_SEED ??= "20261110";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "world-map-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32028")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
await page.evaluate(() => window.__ws.addEventListener("message", (e) => { if (typeof e.data === "string" && e.data.includes('"worldMap"')) { const m = JSON.parse(e.data); if (m.type === "worldMap") window.__map = m; } }));
const all = (await hook("sitesState")).sites.filter((s) => !s.cleared);
for (const s of all.filter((_, i) => i % 9 === 0).slice(0, 45)) await hook("sightSite", { siteId: s.id });
await page.keyboard.press("Tab");
await sleep(1500);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "World")?.click());
await page.waitForSelector("#world-map:not([hidden])", { timeout: 5000 });
await sleep(1500);
const map = await page.evaluate(() => window.__map);
check(map.regions.length === 64, `64 regions on a ${map.width} x ${map.height} world`);
const note = await page.locator(".wm-note").innerText();
check(note.includes(map.regions[map.host.region].name), note);
check(map.places.length > 20, `${map.places.length} known places`);
const box = await page.locator(".wm-canvas").boundingBox(), k = Math.min((box.width - 16) / map.width, (box.height - 16) / map.height);
const px = (tx, ty) => [box.x + (box.width - map.width * k) / 2 + tx * k, box.y + (box.height - map.height * k) / 2 + ty * k];
const town = map.places.find((p) => p.kind === "town");
await page.mouse.move(...px(town.x, town.y));
await sleep(200);
check((await page.locator(".wm-tip").innerText()).startsWith(town.name), await page.locator(".wm-tip").innerText());
await shot("q4b.1-world-map.png");
await page.keyboard.press("Escape");
await sleep(300);
check(await page.evaluate(() => document.getElementById("world-map").hidden && document.body.classList.contains("strategy-mode")), "Escape closes the map and stays in the strategy view");
await g.finish();
