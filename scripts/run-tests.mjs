#!/usr/bin/env node
// Test runner: `npm test` (from the repo root) runs every server/*-test.mjs and client/*-test.mjs one at a time,
// prints PASS/FAIL per file and a summary, and exits non-zero if any file failed.
//
//   npm test                      all tests
//   npm test -- town hero         only files whose name contains "town" or "hero"
//   npm test -- --timeout 300     per-test timeout in seconds (default: per-test table below, else 900)
//   npm test -- --quick           the quick set (scripts/quick-tests.txt)
//   npm test -- --list            print the selected files and exit
//
// Every test gets a private block of 10 ports (from 31000 up, checked free first; never 8080). Tests that boot their
// own server (they spawn src/index.ts themselves) get PORT / PORT_A / PORT_B / PORT_C inside the block. For the
// others the runner boots a fresh server on the block's first port with COLONY_TEST_HOOKS=1, a scratch
// COLONY_SAVE_DIR and the world size / env the test needs (SERVER_ENV below), then runs the test against it.
// Cleanup after each file: the test's and the server's process groups are killed, then anything still listening
// on the block's ports (servers a test spawned detached) is killed by PID. Logs: <tmp>/colony-test-logs/<name>.log.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, createWriteStream } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Q9 dawn council, Q10 home lots and Q11 Blood Night are ON in the game by default. Existing suites keep their old
// assumptions (regular raids, no dawn council); the tests that cover these features switch them on themselves.
for (const k of ["SWORN_DAWN_DRAFT", "SWORN_HOME_LOTS", "SWORN_BLOOD_NIGHT", "SWORN_ROUNDS", "SWORN_OWN_WORK", "SWORN_NEWCOMERS", "SWORN_RANKS", "SWORN_PERKS", "SWORN_AUTOSOLVE", "SWORN_COACH"]) process.env[k] ??= "0";

// Every test process (and the servers they spawn) preloads this so no console windows pop up on Windows.
if (process.platform === "win32" && !/hide-console-windows/.test(process.env.NODE_OPTIONS ?? "")) {
  const hide = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "hide-console-windows.mjs")).href;
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --import ${hide}`.trim();
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_DIR = path.join(ROOT, "server");
const CLIENT_DIR = path.join(ROOT, "client");
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "node_modules/tsx/dist/cli.mjs")].find((p) =>
  existsSync(p),
);
const LOG_DIR = path.join(os.tmpdir(), "colony-test-logs");
// COLONY_TEST_PORT_BASE: runs side by side (chunks, another checkout) each take their own range.
const PORT_BASE = Number(process.env.COLONY_TEST_PORT_BASE) || 31000;
const PORT_BLOCK = 10;
const NEVER_PORTS = new Set([8080, 5173, 5175]);
const DEFAULT_TIMEOUT_S = 900;

// Env for the server the runner boots (tests that don't spawn their own); it is passed to the test process too.
// World 160 is the server default. INSTANT: the older suites that place buildings and expect them at once
// (COLONY_INSTANT_BUILD=1, see ROADMAP "Builders, construction ..."); the builder suites test construction itself.
const W80 = { COLONY_WORLD_SIZE: "80" };
const INSTANT = { COLONY_INSTANT_BUILD: "1" };
// LEGACY: suites written before village life (2026-11-03): one starting builder, posts staffed by fresh units
// (state.legacyStaff). Tests of the people rules themselves run without it.
const LEGACY = { COLONY_LEGACY_STAFF: "1" };
// UNLOCK: suites written before the progression tree (2026-11-03) assume every building and upgrade is open:
// COLONY_UNLOCK_ALL=1 (state.testUnlockAll, honoured only with COLONY_TEST_HOOKS=1) switches the tree's gates and
// worker-tier speed off. Every server suite gets it (serverEnvFor) except the tree's own (TREE_SUITES).
const UNLOCK = { COLONY_UNLOCK_ALL: "1" };
// HERO_RESPAWN: suites written before village life phase 5 (2026-11-06) expect a fallen rider to rise at once at a
// Town Center: COLONY_HERO_RESPAWN=1 (state.legacyHeroRespawn, test hooks only). Every suite gets it; the smoke test
// (its own server) runs the heir rule.
const HERO_RESPAWN = { COLONY_HERO_RESPAWN: "1" };
// hero-tools: the tool gates (a scythe must be in the stores) and energy need gates and needs on. pottery: the clay
// pit / kiln / bricks gates. mines: the mine gates, infestation and hazards (off under COLONY_UNLOCK_ALL). agri-extra:
// the agriculture extras' gates, spoilage, sickness and orchard ages (off under COLONY_UNLOCK_ALL). industry-extra: the
// industry extras' gates and effects (bronze, steel, glass, coins; off under COLONY_UNLOCK_ALL).
const TREE_SUITES = new Set(["progression", "hero-tools", "pottery", "mines", "agri-extra", "industry-extra"]);
// LEGACY_BUILD: suites written before modular building phases 2-3 (2026-11-09) place Bakeries / Blacksmiths outside a
// roofed room and new Farm Plots / Hemp Fields: COLONY_LEGACY_BUILD=1 (state.legacyBuild, test hooks only) keeps that
// open. Every suite gets it except the rooms / zones suites (ROOM_SUITES), which test the new rules.
const LEGACY_BUILD = { COLONY_LEGACY_BUILD: "1" };
const ROOM_SUITES = new Set(["rooms", "zones", "work-priorities", "animals", "paddocks"]);
// NO_SEASONS: suites written before Stardew phase 5b (2026-11-09) expect crops to grow in any season, no rain watering
// and no daily water reset: COLONY_NO_SEASONS=1 (state.seasonsOff, test hooks only). Every suite gets it except the
// calendar, winter and agri-extra suites (SEASON_SUITES). The smoke test (its own server) runs with seasons on.
const NO_SEASONS = { COLONY_NO_SEASONS: "1" };
const SEASON_SUITES = new Set(["calendar", "winter", "agri-extra", "winter-prep-goal"]);
// FLAT_STATS: suites written before NPC stats (2026-12-10) expect every person to work, fight and learn alike:
// COLONY_FLAT_STATS=1 makes every new person 5 / 5 / 5 with no trait or passion (server/src/personStats.ts). Every suite
// gets it (client suites too) except the stats suites (STATS_SUITES), which test the rolled stats themselves.
const FLAT_STATS = { COLONY_FLAT_STATS: "1" };
const STATS_SUITES = new Set(["npc-stats"]);
// Q1.9: suites that failed now and then on some maps run on one fixed map (the world seed is pinned). Not every map
// suits every suite: cavalry-siege needs open ground on one side of the Town Center (seed 13 has none, so its
// regenerate-until-clear loop gave the same crowded map 60 times), warbands needs room for camps on its 256 map
// (worldgen 27 moved the maps: seed 10 no longer has open ground, seed 2 does) (seed 13 has ~200 spots where one fits, seed 16 ~460: fewer "no free camp spot" draws).
const PINNED_SEEDS = { warbands: "16", "cavalry-siege": "2", "combat-line": "13", "army-damage": "13", "raid-morale": "13", "economy-goods": "13", "save-load": "13", "raid-march": "13" };
const serverEnvFor = (name) => ({
  ...(PINNED_SEEDS[name] ? { COLONY_WORLD_SEED: PINNED_SEEDS[name] } : {}),
  ...(STATS_SUITES.has(name) ? {} : FLAT_STATS),
  ...HERO_RESPAWN, ...(SEASON_SUITES.has(name) ? {} : NO_SEASONS), ...(ROOM_SUITES.has(name) ? {} : LEGACY_BUILD), ...(TREE_SUITES.has(name) ? {} : UNLOCK), ...(SERVER_ENV[name] ?? {}),
});
const SERVER_ENV = {
  "queue-buildings": { ...W80, ...INSTANT, COLONY_WORLD_SEED: "13" },
  "abbey-ward": INSTANT,
  "army-damage": { ...W80, ...INSTANT, ...LEGACY },
  "builders-farmers": W80,
  "builders-towncenter": { ...W80, ...LEGACY },
  "building-damage": { ...W80, ...INSTANT },
  creative: W80,
  difficulty: W80,
  economy: { ...INSTANT, ...LEGACY },
  "economy-goods": { ...W80, ...INSTANT, ...LEGACY },
  "gates-walls": W80,
  structures: W80,
  rooms: W80,
  zones: W80,
  "work-priorities": W80,
  animals: { ...W80, ...INSTANT },
  "homestead-watch": { ...W80, ...INSTANT, ...LEGACY, COLONY_WORLD_SEED:"13" },
  paddocks: { ...W80, ...INSTANT },
  "hero-tools": W80,
  calendar: W80,
  interiors: INSTANT,
  "interior-drops": INSTANT,
  "gravestone-events": { ...INSTANT, ...LEGACY },
  "cavalry-siege": LEGACY,
  "halflatch-ward-lapse": {...W80,...INSTANT},
  "happiness-militia-tavern": { ...W80, ...INSTANT, ...LEGACY },
  "houses-barns-castles": { ...W80, ...INSTANT, ...LEGACY },
  "hunger-roads": { ...W80, ...LEGACY },
  "hunting-foraging": { ...W80, ...INSTANT },
  "industrial-synergy": { ...W80, ...INSTANT, ...LEGACY },
  "pause-restart": { ...INSTANT, ...LEGACY },
  progression: { ...W80, ...INSTANT },
  pottery: { ...W80, ...INSTANT },
  mines: { ...W80, ...INSTANT },
  winter: { ...W80, ...INSTANT },
  "winter-prep-goal": { ...W80, ...INSTANT },
  "food-days": W80,
  "agri-extra": { ...W80, ...INSTANT },
  "industry-extra": { ...W80, ...INSTANT },
  "raid-waves": W80,
  "bloodnight":{...W80,SWORN_BLOOD_NIGHT:"1",COLONY_WORLD_SEED:"13"},
  "raid-forecast": W80,
  "shelter-overflow": { ...W80, ...INSTANT, ...LEGACY },
  "slow-farming": W80,
  "starting-stock": INSTANT,
  synergies: { ...W80, ...INSTANT, ...LEGACY },
  "tile-sprites-roundtrip": INSTANT,
  "towers-farms": { ...W80, ...LEGACY },
  "town-center": INSTANT,
  "upgrades-church": { ...W80, ...INSTANT, ...LEGACY, COLONY_WORLD_SEED: "13" },
  "walls-regrow": {...W80,...INSTANT,...LEGACY},
  "keep-footprints":{...W80,...INSTANT},
  "ward-priest-patrol": {...W80,...INSTANT},
  "world-gen-poi": W80,
  formation: LEGACY,
  hero: LEGACY,
  "regiment-groups": LEGACY,
};
// Per-test timeouts (seconds) for the long ones; --timeout overrides all.
const TIMEOUT_S = {
  "abbey-ward": 1200,
  "army-damage": 1000,
  "halflatch-ward-lapse": 1200,
  "gravestone-events": 120,
  "ward-priest-patrol": 900,
};

const args = process.argv.slice(2);
let timeoutOverride = null;
let listOnly = false;
const filters = [];
let quick = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--timeout") timeoutOverride = Number(args[++i]);
  else if (args[i] === "--list") listOnly = true;
  else if (args[i] === "--quick") quick = true;
  else filters.push(args[i]);
}

const collect = (dir, label) =>
  readdirSync(dir)
    .filter((f) => f.endsWith("-test.mjs") || f.endsWith("-test.mts"))
    .sort()
    .map((f) => ({ file: path.join(dir, f), dir, label: `${label}/${f}`, name: f.replace(/-test\.m[jt]s$/, "") }));
const all = [...collect(SERVER_DIR, "server"), ...collect(CLIENT_DIR, "client")];
const quickSet = quick
  ? readFileSync(path.join(ROOT, "scripts/quick-tests.txt"), "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"))
  : null;
const gone = quickSet?.filter((q) => !all.some((t) => t.label === q)) ?? [];
if (gone.length) {
  console.error(`scripts/quick-tests.txt names files that do not exist: ${gone.join(", ")}`);
  process.exit(1);
}
const selected = all.filter((t) => (!quickSet || quickSet.includes(t.label)) && (!filters.length || filters.some((f) => t.label.includes(f))));
if (listOnly || !selected.length) {
  for (const t of selected) console.log(t.label);
  if (!selected.length) console.log(`No test matches ${filters.join(", ")}`);
  process.exit(selected.length ? 0 : 1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Both addresses: Windows lets 0.0.0.0 and 127.0.0.1 have the same port at once, so one alone says "free" while another
// test run's server is on it.
const listensAt = (port, host) =>
  new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, host, () => srv.close(() => resolve(true)));
  });
const portFree = async (port) => (await listensAt(port, "127.0.0.1")) && (await listensAt(port, "0.0.0.0"));
const portOpen = (port) =>
  new Promise((resolve) => {
    const sock = net.connect(port, "127.0.0.1");
    sock.once("connect", () => (sock.destroy(), resolve(true)));
    sock.once("error", () => resolve(false));
  });

let nextBlock = PORT_BASE;
async function allocBlock() {
  for (;;) {
    const base = nextBlock;
    nextBlock += PORT_BLOCK;
    const ports = Array.from({ length: PORT_BLOCK }, (_, i) => base + i);
    if (ports.some((p) => NEVER_PORTS.has(p))) continue;
    const free = await Promise.all(ports.map(portFree));
    if (free.every(Boolean)) return base;
  }
}

function killGroup(proc) {
  if (process.platform === "win32") {
    if (proc?.pid && proc.exitCode === null && proc.signalCode === null) {
      try { execFileSync("taskkill", ["/PID",String(proc.pid),"/T","/F"], {stdio:"ignore",windowsHide:true}); } catch {try{proc.kill();}catch{}}
    }
    return;
  }
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
    // The leader may be gone while its group lives on; try the group anyway.
    if (proc?.pid) try { process.kill(-proc.pid, "SIGKILL"); } catch {}
    return;
  }
  try { process.kill(-proc.pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(-proc.pid, "SIGKILL"); } catch {} }, 2000).unref();
}

// PIDs listening on a port (ss output: users:(("node",pid=123,fd=20))).
function listeners(port) {
  try {
    const out = execFileSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8" });
    return [...out.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1]));
  } catch {
    return [];
  }
}
async function sweepBlock(base) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const pids = new Set();
    for (let p = base; p < base + PORT_BLOCK; p++) if (!NEVER_PORTS.has(p)) for (const pid of listeners(p)) pids.add(pid);
    if (!pids.size) return;
    for (const pid of pids) {
      if (pid === process.pid) continue;
      try { process.kill(pid, attempt < 3 ? "SIGTERM" : "SIGKILL"); } catch {}
    }
    await sleep(500);
  }
}

const started = new Set();
const cleanupAll = () => { for (const p of started) killGroup(p); };
process.on("SIGINT", () => { cleanupAll(); process.exit(130); });
process.on("SIGTERM", () => { cleanupAll(); process.exit(143); });

async function bootServer(port, env, log) {
  const proc = spawn(process.execPath, ["--import","tsx","src/index.ts"], { windowsHide: true,
    cwd: SERVER_DIR,
    env: { ...process.env, PORT: String(port), COLONY_TEST_HOOKS: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  started.add(proc);
  proc.stdout.on("data", (d) => log.write(`[server] ${d}`));
  proc.stderr.on("data", (d) => log.write(`[server] ${d}`));
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`server exited early (code ${proc.exitCode})`);
    if (await portOpen(port)) return proc;
    await sleep(250);
  }
  throw new Error("server did not start listening within 60 s");
}

mkdirSync(LOG_DIR, { recursive: true });
// Tests and their servers make temp folders (saves, builds, browser profiles) and do not all remove them: each test
// file gets a private temp folder as its TEMP / TMPDIR, deleted after it. Logs stay in LOG_DIR.
const RM = { recursive: true, force: true, maxRetries: 5, retryDelay: 300 };
const remove = (dir) => { try { rmSync(dir, RM); } catch (e) { console.log(`    could not remove ${dir}: ${e.code ?? e.message}`); } };
// A run that was killed outright could not tidy up: drop run folders left more than a day ago.
for (const f of readdirSync(os.tmpdir())) {
  if (!f.startsWith("colony-run-")) continue;
  const dir = path.join(os.tmpdir(), f);
  try { if (Date.now() - statSync(dir).mtimeMs > 24 * 3600 * 1000) remove(dir); } catch {}
}
const RUN_TMP = mkdtempSync(path.join(os.tmpdir(), "colony-run-"));
process.on("exit", () => remove(RUN_TMP));
const results = [];
const tAll = Date.now();
console.log(`Running ${selected.length} test file(s); logs in ${LOG_DIR}`);
for (const t of selected) {
  const base = await allocBlock();
  const logPath = path.join(LOG_DIR, `${t.label.replace("/", "__")}.log`);
  const log = createWriteStream(logPath);
  const src = readFileSync(t.file, "utf8");
  // In-process regression wrappers use spawnSync; do not boot a second server for them.
  const isTs = t.file.endsWith(".mts"); // in-process TypeScript tests (run through tsx) never need a booted server
  // A test that spawns only a helper script and then connects to PORT still needs the runner's server.
  const helperOnly = /new WebSocket\(/.test(src) && !src.includes("index.ts");
  const selfServer = isTs || (/\bspawn(?:Sync)?\(/.test(src) && !helperOnly);
  const isServerTest = t.dir === SERVER_DIR;
  const timeoutS = timeoutOverride ?? TIMEOUT_S[t.name] ?? DEFAULT_TIMEOUT_S;
  const tmp = mkdtempSync(path.join(RUN_TMP, "t-"));
  const tmpEnv = { TEMP: tmp, TMP: tmp, TMPDIR: tmp };
  const saveDir = mkdtempSync(path.join(tmp, "save-"));
  const t0 = Date.now();
  let server = null;
  let status = "FAIL";
  let note = "";
  let tail = [];
  try {
    const env = { ...process.env, ...tmpEnv, COLONY_SAVE_DIR:saveDir, PORT: String(base), PORT_A: String(base), PORT_B: String(base + 1), PORT_C: String(base + 2) };
    // Self-booting tests that spread process.env into their server get SERVER_ENV that way (e.g. LEGACY).
    if (isServerTest) Object.assign(env, serverEnvFor(t.name));
    else if (!STATS_SUITES.has(t.name)) Object.assign(env, FLAT_STATS);
    if (isServerTest && !selfServer) {
      server = await bootServer(base, { ...tmpEnv, COLONY_SAVE_DIR: saveDir, ...serverEnvFor(t.name) }, log);
    }
    const proc = spawn(process.execPath, isTs ? ["--import", "tsx", t.file] : [t.file], { windowsHide: true, cwd: t.dir, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    started.add(proc);
    let out = "";
    const onData = (d) => {
      log.write(d);
      out += d;
      if (out.length > 200000) out = out.slice(-100000);
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killGroup(proc); }, timeoutS * 1000);
    const code = await new Promise((r) => proc.on("close", (c) => r(c)));
    clearTimeout(timer);
    killGroup(proc);
    started.delete(proc);
    const lines = out.split("\n").filter(Boolean);
    const failLines = lines.filter((l) => /^\s*FAIL\b/.test(l));
    if (timedOut) note = `timed out after ${timeoutS}s`;
    else if (code === 0) status = "PASS";
    else note = `exit ${code}${failLines.length ? `, ${failLines.length} FAIL line(s)` : ""}`;
    tail = failLines.length ? failLines.slice(0, 12) : lines.slice(-8);
  } catch (e) {
    note = String(e.message ?? e);
  } finally {
    if (server) { killGroup(server); started.delete(server); }
    await sweepBlock(base);
    log.end();
    remove(tmp);
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  results.push({ label: t.label, status, note, secs });
  console.log(`${status} ${t.label} (${secs}s)${note ? ` - ${note}` : ""}`);
  if (status !== "PASS") for (const l of tail) console.log(`    ${l}`);
}

const failed = results.filter((r) => r.status !== "PASS");
console.log(`\n${results.length - failed.length}/${results.length} passed in ${((Date.now() - tAll) / 60000).toFixed(1)} min`);
if (failed.length) {
  console.log("Failed:");
  for (const r of failed) console.log(`  ${r.label}${r.note ? ` (${r.note})` : ""}`);
}
process.exit(failed.length ? 1 : 0);
