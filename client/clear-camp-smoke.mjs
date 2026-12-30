// Strategy mode: soldiers picked and a bandit camp's gate right-clicked: the "clear" order. They go in, come out with
// prisoners and freed villagers in a line, and bring it all home; the Clear button does the same (server clearing.ts).
//   SWORN_DIST=<built client> SWORN_MODE=colony node client/clear-camp-smoke.mjs [--port N] [--out DIR]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "clear-camp-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32380")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot, visible } = g, px = (t) => (t + 0.5) * 32;
try {
  await hook("setRaids", { enabled: false });
  const tc = (await hook("constructionState")).townCenters[0], me = { x: tc.x + 4, y: tc.y + 16 }, gate = { x: me.x + 6, y: me.y };
  for (let y = -7; y <= 7; y++) await Promise.all(Array.from({ length: 21 }, (_, i) => hook("setTileRaw", { tx: me.x - 10 + i, ty: me.y + y, tile: 0 })));
  await hook("setTileRaw", { tx: gate.x, ty: gate.y, tile: 174 });
  await hook("teleportPlayer", { x: px(me.x), y: px(me.y) });
  const ids = [];
  for (let i = 0; i < 9; i++) ids.push((await hook("spawnSoldier", { kind: "knight", x: px(me.x - 4 + (i % 3)), y: px(me.y + 1 + Math.floor(i / 3)), level: 8, gear: 3 })).id);
  await sleep(800);
  await page.keyboard.press("Tab"); await sleep(1600);
  await page.evaluate(() => { for (const s of ["#guide-close", "#mode-tip:not([hidden]) button:last-child"]) document.querySelector(s)?.click(); });
  if (await visible("#pause-btn.play-waiting")) await page.locator("#pause-btn").click();
  await page.keyboard.press("Home"); await sleep(2000);
  const zoom = await page.evaluate(() => window.__camZoom ?? null), c = { x: 683, y: 384 };
  const look = () => hook("clearings"), sent = () => page.evaluate(() => window.__sent.filter((m) => m.type === "regimentOrder").map((m) => m.order));
  // The soldiers, not the hero.
  const z = zoom ?? 0.5;
  await page.mouse.move(c.x - 5.5 * 32 * z, c.y + 0.6 * 32 * z); await page.mouse.down(); await page.mouse.move(c.x - 1 * 32 * z, c.y + 4.5 * 32 * z, { steps: 6 }); await page.mouse.up(); await sleep(500);
  check(await page.evaluate(() => !!document.querySelector('.cmd-btn[data-order="clear"]')?.offsetParent), "the Clear button is there");
  await shot("clear-1-picked.png");
  await page.mouse.click(c.x + 6 * 32 * z, c.y, { button: "right" }); await sleep(500);
  const o = (await sent()).at(-1);
  check(o?.kind === "clear" && o.tileX === gate.x && o.tileY === gate.y, `a right-click on the camp's gate: clear it (${JSON.stringify(o)})`);
  const until = async (ok, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { const r = await look(); if (ok(r)) return r; } return null; };
  check(await until((r) => r.list[0]?.stage === "inside", 25000), "they go in");
  await sleep(700); await shot("clear-2-inside.png");
  const out = await until((r) => r.list[0]?.stage === "home", 60000);
  check(out && out.bound > 0 && out.list[0].freed.length > 0, `they come out with prisoners and villagers (${out?.bound}, ${out?.list[0]?.freed.length})`);
  await sleep(1800); await shot("clear-3-home.png");
  const home = await until((r) => !r.list.length, 40000);
  check(home && home.bound === 0 && home.people > out.people, "and bring it all home");
  await sleep(400); await shot("clear-4-delivered.png");
} catch (e) { check(false, `stopped early: ${e.message}`); }
await g.finish();
