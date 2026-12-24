#!/usr/bin/env node
// Q3b.2: the loot screen. Six bandit bodies (a worn weapon and armour each) round the hero; the troops gather them
// (the `spoils` hook's gather) and the screen opens with twelve pieces; Keep / Carry / Leave move one piece each, the
// "Spoils (N)" button follows the count. Screenshot of the open screen.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/loot-smoke.mjs --out <screenshot dir> [--port 31990]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "loot-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31990")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot, visible } = g;

const r = await hook("spoils", { seed: 6, gather: true });
check(r.pile.length === 12 && r.bodies.length === 0, `twelve pieces gathered, no body left holding gear (${r.pile.length})`);
await page.waitForSelector("#loot-panel:not([hidden])", { timeout: 10000 });
const rows = () => page.locator("#loot-panel tbody tr").count();
check((await rows()) === 12, "the loot screen lists the twelve pieces");
check((await page.locator("#loot-target option").count()) >= 1, "the Equip on list has the hero");
await shot("loot-screen.png");
await page.locator("#loot-panel tbody tr").first().getByRole("button", { name: "Keep" }).click();
await sleep(600);
check((await rows()) === 11 && /armoury/.test(await page.locator("#loot-panel .store-result").innerText()), "Keep sends one piece to the armoury");
await page.locator("#loot-panel tbody tr").first().getByRole("button", { name: "Carry" }).click();
await sleep(600);
check(/Carried with the army \(1 \//.test(await page.locator("#loot-panel").innerText()), "Carry moves one piece into the carried list");
await page.locator("#loot-panel tbody tr").first().getByRole("button", { name: "Leave" }).click();
await sleep(600);
const after = await hook("spoils", {});
check(after.pile.length === 9 && after.carry.length === 1, `pile 9, carried 1 (${after.pile.length}, ${after.carry.length})`);
await sleep(1500);
check(await visible("#loot-badge") && /Spoils \(10\)/.test(await page.locator("#loot-badge").innerText()), "the Spoils button shows the 10 waiting");
await shot("loot-screen-sorted.png");
await page.keyboard.press("Escape");
await sleep(300);
check(!(await visible("#loot-panel")), "Esc closes it");
// Q4.8: prisoners on the same screen, which opens on them: ransom pays, the group leaves the list.
await hook("spoils", { prisoners: 4 });
await sleep(1500);
await page.waitForSelector("#loot-panel .loot-prisoners", { timeout: 10000 });
const held = await page.locator("#loot-panel .loot-prisoners").innerText();
check(/4 prisoners/.test(held) && /Ransom \(34 gold\)/.test(held) && /Recruit/.test(held) && /Let go/.test(held), `the prisoners' row: ${held.replace(/\s+/g, " ")}`);
await shot("q4.8-prisoners.png");
await page.locator("#loot-panel .loot-prisoners").getByRole("button", { name: /Ransom/ }).click();
await sleep(600);
check(/4 prisoners ransomed for 34 gold/.test(await page.locator("#loot-panel .store-result").innerText()) && (await page.locator("#loot-panel .loot-prisoners").count()) === 0, "Ransom pays and the row goes");
await g.finish();
