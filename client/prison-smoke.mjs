#!/usr/bin/env node
// The Prison in the browser (F12 to F15, FIXES-2026-12-28). Not part of `npm test`.
//   node client/prison-smoke.mjs --out <screenshot dir> [--port 32311]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "prison-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32311")), width: 1366, height: 768, shotDir: OUT });
const { page, check } = g;
try {
  const me = await page.evaluate(() => { const p = window.__snap.players[0]; return { x: Math.floor(p.x / 32), y: Math.floor(p.y / 32) }; });
  await g.hook("spoils", { prisoners: 8 }); await sleep(1500);
  const loot = page.locator(".loot-prisoners");
  check(await loot.isVisible() && await loot.locator("button", { hasText: "Send to prison" }).isDisabled(), "without a prison the Spoils screen only offers ransom or release");
  await page.locator("#loot-panel button").first().click().catch(() => {});
  await page.keyboard.press("Tab"); await sleep(1500);
  const buildable = () => loot.locator("button", { hasText: "Send to prison" }).isEnabled();
  let at;
  for (const [dx, dy] of [[4, 4], [-6, 3], [-5, -5], [5, -5], [-3, 7], [6, 5]]) {
    at = [dx, dy];
    await g.send({ type: "setTile", tileX: me.x + dx, tileY: me.y + dy, tile: 200 }); await sleep(900);
    await g.send({ type: "lootAct", act: "open" }); await sleep(500);
    if (await buildable()) break;
  }
  await g.send({ type: "lootAct", act: "open" }); await sleep(600);
  await g.shot("f12-spoils.png");
  await loot.locator("button", { hasText: "Send to prison" }).click(); await sleep(800);
  check(/2 prisoners/.test(await loot.textContent()) && await loot.locator("button", { hasText: "Send to prison" }).isDisabled(), "six go to the cells; full, the last two can't be sent");
  await page.keyboard.press("Escape"); await sleep(300);
  await g.hook("prison", { done: [1, 0.55, 0.3] }); await sleep(1200);
  await page.mouse.click(683 + (at[0] + 0.7) * 16, 384 + (at[1] + 0.7) * 16); await sleep(1200);
  const panel = page.locator("#prison-panel");
  check(await panel.isVisible() && (await panel.locator(".prisoner").count()) === 6 && (await panel.locator("progress").count()) === 6, "the building panel shows six prisoners with their bars");
  await g.shot("f13-prison.png");
  await panel.locator('[data-prison="worker"]').first().click(); await sleep(1200);
  check((await panel.locator(".prisoner").count()) === 5, "the one who is ready becomes a worker");
  await page.keyboard.press("Escape"); await sleep(300);
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
