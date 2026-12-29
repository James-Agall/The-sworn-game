#!/usr/bin/env node
// The goals list in the browser on a new world (F25, FIXES-2026-12-28). Not part of `npm test`.
//   node client/goals-smoke.mjs --out <screenshot dir> [--port 32331]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "goals-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32331")), width: 1366, height: 768, shotDir: OUT });
const { page, check } = g;
try {
  await sleep(1500);
  const list = page.locator("#rank-goals"), lines = () => list.locator("li").allTextContents(), done = () => list.locator("li.done").count();
  check(await list.isVisible() && (await lines()).length === 4 && (await done()) === 0, `the list on a new world: ${(await lines()).join(" | ")}`);
  await g.shot("f25-new.png");
  await page.keyboard.press("Tab"); await sleep(1500);
  await page.locator("#build-panel-toggle").click(); await sleep(500);
  const tabs = await page.locator("#build-category-tabs .category-tab").evaluateAll((b) => b.filter((x) => x.offsetParent || x.style.display !== "none").map((x) => x.textContent + (x.classList.contains("selected") ? "*" : "")));
  const tools = await page.locator("#toolbar .tool-btn").evaluateAll((b) => b.filter((x) => x.offsetParent).sort((p, q) => Number(p.style.order) - Number(q.style.order)).map((x) => x.textContent));
  check(tabs[0] === "First steps*" && /Cottage/.test(tools[0]) && tools.some((t) => /Wheat/.test(t)) && tools.some((t) => /Militia/.test(t)), `the Build panel opens on First steps: ${tools.join(" | ")}`);
  await g.shot("f22-first-steps.png");
  await page.keyboard.press("Tab"); await sleep(1000);
  const me = await page.evaluate(() => { const p = window.__snap.players[0]; return { x: Math.floor(p.x / 32), y: Math.floor(p.y / 32) }; });
  for (const [dx, dy] of [[5, 5], [8, 5], [5, 9]]) for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) await g.hook("setTileRaw", { tx: me.x + dx + x, ty: me.y + dy + y, tile: 0 });
  for (const [dx, dy] of [[5, 5], [8, 5]]) await g.hook("setTileRaw", { tx: me.x + dx, ty: me.y + dy, tile: 13 });
  await sleep(2500);
  check((await lines()).some((l) => /3 houses2\/3/.test(l)), `two houses count: ${(await lines())[0]}`);
  await g.hook("setTileRaw", { tx: me.x + 5, ty: me.y + 9, tile: 13 }); await sleep(2500);
  check((await done()) === 1, "the third ticks the goal off");
  await g.shot("f25-ticked.png");
  await page.keyboard.press("."); await sleep(400);
  check(!(await page.locator("#goal-tracker").isVisible()), ". hides the card");
  await page.keyboard.press("."); await sleep(400);
  check(await list.isVisible(), "and shows it again");
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
