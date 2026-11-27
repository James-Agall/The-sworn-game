#!/usr/bin/env node
// Bake player layer looks headlessly: starts the Lab server on a private port, opens the Layers tab in headless
// Chromium (the bake needs a 2D canvas: it runs the game's client/src/heroRig.ts) and calls the tab's own bake, which
// writes client/public/rig/layers/player-v1/ through the save server (allow-list, atomic writes, backups).
//
//   node tools/sprite-lab/scripts/bake-layers.mjs [--looks starter|defaults|all|<id>,<id>] [--root <dir>] [--port 31880]
//
// --looks starter   the 6 looks committed to the repo (default)
//         defaults  the full default set (20 looks, ~28 MB)
//         all       re-bake every look already listed in layers.json (after a rig change)
//         <ids>     look ids already in layers.json
// --root            Lab root to write into (default: the repo; tests pass a scratch copy)
// Playwright: LAB_PLAYWRIGHT_PKG (a package.json whose folder has playwright) and LAB_CHROME (a Chromium binary).
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRATCH = "/tmp/claude-1000/-home-james/e750a2dc-86fa-43ba-992d-dfa7a0e3a701/scratchpad";
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const looks = opt("--looks", "starter"), root = path.resolve(opt("--root", path.resolve(LAB, "..", ".."))), port = Number(opt("--port", "31880"));
const PW_PKG = process.env.LAB_PLAYWRIGHT_PKG || "/home/james/projects/auto-loan-ff-release/package.json";
const CHROME = process.env.LAB_CHROME || `${SCRATCH}/pw-browsers/chromium-1234/chrome-linux64/chrome`;
if (!existsSync(PW_PKG) || !existsSync(CHROME)) { console.error(`Playwright (${PW_PKG}) or Chromium (${CHROME}) not found: set LAB_PLAYWRIGHT_PKG / LAB_CHROME`); process.exit(2); }

const { startLab } = await import(path.join(LAB, "server", "lab.ts"));
const lab = await startLab({ root, port, vite: true });
const { chromium } = createRequire(PW_PKG)("playwright");
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("console", (m) => { if (m.type() === "log") console.log(m.text()); if (m.type() === "error") console.error("console:", m.text()); });
  page.on("pageerror", (e) => { console.error("pageerror:", e.message); code = 1; });
  await page.goto(lab.url);
  await page.waitForSelector("body[data-ready='1']", { timeout: 60_000 });
  await page.click("#tab-layers");
  const which = ["starter", "defaults", "all"].includes(looks) ? looks : looks.split(",");
  const r = await page.evaluate((w) => window.__layers.bake(w, true), which);
  console.log(`baked ${r.looks} look(s): ${r.files} atlases, ${Math.round(r.bytes / 1024)} KB, ${(r.ms / 1000).toFixed(1)} s -> ${path.join(root, "client/public/rig/layers/player-v1")}`);
} catch (e) {
  console.error("bake failed:", e.message);
  code = 1;
} finally {
  await browser.close();
  await lab.close();
}
process.exit(code);
