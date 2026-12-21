#!/usr/bin/env node
// Q1.4: a shop panel never carries into another conversation. A worker's store panel is cleared when a talk ends and
// when a new talk opens or replaces the open one, even if the store message reached the client late (after the talk closed).
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/talk-shop-clear-smoke.mjs --out <screenshot dir> [--port 31974]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "talk-shop-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31974")), shotDir: OUT });
const { page, hook, check, shot, visible } = g;
const TILE = 32;
const waitFor = async (sel, want, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await visible(sel)) === want) return true; await sleep(100); } return false; };
// The server's "store" message for a worker's shop, delivered to the page as if it came over the socket.
const serverStore = (view) => page.evaluate((v) => window.__ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "store", view: v }) })), view);
const trader = { id: "w", title: "Test Trader: wares", lines: ["Prices are fair."], own: false, gold: 10, pack: { weight: 0, cap: 40 }, rows: [{ key: "wood", label: "Wood", kind: "good", stock: 5, buy: 2, buyLeft: 5, sellLeft: 0, carried: 0 }] };

const info = await hook("village", { name: true });
const v = info.named[0];
await hook("teleportPlayer", { x: 40 * TILE, y: 40 * TILE });
await hook("village", { place: { id: v.id, x: 40 * TILE + TILE, y: 40 * TILE } });
await sleep(1500);

// (1) Open a shop while talking, end the talk: the shop goes with it.
await page.keyboard.press("e");
check(await waitFor("#hl-dialogue", true), "a talk is open");
await serverStore(trader);
check(await waitFor("#store-panel", true), "the trader's shop panel is open during the talk");
await shot("shop-open.png");
await page.keyboard.press("Escape");
check(await waitFor("#hl-dialogue", false), "the talk is closed");
check(await waitFor("#store-panel", false), "the shop panel is gone when the talk ends");

// (2) A shop that arrives late (nobody is talking) must not stay into the next talk with the farmer.
await serverStore(trader);
check(await waitFor("#store-panel", true), "a late store message shows the panel");
await page.keyboard.press("e");
check(await waitFor("#hl-dialogue", true), "the next talk opens");
check(await waitFor("#store-panel", false), "no shop panel in the next conversation");
await shot("shop-cleared-next-talk.png");

// (3) A talk with someone else replaces the open one (no close in between): the shop goes; the same talk going on keeps it.
const serverTalk = (name) => page.evaluate((n) => window.__ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "dialogue", dialogue: { npc: { name: n, role: "villager", roleLabel: "Villager", color: 0x6aa84f }, text: "Well met.", choices: [{ label: "Farewell." }] } }) })), name);
await serverStore(trader);
check(await waitFor("#store-panel", true), "a shop is open in the talk");
await serverTalk(v.name);
await sleep(300);
check(await visible("#store-panel"), "the same talk going on keeps the shop");
await serverTalk("Someone Else");
check(await waitFor("#store-panel", false), "a talk with someone else replacing it clears the shop");
await shot("shop-cleared-replaced-talk.png");
await g.finish();
