#!/usr/bin/env node
// The tavern keeper's start and the tavern window in the browser. Not part of `npm test`.
//   node client/tavern-smoke.mjs --out <screenshot dir> [--port 32431]
import { mkdirSync } from "node:fs";
import path from "node:path";

process.env.SWORN_MODE = "tavern"; process.env.SWORN_COACH = "1"; process.env.SWORN_WORLD_SIZE ??= "256";
const { startBrowserGame, sleep } = await import("./browser-harness.mjs");
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "tavern-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32431")), width: 1366, height: 768, shotDir: OUT });
const { page, check } = g;
const panel = page.locator("#tavern-panel"), press = async (sel) => { await panel.locator(sel).click(); await sleep(500); }, on = (sel) => panel.locator(sel).getAttribute("aria-pressed");
try {
  await g.shot("1-start.png");
  await page.keyboard.press("F8"); await sleep(400);
  const entry = page.locator('[data-window="Your taverns"]');
  if (!(await entry.isVisible())) { await page.locator("#menu-groups button", { hasText: /^Hero/ }).first().click(); await sleep(300); }
  await entry.click(); await sleep(900);
  check(await panel.isVisible() && /tonight/.test(await panel.innerText()), "the Hero menu opens the tavern you begin with");
  await g.shot("2-window.png");
  await press('[data-tavern="prices:cheap"]'); check(await on('[data-tavern="prices:cheap"]') === "true", "cheap prices are set");
  await press('[data-tavern="menu:hearty"]'); await press('[data-tavern="more:cook"]'); await press('[data-tavern="more:hand"]');
  check(/Cook\s*−\s*1\/1/.test((await panel.innerText()).replace(/\n/g, " ")), "a cook is hired");
  const name = panel.locator(".tv-name"); await name.fill("The Muddy Duck"); await name.press("Enter"); await sleep(3600);
  check(await name.inputValue() === "The Muddy Duck", "the name is kept");
  await g.shot("3-set.png");
  await panel.evaluate((e) => (e.scrollTop = 9999)); await sleep(200); await g.shot("4-more.png");
  check(await panel.locator('[data-tavern="shift"]').isEnabled(), "you begin near enough to work a shift");
  await press('[data-tavern="shift"]'); await sleep(900);
  const text = await page.locator("body").innerText();
  check(!(await panel.isVisible()) && /kitchen/i.test(text), "a shift opens the kitchen game"); await g.shot("5-shift.png");
  await page.keyboard.press("Escape"); await sleep(600);
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
