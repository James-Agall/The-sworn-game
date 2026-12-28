#!/usr/bin/env node
// Browser check of followers in a building (each drawn as itself, not as a villager) and of the City Watch panel (soldiers
// picked in its list stay picked and join). Not part of `npm test` (browser-harness.mjs says what it needs).
//   node client/followers-indoors-smoke.mjs --out <scratch dir> [--port 31990]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame } from "./browser-harness.mjs";
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg("out", "followers-indoors-smoke")); mkdirSync(out, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31990")), shotDir: out });
const TAVERN = 31, ROAD = 60, WATCH = 190, TX = 80, TY = 100;
const at = (dx, dy) => [640 + dx * 64, 400 + dy * 64];
try {
  await g.hook("setRaids", { enabled: false });
  await g.hook("setInstantBuild", { enabled: true });
  await g.hook("teleportPlayer", { x: (TX + 0.5) * 32, y: (TY + 0.5) * 32 });
  await g.sleep(2500);
  await g.hook("placeTownCenter", { tx: TX + 1, ty: TY - 7 });
  for (let dy = -4; dy <= 4; dy++) for (let dx = -6; dx <= 6; dx++) await g.hook("setTileRaw", { tx: TX + dx, ty: TY + dy, tile: dy === 2 ? ROAD : 0 });
  await g.sleep(1000);
  // Building reaches two tiles: walk up to the spot and back.
  await g.hook("teleportPlayer", { x: (TX - 1.5) * 32, y: (TY + 0.5) * 32 });
  await g.send({ type: "setTile", tileX: TX - 4, tileY: TY - 1, tile: WATCH });
  await g.sleep(1000);
  await g.hook("teleportPlayer", { x: (TX + 0.5) * 32, y: (TY + 0.5) * 32 });
  await g.hook("setTileRaw", { tx: TX + 3, ty: TY, tile: TAVERN });
  const ids = [];
  for (const [i, [kind, gear]] of [["knight", 4], ["archer", 1], ["spearman", 3], ["militia", 1]].entries()) ids.push((await g.hook("spawnSoldier", { kind, gear, x: (TX + i * 0.8) * 32, y: (TY + 1.6) * 32 })).id);
  // The City Watch: a route along the road, then three soldiers clicked in the list, slower than its refresh each second.
  await g.send({ type: "zoneEdit", op: "paint", kind: "watch", tiles: Array.from({ length: 11 }, (_, i) => [TX - 5 + i, TY + 2]).flat() });
  await g.sleep(1500);
  await g.page.mouse.click(...at(-3, -0.2));
  await g.page.waitForSelector("#city-watch-panel select[multiple] option", { timeout: 10000 });
  for (const n of [0, 1, 2]) {
    const b = await g.page.evaluate((n) => { const l = document.querySelector("#city-watch-panel select[multiple]"); l.scrollIntoView({ block: "nearest" }); const r = l.options[n].getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; }, n);
    await g.page.mouse.click(b.x, b.y);
    await g.sleep(1300);
  }
  const panel = () => g.page.evaluate(() => { const p = document.getElementById("city-watch-panel"); return { picked: p.querySelector("select[multiple]").selectedOptions.length, text: p.innerText, button: [...p.querySelectorAll("button")].at(-1).textContent }; });
  let s = await panel();
  g.check(s.picked === 3 && s.button === "Assign to route (3)", `three clicks keep three soldiers picked (${s.picked}, "${s.button}")`);
  await g.shot("watch-picked.png");
  await g.page.locator("#city-watch-panel button").last().click();
  await g.sleep(1500);
  s = await panel();
  g.check(/City Watch · 3\/12/.test(s.text), `they join the watch (${s.text.split("\n")[0]})`);
  await g.shot("watch-joined.png");
  await g.page.keyboard.press("Escape");
  // Into the tavern with all four behind the hero.
  await g.send({ type: "follow", unitIds: ids, on: true });
  await g.sleep(1000);
  await g.hook("teleportPlayer", { x: (TX + 3.5) * 32, y: (TY + 1.5) * 32 });
  await g.hook("interior", { enter: { tx: TX + 3, ty: TY } });
  await g.sleep(3000);
  await g.shot("inside-still.png");
  for (const [key, ms] of [["w", 900], ["a", 900], ["d", 1500]]) { await g.page.keyboard.down(key); await g.sleep(ms); if (key === "d") await g.shot("inside-walking.png"); await g.page.keyboard.up(key); }
  await g.sleep(3000);
  await g.shot("inside-after.png");
} catch (e) { g.check(false, `the check ran to its end: ${String(e?.message ?? e).slice(0, 300)}`); await g.shot("stopped.png").catch(() => {}); } finally { await g.finish(); }
