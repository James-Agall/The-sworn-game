// Q3.2: no troop caps. One Militia Camp trains past its old headcount (4, +1 per adjacent house), the soldiers keep
// no bed (the population cap stays for villagers), and they survive save and load; an old save (a copy of
// C:\Users\maxim\sworn-saves\slot1.json, if present) still loads with all its people.
// Own private server. Run: `node troop-caps-test.mjs`.
import WebSocket from "ws";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, copyFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 20641);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(SERVER_DIR, "node_modules/tsx/dist/cli.mjs"), path.join(SERVER_DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const saveDir = mkdtempSync(path.join(tmpdir(), "troopcaps-"));
// A real old save, copied read-only (with its world base) into the temp save folder.
const realSaves = path.join(homedir(), "sworn-saves");
let oldSave = null;
if (existsSync(path.join(realSaves, "slot1.json"))) {
  copyFileSync(path.join(realSaves, "slot1.json"), path.join(saveDir, "slot1.json"));
  oldSave = JSON.parse(readFileSync(path.join(saveDir, "slot1.json"), "utf8"));
  const base = `base-${oldSave.state.seed}-${oldSave.worldSize}-v${oldSave.state.worldgenVersion}.bin.gz`;
  if (readdirSync(realSaves).includes(base)) copyFileSync(path.join(realSaves, base), path.join(saveDir, base));
}
const env = { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_UNLOCK_ALL: "1", COLONY_WORLD_SIZE: "160", COLONY_SAVE_DIR: saveDir };
const proc = spawn(process.execPath, [TSX, "src/index.ts"], { cwd: SERVER_DIR, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
proc.stdout.on("data", (d) => (log += d));
proc.stderr.on("data", (d) => (log += d));
const kill = () => {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill("SIGKILL");
  } catch {
    /* already gone */
  }
};

try {
  for (let i = 0; i < 900; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/saves`)).ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let welcome, snap;
  const events = [];
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") welcome = m;
    else if (m.type === "snapshot") snap = { ...snap, ...m };
    else if (m.type === "event") events.push(m.text);
    for (const w of waiters.slice()) if (w.pred(m)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(m));
  });
  await new Promise((r) => ws.on("open", r));
  while (!welcome || !snap) await sleep(50);
  const send = (m) => ws.send(JSON.stringify(m));
  const hook = (op, data = {}) =>
    new Promise((resolve, reject) => {
      waiters.push({ pred: (m) => m.type === "testHookResult" && m.op === op, resolve });
      send({ type: "testHook", op, ...data });
      setTimeout(() => reject(new Error(`timeout on ${op}`)), 60000);
    });
  send({ type: "join" });
  await hook("ignorePlayers", { value: true });
  await sleep(500);
  const ts = welcome.tileSize;
  const T = { Empty: 0, House: 13, MilitiaPost: 32 };

  await hook("peopleState", { creative: false, clear: true });
  await hook("setStock", { stock: { wood: 5000, rock: 5000, iron: 5000, tools: 500, grain: 5000, gold: 5000 } });
  await hook("setInstantBuild", { enabled: true });
  const tc = snap.townCenters[0];
  const M = { x: tc.x + 6, y: tc.y + 6 };
  for (let y = M.y - 2; y <= M.y + 2; y++) for (let x = M.x - 2; x <= M.x + 2; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
  await hook("teleportPlayer", { x: (M.x - 1 + 0.5) * ts, y: (M.y - 1 + 0.5) * ts });
  send({ type: "setTile", tileX: M.x, tileY: M.y, tile: T.MilitiaPost });
  await hook("fastForward", { ticks: 40 });
  let ps = await hook("peopleState", { trainAt: M });
  result(!!ps.trainInfo, `a Militia Camp stands (${JSON.stringify(ps.trainInfo)})`);
  await hook("setInstantBuild", { enabled: false });

  // 20 free adults: one camp trains all of them (its old cap was 4, 6 with two houses).
  await hook("peopleState", { spawn: 20 });
  await hook("setEquipment", { armour: [0, 0, 0], weapon: [0, 0, 0] });
  ps = await hook("peopleState", { trainAt: M });
  const pop0 = ps.population;
  result(ps.trainInfo?.cap === undefined && ps.trainInfo?.reason === "" && ps.trainInfo?.max === 20, `no barracks cap: Max trains ${ps.trainInfo?.max}, reason "${ps.trainInfo?.reason}"`);
  send({ type: "trainUnit", tileX: M.x, tileY: M.y, count: "max" });
  await sleep(300);
  await hook("fastForward", { ticks: 20 });
  ps = await hook("peopleState", { trainAt: M });
  result(ps.trainInfo.troops === 20, `20 militia trained at one camp (${ps.trainInfo.troops})`);
  await sleep(600);
  const tcSnap = () => snap.townCenters[0];
  result(tcSnap().troops >= 20 && tcSnap().troopCap === undefined, `settlement troops ${tcSnap().troops}, no troop cap shown`);
  result(ps.population === pop0 - 20, `soldiers take no bed: population ${pop0} -> ${ps.population}`);

  // Save and load: all 20 are still there.
  send({ type: "saveGame", slot: "slot2" });
  await sleep(3000);
  send({ type: "loadGame", slot: "slot2" });
  await sleep(6000);
  ps = await hook("peopleState", { trainAt: M });
  const militia = ps.persons.filter((p) => p.kind === "militia" && p.postX === M.x && p.postY === M.y).length;
  result(ps.trainInfo?.troops === 20 && militia === 20, `after save and load: ${militia} militia at the camp`);

  // An old save loads with its people intact.
  if (oldSave) {
    const want = oldSave.state.colonists.length;
    send({ type: "loadGame", slot: "slot1" });
    for (let i = 0; i < 240 && !/\[load\] slot1/.test(log); i++) await sleep(500);
    await sleep(2000);
    const got = (await hook("peopleState")).persons.length;
    const people = oldSave.state.colonists.filter((c) => c.person).length;
    result(got === people, `old save (version ${oldSave.version}) loads with its ${people} people (${got}; ${want} units in the file)`);
  } else console.log("SKIP old save: no sworn-saves/slot1.json here");
} catch (e) {
  fails++;
  console.log("FAIL", e?.message ?? e);
} finally {
  kill();
  await sleep(500);
  try { rmSync(saveDir, { recursive: true, force: true }); } catch { /* still locked: the OS temp clean-up takes it */ }
  if (fails) console.log(log.slice(-3000));
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
  process.exit(fails ? 1 : 0);
}
