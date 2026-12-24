#!/usr/bin/env node
// Q4.6: caravan roads on the strategy map with what each trip earned. Two Trading Posts, one trading with a friendly
// town and one with a second settlement of the clan; both make a trip, then a screenshot. The map's figures are compared
// with the stores and with the Caravans tab. Browser check (client/browser-harness.mjs); not part of `npm test`.
//   node client/caravan-routes-smoke.mjs --out <screenshot dir> [--port 31992]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "256";
process.env.SWORN_WORLD_SEED ??= "20261110";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "caravan-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31992")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;
const at = (x, y) => hook("teleportPlayer", { x: (x + 0.5) * T, y: (y + 0.5) * T });
await page.evaluate(() => window.__ws.addEventListener("message", (e) => { if (typeof e.data === "string" && e.data.includes('"caravanRoutes"')) { const m = JSON.parse(e.data); if (m.type === "caravanRoutes") window.__routes = m.routes; } }));

await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 128, ty: 128 })).townCenters;
const tc = tcs[0];
const town = (await hook("sitesState")).sites.filter((x) => x.faction === "human" && !x.cleared && !x.captured && Math.hypot(x.keepX - tc.x, x.keepY - tc.y) >= 30)
  .sort((a, b) => Math.hypot(a.keepX - tc.x, a.keepY - tc.y) - Math.hypot(b.keepX - tc.x, b.keepY - tc.y))[0];
await at(town.keepX, town.keepY + 2);
await hook("sightSite", { siteId: town.id });
await hook("fastForward", { ticks: 40 });
await hook("diploSet", { siteId: town.id, relation: 40, stock: { gold: 900, iron: 60, wood: 0 } });
// The second settlement, 25-45 tiles off on the side away from the town.
let second = null;
const away = Math.atan2(tc.y - town.keepY, tc.x - town.keepX);
for (let k = 0; k < 60 && !second; k++) {
  const a = away + ((k % 12) - 6) * 0.25, r = 26 + Math.floor(k / 12) * 4;
  const x = Math.round(tc.x + Math.cos(a) * r), y = Math.round(tc.y + Math.sin(a) * r);
  const now = (await hook("placeTownCenter", { tx: x, ty: y })).townCenters;
  second = now.find((t) => t.x !== tc.x || t.y !== tc.y) ?? null;
}
check(!!second, `a second settlement stands (${second?.x}, ${second?.y})`);
await at(tc.x + 2, tc.y + 3);
const posts = [[tc.x + 5, tc.y + 5], [tc.x - 5, tc.y + 5]];
for (const [tx, ty] of posts) await hook("wagonPost", { tx, ty, level: 2, auto: false });
await hook("fastForward", { ticks: 40 });
const sent = [await hook("wagonSend", { tx: posts[0][0], ty: posts[0][1], dest: `s:${town.id}` }), await hook("wagonSend", { tx: posts[1][0], ty: posts[1][1], dest: `t:${second.x},${second.y}` })];
check(sent.every((s) => s.problem === ""), `both wagons leave (${sent.map((s) => s.problem || "ok").join(", ")})`);
await page.keyboard.press("Tab");
await sleep(3500);
let routes = await page.evaluate(() => window.__routes);
check(routes?.length === 2 && routes.every((r) => r.route.length >= 8 && r.leg === "out"), `two roads on the map (${routes?.map((r) => `${r.dest}: ${r.route.length / 2} points, ${r.leg}`).join("; ")})`);
let state;
for (let i = 0; i < 60; i++) {
  state = (await hook("wagonState")).posts;
  if (state.every((p) => !p.wagon || p.wagon.leg === "home")) break;
  await hook("fastForward", { ticks: 200 });
}
await sleep(3500);
routes = await page.evaluate(() => window.__routes);
check(routes?.every((r) => r.trips.length === 1), `each has its trip: ${JSON.stringify(routes?.map((r) => r.trips))}`);
check(state.every((p) => { const r = routes.find((q) => p.key === `${q.x},${q.y}`), t = r?.trips[0]; return t && (t.lost || t.gold === (p.lastTrip?.gold ?? 0)); }), `earnings match the trading posts' own books (${state.map((p) => `${p.lastTrip?.dest} ${p.lastTrip?.gold}`).join("; ")})`);
await hook("wagonSend", { tx: posts[0][0], ty: posts[0][1], dest: `s:${town.id}` });
await sleep(2500);
for (let i = 0; i < 4; i++) { await page.mouse.move(683, 420); await page.mouse.wheel(0, 240); await sleep(250); }
await sleep(1200);
await shot("q4.6-caravan-routes.png");
await page.evaluate(() => [...document.querySelectorAll("#manage-bar button")].find((b) => b.textContent === "Towns")?.click());
await page.waitForSelector("#towns-window:not([hidden])", { timeout: 10000 });
await page.evaluate(() => [...document.querySelectorAll("#towns-window .tw-tabs button")].find((b) => b.textContent === "Caravans")?.click());
await sleep(1500);
const tab = await page.evaluate(() => document.getElementById("towns-window").innerText);
check(routes.every((r) => tab.includes(`${r.earned} gold brought home in all`)), "the Caravans tab shows the same earnings");
await shot("q4.6-caravans-tab.png");
await g.finish();
