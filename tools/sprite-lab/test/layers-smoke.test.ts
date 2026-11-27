// Headless smoke test of the Layers tab on a scratch copy (LAB_ROOT): the committed starter set loads, legs / torso /
// head clips are picked and played, MOUNT and CROUCH swap clips (crouch lowers the torso), dragging the waist pin
// nudges the torso for that frame (undo / redo / save), the stacked layers equal the full-rig frames within the
// threshold for idle / walk / attack (several weapons), a new look is baked through the UI into the scratch root and
// comes back after a reload, a contact sheet exports, and there are zero console errors.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { startLab, type Lab } from "../server/lab.ts";
import { scratchRoot } from "./helpers.ts";
import { lookId, validateLayers, DEFAULT_LOOKS } from "../shared/layers.ts";

const SCRATCH = "/tmp/claude-1000/-home-james/e750a2dc-86fa-43ba-992d-dfa7a0e3a701/scratchpad";
const PW_PKG = process.env.LAB_PLAYWRIGHT_PKG || "/home/james/projects/auto-loan-ff-release/package.json";
const CHROME = process.env.LAB_CHROME || `${SCRATCH}/pw-browsers/chromium-1234/chrome-linux64/chrome`;
const SHOTS = process.env.LAB_SHOTS || `${SCRATCH}/lab-shots`;
const PORT = 31865;
/** Stacked layers vs the full-rig frame: share of the figure's pixels that differ by more than 8 levels. */
const MAX_DIFF_PCT = 2;

type Any = any;
let lab: Lab, root: string, browser: Any;
before(async () => {
  assert.ok(existsSync(PW_PKG), `Playwright package not found at ${PW_PKG} (set LAB_PLAYWRIGHT_PKG)`);
  assert.ok(existsSync(CHROME), `Chromium not found at ${CHROME} (set LAB_CHROME)`);
  mkdirSync(SHOTS, { recursive: true });
  root = await scratchRoot({ sprites: true, heroNpc: true });
  lab = await startLab({ root, port: PORT, vite: true });
  const { chromium } = createRequire(PW_PKG)("playwright");
  browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
});
after(async () => {
  await browser?.close();
  await lab?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

const LAYERS = "client/public/rig/layers/player-v1";

test("Layers tab: pick, play, mount / crouch, nudge a pin, diff vs the full rig, bake a look, reload, export", { timeout: 300_000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
  const errors: string[] = [];
  page.on("console", (m: Any) => { if (m.type() === "error") errors.push(`console: ${m.text()} @ ${m.location()?.url || ""}`); });
  page.on("pageerror", (e: Any) => errors.push("pageerror: " + e.message));
  page.on("response", (r: Any) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  const L = (fn: string, ...a: Any[]) => page.evaluate(([f, args]: [string, Any[]]) => (window as Any).__layers[f](...args), [fn, a]);
  const state = () => L("state");

  await page.goto(lab.url);
  await page.waitForSelector("body[data-ready='1']", { timeout: 30_000 });
  await page.click("#tab-layers");
  await page.waitForFunction(() => (window as Any).__layers.state().baked, null, { timeout: 15_000 });
  let s = await state();
  assert.equal(s.look, "m1-sword1-sh1-hm1-a0-f0h1c1s1-bay");
  assert.ok(s.looks.length >= 6 && s.combos.includes("walking attack"), JSON.stringify(s));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/layers-idle.png` });

  // pick legs walk + torso attack in the selects, play, pause
  await page.selectOption("#ly-legs", "walk");
  await page.selectOption("#ly-torso", "attack");
  await page.selectOption("#ly-sync", "own");
  await page.click("#ly-play");
  await page.waitForTimeout(700);
  await page.click("#ly-play");
  s = await state();
  assert.deepEqual([s.pick.legs, s.pick.torso, s.pick.head], ["walk", "attack", "attack"]);
  assert.ok(s.frames.legs > 0 || s.frames.torso > 0, "playback advanced: " + JSON.stringify(s.frames));
  await page.click("#ly-tint");
  await page.screenshot({ path: `${SHOTS}/layers-walking-attack-tint.png` });
  await page.click("#ly-tint");
  await page.selectOption("#ly-sync", "legs");

  // MOUNT: seated legs + horse; CROUCH: crouched legs, the torso drops with the hip
  await page.click("#ly-mount");
  s = await state();
  assert.deepEqual([s.pick.legs, s.pick.torso], ["mounted-walk", "mounted-attack"]);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/layers-mounted.png` });
  const handles0 = await L("handles");
  assert.ok(handles0["horse.saddle"] && handles0["legs.seat"], "horse saddle + seat pins: " + Object.keys(handles0));
  assert.ok(Math.hypot(handles0["horse.saddle"][0] - handles0["legs.seat"][0], handles0["horse.saddle"][1] - handles0["legs.seat"][1]) < 1, "the saddle sits on the seat");
  await page.click("#ly-mount");
  await L("setPick", { legs: "idle", torso: "idle", head: "" }, 0);
  const idleWaist = (await L("handles"))["torso.waist"][1];
  await page.click("#ly-crouch");
  s = await state();
  assert.deepEqual([s.pick.legs, s.pick.torso], ["crouch", "crouch"]);
  const crouchWaist = (await L("handles"))["torso.waist"][1], zoom = Number(await page.inputValue("#ly-zoom"));
  assert.ok(Math.abs((crouchWaist - idleWaist) / zoom - 9) <= 1, `crouch lowers the torso ~9 px: ${(crouchWaist - idleWaist) / zoom}`);
  assert.match(await page.textContent("#ly-readout"), /bob +\+9/);
  await page.screenshot({ path: `${SHOTS}/layers-crouch.png` });
  await page.click("#ly-crouch");

  // drag the waist pin: a per-frame torso nudge, undo / redo, save to disk
  await L("setPick", { legs: "idle", torso: "idle", head: "" }, 2);
  const h = (await L("handles"))["torso.waist"];
  assert.ok(h, "waist handle");
  await page.mouse.move(h[0], h[1]); await page.mouse.down();
  await page.mouse.move(h[0] + 3 * zoom, h[1] - 2 * zoom, { steps: 6 }); await page.mouse.up();
  await page.waitForSelector("#ly-dirty.on");
  s = await state();
  assert.deepEqual(s.nudges, { "torso/idle/2": [3, -2] });
  await page.screenshot({ path: `${SHOTS}/layers-nudge.png` });
  await page.click("#undo"); s = await state(); assert.deepEqual(s.nudges, {}); assert.equal(s.dirty, false);
  await page.click("#redo"); s = await state(); assert.deepEqual(s.nudges, { "torso/idle/2": [3, -2] });
  await page.keyboard.press("Control+s");
  await page.waitForSelector("#ly-dirty:not(.on)", { timeout: 15_000 });
  const disk = JSON.parse(await readFile(path.join(root, LAYERS, "layers.json"), "utf8"));
  assert.deepEqual(disk.looks[s.look].nudges, { "torso/idle/2": [3, -2] });
  assert.deepEqual(validateLayers(disk, "player-v1"), []);

  // stacked layers vs the full-rig frame (matched pairs), several weapons
  const diffs: Record<string, Any> = {};
  for (const id of ["m1-sword1-sh1-hm1-a0-f0h1c1s1-bay", "m1-spear1-a0-f0h1c1s1-bay", "m1-bow1-a0-f0h1c1s1-bay"]) {
    await L("setLook", DEFAULT_LOOKS.find((v) => lookId(v) === id));
    for (const clip of ["idle", "walk", "attack"]) {
      const d = await L("measure", clip, 8);
      diffs[`${id} ${clip}`] = d;
      assert.ok(d.pct < MAX_DIFF_PCT, `${id} ${clip}: ${d.pct}% of ${d.total} px differ by > 8 levels`);
    }
  }
  console.log("layers vs full rig (> 8 levels): " + Object.entries(diffs).map(([k, d]) => `${k} ${d.differ}/${d.total} = ${d.pct}%`).join("; "));
  await L("setLook", DEFAULT_LOOKS[1]);
  await L("setPick", { legs: "attack", torso: "attack", head: "" }, 5);
  await page.selectOption("#ly-ref", "diff");
  await page.waitForTimeout(200);
  assert.match(await page.textContent("#ly-status"), /diff vs full rig: \d+\/\d+ px = [\d.]+%/);
  await page.screenshot({ path: `${SHOTS}/layers-diff.png` });
  await page.selectOption("#ly-ref", "side");
  await page.screenshot({ path: `${SHOTS}/layers-side.png` });
  await page.selectOption("#ly-ref", "none");

  // bake a look that is not in the starter set through the UI, into the scratch root
  const newLook = DEFAULT_LOOKS[15];    // female, unarmed, armour 3
  await L("setLook", newLook);
  assert.equal((await state()).baked, false);
  await page.click("#ly-bake");
  await page.click(".modal-form button[type=submit]");
  await page.waitForFunction(() => /Baked 1 look/.test(document.getElementById("toasts")?.textContent || ""), null, { timeout: 120_000 });
  const id = lookId(newLook);
  for (const f of ["legs-walk.png", "torso-attack.png", "head-idle.png", "horse-mounted-walk.png"]) assert.ok((await stat(path.join(root, LAYERS, id, f))).size > 100, f);
  await page.reload();
  await page.waitForSelector("body[data-ready='1']", { timeout: 30_000 });
  await page.click("#tab-layers");
  await page.click(`#ly-looks li[data-look="${id}"]`);
  await page.waitForFunction(() => (window as Any).__layers.state().baked, null, { timeout: 15_000 });
  s = await state();
  assert.equal(s.look, id);
  const d = await L("measure", "walk", 8);
  assert.ok(d.pct < MAX_DIFF_PCT, `new look walk: ${d.pct}%`);
  await page.screenshot({ path: `${SHOTS}/layers-new-look.png` });

  // contact sheet of the combos
  await page.click("#ly-export");
  await page.click(".modal-form button[type=submit]");
  await page.waitForSelector("#rig-export-box");
  await page.screenshot({ path: `${SHOTS}/layers-contact.png` });
  await page.click("#rig-export-save");
  await page.waitForFunction(() => /Saved art-sources\/lab\/exports/.test(document.getElementById("toasts")?.textContent || ""), null, { timeout: 15_000 });
  await page.click("#rig-export-close");
  assert.ok((await stat(path.join(root, "art-sources/lab/exports", `layers-player-v1-${id}.png`))).size > 1000);

  assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
});
