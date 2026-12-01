// Scripted test: the slow farming cycle. Needs COLONY_TEST_HOOKS=1 (fastForward, farmState, setStock,
// setRaids, setTileRaw) and a private server with no other players:
//   COLONY_TEST_HOOKS=1 COLONY_WORLD_SIZE=80 PORT=8097 npx tsx src/index.ts &   then
//   PORT=8097 node slow-farming-test.mjs
// Checks:
//   A) a new Farm Plot is "sown" (snapshot sownFarmPlots) for the first third of its flat 3-day grow,
//      then "growing", then ripe (readyFarmPlots) exactly FARM_GROW_TICKS after planting;
//   B) each harvest adds exactly FARM_YIELD_PER_HARVEST grain in the tick it completes, and every
//      re-sowing uses the scaled grow time (level / biome / happiness / industrial synergy);
//   C) after FARM_HARVESTS_BEFORE_FALLOW harvests the plot goes fallow (fallowFarmPlots) for exactly
//      FARM_FALLOW_TICKS, then re-sows itself;
//   D) a (Cow) Pasture delivers its whole batch (PASTURE_YIELDS[Pasture].meat x4 since 2026-11-06) once per cycle of tending, its
//      cycle is the scaled FARMHAND_CYCLE_TICKS, tending only advances by day, and nothing lands early.
// Runtime ~30-60 s (fast-forwards ~20 game days).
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
const TILE = 32;
// Mirrors protocol.ts TileType.
const T = { Empty: 0, FarmPlot: 4, BarnPost: 16, Pasture: 21, HunterHut: 50, ForagerHut: 51 };
// Mirrors the server's INDUSTRIAL_TILES (LumberjackPost, BarnPost, mines, farms, crafts, food huts).
const INDUSTRIAL = new Set([3, 16, 9, 10, 21, 22, 23, 24, 25, 26, 27, 30, 50, 51]);

const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcomes: 0, snap: null, snapCount: 0, hooks: [], tiles: [], W: 0 };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") {
    c.welcomes++;
    c.W = m.worldTilesX;
    c.tiles = m.tiles.slice();
    c.biomes = m.biomes;
  } else if (m.type === "snapshot") {
    c.snap = m;
    c.snapCount++;
  } else if (m.type === "tileUpdate") c.tiles[m.tileY * c.W + m.tileX] = m.tile;
  else if (m.type === "testHookResult") c.hooks.push(m);
  else if (m.type === "event") (c.events ??= []).push(m.text);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const snaps = async (n) => {
  const start = c.snapCount;
  while (c.snapCount < start + n) await sleep(10);
};
const hook = async (op, args = {}) => {
  const before = c.hooks.length;
  send({ type: "testHook", op, ...args });
  const deadline = Date.now() + 60000;
  while (c.hooks.length === before) {
    if (Date.now() > deadline) throw new Error(`no testHookResult for ${op}: is COLONY_TEST_HOOKS=1 set?`);
    await sleep(5);
  }
  return c.hooks[c.hooks.length - 1];
};
const restart = async () => {
  const w = c.welcomes;
  send({ type: "restart", difficulty: "normal" });
  while (c.welcomes === w) await sleep(10);
  await snaps(2);
};
const ff = async (ticks) => (await hook("fastForward", { ticks })).cycleTick;
const place = async (tx, ty, tile) => {
  send({ type: "setTile", tileX: tx, tileY: ty, tile });
  const deadline = Date.now() + 2000;
  while (c.tiles[ty * c.W + tx] !== tile && Date.now() < deadline) await sleep(10);
  return c.tiles[ty * c.W + tx] === tile;
};
const industrialSynergy = (tx, ty) => {
  let n = 0;
  for (let y = ty - 5; y <= ty + 5; y++)
    for (let x = tx - 5; x <= tx + 5; x++) {
      if ((x === tx && y === ty) || x < 0 || y < 0 || x >= c.W || y >= c.W) continue;
      if (INDUSTRIAL.has(c.tiles[y * c.W + x])) n++;
    }
  return 1 + n * 0.05;
};
const happinessMult = (h) => 0.5 + 0.5 * (h / 100);
// Plains (biome 0) farms run 20% shorter cycles; the spawn area is always Plains.
const biomeFactor = (tx, ty) => (c.biomes[ty * c.W + tx] === 0 ? 0.8 : 1);

await new Promise((r) => c.ws.on("open", r));
while (!c.snap) await sleep(10);
await restart();
await hook("setRaids", { enabled: false });
// Barns / plots are built by builders now: place them instantly.
await hook("setInstantBuild", { enabled: true });
// Plenty of everything, so starvation and building costs never interfere.
await hook("setStock", { stock: { wood: 500, grain: 5000, meat: 0, fruit: 0 } });

const me = c.snap.players[0];
const P = { x: Math.floor(me.x / TILE), y: Math.floor(me.y / TILE) };
const B = { x: P.x, y: P.y - 2 };
const plot = { x: P.x + 1, y: P.y - 2 };
// Pastures are 2x2 since 2026-10-30 (anchor = the placed top-left tile; parts right / below it), x4 produce.
let pasture = { x: P.x - 2, y: P.y - 1 };
const PASTURE_YIELD_MULT = 4;
const pastureBlock = [pasture, { x: pasture.x + 1, y: pasture.y }, { x: pasture.x, y: pasture.y + 1 }, { x: pasture.x + 1, y: pasture.y + 1 }];
for (const t of [B, plot, ...pastureBlock]) await hook("setTileRaw", { tx: t.x, ty: t.y, tile: T.Empty });
await snaps(2);
result(await place(B.x, B.y, T.BarnPost), `setup: Barn placed at (${B.x},${B.y})`);
await snaps(2);
result(await place(plot.x, plot.y, T.FarmPlot), `setup: Farm Plot placed at (${plot.x},${plot.y})`);
await snaps(2);
// Freeze real-time ticks: from here on the clock only moves through fastForward, so tick-exact
// checks can't be skewed by a live tick sneaking in between two hook calls.
send({ type: "pause" });
while (!c.snap.isPaused) await sleep(10);
const plotIdx = plot.y * c.W + plot.x;
const plotKey = `${plot.x},${plot.y}`;
const farmState = async () => {
  const st = await hook("farmState");
  return { st, p: st.plots.find((q) => q.key === plotKey) };
};

let { st, p } = await farmState();
const K = st.constants;
info(`constants: grow ${K.FARM_GROW_TICKS}t harvest ${K.FARM_HARVEST_TICKS}t sown ${K.FARM_SOWN_FRACTION} fallow ${K.FARM_FALLOW_TICKS}t after ${K.FARM_HARVESTS_BEFORE_FALLOW} harvests, yield ${K.FARM_YIELD_PER_HARVEST}; farmhand cycle ${K.FARMHAND_CYCLE_TICKS}t yields ${JSON.stringify(K.FARMHAND_YIELD_PER_CYCLE)}`);
const DAY = K.DAY_TICKS + K.NIGHT_TICKS;
// Long days (2026-10-23): farm timers stay in real time, counted in legacy 100 s days.
const LDAY = (K.LEGACY_GAME_DAY_TICKS ?? DAY);
// Food balance (2026-11-06): grow x FOOD_TIME_MULT (3 -> 6 legacy days), grain per harvest x FOOD_OUTPUT_MULT (24 -> 12).
const FT = K.FOOD_TIME_MULT ?? 1;
result(K.FARM_GROW_TICKS === 3 * FT * LDAY && K.FARM_FALLOW_TICKS === 3 * LDAY && K.FARM_HARVESTS_BEFORE_FALLOW === 5,
  `constants: grow = ${3 * FT} legacy days (${K.FARM_GROW_TICKS}t), fallow = 3 days (${K.FARM_FALLOW_TICKS}t), fallow after 5 harvests`);
const perDay = K.FARM_YIELD_PER_HARVEST * K.FARM_HARVESTS_BEFORE_FALLOW / ((K.FARM_GROW_TICKS * K.FARM_HARVESTS_BEFORE_FALLOW + K.FARM_FALLOW_TICKS) / LDAY);
result(Math.abs(perDay - 60 / 33) < 1e-9,
  `constants: long-run grain per plot-day = 5 x ${K.FARM_YIELD_PER_HARVEST} / 33 legacy days = ${perDay.toFixed(2)} (was 6.67 before the food balance)`);

// ---- A) sown -> growing -> ripe on the flat first grow ----
result(p && p.state === "sown" && p.growTicksRemaining <= K.FARM_GROW_TICKS && p.growTicksTotal === K.FARM_GROW_TICKS,
  `(A) new plot is sown with the flat ${K.FARM_GROW_TICKS}t grow (state=${p?.state}, remaining=${p?.growTicksRemaining}, total=${p?.growTicksTotal})`);
result(c.snap.sownFarmPlots.includes(plotIdx) && !c.snap.readyFarmPlots.includes(plotIdx) && !c.snap.fallowFarmPlots.includes(plotIdx),
  `(A) snapshot lists the plot in sownFarmPlots only`);
// The server flips to growing once remaining <= total * (1 - FARM_SOWN_FRACTION).
const sownSplit = Math.floor(K.FARM_GROW_TICKS * (1 - K.FARM_SOWN_FRACTION));
await ff(p.growTicksRemaining - sownSplit - 1);
({ p } = await farmState());
result(p.state === "sown" && p.growTicksRemaining === sownSplit + 1, `(A) one tick before the sown/growing split: still sown (remaining ${p.growTicksRemaining})`);
await ff(1);
({ p } = await farmState());
await snaps(2);
result(p.state === "growing" && !c.snap.sownFarmPlots.includes(plotIdx) && !c.snap.readyFarmPlots.includes(plotIdx),
  `(A) at ${sownSplit}t left it is growing (state=${p.state}) and in neither snapshot list`);
await ff(p.growTicksRemaining - 1);
({ p } = await farmState());
result(p.state === "growing" && p.growTicksRemaining === 1, `(A) one tick before ripe: still growing`);
await ff(1);
({ st, p } = await farmState());
await snaps(2);
result(p.state === "harvesting" && c.snap.readyFarmPlots.includes(plotIdx),
  `(A) ripe exactly ${K.FARM_GROW_TICKS}t (3 days) after planting: state=${p.state}, in readyFarmPlots=${c.snap.readyFarmPlots.includes(plotIdx)}`);

// ---- B + C) five harvests, each exactly +yield, then fallow ----
const expectedTicks = (base, h) => Math.max(1, Math.round((base * biomeFactor(plot.x, plot.y)) / (happinessMult(h) * industrialSynergy(B.x, B.y))));
for (let harvest = 1; harvest <= K.FARM_HARVESTS_BEFORE_FALLOW; harvest++) {
  ({ st, p } = await farmState());
  if (p.state !== "harvesting") {
    // Grow to ripe first (scaled grow from the previous re-sowing).
    await ff(p.growTicksRemaining);
    ({ st, p } = await farmState());
  }
  result(p.state === "harvesting", `(B) harvest ${harvest}: plot is ripe before the cut (state=${p.state})`);
  const eH = expectedTicks(K.FARM_HARVEST_TICKS, st.happiness);
  if (harvest > 1) result(p.harvestTicksRemaining === eH, `(B) harvest ${harvest}: harvest phase ${p.harvestTicksRemaining}t == scaled ${eH}t (happiness ${st.happiness}, synergy x${industrialSynergy(B.x, B.y).toFixed(2)})`);
  await ff(p.harvestTicksRemaining - 1);
  const before = (await hook("setStock", { stock: {} })).stock.grain;
  await ff(1);
  const after = (await hook("setStock", { stock: {} })).stock.grain;
  ({ st, p } = await farmState());
  result(after - before === K.FARM_YIELD_PER_HARVEST, `(B) harvest ${harvest}: grain +${after - before} in the completing tick (expected +${K.FARM_YIELD_PER_HARVEST})`);
  if (harvest < K.FARM_HARVESTS_BEFORE_FALLOW) {
    const eG = expectedTicks(K.FARM_GROW_TICKS, st.happiness);
    result(p.state === "sown" && p.growTicksTotal === eG && p.harvestsSinceFallow === harvest,
      `(B) harvest ${harvest}: re-sown at once, grow ${p.growTicksTotal}t == scaled ${eG}t (${(eG / DAY).toFixed(2)} days), harvests so far ${p.harvestsSinceFallow}`);
  } else {
    await snaps(2);
    result(p.state === "fallow" && p.fallowTicksRemaining === K.FARM_FALLOW_TICKS && p.harvestsSinceFallow === 0,
      `(C) after harvest ${harvest} the plot lies fallow for ${p.fallowTicksRemaining}t (expected ${K.FARM_FALLOW_TICKS}t = 3 days)`);
    result(c.snap.fallowFarmPlots.includes(plotIdx) && !c.snap.sownFarmPlots.includes(plotIdx), `(C) snapshot lists the plot in fallowFarmPlots`);
  }
}
await ff(K.FARM_FALLOW_TICKS - 1);
({ st, p } = await farmState());
result(p.state === "fallow" && p.fallowTicksRemaining === 1, `(C) one tick before the rest ends: still fallow`);
await ff(1);
({ st, p } = await farmState());
result(p.state === "sown" && p.growTicksTotal === expectedTicks(K.FARM_GROW_TICKS, st.happiness),
  `(C) fallow over: re-sown automatically while the Barn is staffed (state=${p.state}, grow ${p.growTicksTotal}t)`);

// ---- D) Pasture: one big batch per 3-day tending cycle, daytime only ----
// Put the clock at the start of a day so the cycle's day/night split is predictable.
let tick = await ff(0);
await ff(DAY - (tick % DAY));
await hook("setStock", { stock: { meat: 0 } });
await snaps(2);
// Village life: free villagers idle about here; the 2x2 block must have nobody standing on it, so take the first
// clear, unoccupied block near the player (the clock is paused: nobody moves meanwhile).
{
  const occupied = new Set(c.snap.colonists.map((u) => `${Math.floor(u.x / TILE)},${Math.floor(u.y / TILE)}`));
  const free = (x, y) => c.tiles[y * c.W + x] === T.Empty && !occupied.has(`${x},${y}`) && !(x === P.x && y === P.y);
  outer: for (let r = 1; r < 8; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = P.x + dx, y = P.y + dy;
        if ([[0, 0], [1, 0], [0, 1], [1, 1]].every(([ox, oy]) => free(x + ox, y + oy))) {
          pasture = { x, y };
          break outer;
        }
      }
}
// Finding a vacant 2x2 plot can put it beyond the old fixed hero position.
await hook("teleportPlayer",{x:(pasture.x-.5)*TILE,y:(pasture.y+.5)*TILE});
let pastureOk = await place(pasture.x, pasture.y, T.Pasture);
for (let i = 0; i < 5 && !pastureOk; i++) {
  await ff(20);
  pastureOk = c.tiles[pasture.y * c.W + pasture.x] === T.Pasture || (send({ type: "setTile", tileX: pasture.x, tileY: pasture.y, tile: T.Pasture }), await ff(2), await snaps(1), c.tiles[pasture.y * c.W + pasture.x] === T.Pasture);
}
result(pastureOk, `(D) Pasture placed at (${pasture.x},${pasture.y})${pastureOk ? "" : ` (events: ${JSON.stringify((c.events ?? []).slice(-3))})`}`);
await snaps(2);
({ st } = await farmState());
let fh = st.farmhands.find((f) => f.postX === pasture.x && f.postY === pasture.y);
const eCycle = Math.max(1, Math.round((K.FARMHAND_CYCLE_TICKS * FT * biomeFactor(pasture.x, pasture.y)) / (happinessMult(st.happiness) * industrialSynergy(pasture.x, pasture.y))));
result(fh && fh.cycleTicksRemaining === eCycle,
  `(D) farmhand cycle ${fh?.cycleTicksRemaining}t ~= scaled ${K.FARMHAND_CYCLE_TICKS}t x plains/happiness/synergy = ${eCycle}t (${(eCycle / K.DAY_TICKS).toFixed(2)} days of tending)`);
// Through the next night the cycle must not advance.
tick = await ff(0);
await ff(K.DAY_TICKS - (tick % DAY) + 40);
({ st } = await farmState());
const atNight = st.farmhands.find((f) => f.id === fh.id).cycleTicksRemaining;
await ff(K.NIGHT_TICKS - 80);
({ st } = await farmState());
const laterNight = st.farmhands.find((f) => f.id === fh.id).cycleTicksRemaining;
result(atNight === laterNight, `(D) no tending at night: cycle ${atNight}t -> ${laterNight}t over ${K.NIGHT_TICKS - 80} night ticks`);
// Run until the batch lands, watching meat in 100-tick steps.
let meatSteps = [];
let lastMeat = (await hook("setStock", { stock: {} })).stock.meat;
let elapsed = 0;
while (elapsed < 14 * DAY) {
  await ff(100);
  elapsed += 100;
  const meat = (await hook("setStock", { stock: {} })).stock.meat;
  // Deliveries only: since phase 6 the dawn upkeep eats from every food store in proportion (meat drops a little).
  if (meat > lastMeat) meatSteps.push({ at: elapsed, d: meat - lastMeat });
  lastMeat = meat;
  if (meatSteps.length >= 2) break;
}
// Pasture animals (2026-11-06): the Pasture is the Cow pasture, its meat from PASTURE_YIELDS.
const PASTURE_MEAT = (K.PASTURE_YIELDS?.[21]?.meat ?? K.FARMHAND_YIELD_PER_CYCLE.meat) * (K.FOOD_OUTPUT_MULT ?? 1);
info(`(D) meat deliveries (ticks after the first night, delta): ${JSON.stringify(meatSteps)}`);
result(meatSteps.length >= 1 && meatSteps[0].d === PASTURE_MEAT * PASTURE_YIELD_MULT,
  `(D) first delivery is the whole batch: +${meatSteps[0]?.d} meat (expected +${PASTURE_MEAT} x${PASTURE_YIELD_MULT})`);
// A cycle of eCycle daytime ticks spans eCycle / DAY_TICKS days on the clock (nights don't count).
const gapDays = meatSteps.length >= 2 ? (meatSteps[1].at - meatSteps[0].at) / DAY : NaN;
const cycleDays = eCycle / K.DAY_TICKS;
result(meatSteps.length >= 2 && meatSteps[1].d === PASTURE_MEAT * PASTURE_YIELD_MULT && Math.abs(gapDays - cycleDays) <= 0.5,
  `(D) next batch is another +${meatSteps[1]?.d} one cycle later: ${gapDays.toFixed(2)} days apart (cycle = ${cycleDays.toFixed(2)} days of tending), nothing in between`);

console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAIL(S)`} [${el()}]`);
c.ws.close();
process.exit(fails === 0 ? 0 : 1);
