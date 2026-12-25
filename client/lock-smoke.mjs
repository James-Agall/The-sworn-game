#!/usr/bin/env node
// Q4c.10 a Lock beside rapids in the browser, with a sea ship on them. Not part of `npm test`.
//   node client/lock-smoke.mjs --out <screenshot dir> [--port 32031]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

process.env.SWORN_WORLD_SIZE ??= "512";
process.env.SWORN_WORLD_SEED ??= "2";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "lock-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32031")), width: 1366, height: 768, shotDir: OUT });
await g.page.waitForFunction(() => { const e = document.getElementById("loading-title"); return !e || !e.offsetParent; }, null, { timeout: 60000 });
const made = await g.hook("boats", { lock: true });
await sleep(2500);
g.check(made.boats.length === 1, "a sea ship lies on the rapids beside the Lock");
await g.shot("q4c.10-lock.png");
await g.finish();
