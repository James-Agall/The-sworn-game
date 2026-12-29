#!/usr/bin/env node
// Fixes part A in the browser (FIXES-2026-12-28). Not part of `npm test`.
//   node client/modes-smoke.mjs --out <screenshot dir> [--port 32301]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "modes-shots"));
mkdirSync(OUT, { recursive: true });
process.env.SWORN_PLAN_PAUSE = "1";
const g = await startBrowserGame({ port: Number(arg("port", "32301")), width: 1366, height: 768, shotDir: OUT });
const { page, check } = g;
const inStrategy = () => page.evaluate(() => document.body.classList.contains("strategy-mode"));
const label = () => page.locator("#pause-btn").textContent();
const tick = () => page.evaluate(() => window.__snap?.cycleProgress);
const runs = async () => { const a = await tick(); await sleep(1500); return (await tick()) !== a; };
try {
  // F1
  check(!(await inStrategy()) && (await runs()), "adventure mode: the day runs");
  await page.keyboard.press("Tab"); await sleep(1500);
  check((await inStrategy()) && /Play/.test(await label()) && !(await runs()), "Tab opens strategy mode and the day waits");
  await g.shot("f1-planning.png");
  await page.locator("#pause-btn").click(); await sleep(600);
  check((await inStrategy()) && (await runs()), "Play lets the day run while planning");
  await page.keyboard.press("Tab"); await sleep(1500);
  check(!(await inStrategy()) && (await runs()), "Tab goes back to the hero and the day runs");
  await page.keyboard.press("Tab"); await sleep(1200);
  await page.keyboard.press("Tab"); await sleep(1500);
  check(!(await inStrategy()) && (await runs()), "going back without Play starts the day again");
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
