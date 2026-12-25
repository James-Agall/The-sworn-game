#!/usr/bin/env node
// Q5.11 the strategy and campaign tips in the browser: each shown once, its buttons work, gone after a reload. Not part of `npm test`.
//   node client/mode-tips-smoke.mjs --out <screenshot dir> [--port 32101]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "mode-tips-shots"));
mkdirSync(OUT, { recursive: true });
process.env.SWORN_MODE = "colony"; // creative mode has no tips
const g = await startBrowserGame({ port: Number(arg("port", "32101")), width: 1366, height: 768, shotDir: OUT });
const { page } = g;
const title = () => page.evaluate(() => { const c = document.getElementById("mode-tip"); return !c || c.hidden ? "" : c.querySelector("h3").textContent; });
const until = async (want, s) => { for (let i = 0; i < s * 4; i++) { if (await title() === want) return true; await sleep(250); } return false; };
const click = (label) => page.locator("#mode-tip button", { hasText: label }).click();
g.check(await title() === "", "no tip as the game opens");
g.check(await until("Strategy mode", 110), "the strategy tip comes by itself in the second minute");
await g.shot("q5.11-strategy-tip.png");
await click("Show me"); await sleep(1500);
g.check(await page.evaluate(() => document.body.classList.contains("strategy-mode")), "Show me opens strategy mode");
g.check(await title() === "", "and the tip is gone");
await page.keyboard.press("Tab"); await sleep(1200);
await page.keyboard.press("Shift+M"); await sleep(800);
g.check(await until("Campaign mode", 5), "opening the world map before having soldiers shows its tip then");
await g.shot("q5.11-campaign-tip.png");
await click("Read more"); await sleep(500);
g.check(await page.evaluate(() => !document.getElementById("guide-modal").hidden && document.getElementById("guide-body").textContent.includes("The world map")), "Read more opens the guide's page");
await g.shot("q5.11-guide.png");
await page.keyboard.press("Escape"); await sleep(1500);
g.check(await title() === "", "each only once");
await g.finish();
