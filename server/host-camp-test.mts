// Q4b.9 temporary camps (hostCamps.ts), in-process: a host makes a camp of wood, adds a healer's tent, a smithy and a
// lookout; the healer heals, the smithy uses repair kits, the lookout widens sight; left alone it falls apart in days.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TILE_SIZE, TICK_RATE, TileType } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, players, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable, isWalkableTile } = await import("./src/pathfinding.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { campaignRegions } = await import("./src/worldMap.js");
const { carryCapacity, logisticsOf } = await import("./src/armyUpkeep.js");
const H = await import("./src/hostCamps.js");
const { handleMiniGame } = await import("./src/minigames/index.js");
const { MINI_GAMES, MINI_HZ, botRound } = await import("@colony/shared/minigames");
const { healerTentNear } = await import("./src/hostCampTent.js");
const { sanitizeHostCamps } = await import("./src/hostCampData.js");
const { spoilsOfClan } = await import("./src/spoilsData.js");
const { worldMapSnapshot } = await import("./src/worldMap.js");
const { spawnWarband, warbands, warbandTile } = await import("./src/warbands.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const home = state.townCenters[0], said: string[] = [];
  const p = { id: "p", clan: 0, profileKey: "profile:p", x: 0, y: 0, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } } } as unknown as Player;
  players.set(p.id, p);
  mobs.clear(); colonists.clear();
  const ground = findAdjacentWalkable(home.x, home.y + 4)!;
  const men = Array.from({ length: 20 }, () => { const c = spawnSoldierAt("spearman", ground.x * TILE_SIZE + 16, ground.y * TILE_SIZE + 16, 0)!; c.marchWith = p.profileKey; return c; });
  const put = (tx: number, ty: number) => { for (const u of [p, ...men]) { u.x = tx * TILE_SIZE; u.y = ty * TILE_SIZE; } };
  const l = logisticsOf(), sp = spoilsOfClan(state.clan), W = state.WORLD_TILES_X;
  const step = (ticks: number, each?: () => void) => { state.cycleTick = Math.ceil(state.cycleTick / TICK_RATE) * TICK_RATE; for (let i = 0; i < ticks; i += TICK_RATE) { state.cycleTick += TICK_RATE; mobs.clear(); each?.(); H.stepHostCamps(); } };
  const DAY = GAME_DAY_TICKS, camps = H.campsOf();
  const act = (what: string) => { const n = state.stock.wood; H.handleHostCamp(p, what); return n - state.stock.wood; };
  // Dry open land away from home.
  const far = campaignRegions().filter((r) => r.land !== "sea" && r.land !== "lake").map((r) => ({ x: Math.floor((r.x0 + r.x1) / 2), y: Math.floor((r.y0 + r.y1) / 2) })).filter((q) => Math.hypot(q.x - home.x, q.y - home.y) > 90);
  const wild = state.tiles.slice();
  state.stock.wood = 1000;
  put(home.x + 3, home.y + 3);
  act("make");
  ok(!camps.length && /away from home/.test(said.at(-1)!), `at home: ${said.at(-1)}`);

  const spot = far.find((q) => { put(q.x, q.y); return act("make") > 0; })!;
  assert(spot, said.at(-1));
  const c = camps[0], base = carryCapacity(20).total;
  ok(state.stock.wood === 940 && !c.up, `${said.at(-1)}`);
  put(c.x, c.y + 2);
  step(DAY / 8);
  const count = (t: number) => c.tiles.filter((q) => state.tiles[q[0]] === t).length;
  ok(c.up && count(TileType.Tent) >= 5 && count(TileType.Wall) > 35, `${said.at(-1)}: ${count(TileType.Tent)} tents, ${count(TileType.Wall)} palisades`);
  ok(carryCapacity(20).total === base + 150, `its store: the army can hold ${carryCapacity(20).total}, not ${base}`);
  ok(men.every((m) => isWalkableTile(Math.floor(m.x / TILE_SIZE), Math.floor(m.y / TILE_SIZE))), "nobody stands in a wall");

  // Without upgrades nothing heals; each costs wood.
  for (const m of men) m.hp = m.maxHp * 0.2;
  step(DAY / 24);
  ok(men[0].hp === men[0].maxHp * 0.2, "a plain camp heals nobody");
  const costs = ["healer", "smithy", "lookout"].map((k) => { const cost = act(k); step(DAY / 10); return cost; });
  ok(costs.join() === "40,60,50" && c.parts.healer && c.parts.smithy && c.parts.lookout, `upgrades: ${said.filter((s) => / has a /.test(s)).join("; ")}`);
  const hp = men[0].hp;
  step(DAY / 4);
  ok(men[0].hp > hp + men[0].maxHp * 0.2, `the healer: ${Math.round(hp)} to ${Math.round(men[0].hp)} of ${men[0].maxHp} health in six hours`);

  // Q7b.33: the hero tends the wounded there by hand; a plain tent or a fallen camp has nobody to treat.
  const got: any[] = [], send = p.socket.send;
  p.socket.send = ((t: string) => got.push(JSON.parse(t))) as any;
  const tent = healerTentNear(p)!;
  ok(tent && state.tiles[tent.ty * W + tent.tx] === TileType.Tent && H.hostCampView(p).here?.tent, "the healer's tent is offered in the camp and on the map");
  for (const m of men.slice(0, 10)) m.hp = m.maxHp * 0.1;
  const cots = men.filter((m) => m.hp < m.maxHp * 0.95).length;
  handleMiniGame(p, { op: "open", ...tent });
  ok(got.at(-1)?.offers?.[0]?.game === "healing" && !got.at(-1).offers[0].why, "its mini game opens");
  handleMiniGame(p, { op: "start", game: "healing", ...tent }, 1e6);
  const round = got.findLast((m) => m.op === "round"), r = botRound(MINI_GAMES.healing, round.cfg, 1);
  handleMiniGame(p, { op: "finish", end: r.t, log: JSON.parse(JSON.stringify(r.log)) }, 1e6 + (r.t / MINI_HZ) * 1000 + 50);
  const paid0 = got.findLast((m) => m.op === "result");
  ok(paid0?.score > 80 && men.slice(0, 10).filter((m) => m.hp > m.maxHp * 0.6).length >= 8, `${cots} hurt: ${paid0?.text}`);
  const crate = c.tiles.map((q) => q[0]).find((k) => state.tiles[k] === TileType.Tent && Math.abs((k % W) - tent.tx) > 2)!;
  handleMiniGame(p, { op: "open", tx: crate % W, ty: Math.floor(crate / W) });
  ok(got.at(-1).op === "refused", `another tent: ${got.at(-1).why}`);
  c.worn = 0.6;
  ok(!healerTentNear(p), "nor in a camp more than half fallen");
  c.worn = 0;
  p.socket.send = send;

  // The smithy: kits for worn gear, nothing without them.
  for (const m of men) { m.armourTier = 2; m.armourCond = 40; }
  sp.kits = 0; c.mend = 0;
  step(DAY / 4);
  const none = men[0].armourCond;
  sp.kits = 6;
  step(DAY / 4);
  ok(none === 40 && men[0].armourCond! > 45 && sp.kits < 6, `the smithy: armour 40 to ${men[0].armourCond} with ${6 - sp.kits} kits, nothing without`);

  // The lookout.
  const seen = () => { let n = 0; for (let y = c.y - 60; y <= c.y + 60; y++) for (let x = c.x - 60; x <= c.x + 60; x++) if (x >= 0 && y >= 0 && x < W && y < state.WORLD_TILES_Y && state.explored[y * W + x]) n++; return n; };
  state.explored.fill(0); c.parts.lookout = undefined; step(200); const blind = seen(); c.parts.lookout = true; step(200);
  ok(blind === 0 && seen() > 4000, `the lookout: ${blind} tiles seen without, ${seen()} with`);
  warbands.clear();
  const b = spawnWarband({ at: { x: Math.min(W - 20, Math.max(20, c.x + (c.x > W / 2 ? -110 : 110))), y: c.y } })!;
  if (b) { b.sighted = false; put(c.x, c.y + 2); H.stepHostCamps(); step(200);
    const at = warbandTile(b), d = Math.round(Math.hypot(at.x - c.x, at.y - c.y));
    ok(b.sighted && worldMapSnapshot(p).places.some((q) => q.id === b.id), `${said.at(-1)}, ${d} tiles off, on the map`); }
  const kept = sanitizeHostCamps(JSON.parse(JSON.stringify(camps)))!;
  assert.deepEqual(kept, JSON.parse(JSON.stringify(camps)));
  ok(true, "a save keeps it");

  // Left: the surplus stays in the store, and the camp falls apart over the days.
  l.pack = carryCapacity(20).total;
  warbands.clear();
  put(home.x + 3, home.y + 3);
  const left: number[] = [], stands = () => c.tiles.filter((q) => q[1] !== 0 && state.tiles[q[0]] === q[1]).length;
  const whole = stands();
  step(TICK_RATE);
  ok(c.store > 100, `left: ${said.at(-1)}`);
  step(DAY); left.push(stands());
  // Back in time: the store is there, and it can be repaired.
  put(c.x, c.y + 2);
  const pack = l.pack;
  step(TICK_RATE);
  ok(l.pack > pack + 100 && c.store === 0, "back: the food in its store is there");
  const paid = act("repair");
  ok(paid > 0 && stands() === whole, `repaired for ${paid} wood`);
  put(home.x + 3, home.y + 3);
  for (let i = 0; i < 2; i++) { step(DAY); left.push(stands()); }
  step(DAY * 1.1); left.push(stands());
  ok(left[0] < whole && left[2] < left[0] && left[3] === 0 && !camps.length, `${whole} pieces: ${left[0]} after a day, then ${left.slice(1).join(", ")}: ${said.at(-1)}`);
  const scar = c.tiles.filter((q) => state.tiles[q[0]] !== wild[q[0]]).length, trees = c.tiles.filter((q) => q[2] === TileType.Tree).length;
  ok(c.tiles.every((q) => state.tiles[q[0]] === q[2]), `the ground is as it was (${trees} trees back, ${scar} bushes gone)`);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
