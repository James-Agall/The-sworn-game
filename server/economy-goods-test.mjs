// Scripted test: food-variety farms, crafting buildings, Market, Gold Shop, gold-from-kills, house-tier goods gates,
// and restart reset of all new state. Self-contained: every phase begins with a `restart`, so it does not need a
// fresh server, but it does need to be the ONLY connected player (restart resets the world for everyone).
//
//   A: 4 houses (incl. gate-before: House next to House stays a fresh House), 3 farms -> meat/fruit/wool (hemp is
//      Barn-tended since 2026-11-06),
//      pop-gate rejection at full pop, same-type placement ON the building upgrades in place at full pop.
//   B: Market (exchange rejected before, accepted after), Blacksmith artisan: tools +1 / iron -1 / wood -1 atomically,
//      stalls with wood=0 (state stays "crafting", tools frozen), resumes after replenishing via the Market.
//   C: night mob kills -> gold per kill = goldForKill(mob); buy rejected before Gold Shop; buy after; buy rejected on insufficient gold.
//   D: lumberjacks for wood over day 1, then Barn+plot (grain), 4 farms, Tailor (clothes), House -> BigHouse upgrade
//      with exact goods deduction.
//   Final: restart clears everything.
// Current-server notes (2026-10-31): restart stock is wood 80 / iron 60 / rock 60 / grain 60 and the colony
// starts with one builder; the Town Center alone gives a population cap of 12 (+ houses + neighbourhood pairs,
// clamped by the tier ceiling), so "full population" is reached with filler Lumberjack Posts at a separate
// site; houses cost 20 wood + 5 rock; Pastures / Wool Farms are 2x2 and yield per footprint tile; the first
// goals' payouts are skipped (setGoalIndex) so exact stock deltas hold; gold per kill scales with the mob (goldForKill). Saint Wren's Abbey clergy
// (world-gen bishops posted at the AbbeyHall) are not the colony's: they are filtered out of every snapshot's
// `colonists` (kept in `clergy`), exactly as the server's population does. Run with COLONY_WORLD_SIZE=80.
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
  Barn: 16, Castle2: 17, Castle3: 18, ArcherTower: 19, Church: 20,
  Pasture: 21, Orchard: 22, WoolFarm: 23, CottonFarm: 24, TailorShop: 25, Blacksmith: 26, LuxuryWorkshop: 27,
  Market: 28, GoldShop: 29,
};
const ABBEY_HALL = 46;
// Every tile type the server treats as solid (protocol.ts isSolidTile): 1..49 except FarmPlot (4),
// which includes world-gen water, ruins, encampment props, the Abbey and Ward Stones.
// + 50/51 (Hunter's/Forager's Hut) and 54/55 (fruit tree, ripe/picked); berry bushes and mushrooms are walkable.
const SOLID = new Set([...Array.from({ length: 49 }, (_, i) => i + 1).filter((t) => t !== 4), 50, 51, 54, 55]);
const TILE = 32;
const PLAYER_ATTACK_RANGE = TILE * 1.3;
const RES_KEYS = ["wood", "iron", "rock", "grain", "meat", "fruit", "wool", "cotton", "clothes", "tools", "luxuryItems", "gold"];
// Phase 6 balance (2026-11-10): a new game starts with STARTING_MEAT 20 / STARTING_FRUIT 40 too.
const RESET_VALUES = { wood: 80, iron: 60, rock: 60, grain: 160, meat: 20, fruit: 40, wool: 0, cotton: 0, clothes: 0, tools: 0, luxuryItems: 0, gold: 0 };

function connect() {
  const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, welcomes: 0, snap: null, tiles: [], tileUpdates: [], events: [], onSnap: null, hooks: [] };
  c.ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "welcome") {
      c.welcome = m;
      c.welcomes++;
      c.tiles = [...m.tiles];
    } else if (m.type === "snapshot") {
      const isClergy = (k) => c.tiles[k.postY * c.welcome.worldTilesX + k.postX] === ABBEY_HALL;
      m.clergy = m.colonists.filter(isClergy);
      m.colonists = m.colonists.filter((k) => !isClergy(k));
      m.at = Date.now();
      const prev = c.snap;
      c.snap = m;
      if (c.onSnap && prev) c.onSnap(prev, m);
    } else if (m.type === "testHookResult") {
      c.hooks.push(m);
    } else if (m.type === "event") {
      c.events.push({ ...m, at: Date.now() });
    } else if (m.type === "tileUpdate") {
      c.tileUpdates.push({ ...m, at: Date.now() });
      c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX] = m.tile;
    }
  });
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.hook = async (op, args = {}) => {
    const before = c.hooks.length;
    c.send({ type: "testHook", op, ...args });
    const deadline = Date.now() + 60000;
    while (c.hooks.length === before) {
      if (Date.now() > deadline) throw new Error(`no testHookResult for ${op}: is COLONY_TEST_HOOKS=1 set?`);
      await sleep(5);
    }
    return c.hooks[c.hooks.length - 1];
  };
  c.setPaused = async (paused) => {
    if (c.snap.isPaused !== paused) c.send({ type: "pause" });
    while (c.snap.isPaused !== paused) await sleep(10);
  };
  c.me = () => c.snap.players.find((p) => p.id === c.welcome.id);
  c.meTile = () => ({ x: Math.floor(c.me().x / TILE), y: Math.floor(c.me().y / TILE) });
  c.W = () => c.welcome.worldTilesX;
  c.H = () => c.welcome.worldTilesY;
  c.inBounds = (x, y) => x >= 0 && y >= 0 && x < c.W() && y < c.H();
  c.tileAt = (x, y) => c.tiles[y * c.W() + x];
  c.walkable = (x, y) => c.inBounds(x, y) && !SOLID.has(c.tileAt(x, y));
  c.ready = async () => {
    await new Promise((r) => c.ws.on("open", r));
    while (!c.welcome || !c.snap) await sleep(20);
  };
  return c;
}

// Slow farming: animal farms deliver one big batch per 3 days of tending, so waiting in real time is out.
// Pauses the world and fast-forwards it in `chunk`-tick steps (testHook fastForward, raids off) until
// pred(stock) holds or maxTicks ran. Every dawn in between still eats, so a large grain float is added
// for the run and taken back off afterwards (real harvests and consumption are kept). onChunk(stock)
// sees the stock after every step.
const GRAIN_FLOAT = 100000;
// Raid setting fastForwardUntil restores afterwards (phase D keeps raids off for its whole run).
let raidsWanted = true;
async function fastForwardUntil(c, pred, maxTicks, onChunk = null, chunk = 200) {
  await c.setPaused(true);
  await c.hook("setRaids", { enabled: false });
  const stockNow = async () => (await c.hook("setStock", { stock: {} })).stock;
  await c.hook("setStock", { stock: { grain: (await stockNow()).grain + GRAIN_FLOAT } });
  let ok = false;
  let ran = 0;
  while (ran < maxTicks) {
    await c.hook("fastForward", { ticks: chunk });
    ran += chunk;
    const st = await stockNow();
    if (onChunk) onChunk(st);
    if (pred(st)) {
      ok = true;
      break;
    }
  }
  await c.hook("setStock", { stock: { grain: Math.max(0, (await stockNow()).grain - GRAIN_FLOAT) } });
  await c.hook("setRaids", { enabled: raidsWanted });
  await c.setPaused(false);
  await sleep(150);
  return { ok, ran };
}

// throughTrees: trees do not stop the search (the hero is teleported to a site, it need not walk there).
function bfs(c, throughTrees = false) {
  const start = c.meTile();
  const key = (x, y) => y * c.W() + x;
  const dist = new Map([[key(start.x, start.y), 0]]);
  const parent = new Map();
  const q = [start];
  while (q.length) {
    const cur = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: cur.x + dx, y: cur.y + dy };
      if (!(c.walkable(n.x, n.y) || (throughTrees && c.tileAt(n.x, n.y) === T.Tree)) || dist.has(key(n.x, n.y))) continue;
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

async function walkPath(c, path, timeoutMs = 30000) {
  const since = Date.now();
  for (const wp of path) {
    const cx = wp.x * TILE + TILE / 2;
    const cy = wp.y * TILE + TILE / 2;
    for (;;) {
      if (Date.now() - since > timeoutMs) {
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

async function ensureAt(c, s) {
  // Teleport first (test hook): this test is about the economy, and walks across a map with settlements and
  // warbands on it stalled (0 filler sites reached, 2026-10-31). The walk below is the fallback.
  await c.hook("teleportPlayer", { x: s.x * TILE + 16, y: s.y * TILE + 16 });
  await sleep(150);
  for (let attempt = 0; attempt < 3; attempt++) {
    const t = c.meTile();
    const me = c.me();
    const centred = Math.abs(me.x - (s.x * TILE + 16)) <= 5 && Math.abs(me.y - (s.y * TILE + 16)) <= 5;
    if (t.x === s.x && t.y === s.y && centred) return true;
    const path = pathTo(c, s);
    if (!path) return false;
    await walkPath(c, path.length ? path : [s]);
  }
  const t = c.meTile();
  return t.x === s.x && t.y === s.y;
}

const colonistOnTile = (c, x, y) =>
  c.snap.colonists.some((k) => Math.floor(k.x / TILE) === x && Math.floor(k.y / TILE) === y);
const kinds = (c, kind) => c.snap.colonists.filter((k) => k.kind === kind);
const atPost = (c, kind, p) => c.snap.colonists.filter((k) => k.kind === kind && k.postX === p.x && k.postY === p.y);

async function act(c, x, y, tile, waitMs = 400) {
  const since = Date.now();
  c.send({ type: "setTile", tileX: x, tileY: y, tile });
  await sleep(waitMs);
  return c.tileUpdates.filter((u) => u.at >= since);
}

// Placement expected to produce a tileUpdate at (expectX, expectY); retries while a walking colonist blocks the tile.
// The 2x2 farms (FOOTPRINT_BY_TILE): every tile of the block must be free of walkers, not only the anchor.
const FOOT2 = new Set([T.Pasture, T.Orchard, T.WoolFarm]);
async function placeExpectAt(c, x, y, tile, expectX = x, expectY = y, tries = 6) {
  const foot = FOOT2.has(tile) ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
  for (let i = 0; i < tries; i++) {
    for (let w = 0; w < 50 && foot.some(([dx, dy]) => colonistOnTile(c, x + dx, y + dy)); w++) await sleep(100);
    const ups = await act(c, x, y, tile);
    const hit = ups.filter((u) => u.tileX === expectX && u.tileY === expectY);
    if (hit.length) return { ups, hit };
    await sleep(300);
  }
  return { ups: [], hit: [] };
}

async function waitFor(c, pred, timeoutMs) {
  const since = Date.now();
  while (Date.now() - since < timeoutMs) {
    if (pred(c.snap)) return true;
    await sleep(50);
  }
  return pred(c.snap);
}

// Standing tile whose 5x5 box is entirely Empty and unoccupied (gives 16 placeable in-reach tiles that are not
// orthogonally adjacent to the player).
// filler: villagers standing on it do not rule a site out (the posts go round them, tile by tile), and trees on the
// way do not either: the Lumberjack Posts grow trees round themselves, and one grown in the gap of a filled ring
// boxed the hero in, so no further site was "reachable" (Q1.9).
function findSite(c, avoid = [], minDist = 0, filler = false) {
  const { dist, key } = bfs(c, filler);
  let best = null;
  for (const [k, d] of dist) {
    const x = k % c.W();
    const y = Math.floor(k / c.W());
    if (avoid.some((a) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y)) < minDist)) continue;
    let ok = true;
    for (let dx = -2; dx <= 2 && ok; dx++)
      for (let dy = -2; dy <= 2 && ok; dy++) {
        const tx = x + dx, ty = y + dy;
        if (!c.inBounds(tx, ty) || c.tileAt(tx, ty) !== T.Empty) ok = false;
        else if (!filler && (dx || dy) && colonistOnTile(c, tx, ty)) ok = false;
      }
    if (ok && (!best || d < best.d)) best = { x, y, d };
  }
  return best;
}

async function gotoSite(c, label) {
  const s = findSite(c);
  if (!s) {
    result(false, `${label} no 5x5 empty site reachable`);
    return null;
  }
  const ok = await ensureAt(c, s);
  result(ok, `${label} walked to site (${s.x},${s.y}) [${s.d} tiles away]`);
  return ok ? s : null;
}

// ---- server formulas replicated client-side (server/src/index.ts) ----
const INDUSTRIAL = new Set([T.Lumberjack, T.Barn, T.IronMine, T.RockMine, 21, 22, 23, 24, 25, 26, 27, 30, 50, 51]);
// industrialSynergyMultiplier: +5% per other industrial building within 5 tiles (Chebyshev).
function industrialSynergy(c, x, y) {
  let n = 0;
  for (let ty = y - 5; ty <= y + 5; ty++)
    for (let tx = x - 5; tx <= x + 5; tx++)
      if ((tx !== x || ty !== y) && c.inBounds(tx, ty) && INDUSTRIAL.has(c.tileAt(tx, ty))) n++;
  return 1 + n * 0.05;
}
// effectiveChopTicks: CHOP_TICKS (2s) x level bonus x biome / (happiness speed x industrial synergy).
function expectedChopTicks(level, happiness, synergy, biomeFactor = 1) {
  const happyMult = 0.5 + (1 - 0.5) * (happiness / 100);
  const lb = (Math.min(Math.max(level, 1), 3) - 1) * 0.05;
  return Math.max(1, Math.round((40 * (1 - lb) * biomeFactor) / (happyMult * synergy)));
}
const biomeAt = (c, x, y) => c.welcome.biomes[y * c.W() + x]; // 0 Plains, 1 Hills, 2 Swamp

// ---- population filler ----
// The Town Center alone gives a population cap of 10, so a "cap reached" check needs real civilians.
// Walks to fresh 5x5 sites well away (>= minDist, Chebyshev) from `avoid` and places free Lumberjack Posts in
// reach until population == cap, never sealing the player in and never waiting on a blocked tile.
const RING = [];
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && Math.hypot(dx, dy) <= 2.5) RING.push([dx, dy]);
function reachableCount(c, from, blockedKey, limit) {
  const key = (x, y) => y * c.W() + x;
  const seen = new Set([key(from.x, from.y)]);
  const q = [from];
  while (q.length && seen.size < limit) {
    const cur = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: cur.x + dx, y: cur.y + dy };
      const k = key(n.x, n.y);
      if (seen.has(k) || k === blockedKey || !c.walkable(n.x, n.y)) continue;
      seen.add(k);
      q.push(n);
    }
  }
  return seen.size;
}
async function fillPopulationToCap(c, label, avoid, minDist = 10) {
  const posts = [];
  const tried = [];
  for (let round = 0; round < 6 && c.snap.population < c.snap.populationCap; round++) {
    // Villagers on the ground do not rule a site out: on this small map the last free 5x5 is often one or two sites,
    // and the filler posts' own lumberjacks walk over them (Q1.9: 21/25, no second site, about 1 run in 4).
    const s = findSite(c, [...avoid, ...tried, ...posts.map((p) => p.site)], minDist, true);
    if (!s) {
      info(`${label} no further 5x5 site >= ${minDist} tiles from the used ones (round ${round})`);
      break;
    }
    tried.push(s);
    if (!(await ensureAt(c, s))) {
      info(`${label} could not stand at (${s.x},${s.y}); trying another site`);
      continue;
    }
    // Ring tiles a villager stands on (or walks onto as the post goes down: refused) are tried again once they move.
    const before = posts.length;
    for (let pass = 0, blocked = 1; pass < 8 && blocked > 0 && c.snap.population < c.snap.populationCap; pass++) {
      if (pass >= 2) await sleep(500);
      blocked = 0;
      for (const [dx, dy] of RING) {
        if (c.snap.population >= c.snap.populationCap) break;
        const p = { x: s.x + dx, y: s.y + dy, site: s };
        if (c.tileAt(p.x, p.y) !== T.Empty) continue;
        if (colonistOnTile(c, p.x, p.y)) {
          blocked++;
          continue;
        }
        if (reachableCount(c, s, p.y * c.W() + p.x, 80) < 80) continue;
        // 250 ms: the population in the snapshots catches up before the next post (one too many overfills the cap).
        await act(c, p.x, p.y, T.Lumberjack, 250);
        // And the tile itself: the next tile's reachability check must see this post.
        for (let w = 0; w < 30 && c.tileAt(p.x, p.y) === T.Empty; w++) await sleep(50);
        if (c.tileAt(p.x, p.y) === T.Lumberjack) posts.push(p);
        else blocked++;
      }
    }
    info(`${label} site (${s.x},${s.y}): ${posts.length - before} posts`);
  }
  info(`${label} filled population with ${posts.length} filler Lumberjack Posts: pop=${c.snap.population}/${c.snap.populationCap}`);
  return posts;
}
// Breaks the filler posts, walking to a reachable standing tile within reach of each one when needed.
async function clearFillers(c, posts) {
  for (const p of posts) {
    for (let attempt = 0; attempt < 3 && c.tileAt(p.x, p.y) === T.Lumberjack; attempt++) {
      const me = c.me();
      if (Math.hypot(me.x - (p.x * TILE + 16), me.y - (p.y * TILE + 16)) > TILE * 2.25) {
        const { dist, key } = bfs(c);
        let best = null;
        for (let sy = p.y - 2; sy <= p.y + 2; sy++)
          for (let sx = p.x - 2; sx <= p.x + 2; sx++) {
            const d = dist.get(key(sx, sy));
            if (d !== undefined && Math.hypot(sx - p.x, sy - p.y) <= 2.25 && (!best || d < best.d)) best = { x: sx, y: sy, d };
          }
        if (!best || !(await ensureAt(c, best))) break;
      }
      await act(c, p.x, p.y, T.Empty, 200);
    }
  }
  await sleep(200);
  const left = posts.filter((p) => c.tileAt(p.x, p.y) === T.Lumberjack).length;
  if (left) info(`clearFillers: ${left} filler post(s) could not be reached and remain`);
}

// populationCap(): Town Center base 16 + 1/3/5 per House/BigHouse/HouseLevel2 + neighbourhood bonus (+1 per
// 8-neighbour pair of house/house, counted once, or house/workplace-or-unit building).
const HOUSE_CAP = { 13: 1, 14: 3, 15: 5 };
const SYNERGY_BUILDINGS = new Set([3, 16, 9, 10, 20, 21, 22, 23, 24, 25, 26, 27, 30, 31, 49, 5, 17, 18, 6, 19, 32, 33, 34]);
function expectedCap(c) {
  let cap = 16;
  for (let y = 0; y < c.H(); y++)
    for (let x = 0; x < c.W(); x++) {
      const t = c.tileAt(x, y);
      if (!HOUSE_CAP[t]) continue;
      cap += HOUSE_CAP[t];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (!c.inBounds(x + dx, y + dy)) continue;
        const n = c.tileAt(x + dx, y + dy);
        if (SYNERGY_BUILDINGS.has(n)) cap++;
        else if (HOUSE_CAP[n] && (dy > 0 || (dy === 0 && dx > 0))) cap++;
      }
    }
  // Clamped by the Town Center tier ceiling (20 at Lv1).
  return Math.min(cap, c.snap.townCenters?.[0]?.populationTierCap ?? Infinity);
}

// First tile in `list` that is currently Empty with no colonist on it.
const pickEmpty = (c, list) => list.find((p) => c.tileAt(p.x, p.y) === T.Empty && !colonistOnTile(c, p.x, p.y));

const fmt = (s) => RES_KEYS.map((k) => `${k}=${s[k]}`).join(" ");

async function restartAndCheck(c, label) {
  const w0 = c.welcomes;
  c.send({ type: "restart" });
  await waitFor(c, () => c.welcomes > w0, 3000);
  await sleep(300); // a few post-restart snapshots
  const s = c.snap;
  const bad = RES_KEYS.filter((k) => s[k] !== RESET_VALUES[k]);
  result(bad.length === 0, `${label} restart resets all 12 resources (${fmt(s)})${bad.length ? " MISMATCH: " + bad.join(",") : ""}`);
  result(s.marketBuilt === false && s.goldShopBuilt === false, `${label} restart resets marketBuilt=${s.marketBuilt} goldShopBuilt=${s.goldShopBuilt}`);
  const fa = s.colonists.filter((k) => k.kind === "farmhand" || k.kind === "artisan");
  result(s.colonists.length === 1 && s.colonists[0].kind === "builder" && fa.length === 0,
    `${label} restart leaves only the starting builder (total=${s.colonists.length} ${s.colonists.map((k) => k.kind)}, farmhand/artisan=${fa.length})`);
  // The only colonists a fresh world has are Saint Wren's Abbey's three world-gen clergy (none if no Abbey fit).
  const hasAbbey = c.tiles.includes(ABBEY_HALL);
  result(s.clergy.length === (hasAbbey ? 3 : 0) && s.clergy.every((k) => k.kind === "bishop"),
    `${label} restart: only the Abbey's world-gen clergy remain (${s.clergy.length} bishops at the AbbeyHall, expected ${hasAbbey ? 3 : 0})`);
  result(s.food === undefined, `${label} snapshot no longer carries retired 'food' field (food=${s.food})`);
  // Past the first goals ("Place a building" +20 wood, "Assign a worker" +20 wood +10 rock, "Arm a unit" +15 iron).
  await c.hook("setGoalIndex", { index: 3 });
}

const a = connect();
await a.ready();
info(`connected; players=${a.snap.players.length}`);
if (a.snap.players.length !== 1) info("WARNING: other players connected; restart will affect them");

// Auto-defend: whenever a mob is within melee range, swing. Runs for the whole test (mobs only exist at night).
const defend = setInterval(() => {
  if (!a.snap) return;
  const me = a.me();
  if (!me) return;
  if (a.snap.mobs.some((m) => Math.hypot(m.x - me.x, m.y - me.y) <= PLAYER_ATTACK_RANGE)) a.send({ type: "attack" });
}, 100);

// =============== Phase A: farms ===============
await restartAndCheck(a, "(A0)");
{
  const s = await gotoSite(a, "(A)");
  if (s) {
    const P = (dx, dy) => ({ x: s.x + dx, y: s.y + dy });
    const H1 = P(-2, 0), H2 = P(-2, -1), H3 = P(2, 0), H4 = P(2, -1);
    let r = await placeExpectAt(a, H1.x, H1.y, T.House);
    result(r.hit[0]?.tile === T.House, `(A) House H1 placed at (${H1.x},${H1.y})`);
    // (d) gate BEFORE: no goods -> adjacent House is a fresh standalone House; H1 stays a House.
    const woodBefore = a.snap.wood;
    r = await placeExpectAt(a, H2.x, H2.y, T.House);
    const h1Changed = r.ups.some((u) => u.tileX === H1.x && u.tileY === H1.y);
    result(r.hit[0]?.tile === T.House && !h1Changed && a.tileAt(H1.x, H1.y) === T.House,
      `(d-before) House placed next to House with 0 goods -> fresh House at (${H2.x},${H2.y}); H1 still House (tile=${a.tileAt(H1.x, H1.y)}); wood ${woodBefore}->${a.snap.wood}`);
    await placeExpectAt(a, H3.x, H3.y, T.House);
    await placeExpectAt(a, H4.x, H4.y, T.House);
    await sleep(150);
    // Cap = Town Center base 16 + 4 houses + neighbourhood pairs (H1/H2 and H3/H4 touch); 4 x (20 wood + 5 rock).
    result(a.snap.populationCap === expectedCap(a) && a.snap.populationCap === 22 && a.snap.wood === 80 - 80 && a.snap.rock === 60 - 20,
      `(A) 4 houses: popCap=${a.snap.populationCap} (expected ${expectedCap(a)} = 16 + 4 + 2 house pairs) wood=${a.snap.wood} (expected 0) rock=${a.snap.rock} (expected 40)`);
    // The 2x2 paddocks cost 10 wood each; the houses took it all. No meat / fruit (the new game's starting stores) so the
    // first batches below are measured from 0.
    await a.hook("setStock", { stock: { wood: 40, meat: 0, fruit: 0 } });
    await sleep(300);

    // Pastures / Wool Farms are 2x2 (anchor = top-left): they take the two lower corners of the 5x5 box; Orchards
    // are 2x2 too since 2026-11-06 (top-left of the box, beside the player's column).
    // Per-tile batch: 90 (FARMHAND_YIELD_PER_CYCLE), but pastures use PASTURE_YIELDS (2026-11-06): cows 120 meat,
    // sheep 90 wool + 100 meat, and food farms deliver half (FOOD_OUTPUT_MULT 0.5, 2026-11-06; hemp stays 90). Both
    // pastures deliver meat, so the first meat batch is the cows', the sheep's or both.
    const farms = [
      { name: "Pasture", tile: T.Pasture, pos: P(1, 1), res: "meat", tiles: 4, perTile: [60, 50, 110] },
      // Q3 (2026-12-07): the Orchard tile is the Orchard Lodge. Its orchardist walks out from it to pick painted
      // orchard zones (agri-extra covers that harvest); with no zone painted here it yields no fruit.
      { name: "Orchard", tile: T.Orchard, pos: P(-1, -2), res: "fruit", tiles: 4, lodge: true },
      { name: "WoolFarm", tile: T.WoolFarm, pos: P(-2, 1), res: "wool", tiles: 4, perTile: [45] },
      // The Hemp Field has no farmhand since the farm-labour change (2026-11-06): a Barn's farmers tend it.
    ];
    // A world-gen guardian / wanderer near the farms can attack a farmhand and leave its post idle for the whole
    // fast-forward (seen once under load: wool 0 after 20 days): clear every mob within 16 tiles first.
    for (const m of (await a.hook("raidState")).mobs) {
      if (Math.hypot(m.x - (a.me().x), m.y - (a.me().y)) <= 16 * TILE) await a.hook("damageMob", { mobId: m.id, amount: 1e6 });
    }
    const firstChange = {};
    a.onSnap = (prev, next) => {
      for (const f of farms) {
        if (firstChange[f.res] === undefined && next[f.res] !== prev[f.res]) firstChange[f.res] = { from: prev[f.res], to: next[f.res], at: Date.now() };
      }
    };
    const placedAt = {};
    for (const f of farms) {
      const rr = await placeExpectAt(a, f.pos.x, f.pos.y, f.tile);
      placedAt[f.res] = Date.now();
      await sleep(100);
      const fh = atPost(a, "farmhand", f.pos);
      const onPost = fh[0] && Math.floor(fh[0].x / TILE) === f.pos.x && Math.floor(fh[0].y / TILE) === f.pos.y;
      result(rr.hit[0]?.tile === f.tile && fh.length === 1 && (onPost || f.lodge),
        `(a/b) ${f.name} placed -> ${fh.length} farmhand at its post, standing on post tile=${!!onPost}, state=${fh[0]?.state}`);
    }
    // Nothing lands early: the produce comes as one batch at the end of each 3-day tending cycle.
    await sleep(3000);
    result(farms.every((f) => firstChange[f.res] === undefined && a.snap[f.res] === 0),
      `(a/b) no produce in the first seconds (slow farming: ${farms.map((f) => `${f.res}=${a.snap[f.res]}`).join(" ")})`);
    a.onSnap = null;
    const firstBatch = {};
    const tended = farms.filter((f) => !f.lodge);
    const ff = await fastForwardUntil(a, (st) => tended.every((f) => st[f.res] >= 1), 20 * 2000, (st) => {
      for (const f of farms) if (firstBatch[f.res] === undefined && st[f.res] > 0) firstBatch[f.res] = st[f.res];
    });
    info(`(a/b) fast-forwarded ${ff.ran} ticks (${(ff.ran / 2000).toFixed(1)} days) to the first batches: ${JSON.stringify(firstBatch)}`);
    result(a.snap.fruit === 0 && firstBatch.fruit === undefined, `(a/b) Orchard Lodge with no orchard zone: no fruit (fruit=${a.snap.fruit})`);
    for (const f of tended) {
      const per = f.perTile ?? [90];
      result(per.some((n) => firstBatch[f.res] === n * f.tiles), `(a/b) ${f.name} -> ${f.res} first delivery 0 -> ${firstBatch[f.res]} in one batch (${per.join(" / ")} x ${f.tiles} footprint tile(s))`);
    }
    result(ff.ok, `(a/b) both tended farm resources produced: ${tended.map((f) => `${f.res}=${a.snap[f.res]}`).join(" ")}`);
    // If that ended at night, skip to the next dawn; the farmhands then walk back from their shelter.
    if (a.snap.isNight) {
      await a.setPaused(true);
      const rs = await a.hook("raidState");
      const cycle = rs.dayTicks + rs.nightTicks;
      await a.hook("fastForward", { ticks: cycle - (rs.cycleTick % cycle) + 1 });
      await a.setPaused(false);
    }
    // The pasture farmhands tend their posts; the Lodge's orchardist (no orchard zone to pick) does not count here.
    const lodgeHand = (k) => farms.some((f) => f.lodge && k.postX === f.pos.x && k.postY === f.pos.y);
    await waitFor(a, () => kinds(a, "farmhand").filter((k) => !lodgeHand(k)).every((k) => k.state === "farming"), 15000);
    const states = kinds(a, "farmhand").map((k) => `${k.state}${lodgeHand(k) ? " (lodge)" : ""}`);
    result(states.length === 3 && kinds(a, "farmhand").filter((k) => !lodgeHand(k)).every((k) => k.state === "farming"), `(a/b) farmhand states: ${states.join(",")}`);
    result(a.snap.population === 4 && a.snap.populationCap === expectedCap(a),
      `(A) population ${a.snap.population}/${a.snap.populationCap} (expected 4 = 3 farmhands + the builder / ${expectedCap(a)}: farms beside houses add neighbourhood pairs)`);

    // Reach full population: fill the remaining slots with filler Lumberjack Posts at a separate site.
    const fillers = await fillPopulationToCap(a, "(A)", [s], 8);
    // A round can run out of reachable 5x5 sites one slot short: one more pass, closer in.
    if (a.snap.population < a.snap.populationCap) fillers.push(...(await fillPopulationToCap(a, "(A) top-up", [s, ...fillers.map((p) => p.site)], 5)));
    const fullPop = a.snap.population;
    result(fullPop === a.snap.populationCap && kinds(a, "farmhand").length === 3,
      `(A) population filled to the cap: ${fullPop}/${a.snap.populationCap} (3 farmhands + ${fillers.length} fillers)`);
    await ensureAt(a, s);

    // Pop gate: a 5th non-adjacent farm at full population is rejected.
    const X = P(2, -2);
    let ups = await act(a, X.x, X.y, T.Orchard);
    result(!ups.some((u) => u.tileX === X.x && u.tileY === X.y) && kinds(a, "farmhand").length === 3,
      `(A) population-gated: 5th farm (Orchard at (${X.x},${X.y}), not next to an Orchard) rejected at full pop`);
    // Same-type placement ON the existing building at full pop upgrades it in place (no tileUpdate, no new worker).
    const U = P(1, 1); // the Pasture's anchor
    const evSince = Date.now();
    ups = await act(a, U.x, U.y, T.Pasture);
    const upEv = a.events.filter((e) => e.at >= evSince && e.category === "upgrade").map((e) => e.text);
    result(!ups.some((u) => u.tileX === U.x && u.tileY === U.y) && a.tileAt(U.x, U.y) === T.Pasture && kinds(a, "farmhand").length === 3 && a.snap.population === fullPop &&
      upEv.includes("Cow Pasture upgraded to level 2"),
      `(A) Pasture placed ON the Pasture at full pop -> in-place upgrade (tile ${a.tileAt(U.x, U.y)}, farmhands=${kinds(a, "farmhand").length}, pop=${a.snap.population}, events=${JSON.stringify(upEv)})`);
    // Placed on an empty tile next to an Orchard it is a new standalone building. Village life (2026-11-03): placement
    // is never population-gated any more (an unstaffed post is a vacancy), so it is placed with its own farmhand.
    // Orchards are 2x2: the box has no free 2x2 beside the Orchard (H4 sits at (2,-1)), so it goes at (1,-3)..(2,-2),
    // its lower-left tile touching the Orchard's top-right; the two tiles outside the box are cleared first, and the
    // player stands at (1,-1), within reach.
    const N = P(1, -3);
    for (const [x, y] of [[N.x, N.y], [N.x + 1, N.y]]) await a.hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
    // The Orchard costs wood, and what is left here depends on how long the fillers' lumberjacks have worked: top it up
    // so this checks the (absent) population gate, not the stock.
    await a.hook("setStock", { stock: { wood: Math.max(a.snap.wood, 60) } });
    await a.hook("teleportPlayer", { x: s.x * TILE + 1 * TILE + 16, y: (s.y - 1) * TILE + 16 });
    await sleep(150);
    // Retries while a walking colonist stands on the 2x2 footprint (placeExpectAt only watches the anchor tile).
    const foot = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: N.x + dx, y: N.y + dy }));
    for (let i = 0; i < 6 && a.tileAt(N.x, N.y) !== T.Orchard; i++) {
      for (let w = 0; w < 50 && foot.some((t) => colonistOnTile(a, t.x, t.y)); w++) await sleep(100);
      await act(a, N.x, N.y, T.Orchard);
    }
    await waitFor(a, () => kinds(a, "farmhand").length === 4, 3000);
    result(a.tileAt(N.x, N.y) === T.Orchard && kinds(a, "farmhand").length === 4,
      `(A) Orchard on an empty tile next to the Orchard at full pop is a new building, placed (no population gate; farmhands=${kinds(a, "farmhand").length}; wood ${a.snap.wood}; footprint tiles ${foot.map((t) => a.tileAt(t.x, t.y)).join(",")})`);
  }
}

// =============== Phase B: Market + Blacksmith ===============
await restartAndCheck(a, "(B0)");
{
  const s = await gotoSite(a, "(B)");
  if (s) {
    const P = (dx, dy) => ({ x: s.x + dx, y: s.y + dy });
    // (f) exchange before Market exists -> rejected.
    let w0 = a.snap.wood, i0 = a.snap.iron;
    a.send({ type: "exchangeResource", from: "wood", to: "iron" });
    await sleep(300);
    result(a.snap.wood === w0 && a.snap.iron === i0 && !a.snap.marketBuilt,
      `(f) exchange before Market rejected (wood ${w0}->${a.snap.wood}, iron ${i0}->${a.snap.iron})`);

    await placeExpectAt(a, s.x - 2, s.y, T.House);
    const M = P(2, 0);
    w0 = a.snap.wood;
    let r = await placeExpectAt(a, M.x, M.y, T.Market);
    await sleep(100);
    result(r.hit[0]?.tile === T.Market && a.snap.marketBuilt === true && a.snap.wood === w0 - 15 && a.snap.colonists.length === 1,
      `(f) Market placed: marketBuilt=${a.snap.marketBuilt}, wood ${w0}->${a.snap.wood} (-15), no worker spawned (colonists=${a.snap.colonists.length}: the builder), pop=${a.snap.population}`);

    w0 = a.snap.wood; i0 = a.snap.iron;
    a.send({ type: "exchangeResource", from: "wood", to: "iron" });
    await sleep(300);
    result(a.snap.wood === w0 - 3 && a.snap.iron === i0 + 1, `(f) exchange wood->iron: wood ${w0}->${a.snap.wood} (-3), iron ${i0}->${a.snap.iron} (+1)`);
    let k0 = a.snap.rock; i0 = a.snap.iron;
    a.send({ type: "exchangeResource", from: "iron", to: "rock" });
    await sleep(300);
    result(a.snap.iron === i0 - 2 && a.snap.rock === k0 + 1, `(f) exchange iron->rock: iron ${i0}->${a.snap.iron} (-2), rock ${k0}->${a.snap.rock} (+1)`);
    i0 = a.snap.iron;
    a.send({ type: "exchangeResource", from: "wood", to: "wood" });
    await sleep(300);
    result(a.snap.iron === i0, `(f) exchange wood->wood rejected`);

    // (c) Blacksmith. Restart wood is 80 now: trade it down at the Market (3 wood -> 1 iron) to 12-14 so the
    // Blacksmith (10 wood) leaves only a few wood to craft with and the stall can be observed.
    while (a.snap.wood >= 15) {
      const wb = a.snap.wood;
      a.send({ type: "exchangeResource", from: "wood", to: "iron" });
      if (!(await waitFor(a, (sn) => sn.wood !== wb, 2000))) break;
    }
    info(`(c) traded wood down to ${a.snap.wood} (iron ${a.snap.iron}) before building the Blacksmith`);
    const B = P(0, -2);
    w0 = a.snap.wood; i0 = a.snap.iron;
    const toolEvents = [];
    a.onSnap = (prev, next) => {
      if (next.tools !== prev.tools) toolEvents.push({ dTools: next.tools - prev.tools, dWood: next.wood - prev.wood, dIron: next.iron - prev.iron, at: Date.now() });
    };
    r = await placeExpectAt(a, B.x, B.y, T.Blacksmith);
    const placedAt = Date.now();
    await sleep(100);
    const art = atPost(a, "artisan", B);
    result(r.hit[0]?.tile === T.Blacksmith && art.length === 1 && a.snap.population === 2,
      `(c) Blacksmith placed: artisan spawned=${art.length} state=${art[0]?.state} pop=${a.snap.population} (+ the builder); cost wood ${w0}->${a.snap.wood} iron ${i0}->${a.snap.iron}`);
    result(a.snap.wood === w0 - 10 && a.snap.iron === i0 - 5, `(c) Blacksmith cost exactly 10 wood + 5 iron`);
    const woodAfterBuild = a.snap.wood; // expected 2-4 -> makes that many tools then stalls
    info(`(c) wood after build = ${woodAfterBuild}, iron = ${a.snap.iron}, isNight=${a.snap.isNight}`);
    const gotFirst = await waitFor(a, (sn) => sn.tools >= 1, 12000);
    const e1 = toolEvents[0];
    result(gotFirst && e1 && e1.dTools === 1 && e1.dWood === -1 && e1.dIron === -1,
      `(c) first tool after ${e1 ? ((e1.at - placedAt) / 1000).toFixed(2) : "n/a"}s (CRAFT_TICKS=4s): in ONE snapshot tools +${e1?.dTools}, wood ${e1?.dWood}, iron ${e1?.dIron}`);
    await waitFor(a, (sn) => sn.wood === 0, 30000);
    await sleep(200);
    const toolsAtStall = a.snap.tools;
    result(a.snap.wood === 0 && toolsAtStall === woodAfterBuild && toolEvents.every((e) => e.dTools === 1 && e.dWood === -1 && e.dIron === -1),
      `(c) wood drained to 0 by crafting; tools=${toolsAtStall}; every tool event was atomic +1/-1/-1 (${toolEvents.length} events)`);
    // Exchange with insufficient wood is rejected.
    i0 = a.snap.iron;
    a.send({ type: "exchangeResource", from: "wood", to: "iron" });
    await sleep(200);
    result(a.snap.wood === 0 && a.snap.iron === i0, `(f) exchange wood->iron with wood=0 rejected (iron ${i0}->${a.snap.iron})`);
    // Stall window: > CRAFT_TICKS with no tools change, artisan stays at its post, "idle" (it learns nothing without work, 2026-12-17).
    const stallStates = new Set();
    let nightDuringStall = false;
    const stallEnd = Date.now() + 6000;
    while (Date.now() < stallEnd) {
      const ar = atPost(a, "artisan", B)[0];
      if (ar) stallStates.add(ar.state);
      if (a.snap.isNight) nightDuringStall = true;
      await sleep(100);
    }
    result(a.snap.tools === toolsAtStall && [...stallStates].join() === "idle" && !nightDuringStall,
      `(c) stalled 6s (> CRAFT_TICKS) with wood=0: tools ${toolsAtStall}->${a.snap.tools}, artisan states=${[...stallStates].join(",")}, night during window=${nightDuringStall}`);
    // Replenish wood via the Market (iron->wood 3:1) -> artisan resumes.
    i0 = a.snap.iron;
    const nEvents = toolEvents.length;
    a.send({ type: "exchangeResource", from: "iron", to: "wood" });
    await sleep(300);
    result(a.snap.wood === 1 && a.snap.iron === i0 - 3, `(f) exchange iron->wood: iron ${i0}->${a.snap.iron} (-3), wood 0->${a.snap.wood}`);
    const resumed = await waitFor(a, (sn) => sn.tools === toolsAtStall + 1, 12000);
    const eR = toolEvents[nEvents];
    result(resumed && eR && eR.dTools === 1 && eR.dWood === -1 && eR.dIron === -1 && a.snap.wood === 0,
      `(c) after replenish: tools ${toolsAtStall}->${a.snap.tools} (+1, wood ${eR?.dWood}, iron ${eR?.dIron}), wood back to ${a.snap.wood}`);
    a.onSnap = null;
  }
}

// =============== Phase C: gold from kills + Gold Shop ===============
await restartAndCheck(a, "(C0)");
{
  const s = await gotoSite(a, "(C)");
  if (s) {
    // Gold per kill is no longer a flat 5: goldForKill = max(3, round((maxHp + 2 x damage) / 8)), from the
    // mob's maxHp (in the snapshot) and its kind's damage (MOB_KIND_CONFIG).
    const MOB_DAMAGE = {
      goblin: 4, wolf: 6, goblinCrossbow: 6, orc: 10, skeleton: 8, armoredOrc: 14, giantSpider: 7, darkShaman: 12,
      troll: 16, ogre: 28, banditClubman: 7, banditArcher: 8, banditElite: 14, halfLatch: 3,
    };
    const goldFor = (m) => Math.max(3, Math.round((m.maxHp + 2 * MOB_DAMAGE[m.kind]) / 8));
    let kills = 0, goldGained = 0, goldExpected = 0, mismatches = 0;
    a.onSnap = (prev, next) => {
      const ids = new Set(next.mobs.map((m) => m.id));
      const died = prev.mobs.filter((m) => !ids.has(m.id));
      const dGold = next.gold - prev.gold;
      const exp = died.reduce((sum, m) => sum + goldFor(m), 0);
      kills += died.length;
      goldGained += dGold;
      goldExpected += exp;
      if (dGold !== exp) mismatches++;
    };
    // Days are 300 s now, so rather than waiting for a raid, goblins are spawned in the auto-defend's reach
    // (testHook spawnMob): the player's own blows kill them and pay goldForKill each.
    info(`(e) spawning goblins next to the player for live kills`);
    // A goblin pays 3 gold; the Gold Shop checks below need >= 15.
    const spawned = [];
    for (let i = 0; i < 6; i++) {
      const me = a.meTile();
      spawned.push((await a.hook("spawnMob", { kind: "goblin", tx: me.x + 1, ty: me.y })).id);
      await waitFor(a, (sn) => !sn.mobs.some((m) => m.kind === "goblin" && Math.hypot(m.x - a.me().x, m.y - a.me().y) < TILE * 3), 20000);
    }
    // Every spawned goblin dead before the gold checks: one that wandered out of the 3-tile wait above and died
    // later paid its gold during (g) (gold 15 -> 18).
    await waitFor(a, (sn) => !sn.mobs.some((m) => spawned.includes(m.id)), 20000);
    const gotGold = await waitFor(a, (sn) => sn.gold >= 15, 20000);
    await sleep(200);
    a.onSnap = null;
    result(gotGold && kills > 0 && goldGained === goldExpected && mismatches === 0,
      `(e) live kills: ${kills} mobs died, gold +${goldGained} (expected +${goldExpected} = sum of max(3, round((maxHp + 2 x damage) / 8))); per-snapshot mismatches=${mismatches}`);

    // (g) buy before Gold Shop exists (with enough gold) -> rejected.
    let g0 = a.snap.gold, t0_ = a.snap.tools;
    a.send({ type: "buyWithGold", item: "tools" });
    await sleep(300);
    // (gold may only rise: a goblin that died late still pays its kill gold)
    result(a.snap.gold >= g0 && a.snap.tools === t0_ && !a.snap.goldShopBuilt,
      `(g) buyWithGold before Gold Shop rejected with gold=${g0} (gold ->${a.snap.gold}, tools ->${a.snap.tools})`);

    // Re-centre if a fight moved us, then build the shop.
    await ensureAt(a, s);
    const G = { x: s.x + 2, y: s.y };
    const w0 = a.snap.wood;
    const r = await placeExpectAt(a, G.x, G.y, T.GoldShop);
    await sleep(100);
    result(r.hit[0]?.tile === T.GoldShop && a.snap.goldShopBuilt === true && a.snap.wood === w0 - 15,
      `(g) Gold Shop placed: goldShopBuilt=${a.snap.goldShopBuilt}, wood ${w0}->${a.snap.wood} (-15), pop=${a.snap.population}`);

    // Pause so a stray kill can't move gold during the exact-delta checks (pause doesn't block message handlers).
    a.send({ type: "pause" });
    await waitFor(a, (sn) => sn.isPaused, 2000);
    g0 = a.snap.gold; t0_ = a.snap.tools;
    a.send({ type: "buyWithGold", item: "tools" });
    await sleep(300);
    result(a.snap.gold === g0 - 10 && a.snap.tools === t0_ + 1, `(g) buy tools: gold ${g0}->${a.snap.gold} (-10), tools ${t0_}->${a.snap.tools} (+1)`);
    // Spend down with wood (5 gold -> 5 wood) until gold < 5, then confirm the next buy is rejected.
    while (a.snap.gold >= 5) {
      const gb = a.snap.gold, wb = a.snap.wood;
      a.send({ type: "buyWithGold", item: "wood" });
      await sleep(250);
      if (a.snap.gold !== gb - 5 || a.snap.wood !== wb + 5) {
        result(false, `(g) buy wood: gold ${gb}->${a.snap.gold}, wood ${wb}->${a.snap.wood}`);
        break;
      }
    }
    result(true, `(g) bought wood until gold=${a.snap.gold} (each buy exactly -5 gold / +5 wood)`);
    g0 = a.snap.gold;
    const wb = a.snap.wood;
    a.send({ type: "buyWithGold", item: "wood" });
    a.send({ type: "buyWithGold", item: "luxuryItems" });
    await sleep(300);
    result(a.snap.gold === g0 && a.snap.wood === wb && a.snap.luxuryItems === 0,
      `(g) buy with insufficient gold (${g0}) rejected for wood and luxuryItems`);
    a.send({ type: "pause" });
    await waitFor(a, (sn) => !sn.isPaused, 2000);
  }
}

// =============== Phase D: House -> BigHouse with goods ===============
await restartAndCheck(a, "(D0)");
{
  const s = await gotoSite(a, "(D)");
  if (s) {
    const P = (dx, dy) => ({ x: s.x + dx, y: s.y + dy });
    const H1 = P(-2, 0), H2 = P(-2, -1);
    await placeExpectAt(a, H1.x, H1.y, T.House);
    await placeExpectAt(a, H2.x, H2.y, T.House);
    // Phase A covers the farms; here the goods the Lv2 house needs are granted (testHook setStock): meat and
    // fruit for the upgrade, wool and cotton for the Tailor, wood / rock for HOUSE_UPGRADE_COSTS[0].
    raidsWanted = false;
    await a.hook("setRaids", { enabled: false });
    await a.hook("setStock", { stock: { wood: 60, rock: 40, meat: 2, fruit: 2, wool: 3, cotton: 3 } });
    const F1 = P(0, 2), F2 = P(2, 1);
    const wool0 = a.snap.wool, cotton0 = a.snap.cotton;
    const clothEvents = [];
    a.onSnap = (prev, next) => {
      if (next.clothes !== prev.clothes) clothEvents.push({ d: next.clothes - prev.clothes, dW: next.wool - prev.wool, dC: next.cotton - prev.cotton });
    };
    const r = await placeExpectAt(a, F1.x, F1.y, T.TailorShop);
    await sleep(100);
    result(r.hit[0]?.tile === T.TailorShop && atPost(a, "artisan", F1).length === 1, `(D) Tailor Shop placed, artisan spawned`);
    await waitFor(a, (sn) => sn.clothes >= 2 && sn.grain >= 1, 60000);
    a.onSnap = null;
    result(clothEvents.length >= 2 && clothEvents.every((e) => e.d === 1 && e.dW === -1 && e.dC === -1),
      `(D) Tailor: ${clothEvents.length} clothes made, each atomic +1 clothes / -1 wool / -1 cotton (wool ${wool0}->${a.snap.wool}, cotton ${cotton0}->${a.snap.cotton})`);
    // Freeze the world so grain/clothes/consumption can't move between the before/after reads.
    a.send({ type: "pause" });
    await waitFor(a, (sn) => sn.isPaused, 2000);
    const b = { ...a.snap };
    info(`(d) goods before upgrade: grain=${b.grain} meat=${b.meat} fruit=${b.fruit} clothes=${b.clothes} wood=${b.wood} isNight=${b.isNight}`);
    const ups = await act(a, H1.x, H1.y, T.House, 400);
    const up = ups.find((u) => u.tile === T.BigHouse);
    const nAfter = a.snap;
    result(!!up && up.tileX === H1.x && up.tileY === H1.y && !ups.some((u) => u.tile === T.House),
      `(d-after) House placed ON H1 with goods -> H1 (${H1.x},${H1.y}) upgraded to BigHouse in place; no new House tile written`);
    // HOUSE_UPGRADE_COSTS[0] (crafting plan step 4): 10 wood + 10 rock, no goods (its furniture is off under unlock-all).
    result(nAfter.grain === b.grain && nAfter.meat === b.meat && nAfter.fruit === b.fruit && nAfter.clothes === b.clothes && nAfter.wood === b.wood - 10 && nAfter.rock === b.rock - 10,
      `(d-after) deductions: only wood ${b.wood}->${nAfter.wood} (-10) and rock ${b.rock}->${nAfter.rock} (-10); grain ${b.grain}->${nAfter.grain}, meat ${b.meat}->${nAfter.meat}, fruit ${b.fruit}->${nAfter.fruit}, clothes ${b.clothes}->${nAfter.clothes} unchanged`);
    a.send({ type: "pause" });
    await waitFor(a, (sn) => !sn.isPaused, 2000);
    raidsWanted = true;
    await a.hook("setRaids", { enabled: true });
    // Leave a farmhand alive for the final reset check.
    // A Hemp Field has no farmhand since 2026-11-06 (Barn-tended), so the farmhand left alive is the Tailor's artisan
    // check's: this only places the field.
    await placeExpectAt(a, F2.x, F2.y, T.CottonFarm); // 1x1 (Orchards are 2x2 since 2026-11-06)
    await sleep(200);
    info(`(D) end state: ${fmt(a.snap)} marketBuilt=${a.snap.marketBuilt} goldShopBuilt=${a.snap.goldShopBuilt} farmhands=${kinds(a, "farmhand").length} artisans=${kinds(a, "artisan").length}`);
  }
}

// =============== Final: restart clears everything ===============
await restartAndCheck(a, "(h)");

clearInterval(defend);
console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAILURE(S)`} in ${el()}`);
a.ws.close();
process.exit(fails === 0 ? 0 : 1);
