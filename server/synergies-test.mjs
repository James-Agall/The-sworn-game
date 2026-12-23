// Scripted test: neighbourhood synergies. (1) +1 population cap per orthogonal (house, house) / (house, building) pair,
// (2) a unit building's headcount no longer grows with adjacent houses (Q3.2: no troop caps), (3) a solid placement that would seal in a unit
// building's last open side is rejected (3 houses around a unit building allowed, the 4th rejected).
// industrialSynergyMultiplier is covered by industrial-synergy-test.mjs, armyDamageMultiplier by
// army-damage-test.mjs, Town Center overflow sheltering by shelter-overflow-test.mjs.
// Needs a fresh server with no other players; run with COLONY_WORLD_SIZE=80.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
const t0 = Date.now();
const el = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} [${el()}] ${msg}`);
};
const info = (msg) => console.log(`info [${el()}] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = {
  Empty: 0, Wall: 1, Tree: 2, Lumberjack: 3, FarmPlot: 4, KnightPost: 5, ArcherPost: 6, IronOre: 7, Rock: 8,
  IronMine: 9, RockMine: 10, StoneWall: 11, TownCenter: 12, House: 13, BigHouse: 14, HouseLevel2: 15,
  MilitiaPost: 32, Barn: 16, Castle2: 17, Castle3: 18, ArcherTower: 19,
};
const TILE = 32;
const REACH = TILE * 2.5;

function connect() {
  const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, firstSnap: null, tiles: [], tileUpdates: [], snaps: [], hookResults: new Map() };
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") {
      c.welcome = m;
      c.tiles = [...m.tiles];
    } else if (m.type === "snapshot") {
      if (!c.firstSnap) c.firstSnap = m;
      m.at = Date.now();
      // Track player deaths (hp resets to max + teleport to the TC) so a failed action can be explained.
      const prevMe = c.snap?.players.find((p) => p.id === c.welcome?.id);
      const nowMe = m.players.find((p) => p.id === c.welcome?.id);
      if (prevMe && nowMe && nowMe.hp > prevMe.hp && Math.hypot(nowMe.x - prevMe.x, nowMe.y - prevMe.y) > 40) {
        c.deaths = (c.deaths ?? 0) + 1;
        console.log(`info [${el()}] PLAYER DIED (hp ${prevMe.hp} -> respawned at ${Math.floor(nowMe.x / 32)},${Math.floor(nowMe.y / 32)}); mobs=${m.mobs.length} night=${m.isNight}`);
      }
      c.snap = m;
      if (c.recordSnaps) c.snaps.push(m);
    } else if (m.type === "testHookResult") {
      c.hookResults.set(m.op, m);
    } else if (m.type === "tileUpdate") {
      c.tileUpdates.push({ ...m, prev: c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX], at: Date.now() });
      c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX] = m.tile;
    }
  });
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.hook = async (op, args = {}) => {
    c.hookResults.delete(op);
    c.send({ type: "testHook", op, ...args });
    for (let i = 0; i < 300 && !c.hookResults.has(op); i++) await sleep(10);
    return c.hookResults.get(op);
  };
  c.me = () => c.snap.players.find((p) => p.id === c.welcome.id);
  c.meTile = () => ({ x: Math.floor(c.me().x / TILE), y: Math.floor(c.me().y / TILE) });
  c.W = () => c.welcome.worldTilesX;
  c.H = () => c.welcome.worldTilesY;
  c.inBounds = (x, y) => x >= 0 && y >= 0 && x < c.W() && y < c.H();
  c.tileAt = (x, y) => c.tiles[y * c.W() + x];
  // Only Empty / FarmPlot count as walkable. The old partial SOLID list missed MilitiaPost (32) and the other
  // newer solid tiles, so the (3) walk planned a path straight through section (2)'s Militia Camp and stalled.
  c.walkable = (x, y) => c.inBounds(x, y) && (c.tileAt(x, y) === T.Empty || c.tileAt(x, y) === 4);
  c.ready = async () => {
    await new Promise((r) => c.ws.on("open", r));
    while (!c.welcome || !c.snap) await sleep(20);
  };
  return c;
}

function bfs(c) {
  const start = c.meTile();
  const key = (x, y) => y * c.W() + x;
  const dist = new Map([[key(start.x, start.y), 0]]);
  const parent = new Map();
  const q = [start];
  while (q.length) {
    const cur = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: cur.x + dx, y: cur.y + dy };
      if (!c.walkable(n.x, n.y) || dist.has(key(n.x, n.y))) continue;
      dist.set(key(n.x, n.y), dist.get(key(cur.x, cur.y)) + 1);
      parent.set(key(n.x, n.y), cur);
      q.push(n);
    }
  }
  return { start, dist, parent, key };
}

function pathTo(c, goal) {
  const { start, dist, parent, key } = bfs(c);
  if (!dist.has(key(goal.x, goal.y))) return null;
  const path = [];
  let cur = goal;
  while (!(cur.x === start.x && cur.y === start.y)) {
    path.unshift(cur);
    cur = parent.get(key(cur.x, cur.y));
  }
  return path;
}

// Returns false on timeout, or early when the player stops making progress for 2s (blocked, or killed and
// respawned at the Town Center) so the caller can re-plan from wherever the player actually is.
async function walkPath(c, path, timeoutMs = 45000) {
  const since = Date.now();
  let lastPos = { ...c.me() }, lastMoveAt = Date.now();
  for (const wp of path) {
    const cx = wp.x * TILE + TILE / 2;
    const cy = wp.y * TILE + TILE / 2;
    for (;;) {
      const now = Date.now();
      const cur = c.me();
      if (Math.hypot(cur.x - lastPos.x, cur.y - lastPos.y) > 2) {
        if (Math.hypot(cur.x - lastPos.x, cur.y - lastPos.y) > TILE * 2) {
          // Teleported (death respawn): the remaining path no longer starts here.
          c.send({ type: "input", dx: 0, dy: 0 });
          return false;
        }
        lastPos = { ...cur };
        lastMoveAt = now;
      }
      if (now - since > timeoutMs || now - lastMoveAt > 2000) {
        c.send({ type: "input", dx: 0, dy: 0 });
        return false;
      }
      const me = c.me();
      const ex = cx - me.x;
      const ey = cy - me.y;
      let dx = 0, dy = 0;
      if (Math.abs(ex) > 4) dx = Math.sign(ex);
      else if (Math.abs(ey) > 4) dy = Math.sign(ey);
      else break;
      c.send({ type: "input", dx, dy });
      await sleep(25);
    }
  }
  c.send({ type: "input", dx: 0, dy: 0 });
  await sleep(150);
  return true;
}

// Walk to tile s, re-planning from the current position after any failed walk (blocked, timed out,
// died). Gives up only after `attempts` tries or when s stops being reachable (e.g. a tree regrew on it).
async function ensureAt(c, s, attempts = 6) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const t = c.meTile();
    const me = c.me();
    const centred = Math.abs(me.x - (s.x * TILE + 16)) <= 5 && Math.abs(me.y - (s.y * TILE + 16)) <= 5;
    if (t.x === s.x && t.y === s.y && centred) return true;
    const path = pathTo(c, s);
    if (!path) return false;
    if (!(await walkPath(c, path.length ? path : [s]))) {
      info(`walk towards (${s.x},${s.y}) interrupted at tile (${c.meTile().x},${c.meTile().y}); re-planning (attempt ${attempt + 1})`);
      await sleep(300);
    }
  }
  const t = c.meTile();
  return t.x === s.x && t.y === s.y;
}

const colonistOnTile = (c, x, y) =>
  c.snap.colonists.some((k) => Math.floor(k.x / TILE) === x && Math.floor(k.y / TILE) === y);
const kinds = (c, kind) => c.snap.colonists.filter((k) => k.kind === kind);

// Send a setTile and collect every tileUpdate (anywhere) that arrives within waitMs.
async function act(c, x, y, tile, waitMs = 500) {
  const since = Date.now();
  c.send({ type: "setTile", tileX: x, tileY: y, tile });
  await sleep(waitMs);
  return c.tileUpdates.filter((u) => u.at >= since);
}

// Placement expected to succeed: retries a few times in case a walking colonist briefly blocks the tile.
async function placeExpectAt(c, x, y, tile, expectX, expectY, expectTile, tries = 6) {
  for (let i = 0; i < tries; i++) {
    for (let w = 0; w < 200 && colonistOnTile(c, x, y); w++) await sleep(100);
    const ups = await act(c, x, y, tile);
    const hit = ups.filter((u) => u.tileX === expectX && u.tileY === expectY);
    if (hit.length) return { ups, hit };
    await sleep(300);
  }
  return { ups: [], hit: [] };
}

// Find a reachable standing tile whose surrounding 5x5 box (Chebyshev radius 2) is entirely Empty and
// unoccupied, at least 7 tiles away from every previously used site.
function findSite(c, avoid) {
  const { dist, key } = bfs(c);
  let best = null;
  for (const [k, d] of dist) {
    const x = k % c.W();
    const y = Math.floor(k / c.W());
    if (avoid.some((a) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y)) < 7)) continue;
    let ok = true;
    for (let dx = -2; dx <= 2 && ok; dx++)
      for (let dy = -2; dy <= 2 && ok; dy++) {
        const tx = x + dx, ty = y + dy;
        if (!c.inBounds(tx, ty) || c.tileAt(tx, ty) !== T.Empty) ok = false;
        else if ((dx || dy) && colonistOnTile(c, tx, ty)) ok = false;
      }
    if (ok && (!best || d < best.d)) best = { x, y, d };
  }
  return best;
}

// The 5x5 box around s is still all Empty tiles (colonists passing through are tolerated: placements wait).
function boxEmpty(c, s) {
  for (let dx = -2; dx <= 2; dx++)
    for (let dy = -2; dy <= 2; dy++)
      if (!c.inBounds(s.x + dx, s.y + dy) || c.tileAt(s.x + dx, s.y + dy) !== T.Empty) return false;
  return true;
}

const usedSites = [];
// Picks the nearest clear site and walks there. If the walk fails (site became unreachable or blocked,
// player died on the way), the site is re-validated and, if no longer clear, a fresh one is picked.
async function gotoNewSite(c, label) {
  const tried = [];
  for (let pick = 0; pick < 4; pick++) {
    // Re-check the site from scratch each pick: trees regrow and colonists wander onto empty tiles.
    const s = findSite(c, [...usedSites, ...tried]);
    if (!s) break;
    const ok = await ensureAt(c, s);
    if (ok && boxEmpty(c, s)) {
      usedSites.push(s);
      result(true, `${label} walked to site (${s.x},${s.y}) [${s.d} tiles away${pick ? `, pick ${pick + 1}` : ""}]`);
      return s;
    }
    info(`${label} site (${s.x},${s.y}) not reached/clear (ok=${ok}, player at ${c.meTile().x},${c.meTile().y}); picking another`);
    tried.push(s);
  }
  result(false, `${label} could not walk to any clear 5x5 site`);
  return null;
}


const a = connect();
await a.ready();
// Houses cost 20 wood + 5 rock since the pop cap rework; top the stock up so the test is about synergies,
// not about waiting for lumberjacks (needs COLONY_TEST_HOOKS=1).
a.ws.send(JSON.stringify({ type: "testHook", op: "setStock", stock: { wood: 500, rock: 500, iron: 200 } }));
await sleep(300);
const cap0 = a.snap.populationCap;
info(`connected; wood=${a.snap.wood} iron=${a.snap.iron} rock=${a.snap.rock} cap=${cap0}`);

let ljPos = null, houses1 = [];
// ---- (1) population bonus for adjacent houses ----
{
  const s = await gotoNewSite(a, "(1)");
  if (s) {
    const H1 = { x: s.x, y: s.y - 2 }, H2 = { x: s.x + 1, y: s.y - 2 };
    await placeExpectAt(a, H1.x, H1.y, T.House, H1.x, H1.y, T.House);
    await sleep(100);
    result(a.snap.populationCap === cap0 + 1, `(1) single House: cap ${cap0}->${a.snap.populationCap} (expected +1)`);
    await placeExpectAt(a, H2.x, H2.y, T.House, H2.x, H2.y, T.House);
    await sleep(100);
    result(a.snap.populationCap === cap0 + 3, `(1) adjacent House: cap ${a.snap.populationCap} (expected ${cap0 + 3} = 2 houses + 1 pair bonus)`);
    ljPos = { x: s.x + 1, y: s.y - 1 }; houses1 = [H1, H2];
    await placeExpectAt(a, s.x + 1, s.y - 1, T.Lumberjack, s.x + 1, s.y - 1, T.Lumberjack);
    await sleep(100);
    result(a.snap.populationCap === cap0 + 5, `(1) Lumberjack below H2 (orthogonal to H2, diagonal to H1): cap ${a.snap.populationCap} (expected ${cap0 + 5}: 2 pairs, diagonals count)`);
  }
}

// ---- (2) no extra guards for a militia camp next to a house (Q3.2) ----
{
  const s = await gotoNewSite(a, "(2)");
  if (s) {
    const M = { x: s.x, y: s.y - 2 };
    const atPost = () => a.snap.colonists.filter((k) => Math.floor(k.postX ?? -1) === M.x && Math.floor(k.postY ?? -1) === M.y);
    await placeExpectAt(a, M.x, M.y, T.MilitiaPost, M.x, M.y, T.MilitiaPost);
    await sleep(200);
    const n0 = atPost().length;
    result(n0 === 4, `(2) Militia Camp alone: ${n0} units (expected 4)`);
    // The militia stand on the camp's neighbouring tiles; put the House on a side nobody is standing on
    // (waiting for a unit to leave its slot can take a whole day cycle).
    const H = [{ x: M.x + 1, y: M.y }, { x: M.x - 1, y: M.y }, { x: M.x, y: M.y + 1 }].find((p) => !colonistOnTile(a, p.x, p.y)) ?? { x: M.x + 1, y: M.y };
    await placeExpectAt(a, H.x, H.y, T.House, H.x, H.y, T.House);
    await sleep(300);
    const n1 = atPost().length;
    result(n1 === 4, `(2) House placed next to the camp: ${n1} units (expected 4: Q3.2 removed the +1 per adjacent house)`);
    // Village life: military buildings no longer add housing, so the house-camp pair adds nothing.
    result(a.snap.populationCap === cap0 + 5 + 1, `(2) cap ${a.snap.populationCap} (expected ${cap0 + 6}: earlier +5, this house +1, no house-camp pair)`);
  }
}

// ---- (3) 3 houses around a unit building allowed, the one that would seal it in rejected ----
// The Hall of the Sworn (KnightPost) is a 3x3 building (FOOTPRINT_BY_TILE): the placed tile is the block's top-left
// corner (the anchor), the whole block must be Empty and nobody may stand on it. The house bonus and the
// sealed-in rule are the anchor's: adjacentHouseCount counts its 8 neighbours and sealsInSpawner its 4 sides, two
// of which (E, S) are the block's own BuildingPart tiles. So the anchor has 5 outside neighbours (W, N, NW, NE, SW)
// and only 2 open sides (W, N): houses on two diagonals plus one open side are accepted, a house on the other
// open side would seal the post in and is refused.
{
  while (a.snap.isNight) await sleep(250); // walking at night is unreliable (mobs, shelter)
  // Layouts relative to the player's site tile s, every placement within reach (2.5 tiles) of s:
  //  A: post's block below s, houses NW + NE;  B: post's block to the right, houses NW + SW.
  const layouts = (s) => [
    { K: { x: s.x, y: s.y + 2 }, diag: [[-1, -1], [1, -1]] },
    { K: { x: s.x + 2, y: s.y + 1 }, diag: [[-1, -1], [-1, 1]] },
  ];
  const fits = (L, s) => {
    for (let dy = 0; dy < 3; dy++)
      for (let dx = 0; dx < 3; dx++) {
        const tx = L.K.x + dx, ty = L.K.y + dy;
        if (!a.inBounds(tx, ty) || a.tileAt(tx, ty) !== T.Empty || colonistOnTile(a, tx, ty) || (tx === s.x && ty === s.y)) return false;
      }
    return [[-1, 0], [0, -1], ...L.diag].every(([dx, dy]) => a.inBounds(L.K.x + dx, L.K.y + dy) && a.tileAt(L.K.x + dx, L.K.y + dy) === T.Empty);
  };
  let s = null, L = null;
  for (let pick = 0; pick < 4 && !L; pick++) {
    s = await gotoNewSite(a, "(3)");
    if (!s) break;
    L = layouts(s).find((l) => fits(l, s)) ?? null;
    if (!L) info(`(3) no clear 3x3 block beside site (${s.x},${s.y}); trying another site`);
  }
  if (s && !L) result(false, `(3) no site with a clear 3x3 block for the Hall of the Sworn`);
  if (s && L) {
    const K = L.K;
    const sides = [{ x: K.x - 1, y: K.y }, { x: K.x, y: K.y - 1 }]; // the anchor's only open sides (E, S are its block)
    const diags = L.diag.map(([dx, dy]) => ({ x: K.x + dx, y: K.y + dy }));
    const knights = () => a.snap.colonists.filter((k) => k.kind === "knight" && k.postX === K.x && k.postY === K.y);
    await placeExpectAt(a, K.x, K.y, T.KnightPost, K.x, K.y, T.KnightPost);
    await sleep(200);
    const capK = a.snap.populationCap;
    let placed = 0;
    for (const p of diags) if ((await placeExpectAt(a, p.x, p.y, T.House, p.x, p.y, T.House)).hit.length) placed++;
    // Knights idle on the post's open sides; build on the side nobody is standing on, so the occupied one is left
    // for the sealed-in check instead of blocking a placement for a whole day.
    const [side, last] = [...sides].sort((p, q) => colonistOnTile(a, p.x, p.y) - colonistOnTile(a, q.x, q.y));
    if ((await placeExpectAt(a, side.x, side.y, T.House, side.x, side.y, T.House)).hit.length) placed++;
    await sleep(300);
    result(placed === 3 && knights().length === 1, `(3) 3 houses around the KnightPost accepted (${placed}); knights=${knights().length} (expected 1: Q3.2 removed the +1 per adjacent house)`);
    // Village life: military buildings add no housing, so the gain is the 3 houses + their house-house pairs
    // (diagonals count); the effective cap is clamped by the Town Center's tier ceiling.
    const all = [...diags, side];
    const pairs = all.reduce((n, p, i) => n + all.slice(i + 1).filter((q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) === 1).length, 0);
    const tierCap = a.snap.townCenters[0]?.populationTierCap ?? Infinity;
    const wantCap = Math.min(capK + 3 + pairs, tierCap);
    result(a.snap.populationCap === wantCap, `(3) cap ${capK}->${a.snap.populationCap} (expected min(+${3 + pairs}, tier cap ${tierCap}) = ${wantCap}: 3 houses + ${pairs} house-house pairs, no house-post pairs)`);
    if (a.tileAt(last.x, last.y) === T.Empty) {
      // The knights idle on their post's only open side, and a tile with a colonist on it is rejected
      // anyway (which would make this pass for the wrong reason), so only test it while it is free.
      for (let w = 0; w < 450 && colonistOnTile(a, last.x, last.y); w++) await sleep(100);
      if (!colonistOnTile(a, last.x, last.y)) {
        const wood = a.snap.wood;
        const ups = await act(a, last.x, last.y, T.House, 700);
        // Lumberjacks keep adding wood, so "rejected" means the House cost was never deducted.
        result(ups.filter((u) => u.tileX === last.x && u.tileY === last.y).length === 0 && a.tileAt(last.x, last.y) === T.Empty && a.snap.wood >= wood,
          `(3) 4th House on the last open side (${last.x},${last.y}) rejected: tile ${a.tileAt(last.x, last.y)}, wood ${wood}->${a.snap.wood}`);
      } else {
        // Fallback for the same rule (sealsInSpawner), unit-building side: a 1x1 unit building (Militia Camp) on a
        // tile whose four sides are all solid is refused; with one side opened it is accepted (control).
        info(`(3) knights still standing on (${last.x},${last.y}) after 45s; checking the enclosed-camp variant instead`);
        const used = new Set([...all, last].map((p) => `${p.x},${p.y}`));
        const inBlock = (x, y) => x >= K.x && x < K.x + 3 && y >= K.y && y < K.y + 3;
        const ring = (X) => [{ x: X.x - 1, y: X.y }, { x: X.x + 1, y: X.y }, { x: X.x, y: X.y + 1 }, { x: X.x, y: X.y - 1 }];
        const ok1 = (p) => a.inBounds(p.x, p.y) && a.tileAt(p.x, p.y) === T.Empty && !used.has(`${p.x},${p.y}`) && !inBlock(p.x, p.y) &&
          !(p.x === s.x && p.y === s.y) && !colonistOnTile(a, p.x, p.y) && Math.hypot(p.x - s.x, p.y - s.y) <= 2.5;
        let X = null;
        for (let dy = -2; dy <= 2 && !X; dy++) for (let dx = -2; dx <= 2 && !X; dx++) {
          const c = { x: s.x + dx, y: s.y + dy };
          if (ok1(c) && ring(c).every(ok1)) X = c;
        }
        if (!X) result(false, `(3) no free tile with 4 free sides in reach for the enclosed-camp variant`);
        else {
          const ringX = ring(X);
          let walls = 0;
          for (const p of ringX) if ((await placeExpectAt(a, p.x, p.y, T.Wall, p.x, p.y, T.Wall)).hit.length) walls++;
          const rock = a.snap.rock, iron = a.snap.iron;
          const ups = colonistOnTile(a, X.x, X.y) ? null : await act(a, X.x, X.y, T.MilitiaPost, 700);
          result(walls === 4 && ups && ups.filter((u) => u.tileX === X.x && u.tileY === X.y).length === 0 && a.snap.rock === rock && a.snap.iron === iron,
            `(3) Militia Camp on (${X.x},${X.y}) with all 4 sides walled (${walls}/4) rejected: rock ${rock}->${a.snap.rock}, iron ${iron}->${a.snap.iron}`);
          await act(a, ringX[1].x, ringX[1].y, T.Empty, 400);
          const ok = await placeExpectAt(a, X.x, X.y, T.MilitiaPost, X.x, X.y, T.MilitiaPost);
          result(ok.hit.length > 0, `(3) control: after opening one side, the Militia Camp on (${X.x},${X.y}) is accepted`);
        }
      }
    } else result(false, `(3) no open side left for the sealed-in check (last=${JSON.stringify(last)} is tile ${a.tileAt(last.x, last.y)})`);
  }
}

// ---- (4) night shelter: a worker goes to a nearby house with a free bed ----
// (Overflow to the Town Center when beds run out is NOT covered here.)
if (ljPos) {
  // Days are 300 s + 75 s nights: skip (setCycleTick) to 2 s before nightfall, then give the lumberjack
  // 10 s of night to walk to a bed.
  const rs = await a.hook("raidState");
  const cycle = rs.dayTicks + rs.nightTicks;
  const day0 = Math.floor(rs.cycleTick / cycle) * cycle;
  await a.hook("setCycleTick", { tick: (rs.cycleTick % cycle < rs.dayTicks ? day0 : day0 + cycle) + rs.dayTicks - 40 });
  while (!a.snap.isNight) await sleep(100);
  await sleep(10000);
  const lj = a.snap.colonists.find((k) => k.kind === "lumberjack" && k.postX === ljPos.x && k.postY === ljPos.y);
  // Beds go to the nearest free house, which may be any house built above (each has 1 bed).
  for (let y = 0; y < a.H(); y++) for (let x = 0; x < a.W(); x++) if (a.tileAt(x, y) === T.House && !houses1.some((h) => h.x === x && h.y === y)) houses1.push({ x, y });
  const d = lj ? Math.min(...houses1.map((h) => Math.hypot(lj.x - (h.x * TILE + 16), lj.y - (h.y * TILE + 16)))) / TILE : null;
  result(!!lj && a.snap.isNight && d <= 1.5 && lj.sheltered === true,
    `(4) at night the lumberjack is within 1.5 tiles of a house: ${d?.toFixed(2)} tiles, sheltered=${lj?.sheltered}, night=${a.snap.isNight}`);
}

console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAIL(S)`} in ${el()}`);
a.ws.close();
process.exit(fails === 0 ? 0 : 1);
