#!/usr/bin/env node
// Q4.12 morale, fatigue and formations: a regiment's banner shows its morale and tiredness. Twelve militia formed facing
// north meet four orcs; the play view (zoom 2) shows the fighting regiment's banner with its
// morale and tiredness bars, the strategy view shows it too and the army strip's morale is the army's own.
// Browser check (Playwright + Chromium, see client/browser-harness.mjs); not part of `npm test` / test:quick.
//   node client/morale-banners-smoke.mjs --out <screenshot dir> [--port 31990]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "morale-banner-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "31990")), width: 1366, height: 768, shotDir: OUT });
const { page, send, hook, check, shot } = g;
const T = 32;

let tcs = (await hook("placeTownCenter", { tx: -1, ty: -1 })).townCenters;
if (!tcs.length) tcs = (await hook("placeTownCenter", { tx: 80, ty: 80 })).townCenters;
const tc = tcs[0];
// The fight: 14 tiles east of the Town Center, the hero standing just south-west of it.
const fx = tc.x + 14, fy = tc.y + 2;
await hook("teleportPlayer", { x: (fx - 3) * T, y: (fy + 3) * T });
const ids = [];
for (let i = 0; i < 12; i++) {
  const r = await hook("spawnSoldier", { kind: "militia", x: (fx - 3 + (i % 6) + 0.5) * T, y: (fy + Math.floor(i / 6) + 0.5) * T });
  if (r.id) ids.push(r.id);
}
check(ids.length >= 10, `militia spawned (${ids.length} of 12; a rock can take a tile)`);
await hook("ignorePlayers", { value: true });
await send({ type: "regimentOrder", unitIds: ids, order: { kind: "move", x: (fx + 0.5) * T, y: (fy + 0.5) * T, facing: -Math.PI / 2 } });
await sleep(4000);
for (let i = 0; i < 4; i++) await hook("spawnMob", { kind: "orc", tx: fx - 2 + i, ty: fy - 4, regimentId: "smoke-band" });
let st = null;
for (let k = 0; k < 20; k++) {
  await sleep(500);
  st = await hook("playerMoraleState");
  const r = st.regiments.find((x) => ids.some((id) => st.unitRegiment[id] === x.id));
  if (r && r.morale < 92) break;
}
// A few seconds more of fighting, so the tiredness bar has filled a little too.
await sleep(2500);
st = await hook("playerMoraleState");
const reg = st.regiments.find((x) => ids.some((id) => st.unitRegiment[id] === x.id));
check(reg && reg.active && reg.morale < 100, `the regiment is fighting and losing morale (${reg ? reg.morale.toFixed(0) : "none"})`);
await shot("q4.12-morale-banner-zoom2.png");

// The strategy view: the same banner, the army strip's morale.
await page.keyboard.press("Tab");
await sleep(1500);
const strip = await page.evaluate(() => document.getElementById("army-strip")?.textContent ?? "");
check(/Morale \d+/.test(strip), `the army strip shows the army's morale (${strip.replace(/\s+/g, " ")})`);
await shot("q4.12-morale-banner-strategy.png");
await g.finish();
