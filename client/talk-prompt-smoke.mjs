#!/usr/bin/env node
// Q1.2: "E: Talk to <name>" shows while the hero stands in talking range of a villager and is gone after walking away.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/talk-prompt-smoke.mjs --out <screenshot dir> [--port 31970]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "talk-prompt-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31970")), shotDir: OUT });
const { page, hook, check, shot, visible } = g;
const promptText = () => page.evaluate(() => { const e = document.getElementById("hl-talk-prompt"); return e && !e.hidden && getComputedStyle(e).display !== "none" ? e.textContent : null; });
const waitPrompt = async (want, ms = 5000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await promptText(); if (!!v === want) return v; await sleep(150); } return v; };

const info = await hook("village", { name: true });
const v = info.named.find((c) => c.name);
check(!!v, `a named villager exists (${v?.name})`);
const TILE = 32;
await hook("teleportPlayer", { x: 40 * TILE, y: 40 * TILE });
await hook("village", { place: { id: v.id, x: 40 * TILE + TILE, y: 40 * TILE } });
const shown = await waitPrompt(true);
check(shown === `E: Talk to ${v.name}`, `prompt next to the villager: ${JSON.stringify(shown)}`);
await shot("talk-prompt-near.png");
await hook("teleportPlayer", { x: 100 * TILE, y: 100 * TILE });
const gone = await waitPrompt(false);
check(gone === null, `prompt gone after walking away: ${JSON.stringify(gone)}`);
await shot("talk-prompt-away.png");
await g.finish();
