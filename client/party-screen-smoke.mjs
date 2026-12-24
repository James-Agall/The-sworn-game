#!/usr/bin/env node
// Q4.1 the party screen: opens from the strategy top bar (Army) and from Shift+P; its totals match the Towns window's
// Soldiers tab; a screenshot. 12 soldiers, half hired, three following the hero, two far from home, a Keep hero.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/party-screen-smoke.mjs --out <screenshot dir> [--port 31990]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "party-screen-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31990")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;

let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
const tc = tcs[0];
await hook("teleportPlayer", { x: (tc.x + 3) * T, y: (tc.y + 4) * T });
const kinds = ["militia", "spearman", "archer", "pikeman", "knight", "cavalry"];
const ids = [];
for (let i = 0; i < 12; i++) {
  const away = i >= 10;
  const r = await hook("spawnSoldier", { kind: kinds[i % 6], x: (tc.x + (away ? 60 : -5 + (i % 6)) + 0.5) * T, y: (tc.y + 6 + Math.floor(i / 6)) * T });
  if (r.id) ids.push(r.id);
}
check(ids.length === 12, `12 soldiers spawned (${ids.length})`);
await hook("markHired", { ids: ids.filter((_, i) => i % 2 === 0) });
await hook("spawnHero", { heroClass: "champion", x: (tc.x + 2) * T, y: (tc.y + 3) * T });
await send({ type: "follow", unitIds: ids.slice(0, 3), on: true });
await hook("peopleState", { creative: false });
await hook("setStock", { stock: { grain: 2000, gold: 300 } });
await sleep(1500);

const tableText = () => page.evaluate(() => document.getElementById("army-window")?.innerText ?? "");
const summary = () => page.evaluate(() => document.querySelector("#army-window .tw-sub")?.textContent ?? "");

// From the strategy top bar.
await page.keyboard.press("Tab");
await sleep(800);
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Army")?.click());
await page.waitForSelector("#army-window:not([hidden])", { timeout: 10000 });
await sleep(1500);
let text = await tableText();
check(/Everyone \(13\)/.test(text), `top bar opens the party screen with everyone (13) listed: ${text.slice(0, 120)}`);
check(/Follows you/.test(text) && /At home/.test(text) && /Away from home/.test(text), "shows who follows, who waits at home and who is away");
check(/\(hired\)/.test(text) && /Dismiss/.test(text), "hired soldiers and the dismiss buttons are there");
const armySummary = await summary();
const daysLine = await page.evaluate(() => [...document.querySelectorAll("#army-window p")].find((p) => p.textContent.startsWith("Days left"))?.textContent ?? "");
const stripOf = () => page.evaluate(() => document.getElementById("army-strip")?.innerText ?? "");
const openStrip = await stripOf();
await shot("q4.1-party-screen.png");
await page.evaluate(() => document.querySelector("#army-window .tw-close")?.click());
check(await page.evaluate(() => document.getElementById("army-window").hidden), "the close button closes it");

// Q4.13 the army strip, with the party screen shut: the same numbers as the party screen's days line.
await sleep(1100);
// The party screen and the strip are rendered from the same message: compare them in the same moment, party screen open.
const pf = /food (\d+(?:\.\d)?|99\+) day/.exec(daysLine)?.[1], pw = /wages (\d+(?:\.\d)?|99\+) day/.exec(daysLine)?.[1];
check(await page.evaluate(() => { const e = document.getElementById("army-strip"); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; }), "the army strip shows in the strategy view");
check(pf && openStrip.includes(`Food ${pf}d`) && pw && openStrip.includes(`Wages ${pw}d`), `strip days match the party screen (${daysLine} | ${openStrip.replace(/\s+/g, " ")})`);
check(/Morale \d+/.test(openStrip) && /Wounded \d+/.test(openStrip) && /Ammo -/.test(openStrip), "strip shows morale, wounded and ammo");
await shot("q4.13-army-strip.png");

// Same figures as the Towns window.
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await page.waitForSelector("#towns-window:not([hidden])", { timeout: 10000 });
await page.evaluate(() => [...document.querySelectorAll("#towns-window .tw-tabs button")].find((b) => b.textContent === "Soldiers")?.click());
await sleep(1500);
const towns = await page.evaluate(() => {
  const total = [...document.querySelectorAll("#towns-window .tw-total td")].map((td) => td.textContent);
  return { total, sub: document.querySelector("#towns-window .tw-sub")?.textContent ?? "" };
});
const food = /food (\d+) a day/.exec(armySummary)?.[1], wages = /wages (\d+) gold a day/.exec(armySummary)?.[1];
check(towns.total[3] === food, `food a day matches the Towns window (${food} vs ${towns.total[3]})`);
check(towns.total[4] === `${wages} gold`, `wages a day match the Towns window (${wages} vs ${towns.total[4]})`);
check(new RegExp(`soldiers ${/^(\d+) soldier/.exec(armySummary)?.[1]} `).test(towns.sub), `soldier count matches (${armySummary} | ${towns.sub})`);
await page.evaluate(() => document.querySelector("#towns-window .tw-close")?.click());

// From the hotkey, in the adventure view too.
await page.keyboard.press("Tab");
await sleep(800);
await page.keyboard.press("Shift+P");
await page.waitForSelector("#army-window:not([hidden])", { timeout: 10000 });
await sleep(1200);
text = await tableText();
// The soldier left far from home may have been killed by now: everyone = the soldiers still counted + the hero.
const alive = Number(/(\d+) soldiers/.exec(await summary())?.[1]);
check(alive >= 11 && text.includes(`Everyone (${alive + 1})`), `Shift+P opens the party screen: ${text.slice(0, 160).replace(/\s+/g, " ")}`);
await page.evaluate(() => [...document.querySelectorAll("#army-window .tw-tabs button")].find((b) => b.textContent.startsWith("Following"))?.click());
await sleep(300);
const rows = await page.evaluate(() => document.querySelectorAll("#army-window tr[data-id]").length);
check(rows === 3, `the Following filter shows the 3 who follow (${rows})`);
await shot("q4.1-party-screen-hotkey.png");
// Q4.7: one soldier more in the first town's garrison.
const garrison = () => page.evaluate(() => document.querySelector("#army-window .army-garrison")?.firstChild?.textContent ?? "");
const g0 = await garrison();
await page.evaluate(() => [...document.querySelectorAll("#army-window .army-garrison button")].find((b) => b.textContent === "+1")?.click());
await sleep(1500);
const g1 = await garrison();
check(/: 0 of 0 soldiers/.test(g0) && /: 1 of 1 soldiers \(/.test(g1), `the garrison row: "${g0.trim()}", after +1 "${g1.trim()}"`);
await shot("q4.7-garrison.png");
await page.keyboard.press("Shift+P");
await sleep(300);
check(await page.evaluate(() => document.getElementById("army-window").hidden), "Shift+P closes it again");
// Last, as it takes time and soldiers far from home can die meanwhile. Back in the strategy view:
await page.keyboard.press("Tab");
await sleep(1500);
// Neither the strip nor the top-bar buttons cover each other, the header, the health bar or the goal box at any size.
for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768]]) {
  await page.setViewportSize({ width: w, height: h });
  await sleep(700);
  const hits = await page.evaluate(() => {
    const box = (id) => { const e = document.getElementById(id), r = e?.getBoundingClientRect(); return r && r.width && r.height ? { id, r } : null; };
    const all = ["army-strip", "manage-bar", "colony-header", "control-buttons", "player-bar", "goal-tracker"].map(box).filter(Boolean);
    const out = all.length < 5 ? [`only ${all.map((b) => b.id)} shown`] : [];
    for (const a of all.filter((x) => x.id === "army-strip" || x.id === "manage-bar"))
      for (const b of all) if (a.id !== b.id && a.r.left < b.r.right && a.r.right > b.r.left && a.r.top < b.r.bottom && a.r.bottom > b.r.top) out.push(`${a.id} over ${b.id}`);
    return out;
  });
  check(!hits.length, `${w}x${h}: strip and top-bar buttons overlap nothing ${hits.join(", ")}`);
  await shot(`q4.13-army-strip-${w}.png`);
}
await g.finish();
