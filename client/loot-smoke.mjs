#!/usr/bin/env node
// The party pack (Q3b.2). Bandit bodies round the hero are stripped into it (the `spoils` hook's gather): no window opens
// by itself, the Hero menu shows the number and opens it; a piece can be left; Deposit works only next to the Town
// Center or a chest. Prisoners walk behind the hero, bound; ransom pays. Screenshots of each.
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

const top = await page.locator("#colony-header").boundingBox();
check(top.y === 0, "the top-left bar hangs from the top edge of the screen");
const r = await hook("spoils", { seed: 6, gather: true });
const n = r.carry.length;
check(n >= 6 && r.carry.every((p) => p.tier >= 2 || n === 12), `the best ${n} pieces are in the party pack`);
await sleep(1500);
check(!(await visible("#loot-panel")) && (await page.locator("#loot-badge").count()) === 0, "no window and no loose button");
const openPack = async () => { await page.locator('[data-menu="Hero"]').click(); await sleep(200); await shot("hero-menu.png"); await page.locator('[data-window="Party pack"]').click(); await page.waitForSelector("#loot-panel:not([hidden])", { timeout: 10000 }); };
await page.locator('[data-menu="Hero"]').click();
check((await page.locator('[data-window="Party pack"] .menu-name').innerText()) === `Party pack (${n})`, "the Hero menu shows the number");
await page.locator('[data-menu="Hero"]').click();
await openPack();
const rows = () => page.locator("#loot-panel tbody tr").count();
const result = () => page.locator("#loot-panel .store-result").innerText();
check((await rows()) === n, "the party pack lists them");
check((await page.locator("#loot-target option").count()) >= 1, "the Equip on list has the hero");
await page.locator("#loot-panel tbody tr").last().getByRole("button", { name: "Leave" }).click();
await sleep(600);
check((await rows()) === n - 1 && /left on the field/.test(await result()), "Leave drops one");
await shot("party-pack.png");
const near = await page.locator("#loot-panel").getByRole("button", { name: "Deposit all" }).isEnabled();
console.log(`deposit possible here: ${near}`);
if (near) {
  await page.locator("#loot-panel").getByRole("button", { name: "Deposit all" }).click();
  await sleep(600);
  check((await rows()) === 0 && /armoury/.test(await result()), "Deposit all empties it into the armoury");
} else check(/Stand next to your Town Center/.test(await page.locator("#loot-panel").innerText()), "away from the stores it says where to go");
await page.keyboard.press("Escape");
await sleep(300);
check(!(await visible("#loot-panel")), "Esc closes it");
// Q4.8: prisoners walk behind the hero (well away from the town, or they are led to the Town Hall).
const p0 = await (await page.waitForFunction(() => window.__snap.players?.[0])).jsonValue();
await hook("teleportPlayer", { x: p0.x + 40 * 32, y: p0.y }); await sleep(1500);
await hook("spoils", { prisoners: 4 });
await page.keyboard.down("d"); await sleep(1800); await shot("prisoners-walk.png"); await page.keyboard.up("d"); await sleep(700);
const line = (await hook("prison", {})).held;
check(line.length === 4 && line.every((h) => h.at === "hero" && h.x > p0.x + 41 * 32), `four follow (${line.map((h) => Math.round(h.x / 32 - p0.x / 32)).join(", ")} tiles on)`);
await shot("prisoners-follow.png");
await openPack();
const held = await page.locator("#loot-panel .loot-prisoners").innerText();
check(/4 prisoners with you, bound/.test(held) && /Ransom \(34 gold\)/.test(held) && /Let go/.test(held), `the prisoners' part: ${held.replace(/\s+/g, " ")}`);
await shot("party-pack-prisoners.png");
await page.locator("#loot-panel .loot-prisoners").getByRole("button", { name: /Ransom/ }).click();
await sleep(600);
check(/4 prisoners ransomed for 34 gold/.test(await result()) && (await page.locator("#loot-panel .loot-prisoners").count()) === 0, "Ransom pays and they go");
await g.finish();
