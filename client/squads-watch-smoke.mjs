// Strategy mode: a box picks only the soldiers in it, Create new makes them a squad, a right-click on the City Watch
// house puts them on patrol; the keys fold to their title; the town card.
//   SWORN_DIST=<built client> node client/squads-watch-smoke.mjs [--port N] [--out DIR]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "squads-watch-shots"));
mkdirSync(OUT, { recursive: true });
process.env.SWORN_MODE = "colony";
const g = await startBrowserGame({ port: Number(arg("port", "32460")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot, visible } = g, px = (t) => (t + 0.5) * 32;
try {
  await hook("setRaids", { enabled: false });
  const tc = (await hook("constructionState")).townCenters[0], me = { x: tc.x + 4, y: tc.y + 9 }, house = { x: me.x + 5, y: me.y - 2 };
  for (let y = -6; y <= 6; y++) await Promise.all(Array.from({ length: 19 }, (_, i) => hook("setTileRaw", { tx: me.x - 9 + i, ty: me.y + y, tile: 0 })));
  await hook("setTileRaw", { tx: house.x, ty: house.y, tile: 190 });
  await hook("teleportPlayer", { x: px(me.x), y: px(me.y) });
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push((await hook("spawnSoldier", { kind: "militia", x: px(me.x - 5 + (i % 3)), y: px(me.y + (i < 3 ? 1 : 4)) })).id);
  const tiles = []; for (let x = me.x - 3; x <= me.x + 8; x++) for (let y = me.y - 5; y <= me.y - 4; y++) tiles.push(x, y);
  await sleep(600);
  const keys = () => page.evaluate(() => { const e = document.getElementById("key-strip"); return { rows: e.children.length, h: Math.round(e.getBoundingClientRect().height) }; });
  const open = await keys(); await page.locator("#key-strip .ks-head").click(); await sleep(300); const folded = await keys();
  check(open.rows > 4 && folded.rows === 1 && folded.h < 60, `a click on Keys folds it (${JSON.stringify([open, folded])})`);
  await shot("squads-1-keys-folded.png");
  await page.keyboard.press("Tab"); await sleep(1600);
  await page.evaluate(() => { for (const s of ["#guide-close", "#mode-tip:not([hidden]) button:last-child"]) document.querySelector(s)?.click(); });
  if (await visible("#pause-btn.play-waiting")) await page.locator("#pause-btn").click();
  await page.keyboard.press("Home"); await sleep(2000);
  check((await keys()).rows === 1, "and it stays folded in the other mode");
  await page.keyboard.press("F1"); await sleep(300); check((await keys()).rows > 4, "F1 opens it");
  const z = await page.evaluate(() => window.__camZoom ?? 0.5), c = { x: 683, y: 384 }, at = (dx, dy) => [c.x + dx * 32 * z, c.y + dy * 32 * z];
  const sent = (type) => page.evaluate((t) => window.__sent.filter((m) => m.type === t), type);
  const box = async () => { await page.mouse.move(...at(-6, 0.4)); await page.mouse.down(); await page.mouse.move(...at(-2.2, 2.2), { steps: 6 }); await page.mouse.up(); await sleep(500); };
  // (The first look at strategy mode brings a tip over the cards.)
  const tips = async () => { for (let i = 0; i < 4 && await visible("#mode-tip"); i++) { await page.evaluate(() => [...document.querySelectorAll("#mode-tip button")].at(-1).click()); await sleep(300); } };
  const made = () => page.evaluate(() => document.getElementById("reg-new").textContent);
  check((await made()) === "+ Create new", "nobody picked: a plain button");
  await box();
  check((await made()) === "+ Create new (3)", `a box round three of six picks three (${await made()})`);
  await shot("squads-2-picked.png");
  await tips(); await page.locator("#reg-new").click(); await sleep(900);
  const squad = (await sent("assignTaskForce")).at(-1);
  check(squad?.slot === 1 && squad.unitIds.length === 3, "Create new makes squad 1 of them");
  check((await page.locator(".reg-card").count()) === 2, "two cards: the new squad and the rest");
  await tips(); await shot("squads-3-created.png");
  await page.mouse.click(...at(5, -2), { button: "right" }); await sleep(500);
  const w = (await sent("watchAction")).at(-1);
  check(w?.op === "assign" && w.tileX === house.x && w.tileY === house.y && w.ids.length === 3, `a right-click on the watch house (${JSON.stringify(w)})`);
  check(/paint a Watch patrol zone/.test(await page.evaluate(() => document.body.innerText)), "no zone yet: it says what to do");
  await page.evaluate((t) => window.__ws?.send(JSON.stringify({ type: "zoneEdit", op: "paint", kind: "watch", tiles: t })), tiles); await sleep(500);
  await page.mouse.click(...at(5, -2), { button: "right" }); await sleep(600);
  check(/3 soldiers on patrol/.test(await page.evaluate(() => document.body.innerText)), "then they join");
  await sleep(4000); await shot("squads-4-patrol.png");
  await page.locator("#town-card .tc-more").click(); await sleep(300);
  const card = await page.evaluate(() => document.getElementById("town-card").innerText.replace(/\s*\n\s*/g, " | "));
  check(/People/.test(card) && /Soldiers/.test(card) && /Less/.test(card), `the town card: ${card}`);
  await tips(); await shot("squads-5-card-open.png");
} catch (e) { check(false, `stopped early: ${e.message}`); }
await g.finish();
