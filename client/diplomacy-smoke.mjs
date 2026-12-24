#!/usr/bin/env node
// Q4.9 / Q4.10 in the browser: the Towns window names a town's troop line, and its Diplomacy tab sends a gift, asks twice
// before a war, and buys peace. Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/diplomacy-smoke.mjs --out <screenshot dir> [--port 32020]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "256";
process.env.SWORN_WORLD_SEED ??= "20261110";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "diplomacy-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32020")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
await hook("ignorePlayers", { value: true });
const town = (await hook("sitesState")).sites.find((x) => x.faction === "human" && !x.cleared && !x.captured);
await hook("teleportPlayer", { x: (town.keepX + 0.5) * 32, y: (town.keepY + 2.5) * 32 });
await hook("sightSite", { siteId: town.id });
await hook("diploSet", { siteId: town.id, relation: 40 });
await sleep(500);
await page.keyboard.press("Tab");
await sleep(1500);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await page.waitForSelector("#towns-window:not([hidden]) .tw-town", { timeout: 10000 });
const win = page.locator("#towns-window");
const text = async () => (await win.innerText()).replace(/\s+/g, " ");
const press = async (name) => { await win.getByRole("button", { name }).first().click(); await sleep(1300); };
await win.locator(".tw-town", { hasText: town.name }).first().click();
await sleep(300);
check(/(Vale Riders|Free Guard|Hill Clans|Marsh Wardens):/.test(await text()), "the Recruit tab names the town's troop line");
await shot("q4.9-recruit.png");
await press("Diplomacy");
check(/At peace/.test(await text()) && /Send a gift/.test(await text()) && /Declare war/.test(await text()), "the Diplomacy tab lists what can be done");
await shot("q4.10-diplomacy.png");
const standing = async () => Number(/\((-?\d+)\)/.exec(await win.locator("h3 + .tw-meta").innerText())?.[1]);
const before = await standing();
await press(/Send a gift/);
check((await standing()) > before, `a gift raises the standing (${before} -> ${await standing()})`);
await press("Declare war");
check(/Really go to war/.test(await text()) && !/At war/.test(await text()), "war asks twice");
await press("Really go to war?");
check(/At war/.test(await text()) && (await standing()) <= -60, `then it is war (${await standing()})`);
await shot("q4.10-war.png");
await g.finish();
