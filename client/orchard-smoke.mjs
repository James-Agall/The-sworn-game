#!/usr/bin/env node
// Browser check of the Orchard Lodge (a house, its panel's "Paint an Orchard zone" button, the zone's fruit trees by season)
// and of a dead wolf's "skin the wolf" prompt. Not part of `npm test` (browser-harness.mjs says what it needs).
//   node client/orchard-smoke.mjs --out <scratch dir> [--port 31980]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame } from "./browser-harness.mjs";
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg("out", "orchard-smoke")); mkdirSync(out, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31980")), shotDir: out });
const LODGE = 22, TX = 80, TY = 100;
const at = (dx, dy) => [640 + dx * 64, 400 + dy * 64]; // a tile from the hero's, on the 1280x800 page
try {
  await g.hook("setInstantBuild", { enabled: true });
  await g.hook("calendar", { set: { season: 1, day: 2 } });
  await g.hook("teleportPlayer", { x: (TX + 0.5) * 32, y: (TY + 0.5) * 32 });
  await g.sleep(2500);
  await g.hook("placeTownCenter", { tx: TX + 1, ty: TY - 7 });
  // Building reaches two tiles: walk up to the spot and back.
  await g.hook("teleportPlayer", { x: (TX - 1.5) * 32, y: (TY + 0.5) * 32 });
  await g.send({ type: "setTile", tileX: TX - 4, tileY: TY, tile: LODGE });
  await g.sleep(1000);
  await g.hook("teleportPlayer", { x: (TX + 0.5) * 32, y: (TY + 0.5) * 32 });
  await g.sleep(2500);
  // The Lodge's own button puts the zone tool in hand; a right-drag then plants the trees.
  await g.page.mouse.click(...at(-3, 1));
  await g.page.waitForSelector("#bp-orchard:not([hidden])", { timeout: 8000 }).catch(() => {});
  g.check(await g.visible("#bp-orchard"), "the Lodge's panel offers an Orchard zone");
  await g.shot("panel.png");
  await g.page.evaluate(() => document.getElementById("bp-orchard").click());
  await g.sleep(500);
  g.check(await g.page.evaluate(() => document.getElementById("bp-orchard").offsetParent === null), "the panel closes with the zone tool in hand");
  g.check(await g.page.evaluate(() => !document.getElementById("build-panel").classList.contains("collapsed")), "the Build panel opens, so a right-drag paints");
  await g.page.mouse.move(...at(3, 0));
  await g.page.mouse.down({ button: "right" });
  await g.page.mouse.move(...at(6, 3), { steps: 8 });
  await g.page.mouse.up({ button: "right" });
  await g.sleep(2000);
  const trees = (await g.hook("zoneState")).trees ?? [];
  g.check(trees.length >= 6, `the drag plants an orchard (${trees.length} trees)`);
  await g.shot("summer.png");
  for (const [season, name] of [[0, "spring"], [2, "autumn"], [3, "winter"]]) { await g.hook("calendar", { set: { season, day: 2 } }); await g.sleep(2000); await g.shot(`${name}.png`); }
  // A wolf beside the hero.
  const wolf = await g.hook("spawnMob", { kind: "wolf", tx: TX, ty: TY + 1 });
  await g.hook("damageMob", { mobId: wolf.id, amount: 1e6 });
  await g.sleep(1500);
  await g.shot("wolf.png");
} finally { await g.finish(); }
