// Strategy mode: the hero is picked with a click or a box and ordered with a right-click, alone or with soldiers; a second
// quick click opens the character sheet, Esc lets go, and adventure mode drops the order (strategy/heroPick.ts).
//   SWORN_DIST=<built client> SWORN_MODE=colony node client/hero-pick-smoke.mjs [--port N] [--out DIR]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "hero-pick-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32360")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot, visible } = g;
try {
  await hook("setRaids", { enabled: false });
  const tc = (await hook("constructionState")).townCenters[0];
  await hook("teleportPlayer", { x: (tc.x + 3) * 32, y: (tc.y + 4) * 32 }); await sleep(1000);
  await page.keyboard.press("Tab"); await sleep(1600);
  await page.evaluate(() => { for (const s of ["#guide-close", "#mode-tip:not([hidden]) button:last-child"]) document.querySelector(s)?.click(); });
  await sleep(300);
  if (await visible("#pause-btn.play-waiting")) await page.locator("#pause-btn").click();
  await sleep(500);
  const c = { x: 683, y: 384 }, at = () => hook("heroOrder"), orders = () => page.evaluate(() => window.__sent.filter((m) => m.type === "heroOrder"));
  const sheet = () => page.evaluate(() => !document.getElementById("hero-modal").hidden);
  await page.keyboard.press("Home"); await sleep(900);
  const p0 = await at();
  await page.mouse.click(c.x + 90, c.y + 60, { button: "right" }); await sleep(300);
  check((await orders()).length === 0, "not picked: a right-click orders nobody");
  await page.mouse.click(c.x, c.y); await sleep(700);
  check(!(await sheet()), "one click picks the hero, no sheet");
  await page.mouse.click(c.x + 110, c.y + 70, { button: "right" }); await sleep(500);
  await shot("hero-ordered.png");
  await sleep(3500);
  const p1 = await at();
  check(Math.hypot(p1.x - p0.x, p1.y - p0.y) > 48 && p1.x > p0.x && p1.y > p0.y, `the hero walks there (${Math.round(p0.x)},${Math.round(p0.y)} to ${Math.round(p1.x)},${Math.round(p1.y)})`);
  await page.keyboard.press("Escape"); await sleep(300);
  check(await page.evaluate(() => document.body.classList.contains("strategy-mode")), "Esc lets the hero go, strategy mode stays");
  const n = (await orders()).length;
  await page.mouse.click(c.x - 90, c.y, { button: "right" }); await sleep(300);
  check((await orders()).length === n, "and a right-click no longer orders them");
  await page.keyboard.press("Home"); await sleep(2000);
  await page.mouse.move(c.x - 130, c.y - 130); await page.mouse.down(); await page.mouse.move(c.x + 130, c.y + 130, { steps: 5 }); await page.mouse.up(); await sleep(300);
  await page.mouse.click(c.x - 110, c.y - 20, { button: "right" }); await sleep(700);
  check((await at()).order?.kind === "move", "a box picks them too");
  await page.keyboard.press("Tab"); await sleep(1500);
  check((await at()).order === null, "adventure mode: the order is dropped");
  await page.keyboard.press("Tab"); await sleep(1500);
  await page.keyboard.press("Home"); await sleep(1000);
  await page.mouse.click(c.x, c.y); await sleep(120); await page.mouse.click(c.x, c.y); await sleep(400);
  check(await sheet(), "a second quick click opens the sheet");
} catch (e) { check(false, `stopped early: ${e.message}`); }
await g.finish();
