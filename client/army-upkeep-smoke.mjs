#!/usr/bin/env node
// Q3.4 + Q3.12 (days left): the Towns window's army upkeep (Soldiers tab) with 60 soldiers, half hired from towns, ten away from home, a
// quartermaster and a pack mule; and the party screen's Roles section (Q3.14). Screenshots of both.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/army-upkeep-smoke.mjs --out <screenshot dir> [--port 31980]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "army-upkeep-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31980")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;

let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
const tc = tcs[0];
await hook("teleportPlayer", { x: (tc.x + 3) * T, y: (tc.y + 4) * T });
const kinds = ["militia", "spearman", "archer", "pikeman", "knight", "cavalry"];
const ids = [];
for (let i = 0; i < 60; i++) {
  const away = i >= 50;
  const x = (tc.x + (away ? 60 : -6 + (i % 10)) + 0.5) * T, y = (tc.y + 6 + Math.floor(i / 10)) * T;
  const r = await hook("spawnSoldier", { kind: kinds[i % 6], x, y });
  if (r.id) ids.push(r.id);
}
check(ids.length === 60, `60 soldiers spawned (${ids.length})`);
await hook("markHired", { ids: ids.filter((_, i) => Math.floor(i / 6) % 2 === 0) });
const heroes = [];
for (const cls of ["champion", "marksman"]) heroes.push((await hook("spawnHero", { heroClass: cls, x: (tc.x + 2) * T, y: (tc.y + 3) * T })).id);
await send({ type: "assignRole", role: "quartermaster", heroId: heroes[0] });
await send({ type: "townLogistics", buy: "mule" });
await hook("peopleState", { creative: false });
await hook("setStock", { stock: { grain: 5000, gold: 400 } });
await hook("agri", { eat: true });
await sleep(1500);

await page.keyboard.press("Tab");
await sleep(800);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await page.waitForSelector("#towns-window:not([hidden])", { timeout: 10000 });
await page.evaluate(() => [...document.querySelectorAll("#towns-window .tw-tabs button")].find((b) => b.textContent === "Soldiers")?.click());
await sleep(1500);
const text = await page.evaluate(() => document.getElementById("towns-window").innerText);
check(/Army upkeep/.test(text) && /Whole army/.test(text), "Soldiers tab shows the army upkeep table");
check(/Carry capacity/.test(text), "Soldiers tab shows the carry capacity");
check(/Quartermaster: /.test(text), "Soldiers tab names the quartermaster");
check(/Days left: food/.test(text) && /wages [\d.]+ days?/.test(text), "Towns window shows days of food and wages left");
await shot("q3.4-towns.png");
await page.evaluate(() => document.querySelector("#towns-window .tw-close")?.click());
await page.keyboard.press("Tab");
await sleep(800);
await page.evaluate(() => document.getElementById("party-btn")?.click());
await sleep(1000);
const party = await page.evaluate(() => document.getElementById("party-panel")?.innerText ?? "");
check(/Army supplies/.test(party) && /wages [\d.]+ day/.test(party), "party screen shows days left");
check(/Roles/.test(party), "party screen shows the Roles section");
await shot("q3.4-party-roles.png");
await g.finish();
