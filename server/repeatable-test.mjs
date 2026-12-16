// Scripted test: a recorded battle played again is the same battle (server/src/recording.ts, E15). Boots its own server.
// An archer line and militia against a raid group, a hero who walks and strikes, orders in the middle, a second guest who
// comes and goes. Then two replays in fresh servers, and one with a message taken out, which must differ.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const DIR = path.dirname(fileURLToPath(import.meta.url)), PORT = Number(process.env.PORT_A ?? 18991), TMP = mkdtempSync(path.join(tmpdir(), "colony-repeat-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const proc = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
  cwd: DIR, stdio: ["ignore", "pipe", "inherit"], windowsHide: true,
  env: { ...process.env, PORT: String(PORT), COLONY_TEST_HOOKS: "1", COLONY_WORLD_SIZE: "120", COLONY_SAVE_DIR: path.join(TMP, "saves"), COLONY_RECORD: path.join(TMP, "rec"), SWORN_LLM_MODE: "off" },
});
let log = "";
proc.stdout.on("data", (d) => (log += d));

async function join(query) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/${query}`), c = { ws, welcome: null, snap: null, waits: [], send: (m) => ws.send(JSON.stringify(m)) };
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.type === "welcome") c.welcome = m;
    if (m.type === "snapshot") c.snap = m;
    for (const w of c.waits.splice(0)) if (w.pred(m)) w.res(m); else c.waits.push(w);
  });
  c.until = (pred) => new Promise((res, rej) => { c.waits.push({ pred, res }); setTimeout(() => rej(new Error("no answer")), 30000).unref(); });
  c.hook = (op, data = {}) => { const p = c.until((m) => m.type === "testHookResult" && m.op === op); c.send({ type: "testHook", op, ...data }); return p; };
  await new Promise((res, rej) => { ws.on("open", res); ws.on("error", rej); });
  while (!c.welcome || !c.snap) await sleep(20);
  return c;
}
const play = (dir) => {
  const r = spawnSync(process.execPath, [path.join(DIR, "../scripts/replay.mjs"), dir], { encoding: "utf8", windowsHide: true, timeout: 120000 });
  return { ok: r.status === 0, text: (r.stdout + r.stderr).trim() };
};

try {
  for (let i = 0; i < 600 && !log.includes("[access]"); i++) await sleep(100);
  const a = await join("?profile=first");
  a.send({ type: "join" });
  const ts = a.welcome.tileSize, tc = a.snap.townCenters[0];
  for (const slot of ["save", "load"]) { const done = a.until((m) => m.type === "saveResult" && m.action === slot); a.send({ type: `${slot}Game`, slot: "slot1" }); await done; }
  const ids = [];
  for (let k = 0; k < 40; k++) ids.push((await a.hook("spawnSoldier", { kind: k % 4 ? "militia" : "archer", x: (tc.x + 4 + (k % 10) + 0.5) * ts, y: (tc.y + 4 + Math.floor(k / 10) + 0.5) * ts })).id);
  await a.hook("spawnRaidGroup", { kinds: Array.from({ length: 24 }, (_, i) => ["orcGrunt", "orcArcher", "banditClubman"][i % 3]), tx: tc.x + 18, ty: tc.y + 6 });
  const b = await join("?profile=second");
  b.send({ type: "input", dx: 1, dy: 0.3, seq: 1 });
  a.send({ type: "regimentOrder", unitIds: ids.filter(Boolean), order: { kind: "move", x: (tc.x + 14) * ts, y: (tc.y + 6) * ts, facing: 0, width: 12 } });
  for (let i = 0; i < 60; i++) {
    a.send({ type: "input", dx: Math.cos(i / 5), dy: Math.sin(i / 5), seq: i + 1 });
    if (i % 4 === 0) a.send({ type: "attack" });
    if (i === 30) b.ws.close();
    await sleep(250);
  }
  result(ids.filter(Boolean).length > 30, `${ids.filter(Boolean).length} soldiers fought; ${a.snap.mobs?.length ?? "?"} enemies left at the end`);
} finally {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); else proc.kill("SIGKILL");
  await sleep(500);
}

const rec = path.join(TMP, "rec", readdirSync(path.join(TMP, "rec"))[0]), lines = readFileSync(path.join(rec, "game.jsonl"), "utf8").split("\n");
const first = play(rec), second = play(rec);
result(first.ok, `played again: ${first.text}`);
result(second.ok && second.text.split("world ")[1] === first.text.split("world ")[1], "and once more, with the same end");
const cut = path.join(TMP, "cut"), order = lines.findIndex((l) => l.includes('"regimentOrder"'));
cpSync(rec, cut, { recursive: true });
writeFileSync(path.join(cut, "game.jsonl"), lines.filter((_, i) => i !== order).join("\n"));
const other = play(cut);
result(order > 0 && !other.ok && /different/.test(other.text), `without the order to march it is noticed: ${other.text}`);
result(!lines.join().includes("password"), "no password in the recording");
rmSync(TMP, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
