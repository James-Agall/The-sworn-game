#!/usr/bin/env node
// Q1.3: Tab closes a conversation, the same as Escape (sends dialogueClose, hides the box).
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/talk-tab-smoke.mjs --out <screenshot dir> [--port 31972]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "talk-tab-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31972")), shotDir: OUT });
const { page, hook, check, shot, visible } = g;
const TILE = 32;
const closes = () => page.evaluate(() => window.__sent.filter((m) => m.type === "dialogueClose").length);
const waitBox = async (want, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await visible("#hl-dialogue")) === want) return true; await sleep(100); } return false; };

const info = await hook("village", { name: true });
const v = info.named[0];
await hook("teleportPlayer", { x: 40 * TILE, y: 40 * TILE });
await hook("village", { place: { id: v.id, x: 40 * TILE + TILE, y: 40 * TILE } });
await sleep(1500);
for (const key of ["Escape", "Tab"]) {
  await page.keyboard.press("e");
  check(await waitBox(true), `${key}: E opens the conversation with ${v.name}`);
  if (key === "Tab") await shot("talk-tab-open.png");
  const before = await closes();
  await page.keyboard.press(key);
  check(await waitBox(false), `${key}: the box is hidden`);
  check((await closes()) === before + 1, `${key}: dialogueClose was sent`);
  await sleep(500);
}
await g.finish();
