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
// Measured afresh: the camp's row under the map changes its size.
let box, k;
const measure = async () => { box = await page.locator(".wm-canvas").boundingBox(); k = Math.min((box.width - 16) / map.width, (box.height - 16) / map.height); };
await measure();
const px = (tx, ty) => [box.x + (box.width - map.width * k) / 2 + tx * k, box.y + (box.height - map.height * k) / 2 + ty * k];
const town = map.places.find((p) => p.kind === "town");
await page.mouse.move(...px(town.x, town.y));
await sleep(200);
check((await page.locator(".wm-tip").innerText()).startsWith(town.name), await page.locator(".wm-tip").innerText());
await shot("q4b.1-world-map.png");
await page.keyboard.press("Escape");
await sleep(300);
check(await page.evaluate(() => document.getElementById("world-map").hidden && document.body.classList.contains("strategy-mode")), "Escape closes the map and stays in the strategy view");

// Q4b.2: the three modes there and back, and the host travels to the next region.
const mode = () => page.evaluate(() => ["campaign-mode", "strategy-mode", "adventure-mode"].filter((c) => document.body.classList.contains(c)).join("+"));
const seen = [await mode()];
await page.keyboard.press("Tab"); await sleep(900); seen.push(await mode());
await page.keyboard.press("Shift+M"); await sleep(600); seen.push(await mode());
await page.keyboard.press("Tab"); await sleep(900); seen.push(await mode());
await page.click("#campaign-btn"); await sleep(600); seen.push(await mode());
await page.keyboard.press("Shift+M"); await sleep(600); seen.push(await mode());
await page.keyboard.press("Tab"); await sleep(900); seen.push(await mode());
check(seen.join(" > ") === "strategy-mode > adventure-mode > campaign-mode+adventure-mode > strategy-mode > campaign-mode+strategy-mode > strategy-mode > adventure-mode", `modes: ${seen.join(" > ")}`);
await page.keyboard.press("Shift+M");
await sleep(1300);
const now = await page.evaluate(() => window.__map), from = now.regions[now.host.region];
const mid = (r) => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
const next = now.regions.filter((r) => r.id !== from.id && r.land !== "sea").sort((a, b) => Math.hypot(mid(a)[0] - now.host.x, mid(a)[1] - now.host.y) - Math.hypot(mid(b)[0] - now.host.x, mid(b)[1] - now.host.y))[0];
await measure();
await page.mouse.click(...px(next.x0 + 60, next.y1 - 20));
await sleep(700);
const offer = await page.locator(".wm-way").innerText();
check(offer.includes("on the road"), offer);
await page.click(".wm-go");
await sleep(1500);
const plan = await page.evaluate(() => window.__map.journey);
check(plan?.region === next.id, `${await page.locator(".wm-way").innerText()} (${plan?.seconds} s)`);
await page.mouse.move(5, 5);
await shot("q4b.2-on-the-road.png");
await page.keyboard.press("Escape");
await sleep(900);
check((await mode()) === "strategy-mode" && await page.evaluate(() => document.getElementById("game-over").hidden), "leaving the map on the road shows the strategy view, no game over");
await page.keyboard.press("Tab");
await page.click('#time-controls button[data-scale="2"]').catch(() => page.keyboard.press("Shift+BracketRight"));
const end = Date.now() + (plan.seconds + 25) * 1000;
while (Date.now() < end && await page.evaluate(() => !!window.__map.journey)) await sleep(500);
const there = await page.evaluate(() => ({ region: window.__map.host.region, journey: !!window.__map.journey }));
check(!there.journey && there.region === next.id, `the host arrived in ${next.name}`);
await page.keyboard.press("Shift+M");
await sleep(2500);
check((await mode()) === "adventure-mode" || (await mode()) === "strategy-mode", `then on the ground again: ${await mode()}`);
await shot("q4b.2-arrived.png");

// Q4b.5: soldiers with the host: the army strip on the world map, and the kit on the party screen.
const spot = await page.evaluate(() => window.__map.host);
for (let i = 0; i < 12; i++) await hook("spawnSoldier", { kind: i % 3 ? "spearman" : "archer", x: (spot.x + 2 + (i % 4)) * 32, y: (spot.y + 2 + Math.floor(i / 4)) * 32 });
await page.keyboard.press("Shift+M");
await sleep(2500);
const strip = await page.evaluate(() => { const e = document.getElementById("army-strip"), r = e.getBoundingClientRect(); return { text: e.innerText.replace(/\s+/g, " "), on: getComputedStyle(e).display !== "none" && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("#army-strip") === e }; });
check(strip.on && /Pack food/.test(strip.text) && /Ammo/.test(strip.text) && /Load/.test(strip.text), `the strip on the world map: ${strip.text}`);
await shot("q4b.5-strip.png");
// Q4b.7: a supply caravan on its way to the host.
const sent = await hook("supplyCaravan", {});
await sleep(2500);
const cart = await page.evaluate(() => window.__map.places.find((p) => p.kind === "caravan"));
check(sent?.sent !== false && cart, `on the map: ${cart?.name}`);
if (cart) { await measure(); await page.mouse.move(...px(cart.x, cart.y)); await sleep(300); check((await page.locator(".wm-tip").innerText()).startsWith("Supply caravan"), await page.locator(".wm-tip").innerText()); }
await shot("q4b.7-caravan.png");
// Q4b.8: foraging from the map.
const offered = await page.locator(".wm-forage").innerText();
check(/about \d+ food/.test(offered), offered);
await page.click(".wm-forage");
await sleep(2500);
const outNow = await page.locator(".wm-forage").innerText();
check(/Call the foragers back/.test(outNow), outNow);
await shot("q4b.8-forage.png");
await page.click(".wm-forage");
await sleep(1200);
check(/about \d+ food/.test(await page.locator(".wm-forage").innerText()), "called back");
// Q4b.9: a camp where the host stands, with its three upgrades.
for (const k of ["make", "healer", "smithy", "lookout"]) {
  await page.click(`[data-camp="${k}"]`);
  await sleep(1500);
  const stop = Date.now() + 75000;
  while (Date.now() < stop && await page.evaluate(() => !!window.__map.camp?.here?.work)) await sleep(500);
}
const made = await page.evaluate(() => window.__map.camp?.here);
check(made?.parts.length === 3 && !made.work, `${made?.name} with ${made?.parts.join(", ")}`);
await shot("q4b.9-camp-map.png");
await page.keyboard.press("Shift+M");
await sleep(2500);
if ((await mode()) !== "adventure-mode") { await page.keyboard.press("Tab"); await sleep(2500); }
await shot("q4b.9-camp.png");
await page.keyboard.press("Shift+M");
await sleep(1000);
await page.keyboard.press("Shift+M");
await sleep(500);
await page.keyboard.press("Shift+P");
await sleep(1500);
const kit = await page.evaluate(() => document.querySelector(".army-kit")?.innerText ?? "");
check(/Food/.test(kit) && /Ammunition/.test(kit) && /Repair kits/.test(kit) && /Medicine/.test(kit), "the party screen lists the four supplies");
check(await page.evaluate(() => /Supply caravans: from|a supply caravan leaves/.test(document.body.innerText)), "the party screen tells of the caravan");
await shot("q4b.5-party.png");
await page.keyboard.press("Shift+P");
await sleep(500);
// Q4b.3: march on the nearest camp known: the map gives way to the ground when the battle begins.
await page.keyboard.press("Shift+M");
await sleep(1300);
const m2 = await page.evaluate(() => window.__map);
const camp = m2.places.filter((p) => p.kind === "camp").sort((a, b) => Math.hypot(a.x - m2.host.x, a.y - m2.host.y) - Math.hypot(b.x - m2.host.x, b.y - m2.host.y))[0];
await measure();
await page.mouse.click(...px(camp.x, camp.y));
await sleep(700);
const way = await page.locator(".wm-way").innerText();
check(way.startsWith(camp.name) && await page.locator(".wm-fight").isVisible(), way);
await page.click(".wm-fight");
await sleep(1500);
const left = await page.evaluate(() => window.__map.journey?.seconds ?? 0);
check(left > 0, `on the way to ${camp.name}, ${left} s`);
await shot("q4b.3-marching.png");
const until = Date.now() + (left + 25) * 1000;
while (Date.now() < until && !(await page.evaluate(() => document.getElementById("world-map").hidden))) await sleep(300);
await sleep(1500);
check(await page.evaluate(() => document.getElementById("world-map").hidden) && (await mode()) === "adventure-mode", `the battle is on the ground: ${await mode()}`);
await shot("q4b.3-battle.png");
await g.finish();
