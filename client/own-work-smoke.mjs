#!/usr/bin/env node
// Q5.12 the hero's own chopping, mining and building in the browser: a picture of each as the blow lands, the wood that
// rises from a felled tree, and the winter check in the Progression panel. Not part of `npm test`.
//   node client/own-work-smoke.mjs --out <screenshot dir> [--port 32111]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "own-work-shots"));
mkdirSync(OUT, { recursive: true });
process.env.SWORN_MODE = "colony";
const g = await startBrowserGame({ port: Number(arg("port", "32111")), width: 1366, height: 768, shotDir: OUT });
const { page, hook } = g, T = 32, TREE = 2, ROCK = 8, HOUSE = 13;
const tc = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters[0], x = tc.x + 9, y = tc.y + 8;
for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) await hook("setTileRaw", { tx: x + dx, ty: y + dy, tile: 0 });
await hook("teleportPlayer", { x: (x + 0.5) * T, y: (y + 0.5) * T });
await hook("heroLife", { needs: false, pack: {} });
const near = { x: 480, y: 160, width: 400, height: 380 };
async function work(name, tile, holdMs) {
  await hook("setTileRaw", { tx: x + 1, ty: y, tile });
  await sleep(700);
  await page.keyboard.down("e");
  // Several pictures through the swing: one of them has the chips in the air.
  await sleep(500);
  for (let i = 0; i < 4; i++) { await page.screenshot({ path: path.join(OUT, `q5.12-${name}-${i + 1}.png`), clip: near }); await sleep(120); }
  const ringHidden = await page.evaluate(() => document.getElementById("hl-ring").hidden);
  g.check(ringHidden, `${name}: the bar is over the work, not in the middle of the screen`);
  await sleep(holdMs);
  await page.screenshot({ path: path.join(OUT, `q5.12-${name}-late.png`), clip: near });
  await page.keyboard.up("e");
  await sleep(300);
}
await work("chop", TREE, 1500);
await work("mine", ROCK, 1700);
await hook("setTileRaw", { tx: x + 1, ty: y, tile: 0 });
await g.send({ type: "setTile", tileX: x + 1, tileY: y, tile: HOUSE });
await sleep(600);
const before = (await hook("constructionState")).sites?.[0]?.progress ?? 0;
await page.keyboard.down("e");
await sleep(900);
for (let i = 0; i < 4; i++) { await page.screenshot({ path: path.join(OUT, `q5.12-build-${i + 1}.png`), clip: near }); await sleep(120); }
await page.keyboard.up("e");
const after = (await hook("constructionState")).sites?.[0]?.progress ?? 0;
g.check(after > before, `the site moves on (${before} to ${after})`);
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Progression/.test(b.textContent.trim())).click());
await sleep(500);
g.check(await page.evaluate(() => /Your first winter: snow in \d+ days/.test(document.querySelector(".pt-winter")?.textContent ?? "")), "the winter check shows");
await g.shot("q5.12-winter-check.png");
await g.finish();
