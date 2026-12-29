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
const placeAt = (x, y) => page.mouse.click(x, y, { button: "right" });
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
  // F2: adventure mode controls only the hero.
  const me = await page.evaluate(() => { const p = window.__snap.players[0]; return { x: p.x, y: p.y }; });
  const ids = [];
  for (const [dx, dy] of [[60, 0], [60, 40]]) ids.push((await g.hook("spawnSoldier", { x: me.x + dx, y: me.y + dy, kind: "knight" })).id);
  await sleep(1500);
  const centre = { x: 683, y: 384 };
  const ring = () => page.evaluate(() => !document.getElementById("stat-selected").hidden || !document.getElementById("command-bar").hidden);
  for (const button of ["left", "right"]) for (let dx = 60; dx <= 200; dx += 20) await page.mouse.click(centre.x + dx, centre.y, { button });
  check(!(await ring()), "clicking around the soldiers beside the hero selects nobody");
  await page.mouse.move(centre.x + 30, centre.y - 150); await page.mouse.down(); await page.mouse.move(centre.x + 350, centre.y + 200, { steps: 5 }); await page.mouse.up();
  check(!(await ring()), "a dragged box selects nobody");
  await page.keyboard.press("Tab"); await sleep(1500);
  await page.mouse.move(620, 520); await page.mouse.down(); await page.mouse.move(800, 372, { steps: 5 }); await page.mouse.up(); await sleep(400);
  check(await ring(), "the same box in strategy mode picks them");
  await g.shot("f2-strategy-selected.png");
  await page.keyboard.press("Tab"); await sleep(1500);
  check(!(await ring()), "back in adventure mode they are let go");
  // F3: one key each for everyone with the hero.
  await g.send({ type: "follow", unitIds: ids, on: true }); await sleep(1500);
  const standing = () => page.evaluate(() => window.__snap.players[0].troops);
  await page.keyboard.down("s"); await sleep(1300); await page.keyboard.up("s"); await sleep(1500);
  for (const [key, order] of [["h", "hold"], ["c", "charge"], ["f", "follow"]]) {
    await page.keyboard.press(key); await sleep(500);
    const t = await standing();
    check(t?.n === 2 && t.order === order && (await page.locator("#squad-hotbar .active").getAttribute("data-order")) === order, `${key.toUpperCase()}: both soldiers have the order ${order}, and the bar shows it`);
    if (order === "charge") await g.shot("f3-charge.png");
  }
  // F5: building only from strategy mode.
  const built = () => page.evaluate(() => window.__sent.filter((m) => m.type === "setTile" || m.type === "placeStructure").length);
  await page.evaluate(() => { window.__sent.length = 0; });
  for (const k of ["h", "f", "b", "r", "t", "y"]) await page.keyboard.press(k);
  for (const button of ["left", "right"]) await page.mouse.click(centre.x - 120, centre.y + 90, { button });
  check((await built()) === 0 && !(await g.visible("#build-panel")) && !(await g.visible("#build-panel-toggle")), "adventure mode: build keys and clicks place nothing, no build menu");
  await g.shot("f5-adventure.png");
  await page.keyboard.press("Tab"); await sleep(1500);
  check(await g.visible("#build-panel-toggle"), "strategy mode has the build menu");
  await page.locator("#build-panel-toggle").click();
  await page.locator("#build-category-tabs .category-tab", { hasText: "Civic" }).click();
  await page.locator("#build-panel .tool-btn", { hasText: /^Cottage/ }).first().click();
  await placeAt(centre.x - 60, centre.y + 90); await sleep(1200);
  check((await built()) === 1, "strategy mode: a click with the cottage in hand places it");
  await g.shot("f5-strategy.png");
  await page.keyboard.press("Tab"); await sleep(1500);
  check(!(await g.visible("#build-panel")), "back with the hero the build menu is gone");
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
