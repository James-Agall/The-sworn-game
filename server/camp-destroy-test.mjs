// Scripted test: a bandit camp's tents / props can be attacked and destroyed (camp-destroy-2026-12).
// Boots its own 80x80 server (templated camps) with COLONY_TEST_HOOKS=1 on PORT (default 21640).
//   D a camp prop takes damage (structureHp) and is in `damagedBuildings`; the hearth stays standing.
//   K knights ordered (commandAttackHearth) at a camp tent destroy it: ground walkable (Empty), camp not cleared.
import WebSocket from "ws";
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 21640);
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32;
// CAMP_STRUCTURE_TILES (shared/src/camps.ts): Tent, PropFence, Wall, PropLanternPost, PrisonCage, PropCrate, PropBarrel, PropCart.
const STRUCT = new Set([79, 45, 1, 48, 173, 44, 43, 42]);
const TileType = { Empty: 0, Tent: 79, CampEntrance: 174, BanditTent: 187, Wall: 1, PropCrate: 44 };
const DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const server = spawn(process.execPath, [TSX, "src/index.ts"], {
  cwd: DIR,
  env: { ...process.env, PORT: String(PORT), COLONY_WORLD_SIZE: "80", COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: mkdtempSync(path.join(tmpdir(), "camp-destroy-")) },
  stdio: "ignore", detached: true,
});
const killServer = () => { try { process.kill(-server.pid, "SIGKILL"); } catch {} try { server.kill("SIGKILL"); } catch {} };
process.on("exit", killServer);


function connect() {
  const c = { snap: null, welcome: null, tiles: [], hook: new Map() };
  c.ws = new WebSocket(`ws://localhost:${PORT}`);
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") { c.welcome = m; c.tiles = [...m.tiles]; }
    else if (m.type === "snapshot") c.snap = m;
    else if (m.type === "tileUpdate") c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX] = m.tile;
    else if (m.type === "testHookResult") c.hook.set(m.op, m);
  });
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.hookCall = async (op, args = {}) => {
    c.hook.delete(op);
    c.send({ type: "testHook", op, ...args });
    for (let i = 0; i < 1500 && !c.hook.has(op); i++) await sleep(10);
    return c.hook.get(op);
  };
  c.freshSnap = async () => { const b = c.snap; while (c.snap === b) await sleep(10); return c.snap; };
  return c;
}

try {
  let c;
  for (let i = 0; i < 100; i++) {
    c = connect();
    try { await new Promise((res, rej) => { c.ws.on("open", res); c.ws.on("error", rej); }); break; } catch { await sleep(300); }
  }
  while (!c.welcome || !c.snap) await sleep(20);
  await c.hookCall("setRaids", { enabled: false });
  await c.hookCall("ignorePlayers", { value: true });
  const W = c.welcome.worldTilesX;
  const at = (x, y) => c.tiles[y * W + x];
  const hs = (await c.hookCall("hearthState")).hearths;
  // A standing templated camp with at least two structure tiles.
  let camp = null, cells = [];
  for (const h of hs) {
    if (h.destroyed || h.siteKind !== "encampment" || !h.campTemplate) continue;
    const r = h.campRadius ?? 4, found = [];
    for (let y = h.y - r; y <= h.y + r; y++) for (let x = h.x - r; x <= h.x + r; x++) if (STRUCT.has(at(x, y))) found.push({ x, y, t: at(x, y) });
    if (found.length >= 2) { camp = h; cells = found; break; }
  }
  result(!!camp, `camp ${camp?.campTemplate} at (${camp?.x},${camp?.y}) with ${cells.length} structure tiles`);

  // D: direct damage to a prop / tent.
  const a = cells[0];
  const d = await c.hookCall("damageBuilding", { tx: a.x, ty: a.y, amount: 10 });
  result(!!d.structure && d.structure.hp < d.structure.max, `camp tile ${a.t} at (${a.x},${a.y}) takes damage: ${JSON.stringify(d.structure)}`);
  const snap = await c.freshSnap();
  let listed = false;
  for (let i = 0; i < snap.damagedBuildings.length; i += 2) if (snap.damagedBuildings[i] === a.y * W + a.x) listed = true;
  result(listed, "damaged camp tile is in `damagedBuildings` (HP bar / flames)");

  // K: knights ordered at another structure destroy it.
  const b = cells.find((q) => q.t === TileType.Tent) ?? cells[1];
  const ids = [];
  for (let i = 0; i < 4; i++) {
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1]]) {
      if (at(b.x + dx, b.y + dy) !== TileType.Empty) continue;
      const k = await c.hookCall("spawnSoldier", { kind: "knight", x: (b.x + dx) * TILE + 16, y: (b.y + dy) * TILE + 16 });
      if (k.id) ids.push(k.id);
      break;
    }
  }
  c.send({ type: "commandAttackHearth", unitIds: ids, tileX: b.x, tileY: b.y });
  let gone = false;
  for (let i = 0; i < 400 && !gone; i++) { await sleep(100); gone = at(b.x, b.y) === TileType.Empty; }
  result(ids.length > 0 && gone, `${ids.length} knights destroyed camp tile ${b.t} at (${b.x},${b.y}); now ${at(b.x, b.y)}`);
  const after = (await c.hookCall("hearthState")).hearths.find((h) => h.siteId === camp.siteId);
  result(after && !after.destroyed, "the camp is not cleared by losing a tent (hearth still standing)");

  // W: a walled camp has no hearth; its entrance at (16,26) of the 32-tile region marks it.
  const x0 = 32, y0 = 32; // the one whole region clear of the small test world's edges
  for (const [x, y, t] of [[16, 26, TileType.CampEntrance], [10, 14, TileType.BanditTent], [9, 5, TileType.Wall], [12, 11, TileType.PropCrate], [3, 3, TileType.Wall]]) {
    await c.hookCall("setTileRaw", { tx: x0 + x, ty: y0 + y, tile: t });
  }
  const hit = async (x, y) => (await c.hookCall("damageBuilding", { tx: x0 + x, ty: y0 + y, amount: 5 })).structure;
  for (const [x, y, name] of [[10, 14, "tent"], [9, 5, "palisade"], [12, 11, "crate"]]) {
    const s = await hit(x, y);
    result(!!s && s.hp < s.max, `walled camp ${name} takes damage: ${JSON.stringify(s)}`);
  }
  const gate = await hit(16, 26);
  result(!gate || gate.hp === gate.max, `the camp entrance cannot be destroyed: ${JSON.stringify(gate)}`);
} finally {
  killServer();
}
console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
