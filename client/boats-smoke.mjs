#!/usr/bin/env node
// Q4c boats in the browser: four boats lie by a port, E takes the helm, the keys steer it, E steps ashore, and the Boats tab
// lists them, sells one and sends one off. Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/boats-smoke.mjs --out <screenshot dir> [--port 32029]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "512";
process.env.SWORN_WORLD_SEED ??= "4";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "boats-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32029")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
await page.waitForFunction(() => { const e = document.getElementById("loading-title"); return !e || !e.offsetParent; }, null, { timeout: 60000 });
const made = await hook("boats", { make: true });
await sleep(2500);
check(made.boats.length === 4, `${made.boats.length} boats in the harbour`);
await shot("q4c.3-harbour.png");
await page.keyboard.press("e");
await sleep(700);
let now = await hook("boats"), mine = now.boats.find((b) => b.pilot);
check(!!mine, `E takes the helm of the ${mine?.kind}`);
const from = { x: mine.x, y: mine.y };
let far = 0;
for (const key of ["w", "d", "s", "a"]) {
  await page.keyboard.down(key); await sleep(900); await page.keyboard.up(key);
  now = await hook("boats"); mine = now.boats.find((b) => b.pilot);
  far = Math.max(far, Math.hypot(mine.x - from.x, mine.y - from.y));
}
check(far > 2, `the keys steer it (${far.toFixed(1)} tiles)`);
check(Math.hypot(now.hero.x - mine.x, now.hero.y - mine.y) < 0.6, "the hero is on it");
await shot("q4c.3-at-the-helm.png");
await page.keyboard.press("Tab");
await sleep(1200);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await sleep(1200);
await page.evaluate(() => [...document.querySelectorAll('[aria-label="Towns"] button')].find((b) => b.textContent === "Boats")?.click());
await sleep(1200);
const text = await page.evaluate(() => document.querySelector(".tw-main")?.innerText ?? "");
check(/Your boats/.test(text) && /Sea ship/.test(text), "the Boats tab lists the clan's boats");
await shot("q4c.3-boats-tab.png");
// Q4c.8 the party screen: each boat's crew and what it costs.
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "\u00d7" && b.offsetParent)?.click());
await page.keyboard.press("Shift+P");
await sleep(1500);
const ships = await page.evaluate(() => document.querySelector(".army-ships")?.innerText ?? "");
check(/Sea ship\s+10\s+[\d.]+\s+5 gold/.test(ships), `the party screen shows the crews (${ships.split("\n").slice(-1)[0]})`);
await shot("q4c.8-crews.png");
await page.keyboard.press("Shift+P");
// Q4c.7 pirates come alongside: the decks are ground, and the winners have the ship.
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "×" && b.offsetParent)?.click());
await sleep(300);
await page.keyboard.press("Tab");
await sleep(500);
await hook("boats", { fight: true });
await sleep(700);
await shot("q4c.7-pirates.png");
let f = await hook("boats");
for (let i = 0; i < 20 && !f.fights; i++) { await sleep(200); f = await hook("boats"); }
check(f.fights === 1, "pirates grapple the ship");
await sleep(600);
await shot("q4c.7-boarding.png");
for (let i = 0; i < 60 && f.fights; i++) { await sleep(500); f = await hook("boats"); }
check(!f.fights && f.boats.filter((b) => b.kind === "seaShip").length === 2, "their ship is taken");
await sleep(900);
await shot("q4c.7-prize.png");
await g.finish();
