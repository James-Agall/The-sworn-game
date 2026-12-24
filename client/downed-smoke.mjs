#!/usr/bin/env node
// Q4.16 in the browser: a beaten hero sees the wounded plate, not the heir picker or game over, and rises; a captured one
// sees the ransom, rescue and escape (not yet possible: greyed out); paying frees them.
//   node client/downed-smoke.mjs [--out <dir>] [--port 32010]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "downed-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32010")), width: 1366, height: 768, shotDir: OUT });
const { page, hook, check, shot, visible } = g;
const text = () => page.locator("#downed-panel").innerText().then((t) => t.replace(/\s+/g, " "));
const wait = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await fn()) return true; return false; };

await hook("heroDeath", { legacy: false });
await hook("damagePlayer", { amount: 1e6 });
check(await wait(() => visible("#downed-panel"), 5000), `the plate shows: ${await text()}`);
check(!(await visible("#heir-picker")) && !(await visible("#game-over")), "no heir picker and no game over");
await sleep(1200);
await shot("q4.16-wounded.png");
check(await wait(async () => !(await visible("#downed-panel")), 20000), "the hero comes to and the plate goes");

await hook("heroDeath", { held: 30 });
await wait(() => visible("#downed-panel"), 5000);
const act = (a) => page.locator(`#downed-acts [data-act=${a}]`);
check(/Captured/.test(await text()) && (await act("ransom").isEnabled()) && (await act("escape").isDisabled()) && (await act("rescue").isEnabled()), `captured: ${await text()}`);
await sleep(1500);
await shot("q4.16-captured.png");
if (await visible("#downed-panel")) await act("ransom").click();
check(await wait(async () => !(await visible("#downed-panel")), 4000), "paying the ransom frees the hero");
await g.finish();
