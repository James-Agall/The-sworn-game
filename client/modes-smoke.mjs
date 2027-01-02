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
const placeAt = (x, y) => page.mouse.click(x, y);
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
  // F6: one click is one soldier; his order moves nobody else. A villager's job is given on their card and stays.
  // Zoomed out the hero stands in the middle; half a screen pixel to a world pixel (F2's picture).
  const at = async () => (await g.hook("unitsAt", { ids })).at;
  const spot = (u) => ({ x: centre.x + (u.x - me.x) / 2, y: centre.y + (u.y - me.y) / 2 });
  await page.keyboard.press("Escape"); await sleep(300);
  if (!(await inStrategy())) { await page.keyboard.press("Tab"); await sleep(1500); }
  await page.locator("#pause-btn").click(); await sleep(400);
  const was = await at(), p0 = spot(was[1]);
  await page.mouse.click(p0.x, p0.y - 4); await sleep(500);
  check(/Selected: Knight/.test(await page.locator("#stat-selected").textContent()), `one click picks one soldier (${await page.locator("#stat-selected").textContent()})`);
  await page.mouse.click(p0.x + 60, p0.y + 60, { button: "right" }); await sleep(3500);
  const now = await at(), went = now.map((u, i) => Math.round(Math.hypot(u.x - was[i].x, u.y - was[i].y)));
  check(Math.max(...went) > 40 && Math.min(...went) < 12, `one soldier moves, the other stays (${went} px)`);
  await page.evaluate(() => document.querySelector(`[data-window="Work"]`).click()); await sleep(1500);
  await page.locator("#wp-table .wp-own").first().selectOption("mining"); await sleep(1500);
  await g.shot("f6-work.png");
  await page.locator("#wp-close").click();
  await page.keyboard.press("Tab"); await sleep(1500);
  if (await inStrategy()) { await page.keyboard.press("Tab"); await sleep(1500); }
  await page.evaluate(() => document.getElementById("work-btn").click()); await sleep(1500);
  check((await page.locator("#wp-table .wp-own").first().inputValue()) === "mining", "the job given in strategy mode stands back in adventure mode");
  await page.evaluate(() => document.getElementById("wp-close").click());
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
  await page.locator("#build-category-tabs .category-tab", { hasText: /^Town$/ }).click();
  await page.locator("#build-panel .tool-btn", { hasText: /^Cottage/ }).first().click();
  await placeAt(centre.x - 60, centre.y + 90); await sleep(1200);
  check((await built()) === 1, "strategy mode: a click with the cottage in hand places it");
  await g.shot("f5-strategy.png");
  // F7: one placement, then the hand is empty; Escape and right-click put it away; Shift keeps it; a reason when refused.
  const held = () => page.locator("#build-panel .tool-btn.selected").count();
  const pick = () => page.locator("#build-panel .tool-btn", { hasText: /^Cottage/ }).first().click();
  await placeAt(centre.x - 100, centre.y + 90); await sleep(400);
  check((await built()) === 1 && !(await held()), "the next click places nothing");
  await pick(); const had = await held();
  await page.keyboard.press("Escape"); await sleep(300);
  await placeAt(centre.x - 100, centre.y + 90); await sleep(300);
  check(had === 1 && !(await held()) && (await built()) === 1 && (await inStrategy()), "Escape puts the cottage away and strategy mode stays");
  await pick();
  await page.mouse.click(centre.x - 100, centre.y + 90, { button: "right" }); await sleep(300);
  check(!(await held()) && (await built()) === 1, "a right-click puts it away and places nothing");
  await pick();
  await page.keyboard.down("Shift");
  await placeAt(centre.x - 100, centre.y + 90); await sleep(300); await placeAt(centre.x - 100, centre.y + 130); await sleep(300);
  await page.keyboard.up("Shift");
  check((await built()) === 3 && (await held()) === 1, "with Shift held several go down and it stays in hand");
  Object.assign(me, await page.evaluate(() => { const p = window.__snap.players[0]; return { x: p.x, y: p.y }; }));
  // The day waits while planning, so a villager stands still under the pointer.
  const who = (await g.hook("workState")).people.find((p) => p.kind === "villager").id;
  const man = spot((await g.hook("unitsAt", { ids: [who], to: { x: Math.floor((me.x + 48) / 32) * 32 + 16, y: Math.floor((me.y + 176) / 32) * 32 + 16 } })).at[0]);
  await sleep(600);
  await page.mouse.move(man.x + 3, man.y - 2); await sleep(200);
  await placeAt(man.x, man.y); await sleep(500);
  check(/standing there/.test(await page.evaluate(() => document.body.innerText)) && (await held()) === 1, "on a villager: a reason, and it stays in hand");
  await g.shot("f7-villager.png");
  await page.mouse.click(centre.x, centre.y + 60, { button: "right" });
  await page.keyboard.press("Tab"); await sleep(1500);
  check(!(await g.visible("#build-panel")), "back with the hero the build menu is gone");
  // F8: one bar; adventure mode lists the hero's windows only; Escape closes every open window at once.
  const groups = () => page.evaluate(() => [...document.querySelectorAll("#control-buttons button")].filter((b) => b.offsetParent && !b.closest("#next-bar")).map((b) => b.textContent.replace(/ .$/, "")));
  const entries = async (name) => {
    await page.locator(`[data-menu="${name}"]`).click(); await sleep(150);
    return page.evaluate(() => [...document.querySelectorAll(".menu-group-list:not([hidden]) .menu-item")].filter((b) => b.offsetParent).map((b) => b.textContent));
  };
  const shut = () => page.evaluate(() => ["hero-modal", "work-panel", "quest-panel", "chronicle-panel", "progression-book", "craft-window", "towns-window", "army-window", "family-panel"].filter((id) => { const e = document.getElementById(id); return e && !e.hidden && getComputedStyle(e).display !== "none"; }));
  const go = (name) => page.evaluate((n) => document.querySelector(`[data-window="${n}"]`).click(), name);
  check(JSON.stringify(await groups()) === JSON.stringify(["Hero", "Map", "Menu"]), `adventure bar: ${await groups()}`);
  console.log("info adventure:", (await entries("Hero")).join(", "));
  await g.shot("f8-adventure.png");
  const mapList = await entries("Map");
  check(!mapList.includes("Next map colours"), `adventure Map menu: ${mapList}`);
  await page.keyboard.press("Escape"); await sleep(200);
  await page.keyboard.press("Tab"); await sleep(1500);
  check(JSON.stringify(await groups()) === JSON.stringify(["Hero", "Town", "Army", "Map", "Menu"]), `strategy bar: ${await groups()}`);
  console.log("info strategy:", (await entries("Town")).join(", "));
  await g.shot("f8-strategy.png");
  await page.keyboard.press("Escape"); await sleep(200);
  for (const name of ["Work", "Journal and quests", "Chronicle", "Progression", "Crafting", "Towns and trade", "Army", "Family", "Character and pack"]) {
    await go(name); await sleep(400);
    const open = await shut();
    await page.keyboard.press("Escape"); await sleep(250);
    check(open.length >= 1 && !(await shut()).length && (await inStrategy()), `${name} opens (${open}) and Escape closes it`);
  }
  for (const name of ["Work", "Chronicle", "Towns and trade"]) await go(name);
  await sleep(300); const many = await shut();
  await page.keyboard.press("Escape"); await sleep(300);
  check(many.length >= 2 && !(await shut()).length && (await inStrategy()), `one Escape closes them all (${many})`);
  await go("Work"); await sleep(300); await page.keyboard.press("Tab"); await sleep(1500);
  // F9: the key strip shows the mode's keys, F1 hides it and brings it back.
  const strip = () => page.evaluate(() => { const e = document.getElementById("key-strip"); return e.hidden ? "" : e.innerText.replace(/\s*\n\s*/g, " | "); });
  await sleep(400); const adv = await strip(); await g.shot("f9-adventure.png");
  await page.keyboard.press("Tab"); await sleep(1500); const strat = await strip(); await g.shot("f9-strategy.png");
  await page.keyboard.press("Tab"); await sleep(1500);
  check(/talk, gather/.test(adv) && /troops/.test(adv) && /strategy mode/.test(adv) && /order, or put away/.test(strat) && /back to your hero/.test(strat), `keys per mode: ${adv} // ${strat}`);
  await page.keyboard.press("F1"); await sleep(400); const off = await strip();
  await page.keyboard.press("F1"); await sleep(400);
  check(/^Keys/.test(off) && !/talk, gather/.test(off) && (await strip()) === adv, "F1 folds the keys to their title and opens them again");
  check(!(await shut()).length && !(await inStrategy()), "town windows close on going back to the hero");
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
