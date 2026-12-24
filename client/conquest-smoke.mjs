#!/usr/bin/env node
// Q4.11 in the browser: a town's keep falls, the hero rebuilds it, and the town is theirs: its name on the Town Center,
// its people at work, and the Army window saying how to hold it. Browser check (client/browser-harness.mjs); not part of
// `npm test`.   node client/conquest-smoke.mjs --out <screenshot dir> [--port 32024]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "256";
process.env.SWORN_WORLD_SEED ??= "20261110";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "conquest-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32024")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
await hook("ignorePlayers", { value: true });
const sites = async () => (await hook("sitesState")).sites;
const town = (await sites()).find((x) => x.faction === "human" && !x.cleared && !x.captured);
await hook("teleportPlayer", { x: (town.keepX + 0.5) * 32, y: (town.keepY + 2.5) * 32 });
await hook("sightSite", { siteId: town.id });
await sleep(500);
await hook("damageHearth", { siteId: town.id, amount: 99999 });
for (const m of (await sites()).find((x) => x.id === town.id).alive ?? []) await hook("damageMob", { mobId: m.id, amount: 99999 });
await hook("setInstantBuild", { enabled: true });
await sleep(500);
await send({ type: "rebuildKeep", tileX: town.keepX, tileY: town.keepY });
await sleep(1500);
const now = (await sites()).find((x) => x.id === town.id);
check(now.captured, `${town.name} is taken`);
await shot("q4.11-town.png");
await page.keyboard.press("Tab");
await sleep(1500);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Army")?.click());
await sleep(1500);
const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
check(new RegExp(`${town.name} was taken lately: it needs \\d soldiers for 6 more days`).test(text), "the Army window says how to hold it");
await shot("q4.11-army.png");
await g.finish();
