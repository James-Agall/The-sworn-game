#!/usr/bin/env node
// A farm zone over shrubs in the browser (F21, FIXES-2026-12-28). Not part of `npm test`.
//   node client/field-smoke.mjs --out <screenshot dir> [--port 32321]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "field-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32321")), width: 1366, height: 768, shotDir: OUT });
const { page, check } = g;
try {
  const me = await page.evaluate(() => { const p = window.__snap.players[0]; return { x: Math.floor(p.x / 32), y: Math.floor(p.y / 32) }; });
  await page.keyboard.press("Tab"); await sleep(1500);
  const x0 = me.x + 4, y0 = me.y + 3, tiles = [];
  for (let y = 0; y < 9; y++) for (let x = 0; x < 14; x++) {
    await g.hook("setTileRaw", { tx: x0 + x, ty: y0 + y, tile: (x * 7 + y * 5) % 9 === 0 ? 52 : (x * 3 + y * 11) % 13 === 0 ? 185 : 0 });
    tiles.push(x0 + x, y0 + y);
  }
  await sleep(1000);
  await g.shot("f21-before.png");
  await g.send({ type: "zoneEdit", op: "paint", kind: "growing", crop: "wheat", tiles }); await sleep(1500);
  await g.shot("f21-after.png");
  const zones = await page.evaluate(() => window.__snap.zones?.zones ?? null);
  check(zones === null || zones.some((z) => z.kind === "growing"), "the farm is painted");
} catch (e) {
  check(false, `stopped early: ${e.message}`);
}
await g.finish();
