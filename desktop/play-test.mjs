#!/usr/bin/env node
// Q5.4: plays a built desktop app end to end: new game, save, quit, Continue. Not part of `npm test` (needs a build):
//   npm --prefix desktop run pack && node desktop/play-test.mjs [--exe <The Sworn Game.exe>] [--out <picture folder>]
// The app runs hidden with a scratch data folder, so the player's own saves and settings are never opened.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : def; };
const EXE = path.resolve(arg("exe", path.join(import.meta.dirname, "pack", "win-unpacked", "The Sworn Game.exe")));
assert(existsSync(EXE), `no app at ${EXE}: build it with npm --prefix desktop run pack`);
const user = mkdtempSync(path.join(os.tmpdir(), "sworn-desktop-"));
const OUT = path.resolve(arg("out", path.join(user, "shots")));
const saves = path.join(user, "saves");
const read = (name) => { const b = readFileSync(path.join(saves, name)); return JSON.parse(name.endsWith(".gz") ? gunzipSync(b) : b); };

const run = (mode) => new Promise((resolve, reject) => {
  const env = { ...process.env, SWORN_SELFTEST_USER: user, SWORN_SELFTEST_PLAY: mode, SWORN_SELFTEST_OUT: OUT, SWORN_LLM_URL: "http://127.0.0.1:9" };
  for (const k of ["ELECTRON_RUN_AS_NODE", "SWORN_LLM_MODE", "COLONY_SAVE_DIR"]) delete env[k];
  const proc = spawn(EXE, [], { env, stdio: "ignore", windowsHide: true });
  const late = setTimeout(() => { proc.kill(); reject(new Error(`${mode}: the app did not finish in 4 minutes`)); }, 240000);
  proc.on("exit", () => {
    clearTimeout(late);
    const log = readFileSync(path.join(user, "logs", "server.log"), "utf8");
    const file = path.join(OUT, `result-${mode}.json`);
    if (!existsSync(file)) return reject(new Error(`${mode}: no result\n${log.slice(-2000)}`));
    resolve({ ...JSON.parse(readFileSync(file, "utf8")), log });
  });
});
const clean = (r) => {
  assert(r.ok, `${r.mode}: ${r.error}\n${r.log.slice(-1500)}`);
  const errors = r.log.split("\n").filter((l) => /\[page:(error|3)\]|renderer gone|startup failed/.test(l));
  assert.deepEqual(errors, [], `${r.mode}: errors in the log`);
};
try {
  const first = await run("new");
  clean(first);
  const saved = read("slot1.json");
  assert(readdirSync(saves).some((f) => /^autosave/.test(f)), "quitting wrote an autosave");
  console.log(`PASS new game, saved and quit (tick ${saved.state.cycleTick})`);
  const again = await run("continue");
  clean(again);
  const newest = readdirSync(saves).filter((f) => /^autosave/.test(f)).map((f) => ({ f, at: Number(/\d+/.exec(f)?.[0] ?? 0) })).sort((a, b) => b.at - a.at)[0].f;
  const after = read(newest), world = (s) => [s.state.worldNoiseSalt, s.state.townCenters[0].x, s.state.townCenters[0].y];
  assert.deepEqual(world(after), world(saved), "the same world");
  assert(after.state.cycleTick > saved.state.cycleTick, "and it went on from the save");
  console.log(`PASS Continue opens the same world and goes on (tick ${after.state.cycleTick})`);
  assert.equal(first.origin, again.origin, "the page keeps its address");
  assert.equal(first.minimap, false);
  assert.equal(again.minimap, false, "a setting changed in the first run is still changed");
  assert.equal(first.width, again.width);
  assert(Math.abs(again.width - 1600 / 1.25) < 3 && Math.abs(again.canvas - 1600) < 4, `the interface at 125% (${again.width} wide), the world still at full sharpness (${again.canvas})`);
  console.log("PASS changed settings, the interface size too, are kept after a restart");
  console.log(`pictures in ${OUT}`);
} finally {
  if (OUT.startsWith(user)) console.log("(pictures removed: pass --out to keep them)");
  rmSync(user, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
