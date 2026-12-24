#!/usr/bin/env node
// Q4.14: the five strategy overlays (F6 to F10) on a seeded town: walls with a battered gate, a Barn with fields, huts,
// a tavern, a road and people walking. A screenshot of each. Browser check (client/browser-harness.mjs); not in `npm test`.
//   node node_modules/tsx/dist/cli.mjs client/overlays-smoke.mjs --out <screenshot dir> [--port 31993]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { TileType as T } from "../shared/src/protocol.ts";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "256";
process.env.SWORN_WORLD_SEED ??= "20261110";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "overlay-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31993")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;

await page.evaluate(() => window.__ws.addEventListener("message", (e) => { if (typeof e.data === "string" && e.data.includes('"overlay"')) { const m = JSON.parse(e.data); if (m.type === "overlay") (window.__overlays ??= {})[m.overlay.kind] = m.overlay; } }));
await hook("setRaids", { enabled: false });
let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 128, ty: 128 })).townCenters;
const tc = tcs[0], R = 11;
// Laid out in one go (a round trip per tile takes half a minute).
const batch = (msgs) => page.evaluate((all) => { for (const m of all) window.__ws.send(JSON.stringify(m)); }, msgs);
const raw = [];
const set = (x, y, tile) => raw.push({ type: "testHook", op: "setTileRaw", tx: tc.x + x, ty: tc.y + y, tile });
for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
  const ring = Math.max(Math.abs(x), Math.abs(y));
  if (ring === R) set(x, y, x === 0 && y === R ? T.Gate : T.Wall);
  else if (ring > 3) set(x, y, x === 0 && y > 3 ? T.Road : T.Empty);
}
for (let i = 0; i < raw.length; i += 60) { await batch(raw.slice(i, i + 60)); await sleep(150); }
const build = [[5, 4, T.BarnPost], [-7, 5, T.HunterHut], [-7, -7, T.ForagerHut], [6, -7, T.Tavern]];
for (let k = 0; k < 6; k++) build.push([3 + k, 9, T.FarmPlot]);
for (let k = 0; k < 3; k++) build.push([-9 + k, -1, T.FarmPlot]);
for (const [x, y, tile] of build) {
  await hook("teleportPlayer", { x: (tc.x + x + 0.5) * 32, y: (tc.y + y - 0.6) * 32 });
  await batch([{ type: "setTile", tileX: tc.x + x, tileY: tc.y + y, tile }]);
  await sleep(100);
}
await hook("peopleState", { spawn: 14 });
await hook("fastForward", { ticks: 3000 });
await hook("teleportPlayer", { x: (tc.x + 2.5) * 32, y: (tc.y + 5.5) * 32 });
await page.keyboard.press("Tab");
await sleep(1200);
for (const [key, kind] of [["F6", "happiness"], ["F7", "food"], ["F8", "walls"], ["F9", "work"], ["F10", "traffic"]]) {
  if (kind === "walls") {
    // Battered now: the town's builder mends it within seconds.
    const { structure } = await hook("damageBuilding", { tx: tc.x, ty: tc.y + R });
    await hook("damageBuilding", { tx: tc.x, ty: tc.y + R, amount: Math.round(structure.hp * 0.75) });
  }
  await page.keyboard.press(key);
  for (let i = 0; i < 40 && !(await page.evaluate((k) => !!window.__overlays?.[k], kind)); i++) await sleep(200);
  await sleep(500);
  const o = await page.evaluate((k) => window.__overlays?.[k], kind);
  const legend = await page.evaluate(() => { const l = document.getElementById("overlay-legend"); return l && !l.hidden ? l.innerText.replace(/\n/g, " | ") : ""; });
  check(!!o && legend.includes(key), `${key}: ${legend} (${(o?.tiles.length ?? 0) / 3} tiles, ${o?.marks.length} marks, ${o?.rings.length} rings)`);
  if (kind === "walls") check(o.marks.some((m) => m.text === "Weak gate" && m.x === tc.x && m.y === tc.y + R), "the battered gate is a red spot");
  if (kind === "work") check(o.marks.length >= 4, `workplaces: ${o.marks.map((m) => m.text).join(", ")}`);
  await shot(`q4.14-${kind}.png`);
}
await page.keyboard.press("F10");
check(await page.evaluate(() => document.getElementById("overlay-legend").hidden), "the same key hides it");
await g.finish();
