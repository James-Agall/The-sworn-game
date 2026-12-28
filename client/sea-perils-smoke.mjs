#!/usr/bin/env node
// The perils of the sea in the browser: sharks round a rowboat, the serpent rising beside a sea ship, a boarding fight with fire
// arrows (E), a ship going down in a storm. Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/sea-perils-smoke.mjs --scene fire|serpent|sharks|storm --out <screenshot dir> [--port 32031]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "512";
process.env.SWORN_WORLD_SEED ??= "4";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "sea-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32031")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot } = g;
await page.waitForFunction(() => { const e = document.getElementById("loading-title"); return !e || !e.offsetParent; }, null, { timeout: 60000 });
const until = async (ok, tries = 80, ms = 250) => { let s = await hook("boats"); for (let i = 0; i < tries && !ok(s); i++) { await sleep(ms); s = await hook("boats"); } return s; };
await hook("boats", { make: true });
// Pictures of the sea alone, without the windows over it.
await page.addStyleTag({ content: "body.bare *:not(canvas):not(:has(canvas)) { visibility: hidden !important; }" });
await page.evaluate(() => document.body.classList.add("bare"));
const scene = arg("scene", "fire");
// Out at sea, the hero at the helm of the ship with twelve knights, and pirates coming.
await hook("boats", { fight: true });
let s = await until((q) => q.fights === 1);
if (scene === "fire") {
  check(s.fights === 1, "pirates grapple the ship");
  await hook("boats", { fire: 0.3 });
  await page.keyboard.press("e");
  await sleep(600);
  check(/fire arrows strike|Fire arrows!/.test(await page.evaluate(() => document.body.textContent)), "E looses fire arrows");
  await shot("fire.png");
  await hook("boats", { fire: 1 });
  s = await until((q) => !q.fights, 100);
  check(!s.fights, "a ship burns down and the fight is over");
  await sleep(500); await shot("burnt.png");
} else {
  await until((q) => !q.fights, 120);
  if (scene === "serpent") {
    await hook("boats", { beast: "seaSerpent" });
    await sleep(4500); await shot("shadow.png");
    s = await until((q) => q.beasts.some((b) => b[5] === 1 || b[5] === 2));
    check(s.beasts.some((b) => b[5] === 2 || b[5] === 1), "the serpent rises beside the ship");
    // (A picture takes a while: one of these catches the blow.)
    for (let i = 0; i < 5; i++) { await until((q) => q.beasts.some((b) => b[5] === 1), 60, 30); await sleep(i * 110); await shot(`serpent-${i}.png`); }
    s = await until((q) => !q.boats.some((b) => b.fight), 160);
    check(!s.boats.some((b) => b.fight), "it is killed or lets go");
  } else if (scene === "sharks") {
    await hook("boats", { kind: "rowboat", beast: "none" });
    await sleep(800);
    await hook("boats", { beast: "shark", n: 2 });
    await sleep(3500); await shot("sharks.png");
    s = await until((q) => q.beasts.some((b) => b[1] === "shark" && b[5] === 1), 80, 60);
    check(s.beasts.some((b) => b[1] === "shark"), "sharks circle the rowboat");
    await sleep(100); await shot("shark-bites.png");
  } else {
    await hook("boats", { storm: true });
    await sleep(1500); await shot("storm.png");
    await hook("boats", { sink: true });
    s = await until((q) => !q.boats.some((b) => b.pilot), 160);
    check(!s.boats.some((b) => b.pilot), "the ship goes down in the storm");
    await sleep(500); await shot("storm-ashore.png");
  }
}
await g.finish();
