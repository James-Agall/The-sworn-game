#!/usr/bin/env node
// Q3.17: the Towns window's Jobs tab on a 60-villager town: set 6 woodcutters and 4 farmers, wait, check the counts.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/job-groups-smoke.mjs --out <screenshot dir> [--port 31990]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "job-groups-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31990")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;

let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
const tc = tcs[0];
await hook("progression", { unlockAll: true });
await hook("peopleState", { creative: false });
await hook("setInstantBuild", { enabled: true });
await hook("teleportPlayer", { x: (tc.x + 3) * T, y: (tc.y + 4) * T });
const T_ = { lumber: 3, barn: 16 };
for (const [dx, dy, tile] of [[-8, -6, T_.lumber], [-8, 6, T_.lumber], [8, -6, T_.barn], [8, 6, T_.barn]]) {
  await hook("setTileRaw", { tx: tc.x + dx, ty: tc.y + dy, tile: 0 });
  await hook("teleportPlayer", { x: (tc.x + dx + 1) * T, y: (tc.y + dy + 2) * T });
  await sleep(300);
  await send({ type: "setTile", tileX: tc.x + dx, tileY: tc.y + dy, tile });
}
await hook("spawnVillagers", { count: 56 });
await hook("setStock", { stock: { grain: 5000, gold: 400, wood: 500 } });
await hook("agri", { eat: true });
await sleep(3000);

await page.keyboard.press("Tab");
await sleep(800);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await page.waitForSelector("#towns-window:not([hidden])", { timeout: 10000 });
await page.evaluate(() => [...document.querySelectorAll("#towns-window .tw-tabs button")].find((b) => b.textContent === "Jobs")?.click());
await sleep(1500);
const setJob = async (label, n) => {
  const input = page.locator(`#towns-window input[aria-label="${label}: how many"]`);
  await input.fill(String(n));
  await input.dispatchEvent("change");
};
await setJob("Woodcutting", 6);
await setJob("Farming", 4);
await sleep(12000);
const text = await page.evaluate(() => document.getElementById("towns-window").innerText);
const wood = /Woodcutting[\s\S]*?(\d+) working of 6/.exec(text)?.[1];
const farm = /Farming[\s\S]*?(\d+) working of 4/.exec(text)?.[1];
check(wood === "6", `6 woodcutters working (${wood})`);
check(farm === "4", `4 farmers working (${farm})`);
await shot("q3.17-job-groups.png");
await g.finish();
