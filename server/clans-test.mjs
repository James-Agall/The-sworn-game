// Scripted test: clans (ROADMAP "Clans — landed"; PLAN-forts-diplomacy-moats.md decision 1 / phase A2).
// Boots its own server (world 96, test hooks, scratch save dir) on PORT (default 22190).
//   A: two players in the default clan share one stock (no clan fields in a single-clan snapshot).
//   B: a third player with ?clan=new founds clan 1: own Town Center far away, starting stock, population,
//      goal track; the others' snapshot is unchanged and lists both clans.
//   C: separate stock (setStock in one clan does not touch the other).
//   D: a clan-1 building is recorded in clanTiles, completes clan 1's first goal only, and clan 0 can't
//      demolish it.
//   E: armies: each clan's regiments hold only its own units; another clan's units ignore your orders.
//   F: neutral: soldiers of the two clans side by side never hurt each other.
//   G: save / load keeps the clans; an old save (no clan fields) loads as one clan.
import WebSocket from "ws";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 22190);
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32;
const T = { Empty: 0, House: 13 };
const DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p));
const saveDir = mkdtempSync(path.join(tmpdir(), "clans-test-"));
const server = spawn(process.execPath, [TSX, "src/index.ts"], {
  cwd: DIR,
  env: { ...process.env, PORT: String(PORT), COLONY_WORLD_SIZE: "96", COLONY_TEST_HOOKS: "1", COLONY_INSTANT_BUILD: "1", COLONY_SAVE_DIR: saveDir },
  stdio: "ignore",
  detached: true,
});
const killServer = () => {
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch {}
};
process.on("exit", killServer);

function client(query = "") {
  const c = { ws: null, welcome: null, welcomes: 0, snap: null, tiles: [], clanTiles: null, hook: new Map(), save: null, events: [] };
  c.open = async () => {
    for (let i = 0; i < 100; i++) {
      c.ws = new WebSocket(`ws://localhost:${PORT}/${query}`);
      try {
        await new Promise((res, rej) => {
          c.ws.on("open", res);
          c.ws.on("error", rej);
        });
        break;
      } catch {
        await sleep(300);
      }
    }
    c.ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "welcome") {
        c.welcome = m;
        c.welcomes++;
        c.tiles = [...m.tiles];
      } else if (m.type === "snapshot") {
        c.snap = m;
        if (m.clanTiles) c.clanTiles = m.clanTiles;
      } else if (m.type === "tileUpdate") c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX] = m.tile;
      else if (m.type === "testHookResult") c.hook.set(m.op, m);
      else if (m.type === "saveResult") c.save = m;
      else if (m.type === "event") c.events.push(m.text);
    });
    while (!c.welcome || !c.snap) await sleep(20);
  };
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.hookCall = async (op, args = {}) => {
    c.hook.delete(op);
    c.send({ type: "testHook", op, ...args });
    for (let i = 0; i < 1500 && !c.hook.has(op); i++) await sleep(10);
    return c.hook.get(op);
  };
  c.me = () => c.snap.players.find((p) => p.id === c.welcome.id);
  return c;
}
const waitFor = async (fn, ms = 3000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (fn()) return true;
    await sleep(25);
  }
  return fn();
};
const px = (t) => t * TILE + 16;
const unitOf = async (c, id) => {
  const body = await c.hookCall("bodyState");
  const u = body.colonists.find((x) => x.id === id);
  if (!u) throw new Error(`unit ${id} not in bodyState (${body.colonists.length} soldiers: ${body.colonists.map((x) => x.kind + "@" + Math.round(x.x / TILE) + "," + Math.round(x.y / TILE)).join(" ")}; mobs ${body.mobs.map((m) => m.kind).join(",")})`);
  return u;
};

try {
  // ---- A: one clan, shared ----
  const A = client();
  await A.open();
  await A.hookCall("setRaids", { enabled: false });
  await A.hookCall("ignorePlayers", { value: true });
  await A.hookCall("setInstantBuild", { enabled: true });
  await A.hookCall("setCycleTick", { tick: 0 });
  const B = client("?clan=0");
  await B.open();
  await A.hookCall("setStock", { stock: { wood: 123 } });
  result(await waitFor(() => B.snap.wood === 123 && A.snap.wood === 123), `same clan shares the stock (A ${A.snap.wood}, B ${B.snap.wood})`);
  result(A.snap.clanId === undefined && A.snap.clans === undefined && !A.clanTiles, "single clan: no clan fields in the snapshot");
  const tc0 = A.snap.townCenters[0];

  const initialMatch=await (await fetch(`http://localhost:${PORT}/match`)).json();
  result(initialMatch.clans.length===1&&initialMatch.clans[0].id===0&&initialMatch.clans[0].players===2&&initialMatch.players===2,'read-only match discovery lists the actual clan and online players before joining');
  result(Object.keys(initialMatch).sort().join(',')==='clans,creative,difficulty,players,run,worldSize'&&!JSON.stringify(initialMatch).includes('profile'),'match discovery exposes only public lobby metadata');

  // ---- B: founding a clan ----
  const C = client("?clan=new");
  await C.open();
  await waitFor(() => C.snap.clanId === 1 && A.snap.clanId === 0);
  result(C.snap.clanId === 1 && C.me()?.clan === 1, `?clan=new founds clan 1 (clanId ${C.snap.clanId})`);
  const tc1 = C.snap.townCenters[0];
  const dist = tc1 ? Math.hypot(tc1.x - tc0.x, tc1.y - tc0.y) : 0;
  result(C.snap.townCenters.length === 1 && dist >= 24, `clan 1 has its own Town Center ${dist.toFixed(1)} tiles from clan 0's`);
  result(C.snap.wood === 80 && C.snap.iron === 60 && C.snap.rock === 60, `clan 1 starts with the starting stock (wood ${C.snap.wood})`);
  // Village life (2026-11-03): a new clan starts with STARTING_PEOPLE (10: its builder + 9 villagers).
  // Its own cap: TOWN_CENTER_BASE_POPULATION (16 since 2026-12-07, "bigger population caps").
  result(C.snap.population === 10 && C.snap.populationCap === 16, `clan 1 population ${C.snap.population}/${C.snap.populationCap} (its own builder + villagers, own cap)`);
  result(C.snap.goal.index === 0, `clan 1 goal track from the start (${C.snap.goal.title})`);
  result(A.snap.clanId === 0 && A.snap.clans?.length === 2 && A.snap.wood === 123 && A.snap.townCenters.length === 1,
    `clan 0 unchanged: wood ${A.snap.wood}, ${A.snap.townCenters.length} Town Center, ${A.snap.clans?.length} clans listed`);
  const cp = C.me();
  result(Math.hypot(cp.x - px(tc1.x), cp.y - px(tc1.y)) < 3 * TILE, "the founder spawns at its new Town Center");

  const matchResponse=await fetch(`http://localhost:${PORT}/match`),joinedMatch=await matchResponse.json();
  result(joinedMatch.clans.length===2&&joinedMatch.clans[0].players===2&&joinedMatch.clans[1].id===1&&joinedMatch.clans[1].players===1&&joinedMatch.players===3,'match discovery lists every joinable clan with its own online count');
  result(matchResponse.headers.get('cache-control')==='no-store'&&A.snap.wood===123&&C.snap.wood===80,'finding a match never founds a clan or mutates existing stock');

  // ---- C: separate stock ----
  await C.hookCall("setStock", { stock: { wood: 500, rock: 100 } });
  await waitFor(() => C.snap.wood === 500);
  await sleep(200);
  result(C.snap.wood === 500 && A.snap.wood === 123, `separate stock (clan 1 wood ${C.snap.wood}, clan 0 wood ${A.snap.wood})`);

  // ---- D: tiles, goals, edit refusal ----
  const W = C.welcome.worldTilesX;
  // A House can't go where a unit stands, and village life keeps villagers wandering around the Town Center:
  // try each candidate, skipping tiles with anyone within 2 tiles, until the House appears.
  let spot = null;
  const candidates = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2], [3, 0], [-3, 0], [0, 3], [0, -3]];
  for (let attempt = 0; attempt < 6 && !(spot && C.tiles[spot.y * W + spot.x] === T.House); attempt++) {
    spot = null;
    for (const [dx, dy] of candidates) {
      const x = tc1.x + dx, y = tc1.y + dy;
      if (C.tiles[y * W + x] !== T.Empty) continue;
      const near = [...C.snap.colonists, ...C.snap.players.filter((u) => u.id !== C.me().id)].some((u) => Math.hypot(u.x - px(x), u.y - px(y)) < TILE * 2);
      if (near) continue;
      spot = { x, y };
      break;
    }
    if (!spot) {
      await sleep(500);
      continue;
    }
    await C.hookCall("teleportPlayer", { x: px(spot.x) + TILE, y: px(spot.y) });
    await sleep(100);
    C.send({ type: "setTile", tileX: spot.x, tileY: spot.y, tile: T.House });
    await waitFor(() => C.tiles[spot.y * W + spot.x] === T.House, 1500);
  }
  result(!!spot, `found an empty tile beside clan 1's Town Center (${spot?.x},${spot?.y})`);
  result(!!spot && C.tiles[spot.y * W + spot.x] === T.House, `clan 1 builds a House (${C.events.join(" | ")})`);
  const idx = spot.y * W + spot.x;
  const ownerOf = (flat, i) => {
    for (let k = 0; flat && k + 1 < flat.length; k += 2) if (flat[k] === i) return flat[k + 1];
    return undefined;
  };
  const ownerIn = (flat) => ownerOf(flat, idx);
  result(await waitFor(() => ownerIn(A.clanTiles) === 1), `clanTiles marks the House as clan 1's (${ownerIn(A.clanTiles)})`);
  const startIdx = ownerOf(A.clanTiles, tc0.y * W + tc0.x);
  result(startIdx === 0 || startIdx === undefined, "clan 0's Town Center is listed as clan 0's");
  result(await waitFor(() => C.snap.goal.index >= 1, 4000), `clan 1's "Place a building" completes (goal ${C.snap.goal.index})`);
  result(A.snap.goal.index === 0, `clan 0's goal track is untouched (goal ${A.snap.goal.index}: ${A.snap.goal.title})`);
  await A.hookCall("teleportPlayer", { x: px(spot.x) - TILE, y: px(spot.y) });
  await sleep(100);
  A.events.length = 0;
  A.send({ type: "setTile", tileX: spot.x, tileY: spot.y, tile: T.Empty });
  await waitFor(() => A.events.length > 0, 1500);
  result(A.tiles[idx] === T.House && A.events.some((e) => /belongs to Clan 1/.test(e)), `clan 0 can't demolish clan 1's House (${A.events.join(" | ")})`);
  A.send({ type: "buildingInfo", tileX: spot.x, tileY: spot.y });

  // ---- E: armies ----
  // spawnSoldier returns null on an unwalkable tile and world-gen scatters trees / rock / mob camps (random per run),
  // so pick the empty tile within 8 tiles of the Town Center that is farthest from every mob: a knight that a mob
  // wakes would chase it and die, which has nothing to do with the clan rules under test.
  const mobs = (await C.hookCall("bodyState")).mobs;
  // The 6 tiles east of the spot are clear too, so the move orders below have somewhere to walk.
  const spawnKnight = async (client, tc, stance = "defensive") => {
    const cands = [];
    for (let dy = -8; dy <= 8; dy++)
      for (let dx = -8; dx <= 8; dx++) {
        const tx = tc.x + dx, ty = tc.y + dy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 3 || tx < 2 || ty < 2 || tx >= W - 8 || ty >= W - 2 || [0, 1, 2, 3, 4, 5].some((k) => C.tiles[ty * W + tx + k] !== T.Empty)) continue;
        cands.push({ tx, ty, d: Math.min(1e9, ...mobs.map((m) => Math.hypot(m.x - px(tx), m.y - px(ty)))) });
      }
    cands.sort((p, q) => q.d - p.d);
    for (const { tx, ty } of cands.slice(0, 12)) {
      const id = (await client.hookCall("spawnSoldier", { kind: "knight", x: px(tx), y: px(ty), stance })).id;
      if (id) return { id, tx, ty };
    }
    return null;
  };
  const kC = (await spawnKnight(C, tc1)).id;
  const kA = (await spawnKnight(A, tc0)).id;
  const regHas = (c, id) => (c.snap.armyRegiments ?? []).some((r) => r.unitIds.includes(id));
  let sawC = false, sawA = false, leakC = false, leakA = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 3000 && !(sawC && sawA)) {
    if (C.snap.armyRegiments) { sawC ||= regHas(C, kC); leakC ||= regHas(C, kA); }
    if (A.snap.armyRegiments) { sawA ||= regHas(A, kA); leakA ||= regHas(A, kC); }
    await sleep(25);
  }
  result(sawC && sawA && !leakC && !leakA, `each clan's regiments hold only its own knight (C ${sawC}/${leakC}, A ${sawA}/${leakA}; C regs ${JSON.stringify(C.snap.armyRegiments)}, kC ${JSON.stringify(await unitOf(C, kC))})`);
  const before = await unitOf(A, kC);
  A.send({ type: "commandMove", unitIds: [kC], x: before.x + 5 * TILE, y: before.y });
  await A.hookCall("fastForward", { ticks: 60 });
  const after = await unitOf(A, kC);
  result(Math.hypot(after.x - before.x, after.y - before.y) < TILE, `clan 0 can't order clan 1's knight (moved ${Math.hypot(after.x - before.x, after.y - before.y).toFixed(0)} px)`);
  C.send({ type: "commandMove", unitIds: [kC], x: before.x + 4 * TILE, y: before.y });
  await C.hookCall("fastForward", { ticks: 120 });
  const moved = await unitOf(C, kC);
  result(Math.hypot(moved.x - before.x, moved.y - before.y) > 2 * TILE, `clan 1 orders its own knight (moved ${Math.hypot(moved.x - before.x, moved.y - before.y).toFixed(0)} px)`);

  // ---- F: neutral ----
  const nAs = await spawnKnight(A, tc0, "aggressive");
  const nA = nAs.id;
  const nC = (await C.hookCall("spawnSoldier", { kind: "knight", x: px(nAs.tx) + 20, y: px(nAs.ty), stance: "aggressive" })).id;
  const hp0 = [(await unitOf(A, nA)).hp, (await unitOf(A, nC)).hp];
  await A.hookCall("fastForward", { ticks: 300 });
  const ua = await unitOf(A, nA);
  const uc = await unitOf(A, nC);
  result(ua && uc && ua.hp === hp0[0] && uc.hp === hp0[1] && !ua.targetMobId && !uc.targetMobId,
    `neutral clans: knights side by side never fight (hp ${hp0} -> ${ua?.hp},${uc?.hp})`);

  // ---- G: save / load ----
  A.save = null;
  A.send({ type: "saveGame", slot: "slot1" });
  await waitFor(() => A.save, 5000);
  result(A.save?.ok === true, `saved (${A.save?.error ?? "ok"})`);
  const file = JSON.parse(readFileSync(path.join(saveDir, "slot1.json"), "utf8"));
  result(file.state.clans?.length === 1 && file.state.clans[0].stock.wood > 0 && ownerIn(file.state.tileClans) === 1,
    `save carries clan 1 (${file.state.clans?.length} extra clan, wood ${file.state.clans?.[0]?.stock.wood}) and its tiles`);
  const wood1 = C.snap.wood;
  A.save = null;
  const wA = A.welcomes;
  A.send({ type: "loadGame", slot: "slot1" });
  await waitFor(() => A.save && A.welcomes > wA, 8000);
  await waitFor(() => A.snap.clans?.length === 2, 3000);
  result(A.save?.ok === true && A.snap.clans?.length === 2 && ownerIn(A.clanTiles) === 1, `load keeps both clans and clan 1's tiles (${A.snap.clans?.length} clans)`);
  result(file.state.clans[0].stock.wood === wood1, `clan 1's stock is saved (${file.state.clans[0].stock.wood} = ${wood1})`);

  // An old save: no clan fields anywhere -> one clan.
  delete file.state.clans;
  delete file.state.tileClans;
  for (const c of file.state.colonists) delete c.clan;
  for (const tc of file.state.townCenters) delete tc.clan;
  for (const q of file.state.respawnQueue) delete q.clan;
  writeFileSync(path.join(saveDir, "slot2.json"), JSON.stringify(file));
  A.save = null;
  const wA2 = A.welcomes;
  A.send({ type: "loadGame", slot: "slot2" });
  await waitFor(() => A.save && A.welcomes > wA2, 8000);
  await waitFor(() => A.snap.clanId === undefined && C.snap.clanId === undefined, 3000);
  await sleep(200);
  result(A.save?.ok === true && A.snap.clanId === undefined && A.snap.clans === undefined, "an old save loads as one clan (no clan fields)");
  result(A.snap.townCenters.length === 2 && C.snap.wood === A.snap.wood && C.me()?.clan === undefined,
    `every player shares it: ${A.snap.townCenters.length} Town Centers, wood ${A.snap.wood} / ${C.snap.wood}`);
} catch (err) {
  fails++;
  console.log(`FAIL exception: ${err?.stack ?? err}`);
}
console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
killServer();
process.exit(fails === 0 ? 0 : 1);
