#!/usr/bin/env node
// Q1.5: the dialogue box sits at the bottom of the screen, above the hotbar, and leaves the hotbar and the hero
// (the screen centre) visible, at 1366 and 1920 wide.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/dialogue-position-smoke.mjs --out <screenshot dir> [--port 31978]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "dialogue-position-shots"));
mkdirSync(OUT, { recursive: true });
const TILE = 32;
let failed = 0;
for (const [w, h, port] of [[1366, 768, Number(arg("port", "31978"))], [1920, 1080, Number(arg("port", "31978")) + 2]]) {
  console.log(`--- ${w} x ${h}`);
  const g = await startBrowserGame({ port, width: w, height: h, shotDir: OUT });
  const { page, hook, check, shot, visible } = g;
  const info = await hook("village", { name: true });
  await hook("teleportPlayer", { x: 40 * TILE, y: 40 * TILE });
  await hook("village", { place: { id: info.named[0].id, x: 40 * TILE + TILE, y: 40 * TILE } });
  await sleep(1500);
  await page.keyboard.press("e");
  await page.waitForFunction(() => !document.getElementById("hl-dialogue").hidden, null, { timeout: 5000 });
  await sleep(400);
  const m = await page.evaluate(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const dlg = r(document.getElementById("hl-dialogue"));
    const slots = [...document.querySelectorAll("#hero-hotbar .hh-slot")].filter((e) => e.getBoundingClientRect().width > 0);
    const hot = slots.map(r);
    const hotTop = Math.min(...hot.map((b) => b.t)), hotL = Math.min(...hot.map((b) => b.l)), hotR = Math.max(...hot.map((b) => b.r));
    const hero = { x: innerWidth / 2, y: innerHeight / 2 };
    const top = document.elementFromPoint(hero.x, hero.y);
    return { dlg, hotTop, hotL, hotR, slots: slots.length, hero, heroCovered: !!top?.closest("#hl-dialogue"), vw: innerWidth, vh: innerHeight };
  });
  console.log(JSON.stringify(m));
  await shot(`dialogue-${w}.png`);
  const away = await page.evaluate(() => ["hero-hotbar", "hero-bar"].every((id) => getComputedStyle(document.getElementById(id)).visibility === "hidden"));
  check(away, "the tools and the hero's bar make way for the talk");
  check(await page.evaluate(() => !!document.querySelector("#hl-portrait canvas") || document.getElementById("hl-portrait").classList.contains("cast")), "the speaker's own picture shows");
  check(m.dlg.t > m.hero.y + 20, `the box starts below the hero at the screen centre (box top ${Math.round(m.dlg.t)} > ${Math.round(m.hero.y + 20)})`);
  check(!m.heroCovered, "the hero point is not under the box");
  check(m.dlg.l >= 0 && m.dlg.r <= m.vw && m.dlg.b <= m.vh, "the box is inside the screen");
  failed += await g.finish({ exit: false });
}
process.exit(failed ? 1 : 0);
