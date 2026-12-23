#!/usr/bin/env node
// Q4.2 the army marches with the hero: the party screen's Marching tab, the March with army / Stay here toggle and the
// Whole army orders. 24 soldiers: 20 follow the hero (the cap), 4 at home; 3 are sent to march through the screen.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/army-march-smoke.mjs --out <screenshot dir> [--port 31980]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "army-march-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31980")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;

let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
const tc = tcs[0];
await hook("teleportPlayer", { x: (tc.x + 3) * T, y: (tc.y + 4) * T });
const kinds = ["militia", "spearman", "archer", "knight"];
const ids = [];
for (let i = 0; i < 24; i++) {
  const r = await hook("spawnSoldier", { kind: kinds[i % 4], x: (tc.x - 6 + (i % 8) + 0.5) * T, y: (tc.y + 6 + Math.floor(i / 8)) * T });
  if (r.id) ids.push(r.id);
}
check(ids.length === 24, `24 soldiers spawned (${ids.length})`);
await send({ type: "follow", unitIds: ids, on: true });
await hook("peopleState", { creative: false });
await hook("setStock", { stock: { grain: 2000, gold: 300 } });
await sleep(1200);

const text = () => page.evaluate(() => document.getElementById("army-window")?.innerText ?? "");
await page.keyboard.press("Shift+P");
await page.waitForSelector("#army-window:not([hidden])", { timeout: 10000 });
await sleep(1200);
let t = await text();
check(/20 of 20 follow you/.test(t) && /Following \(20\)/.test(t), `20 follow (the cap): ${t.slice(0, 140).replace(/\s+/g, " ")}`);
// Three of those at home: March with army.
for (let k = 0; k < 3; k++) {
  await page.evaluate(() => [...document.querySelectorAll("#army-window tr[data-id] button")].find((b) => b.textContent === "March with army" && !b.disabled)?.click());
  await sleep(500);
}
await sleep(1200);
t = await text();
check(/Marching \(3\)/.test(t) && /3 march with the army/.test(t), `3 now march with the army: ${t.slice(0, 160).replace(/\s+/g, " ")}`);
check(/Whole army:/.test(t) && /Stay here/.test(t), "the whole-army orders and Stay here are there");
await page.evaluate(() => [...document.querySelectorAll("#army-window .tw-tabs button")].find((b) => b.textContent.startsWith("Marching"))?.click());
await sleep(300);
check(await page.evaluate(() => document.querySelectorAll("#army-window tr[data-id]").length) === 3, "the Marching tab lists them");
await page.evaluate(() => [...document.querySelectorAll("#army-window button")].find((b) => b.textContent === "Hold")?.click());
await sleep(600);
await shot("q4.2-army-march.png");
await g.finish();
