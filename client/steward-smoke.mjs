#!/usr/bin/env node
// Q4b.4 orders to the steward in the browser, the language model off: from the party screen (repeated back, given on
// Yes) and by talking (typed words). Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/steward-smoke.mjs --out <screenshot dir> [--port 32032]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "steward-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32032")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
const T = 32, tc = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters[0];
await hook("teleportPlayer", { x: (tc.x + 3) * T, y: (tc.y + 4) * T });
const id = (await hook("spawnHero", { heroClass: "champion", x: (tc.x + 3.6) * T, y: (tc.y + 4) * T })).id;
await sleep(1200);
await page.evaluate(() => document.getElementById("party-btn")?.click());
await sleep(600);
await page.selectOption('.party-role[data-role="steward"] select', id);
await page.waitForSelector(".steward-orders button");
const row = () => page.locator('.party-role[data-role="steward"]').innerText();
const press = async (text) => { await page.locator(".steward-orders button", { hasText: text }).first().click(); await sleep(1300); };
const on = () => page.locator('.steward-orders button[aria-pressed="true"]').innerText();
check((await on()) === "Repairs only", "a new steward only keeps the town in repair");
await press("Army");
check(/You want the army put first/.test(await row()), (await page.locator("#steward-asks").innerText()));
await page.locator('.party-role[data-role="steward"]').scrollIntoViewIfNeeded();
await shot("q4b.4-party-asks.png");
await press("Yes");
check((await on()) === "Army", "Yes gives the order");
await page.locator('.party-role[data-role="steward"]').scrollIntoViewIfNeeded();
await shot("q4b.4-party.png");
await page.keyboard.press("Escape");
await page.keyboard.press("e");
await sleep(1200);
const say = async (text) => { const input = page.locator('form input[maxlength="120"]').first(); await input.fill(text); await input.press("Enter"); await sleep(3300); };
check(/good hands/.test(await page.evaluate(() => document.body.innerText)), "E talks to the steward");
await say("raise some gold for us");
const heard = await page.evaluate(() => document.body.innerText);
check(/You want gold in the treasury/.test(heard) && /Is that your order/.test(heard), "typed words are read as an order and repeated back");
await shot("q4b.4-talk.png");
await say("yes");
check(/It will be done/.test(await page.evaluate(() => document.body.innerText)), "a typed yes agrees");
await g.finish();
