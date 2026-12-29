// Q6.1: a scripted player for a normal new game, through the same orders the browser sends. It builds and orders what the
// metal chain needs, works by hand, trains the first militia and hires soldiers in the nearest town; raids are on. Prints
// the day of each milestone and a line per day. Not a test by itself: npm run -s test never picks it up.
// Run: node node_modules/tsx/dist/cli.mjs server/pacing-run.mts [--seeds 1,2,3,4] [--days 13] [--difficulty normal]
//      [--raids fewer|more] [--upkeep light|strict] [--start wanderer|knight|exile] [--no-raids] [--no-hire] [--log] [--json <file>]
import { writeFileSync } from "node:fs";
import { TICK_RATE, TILE_SIZE, TileType as T, PLAYER_SPEED } from "@colony/shared/protocol";
import { PROGRESSION, type ItemId } from "@colony/shared/progression";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { resetWorld } from "./src/saves.js";
import { clans, colonists, constructionSites, mobs, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { seedDice, setMessageTime, unseedDice } from "./src/repeatable.js";
import { getBuildingLevel, ownerAt, tileIndex } from "./src/tiles.js";
import { handleSetTile, handleUpgradeBuilding, placementCost, upgradePlacementTile } from "./src/construction.js";
import { anyBuilderAlive, settlementStats } from "./src/colonists.js";
import { isSoldierKind } from "./src/unitKinds.js";
import { handleZoneEdit } from "./src/zones.js";
import { handleTrainUnit, handleChooseHeir, heirCandidates } from "./src/people.js";
import { handleTownHire, townsSnapshot } from "./src/townRecruit.js";
import { handleTradeWithSite } from "./src/diplomacy.js";
import { handlePlayerAttack } from "./src/combat.js";
import { handleDowned } from "./src/downed.js";
import { handleMineAssault, isMineInfested } from "./src/mines.js";
import { assignWorkerTo, assignedWorkType, unassignWorker } from "./src/work.js";
import { stopFollowing } from "./src/followers.js";
import { startGroupOrder } from "./src/orders.js";
import { handleHeroTool, handleHeroAction, handleInteract, lifeOf, lifeSnapshot } from "./src/herolife.js";
import { setTradeOrder, stationIdleReason, workerLevelAt } from "./src/progression.js";
import { itemCount } from "./src/items.js";
import { stepSimulation } from "./src/sim.js";
import { updateVision } from "./src/net.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/starts.js";
import { RANK_NAMES } from "@colony/shared/ranks";
import { rankView } from "./src/ranks.js";
import { ranksOn } from "./src/rankHooks.js";
import { waitingNewcomers } from "./src/newcomers.js";
import { newcomerHooks } from "./src/newcomerHooks.js";
import { FOUND_CAMP_COST } from "@colony/shared/herolife";
import type { Player } from "./src/types.js";

export interface PacingDay { day: number; people: number; soldiers: number; gold: number; goldIn: number; goldOut: number; food: number; wood: number; rock: number; iron: number; foodIn: number }
export interface PacingRun { seed: number; milestones: Record<string, number>; days: PacingDay[]; deaths: number; fell?: number }
export interface PacingOptions { seed: number; days?: number; difficulty?: string; raids?: boolean; hire?: boolean; log?: boolean; size?: number; rules?: unknown }

// F22: what a player who follows the goal card builds before the town is a Village.
const FIRST: Step[] = [{ build: T.LumberjackPost }, { build: T.MilitiaPost }, { build: T.House }, { build: T.HunterHut }, { build: T.House, n: 2 }, { build: T.RockMinePost }, { build: T.House, n: 3 }];
const FOOD = ["grain", "meat", "fruit"] as const;
type Step =
  | { build: T; n?: number; near?: T; when?: (own: { t: T }[]) => boolean }
  | { up: T; to: number; when?: (own: { t: T }[]) => boolean };
const has = (id: ItemId) => itemCount(id) > 0;

const METAL = (own: { t: T }[]) => own.some((b) => b.t === T.Bloomery);
const SMITHY = (own: { t: T }[]) => own.some((b) => b.t === T.Blacksmith);
// What a player who knows the tree builds, in the order they would.
const PLAN: Step[] = [
  { build: T.LumberjackPost }, { build: T.MilitiaPost }, { build: T.RockMinePost }, { build: T.HunterHut }, { build: T.ClayPit }, { build: T.CarpentersShop },
  { build: T.IronMinePost }, { build: T.CharcoalBurner }, { build: T.Kiln }, { build: T.Bloomery },
  { build: T.ForagerHut }, { build: T.LumberjackPost, n: 2 }, { build: T.MasonsYard }, { build: T.Blacksmith }, { build: T.Tower, n: 1, when: METAL }, { build: T.ChurchPost, when: SMITHY },
  { build: T.TailorShop }, { build: T.House, n: 1 }, { build: T.IronMinePost, n: 2, when: SMITHY }, { up: T.IronMinePost, to: 2 }, { build: T.House, n: 2, when: SMITHY }, { up: T.Blacksmith, to: 2 },
  { up: T.Bloomery, to: 2 }, { up: T.TownCenter, to: 2, when: SMITHY }, { build: T.Keep, when: SMITHY }, { build: T.House, n: 4, when: SMITHY }, { build: T.HunterHut, n: 2, when: SMITHY }, { build: T.Tower, n: 4, when: SMITHY },
];
// Orders at the workshops: [trade, recipe, how many to keep, in time for].
const ORDERS: [T, string, number, (() => boolean)?][] = [
  [T.CarpentersShop, "potterTools", 1], [T.CarpentersShop, "smelterTools", 1], [T.CarpentersShop, "woodenMallet", 1],
  [T.CarpentersShop, "timberProps", 1], [T.CarpentersShop, "foragingBasket", 1],
  [T.Kiln, "bricks", 8], [T.Kiln, "crucible", 1], [T.CharcoalBurner, "charcoal", 12],
  [T.Bloomery, "bronze", 6, () => !has("anvil") || !has("smithTools")], [T.Bloomery, "bronze", 3, () => has("smithTools") && !has("bronzePick")],
  [T.Bloomery, "anvil", 1], [T.Bloomery, "smithTools", 1], [T.Bloomery, "steel", 2],
  [T.Bloomery, "ironBloom", 5, () => has("bronzePick")], [T.Blacksmith, "bronzePick", 1], [T.Blacksmith, "ironPick", 1],
  [T.Blacksmith, "ironAxe", 1, () => has("bronzePick")], [T.Blacksmith, "ironShovel", 1, () => has("bronzePick")], [T.Blacksmith, "ironScythe", 1, () => has("bronzePick")], [T.Blacksmith, "ironShears", 1, () => has("bronzePick")], // (a smith with work learns)
  [T.CarpentersShop, "woodenSpear", 4], [T.TailorShop, "leatherArmour", 4], [T.MasonsYard, "shears", 1], [T.TailorShop, "bellows", 1],
];

let loaded = false;
export async function runPacing(o: PacingOptions): Promise<PacingRun> {
  if (!loaded) { loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates(); loaded = true; }
  // The same seed plays the same game: the server's own seeded dice, and a clock that runs on ticks, not on the computer's speed.
  const days = o.days ?? 13, clock = performance.now;
  seedDice(o.seed);
  performance.now = () => state.cycleTick * 50;
  try {
    players.clear();
    await resetWorld(o.difficulty ?? "normal", o.size ?? 512, false, false, o.rules);
    state.testRaidsDisabled = o.raids === false;
    return withClan(clans[0], () => play(o, days));
  } finally { unseedDice(); setMessageTime(null); performance.now = clock; }
}

function play(o: PacingOptions, days: number): PacingRun {
  // (a start with no town: where he stands, until he founds one below)
  const tc0 = { ...(state.townCenters[0] ?? state.soloSpawn!) } as { x: number; y: number };
  const run: PacingRun = { seed: o.seed, milestones: {}, days: [], deaths: 0 };
  let last = "";
  const day = () => state.cycleTick / GAME_DAY_TICKS + 1;
  const log = (s: string) => { if (o.log) console.log(`  [${day().toFixed(2)}] ${s}`); };
  const mark = (name: string) => { if (run.milestones[name] === undefined) { run.milestones[name] = Math.round(day() * 100) / 100; log(`* ${name}`); } };
  const p = {
    id: "script", profileKey: "script", clan: 0, isHost: true, x: (tc0.x + 0.5) * TILE_SIZE, y: (tc0.y + 2.5) * TILE_SIZE, hp: 100, dead: false, color: 0,
    input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1,
    view: { x: tc0.x * TILE_SIZE, y: tc0.y * TILE_SIZE, halfW: 640, halfH: 400 }, viewSetAt: 0, orderWindowAt: 0, orderWindowCount: 0,
    socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (s: string) => { if (s.length < 2000 && s.includes('"event"')) { const m = JSON.parse(s); if (m.type === "event") { last = m.text; if (o.log && ["raid", "milestone", "death"].includes(m.category)) log(m.text); } } } },
  } as unknown as Player;
  players.set(p.id, p);
  state.anyPlayerSinceBoot = true;

  const near = (t: T, r: number) => {
    const out: { x: number; y: number }[] = [];
    for (let y = Math.max(0, tc0.y - r); y <= Math.min(state.WORLD_TILES_Y - 1, tc0.y + r); y++) for (let x = Math.max(0, tc0.x - r); x <= Math.min(state.WORLD_TILES_X - 1, tc0.x + r); x++)
      if (state.tiles[tileIndex(x, y)] === t) out.push({ x, y });
    return out.sort((a, b) => Math.hypot(a.x - tc0.x, a.y - tc0.y) - Math.hypot(b.x - tc0.x, b.y - tc0.y));
  };
  // The script's own buildings (a higher level can be another tile, so by place).
  const own: { t: T; x: number; y: number }[] = [];
  const standing = (b: { x: number; y: number }) => { const t = state.tiles[tileIndex(b.x, b.y)]; return t !== T.Empty && t !== T.Rubble; };
  const siteAt = (b: { x: number; y: number }) => constructionSites.has(`${b.x},${b.y}`);
  const done = (t: T) => own.filter((b) => b.t === t && standing(b) && !(siteAt(b) && !constructionSites.get(`${b.x},${b.y}`)!.upgrade));
  const level = (b: { x: number; y: number }) => (siteAt(b) ? 0 : getBuildingLevel(b.x, b.y));
  const short = (cost: Record<string, number>, kept: Record<string, number>) => Object.entries(cost).filter(([k, n]) => (state.stock as Record<string, number>)[k] - (kept[k] ?? 0) < n).map(([k]) => k);

  const place = (t: T): boolean => {
    const on = t === T.IronMinePost ? T.IronOre : t === T.RockMinePost ? T.Rock : undefined;
    const spots = on !== undefined ? near(on, 60).slice(0, 12) : near(T.Empty, 26).filter((s) => {
      const d = Math.max(Math.abs(s.x - tc0.x), Math.abs(s.y - tc0.y));
      // Room for the building, a lane round it, and nothing right against the Town Center.
      if (d < 5) return false;
      for (let y = s.y - 1; y <= s.y + 3; y++) for (let x = s.x - 1; x <= s.x + 3; x++) if (state.tiles[tileIndex(x, y)] !== T.Empty || ownerAt(tileIndex(x, y)) !== 0) return false;
      return true;
    }).slice(0, 40);
    for (const s of spots) {
      if (on !== undefined && own.some((b) => Math.abs(b.x - s.x) + Math.abs(b.y - s.y) <= 1)) continue;
      last = "";
      handleSetTile(p, s.x, s.y, t);
      if (constructionSites.has(`${s.x},${s.y}`)) { own.push({ t, x: s.x, y: s.y }); log(`builds ${T[t]}${on !== undefined ? ` ${Math.round(Math.hypot(s.x - tc0.x, s.y - tc0.y))} tiles off` : ""}`); return true; }
      if (/needs:|No builders|materials/.test(last)) return false;
    }
    return false;
  };
  own.push({ t: T.TownCenter, x: tc0.x, y: tc0.y });
  // (an exiled lord's four burned buildings)
  for (const t of [T.House, T.LumberjackPost, T.HunterHut, T.RockMinePost]) if ((o.rules as { start?: string } | undefined)?.start === "exile") for (const b of near(t, 12)) if (ownerAt(tileIndex(b.x, b.y)) === 0) own.push({ t, ...b });

  const said = new Set<string>();
  const smallCamp = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.person).length < 7;
  const freeHands = () => (smallCamp() ? 1 : 2);
  const plan = () => {
    const kept: Record<string, number> = {};
    let open = 0;
    for (const s of ranksOn() && !state.progress.rank ? [...FIRST, ...PLAN] : smallCamp() ? [{ build: T.HunterHut }, { build: T.ForagerHut }, ...PLAN] : PLAN) {
      if (s.when && !s.when(own)) continue;
      if (constructionSites.size + open >= 3) break; // a few sites at a time: the builders do the work
      const t = "build" in s ? s.build : s.up;
      const mine = own.filter((b) => b.t === t && (standing(b) || siteAt(b)));
      let cost: Record<string, number>, act: () => boolean, at = { x: tc0.x + 8, y: tc0.y + 8 };
      if ("build" in s) {
        if (mine.length >= (s.n ?? 1)) continue;
        cost = placementCost(t, T.Empty, at.x, at.y) as Record<string, number>;
        act = () => place(t);
      } else {
        if (mine.some((b) => level(b) >= s.to)) continue;
        const b = mine.find((q) => !siteAt(q));
        if (!b) continue;
        at = b;
        const now = state.tiles[tileIndex(b.x, b.y)] as T, next = upgradePlacementTile(now);
        if (next === null) continue;
        cost = placementCost(next, now, b.x, b.y) as Record<string, number>;
        act = () => { last = ""; handleUpgradeBuilding(p, b.x, b.y); if (siteAt(b)) { log(`raises ${T[t]} to level ${s.to}`); return true; } return false; };
      }
      const miss = short(cost, kept);
      if (miss.length === 0 && act()) { open++; continue; }
      // Locked: worth nothing yet, so it holds nothing back. Only short of goods: save for it, and let what is cheap go on.
      const why = `${T[t]}: ${miss.length ? `short of ${miss.join(", ")}` : last || "no room"}`;
      if (!said.has(why)) { said.add(why); log(why); }
      if (miss.length) for (const [k, n] of Object.entries(cost)) kept[k] = (kept[k] ?? 0) + n;
    }
  };

  const orders = () => {
    for (const [t, id, n, when] of ORDERS) {
      if (done(t).length === 0) continue;
      const r = PROGRESSION.recipes.find((q) => q.id === id)!, want = !when || when() ? n : 0;
      const row = state.progress.tradeOrders?.[t]?.find((q) => q.recipeId === id);
      if (want > 0 ? row?.mode !== "keep" || row.amount !== want : false) setTradeOrder(p, { type: "setTradeOrder", tile: t, recipeId: id, mode: "keep", amount: Math.min(want, r.cap ?? want) } as never);
    }
  };

  // Who works where: the posts in the order they matter now, each with its best-trained free hand. Two people stay free: they
  // build, farm and carry.
  const n = itemCount;
  const wants = (): { t: T; n: number }[] => {
    const metal = done(T.Bloomery).length > 0, s = state.stock, food = FOOD.reduce((k, f) => k + s[f], 0), pots = has("potterTools");
    const clay = metal ? !has("crucible") : n("bricks") < 8;
    // First what the next step of the chain waits for, then the rest (a camp of a few people: food before anything).
    return [
      ...(smallCamp() ? [{ t: T.HunterHut, n: 1 }, { t: T.ForagerHut, n: 1 }] : []),
      { t: T.LumberjackPost, n: s.wood < 400 ? 1 : 0 }, { t: T.HunterHut, n: 1 },
      { t: T.CarpentersShop, n: !pots || !has("smelterTools") || !has("woodenMallet") || !has("timberProps") ? 1 : 0 },
      { t: T.CharcoalBurner, n: n("charcoal") < (metal ? 6 : 2) ? 1 : 0 },
      { t: T.RockMinePost, n: s.rock < 40 ? 1 : 0 },
      { t: T.Kiln, n: clay && pots && n("clay") >= 2 && (!metal || has("charcoal")) ? 1 : 0 },
      { t: T.ClayPit, n: clay && n("clay") < 4 ? 1 : 0 },
      { t: T.IronMinePost, n: 1 },
      { t: T.Bloomery, n: metal ? 1 : 0 }, { t: T.Blacksmith, n: !has("ironPick") ? 1 : 0 },
      { t: T.MasonsYard, n: !has("shears") ? 1 : 0 }, { t: T.TailorShop, n: has("shears") && !has("bellows") ? 1 : 0 },
      { t: T.HunterHut, n: food < 150 ? 2 : 1 }, { t: T.ForagerHut, n: food < 300 ? 1 : 0 }, { t: T.LumberjackPost, n: s.wood < 200 ? 2 : 0 },
      { t: T.RockMinePost, n: s.rock < 150 ? 1 : 0 }, { t: T.IronMinePost, n: 2 }, { t: T.CarpentersShop, n: 1 }, { t: T.TailorShop, n: 1 }, { t: T.CharcoalBurner, n: 1 },
    ];
  };
  const since = new Map<string, number>(); // when each was put at their post: a batch is finished before they move on
  const staff = () => {
    const people = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.hp > 0 && c.person && !c.person.child);
    const at = (t: T) => people().filter((c) => assignedWorkType(c) && own.some((b) => b.t === t && b.x === c.postX && b.y === c.postY));
    const free = () => people().filter((c) => (c.kind === "villager" && !c.training) || c.kind === "builder").length;
    const list = wants();
    // How much the k-th worker of a trade matters (its place in the list; 99 = not wanted).
    const rank = (t: T, k: number) => { const i = list.findIndex((q) => q.t === t && q.n > k); return i < 0 ? 99 : i; };
    const release = (below: number) => {
      const from = [...new Set(own.map((b) => b.t))].flatMap((t) => at(t).map((c, k) => ({ c, r: rank(t, k) }))).filter((q) => q.r > below && state.cycleTick - (since.get(q.c.person!.name) ?? 0) > 150 * TICK_RATE).sort((x, y) => y.r - x.r)[0];
      if (from) unassignWorker(0, from.c.id);
    };
    if (free() < freeHands()) release(-1);
    for (const [i, w] of list.entries()) {
      const open = done(w.t).filter((b) => !(w.t === T.IronMinePost && isMineInfested(b.x, b.y)));
      if (w.n === 0 || at(w.t).length >= Math.min(w.n, open.length)) continue;
      const post = open.find((b) => !people().some((c) => c.postX === b.x && c.postY === b.y));
      if (!post) continue;
      const prof = PROGRESSION.stations[w.t]!, xp = (c: { person?: { xp?: Partial<Record<string, number>> } }) => c.person?.xp?.[prof] ?? 0;
      const hand = free() > freeHands() ? people().filter((c) => c.kind === "villager" && !c.training).sort((x, y) => xp(y) - xp(x))[0] : undefined;
      if (!hand) { release(i); break; } // free next time round
      const why = assignWorkerTo(0, hand.id, post.x, post.y);
      if (!why) since.set(hand.person!.name, state.cycleTick);
      else if (!said.has(why)) { said.add(why); log(`staff ${T[w.t]}: ${why}`); }
    }
  };

  // The hero: at the trees or stone by day when the store is low, beside a site otherwise, home at night.
  let away = 0;
  const stand = (x: number, y: number) => { p.x = (x + 0.5) * TILE_SIZE; p.y = (y + 0.5) * TILE_SIZE; };
  const beside = (s: { x: number; y: number }) => ([[0, 1], [1, 0], [-1, 0], [0, -1]] as const).map(([dx, dy]) => ({ x: s.x + dx, y: s.y + dy })).find((q) => state.tiles[tileIndex(q.x, q.y)] === T.Empty);
  let job: { x: number; y: number; t: number; until: number } | null = null;
  const swing = (j: { x: number; y: number; t: number }) =>
    j.t === T.Tree || j.t === T.Rock ? handleHeroTool(p, { tool: j.t === T.Tree ? "axe" : "pick", tx: j.x, ty: j.y }) : handleInteract(p, { tx: j.x, ty: j.y });
  // Beside his soldiers he goes at the nearest raider, step by step, and strikes: four times a second.
  const fight = () => {
    if (p.dead || away > 0 || p.hp < 40) return;
    const near = (r: number) => (m: { x: number; y: number }) => Math.hypot(m.x - p.x, m.y - p.y) < r * TILE_SIZE;
    const foes = [...mobs.values()].filter((m) => !m.passive && !m.siteId).filter(near(9)), guard = soldiers().filter(near(9)).length;
    if (!foes.length || foes.length > 1 + guard) return;
    const m = foes.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0], d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d > TILE_SIZE * 1.2) {
      const step = Math.min(PLAYER_SPEED / 4, d - TILE_SIZE), x = p.x + ((m.x - p.x) / d) * step, y = p.y + ((m.y - p.y) / d) * step;
      if (state.tiles[tileIndex(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE))] === T.Empty) { p.x = x; p.y = y; }
    }
    if (d < TILE_SIZE * 1.8) handlePlayerAttack(p);
  };
  const work = () => {
    const night = state.cycleTick % GAME_DAY_TICKS >= GAME_DAY_TICKS * 0.8;
    // One or two at a time he fights; from more he runs (he is faster), to the far side of the Town Center.
    const foes = [...mobs.values()].filter((m) => !m.passive && !m.siteId && Math.hypot(m.x - p.x, m.y - p.y) < 8 * TILE_SIZE);
    const guard = soldiers().filter((c) => Math.hypot(c.x - p.x, c.y - p.y) < 6 * TILE_SIZE).length;
    if (foes.length > 1 + guard || (foes.length && p.hp < 50)) {
      job = null;
      const dx = p.x - foes[0].x, dy = p.y - foes[0].y, d = Math.hypot(dx, dy) || 1, x = Math.floor(p.x / TILE_SIZE + (dx / d) * 5), y = Math.floor(p.y / TILE_SIZE + (dy / d) * 5);
      const to = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [3, 3], [-3, -3], [3, -3], [-3, 3]].map(([a, b]) => ({ x: x + a, y: y + b })).find((q) => state.tiles[tileIndex(q.x, q.y)] === T.Empty);
      if (to) stand(to.x, to.y);
      return;
    }
    if (foes.length) { job = null; return; } // (fight below)
    const bag = Object.values(lifeOf(p).pack ?? {}).reduce((k: number, v) => k + (typeof v === "number" ? v : 0), 0);
    if (night) { job = null; stand(tc0.x, tc0.y + 2); if (bag) handleHeroAction(p, "deposit"); return; }
    if (job && state.cycleTick < job.until && state.tiles[tileIndex(job.x, job.y)] === job.t) {
      // One swing after another; someone close by to talk to gets in the way of building, so he tries again.
      if (!lifeSnapshot(p).gather?.work && (lifeOf(p).energy ?? 100) > 5) swing(job);
      return;
    }
    const site = [...constructionSites.values()].find((s) => beside({ x: s.tx, y: s.ty }) && ![...mobs.values()].some((m) => Math.hypot(m.x / TILE_SIZE - s.tx, m.y / TILE_SIZE - s.ty) < 12));
    const hungry = smallCamp() && FOOD.reduce((k, f) => k + state.stock[f], 0) < 40 && near(T.BerryBush, 30).some((q) => beside(q));
    const want = site && !anyBuilderAlive() ? null : hungry ? T.BerryBush : state.stock.wood < 60 ? T.Tree : site ? null : state.stock.rock < 100 || state.stock.wood > 400 ? T.Rock : T.Tree;
    const at = want === null ? { x: site!.tx, y: site!.ty } : near(want, 30).find((q) => beside(q) && ownerAt(tileIndex(q.x, q.y)) === 0 && ![...mobs.values()].some((m) => Math.hypot(m.x / TILE_SIZE - q.x, m.y / TILE_SIZE - q.y) < 12));
    if (!at) return;
    const s = beside(at)!, from = { x: p.x / TILE_SIZE, y: p.y / TILE_SIZE }, walk = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.round((Math.hypot(a.x - b.x, a.y - b.y) * TILE_SIZE) / PLAYER_SPEED);
    // What he carries goes home first; the walks take their time.
    if (bag >= 10) { away = walk(from, tc0) + walk(tc0, s); stand(tc0.x, tc0.y + 2); handleHeroAction(p, "deposit"); } else away = walk(from, s);
    stand(s.x, s.y);
    job = { ...at, t: state.tiles[tileIndex(at.x, at.y)], until: state.cycleTick + 60 * TICK_RATE };
    swing(job);
  };

  // A nest in a mine: every soldier goes to its door, and in once four (or all there are) stand there.
  let marching = 0;
  const muster = () => {
    const phase = (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS;
    for (const c of soldiers()) if (c.follow) stopFollowing(c); // hired: they guard the town, not his walks
    if (phase < 0.62 || state.cycleTick < marching) return;
    marching = state.cycleTick + 60 * TICK_RATE;
    const far = soldiers().filter((c) => Math.hypot(c.x / TILE_SIZE - tc0.x, c.y / TILE_SIZE - tc0.y) > 9);
    if (far.length) startGroupOrder(far, { kind: "attackMove", x: (tc0.x + 0.5) * TILE_SIZE, y: (tc0.y + 3.5) * TILE_SIZE });
  };
  const nests = () => {
    const b = own.find((q) => q.t === T.IronMinePost && standing(q) && isMineInfested(q.x, q.y));
    const men = soldiers().filter((c) => !c.follow);
    if (!b || men.length < 3 || state.cycleTick % GAME_DAY_TICKS > GAME_DAY_TICKS * 0.6) return;
    const there = men.filter((c) => Math.hypot(c.x / TILE_SIZE - b.x, c.y / TILE_SIZE - b.y) < 6);
    if (there.length >= Math.min(4, men.length)) { last = ""; handleMineAssault(p, b.x, b.y); log(last); }
    else if (state.cycleTick > marching) { marching = state.cycleTick + 60 * TICK_RATE; startGroupOrder(men, { kind: "attackMove", x: (b.x + 0.5) * TILE_SIZE, y: (b.y + 1.5) * TILE_SIZE }); }
  };

  // People looking for a home: he walks out to them, hears them and takes them in.
  const welcome = () => {
    const m = away > 0 || p.dead ? undefined : waitingNewcomers(0).find((q) => q.visitor!.leg === "stay");
    if (!m) return;
    away += Math.round((2 * Math.hypot(m.x - p.x, m.y - p.y)) / PLAYER_SPEED);
    newcomerHooks.answer(m, true);
    log(`takes in ${m.visitor?.newcomer?.person.name}`);
  };

  // The town: with gold to spend the hero walks to the nearest friendly town: food if the stores run low, settlers for the
  // free beds, iron for the smith, then soldiers; and walks back.
  let hiredOn = -1;
  type SiteRow = typeof sites extends Map<unknown, infer V> ? V : never;
  const hire = () => {
    const today = Math.floor(day());
    if (o.hire === false || away > 0 || hiredOn === today || p.dead || state.stock.gold < 60 || state.cycleTick % GAME_DAY_TICKS > GAME_DAY_TICKS * 0.35) return;
    const near2 = [...sites.values()].filter((s) => s.faction === "human" && !s.cleared && !s.captured && !s.provoked).map((s) => ({ s, d: Math.hypot((s.x0 + s.x1) / 2 - tc0.x, (s.y0 + s.y1) / 2 - tc0.y) })).sort((a, b) => a.d - b.d).slice(0, 3);
    if (!near2.length) return;
    hiredOn = today;
    // The nearest town; and with gold left over, the next ones too.
    for (const town of near2) if (town === near2[0] || state.stock.gold > 120) visit(town);
  };
  const visit = (town: { s: SiteRow; d: number }) => {
    town.s.sighted = true;
    const back = { x: p.x, y: p.y }, gold = state.stock.gold;
    p.x = town.s.homeX; p.y = town.s.homeY; // (its yard)
    let n = 0;
    const row = townsSnapshot(p).towns.find((t) => t.num === town.s.num) as unknown as { offers: { slot: string; kind: string; cost: number }[] } | undefined;
    const buy = (good: string, upTo: number) => { for (let k = 0; k < 20 && (state.stock as Record<string, number>)[good] < upTo && state.stock.gold > 40; k++) if (!handleTradeWithSite(p, town.s, good, 5, "buy").ok) break; };
    const larder = () => FOOD.reduce((k, f) => k + state.stock[f], 0), days = (k: number) => k * (adults() * 6 + soldiers().length * 3);
    if (larder() < days(1.5)) for (let k = 0; k < 12 && larder() < days(2.5) && state.stock.gold > 40; k++) buy("grain", state.stock.grain + 5);
    for (const f of (row?.offers ?? []).sort((a, b) => Number(b.kind === "villager") - Number(a.kind === "villager") || a.cost - b.cost)) {
      if (state.stock.gold - f.cost < 15) break;
      last = ""; const g = state.stock.gold;
      handleTownHire(p, town.s.num, f.slot);
      if (state.stock.gold < g) n++; else log(`hire: ${last}`);
    }
    if (SMITHY(own)) buy("iron", 60); // (with what is left: hands and soldiers first)
    Object.assign(p, back);
    away += Math.round((2 * town.d * TILE_SIZE) / PLAYER_SPEED);
    log(`hires ${n} in ${town.s.name}, ${Math.round(town.d)} tiles off, for ${Math.round(gold - state.stock.gold)} gold`);
    if (n) mark("first hire");
  };

  const adults = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.hp > 0 && c.person && !c.person.child).length;
  const soldiers = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.hp > 0 && isSoldierKind(c.kind));
  const FIELD = 8; // wheat field side
  let field = false, goldIn = 0, goldOut = 0, foodIn = 0, eaten = FOOD.reduce((n, k) => n + state.stock[k], 0), gold = state.stock.gold, wasDead = false;
  const end = days * GAME_DAY_TICKS;
  // No town yet: he chops and quarries by hand near where he starts, then founds a camp and builds on from there.
  // (first out of the way of the nearest town: a camp at its gate has its fights among the townsfolk)
  if (!state.townCenters[0]) {
    const far = (x: number, y: number) => Math.min(...[...sites.values()].map((s) => Math.hypot(s.keepX - x, s.keepY - y)));
    let best = { x: tc0.x, y: tc0.y };
    for (let r = 0; r <= 60 && far(best.x, best.y) < 45; r += 5) for (let a = 0; a < 16; a++) {
      const x = Math.round(tc0.x + r * Math.cos((a * Math.PI) / 8)), y = Math.round(tc0.y + r * Math.sin((a * Math.PI) / 8));
      if (x > 20 && y > 20 && x < state.WORLD_TILES_X - 20 && y < state.WORLD_TILES_Y - 20 && state.tiles[tileIndex(x, y)] === T.Empty && far(x, y) > far(best.x, best.y)) best = { x, y };
    }
    Object.assign(tc0, best);
    stand(best.x, best.y);
  }
  let walk = 0, at: { x: number; y: number; t: number } | null = null;
  while (state.townCenters.length === 0 && state.cycleTick < end) {
    setMessageTime(state.cycleTick * 50);
    stepSimulation();
    if (state.cycleTick % TICK_RATE !== 0) continue;
    updateVision();
    if (p.dead || --walk > 0) continue;
    const pack = lifeOf(p).pack as Record<string, number | undefined>, need = FOUND_CAMP_COST;
    if ((pack.wood ?? 0) >= need.wood! && (pack.rock ?? 0) >= need.rock!) { handleHeroAction(p, "foundCamp"); if (state.townCenters.length === 0) { log(last); const f = beside({ x: Math.floor(p.x / TILE_SIZE) + 3, y: Math.floor(p.y / TILE_SIZE) }); if (f) stand(f.x, f.y); } continue; }
    if (!at || state.tiles[tileIndex(at.x, at.y)] !== at.t || ((pack.wood ?? 0) >= need.wood! && at.t === T.Tree)) {
      const want = (pack.wood ?? 0) < need.wood! ? T.Tree : T.Rock, q = near(want, 60).find((g) => beside(g) && ownerAt(tileIndex(g.x, g.y)) === 0);
      if (!q) { log(`no ${T[want]} near`); break; }
      const s = beside(q)!;
      walk = Math.round((Math.hypot(p.x / TILE_SIZE - s.x, p.y / TILE_SIZE - s.y) * TILE_SIZE) / PLAYER_SPEED);
      stand(s.x, s.y);
      at = { ...q, t: want };
      continue;
    }
    if (!lifeSnapshot(p).gather?.work) swing(at);
  }
  if (state.townCenters[0]) { Object.assign(tc0, { x: state.townCenters[0].x, y: state.townCenters[0].y }); if (o.rules && (o.rules as { start?: string }).start) mark("a town"); }
  while (state.cycleTick < end) {
    setMessageTime(state.cycleTick * 50);
    stepSimulation();
    const g = state.stock.gold - gold;
    if (g > 0) goldIn += g; else goldOut -= g;
    const larderNow = FOOD.reduce((n, k) => n + state.stock[k], 0);
    if (larderNow > eaten) foodIn += larderNow - eaten;
    eaten = larderNow;
    gold = state.stock.gold;
    if (state.cycleTick % (TICK_RATE / 4) === 0) fight();
    if (state.cycleTick % TICK_RATE !== 0) continue;
    updateVision();
    if (away > 0) away--;
    if (p.dead && !wasDead) { run.deaths++; log("the hero falls"); }
    wasDead = p.dead;
    if (p.downed?.kind === "captured" && state.cycleTick >= p.downed.until) { handleDowned(p, "escape"); if (!p.dead) { away = Math.round((Math.hypot(p.x / TILE_SIZE - tc0.x, p.y / TILE_SIZE - tc0.y) * TILE_SIZE) / PLAYER_SPEED); log(`escapes, ${away} s from home`); } }
    if (p.dead && p.heirPending) handleChooseHeir(p, heirCandidates(0)[0]?.id ?? "church");
    if (!field) {
      const at = near(T.Empty, 20).find((s) => { if (Math.max(Math.abs(s.x - tc0.x), Math.abs(s.y - tc0.y)) < 9) return false; for (let y = 0; y < FIELD; y++) for (let x = 0; x < FIELD; x++) if (state.tiles[tileIndex(s.x + x, s.y + y)] !== T.Empty) return false; return true; });
      const flat: number[] = [];
      if (at) for (let y = 0; y < FIELD; y++) for (let x = 0; x < FIELD; x++) flat.push(at.x + x, at.y + y);
      handleZoneEdit(p, { op: "paint", kind: "growing", crop: "wheat", tiles: flat });
      field = true;
    }
    if (!p.dead) {
      if (state.cycleTick % (2 * TICK_RATE) === 0) { plan(); orders(); }
      welcome();
      hire();
      nests();
      muster();
      if (state.cycleTick % (5 * TICK_RATE) === 0) staff();
      if (away === 0) work();
      if (state.cycleTick % GAME_DAY_TICKS < TICK_RATE) { Object.assign(lifeOf(p), { energy: 100, rest: 100, food: 100 }); state.stock.grain = Math.max(0, state.stock.grain - 1); } // slept and ate at home
      for (const b of done(T.MilitiaPost)) if (state.cycleTick % (5 * TICK_RATE) === 0 && own.length > 6 && soldiers().filter((c) => c.kind === "militia").length < Math.min(2 + day(), adults() / 3) && day() % 1 < 0.6) { last = ""; handleTrainUnit(p, b.x, b.y, 1); if (last && !said.has(last)) { said.add(last); log(last); } }
    }
    for (const id of ["charcoal", "bricks", "copperOre", "tinOre", "bronze", "anvil", "smithTools", "bronzePick", "ironBloom", "bellows", "crucible", "ironPick", "steel"] as ItemId[]) if (has(id)) mark(id);
    for (const t of [T.Bloomery, T.Blacksmith, T.Keep]) if (done(t).some((b) => state.tiles[tileIndex(b.x, b.y)] !== T.ConstructionSite)) mark(T[t]);
    if (done(T.IronMinePost).some((b) => level(b) >= 2)) mark("mine level 2");
    for (const g of rankView()?.goals ?? []) if (g.progress >= g.target && !state.progress.rank) mark(`goal: ${g.label}`);
    if (state.progress.rank) mark(RANK_NAMES[1]);
    if (state.progress.rank === 2) mark(RANK_NAMES[2]);
    if (state.townCenters.length === 0) { run.fell = Math.round(day() * 100) / 100; log("the Town Center falls"); break; }
    if (o.log && state.cycleTick % (10 * TICK_RATE) === 0 && (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS > 0.72) {
      const r = [...mobs.values()].filter((m) => !m.siteId && !m.passive && Math.hypot(m.x / TILE_SIZE - tc0.x, m.y / TILE_SIZE - tc0.y) < 40), kinds: Record<string, number> = {};
      for (const m of r) kinds[m.kind] = (kinds[m.kind] ?? 0) + 1;
      if (r.length) log(`  fight: ${JSON.stringify(kinds)} ${Math.round(Math.min(...r.map((m) => Math.hypot(m.x / TILE_SIZE - tc0.x, m.y / TILE_SIZE - tc0.y))))} tiles off; ours ${soldiers().map((c) => `${c.kind}${c.weaponTier ?? 0}/${c.armourTier ?? 0} hp${Math.round(c.hp)} @${Math.round(Math.hypot(c.x / TILE_SIZE - tc0.x, c.y / TILE_SIZE - tc0.y))}`).join(", ")}; hero hp ${Math.round(p.hp)}`);
    }
    if (o.log && state.cycleTick % (GAME_DAY_TICKS / 10 - (GAME_DAY_TICKS / 10) % TICK_RATE) === 0) log(`  sites ${[...constructionSites.values()].map((s) => `${T[s.target]} ${Math.round((100 * s.progress) / s.totalTicks)}%`).join(", ") || "none"}; ${[...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.kind === "builder").length} builders; last "${last.slice(0, 80)}"; wood ${Math.round(state.stock.wood)}, charcoal ${n("charcoal")}, clay ${n("clay")}, hero ${p.dead ? "down" : away ? "away" : `energy ${Math.round(lifeOf(p).energy ?? 100)}`}`);
    if (state.cycleTick % GAME_DAY_TICKS === 0) {
      const s = state.stock, st = settlementStats()[0];
      const row = { day: Math.round(day()) - 1, people: st?.used ?? 0, soldiers: soldiers().length, gold: Math.round(gold), goldIn: Math.round(goldIn), goldOut: Math.round(goldOut), food: Math.round(FOOD.reduce((n, k) => n + s[k], 0)), wood: Math.round(s.wood), rock: Math.round(s.rock), iron: Math.round(s.iron), foodIn: Math.round(foodIn) };
      run.days.push(row); goldIn = goldOut = foodIn = 0;
      log(`day ${row.day}: ${JSON.stringify(row)}`);
      const idle = [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.kind === "villager" && !c.person?.child).length;
      log(`  staff: ${own.filter((b) => standing(b) && !siteAt(b)).map((b) => `${T[b.t]} L${level(b)} ${[...colonists.values()].filter((c) => c.postX === b.x && c.postY === b.y).length}w${workerLevelAt(b.x, b.y)}`).join(", ")}; ${idle} without a post; ${adults()} adults, cap ${settlementStats()[0]?.cap}; xp ${JSON.stringify([...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.person?.xp).map((c) => c.person!.xp))}`);
      for (const t of [T.CarpentersShop, T.Kiln, T.CharcoalBurner, T.Bloomery, T.Blacksmith, T.TailorShop]) if (done(t).length) log(`  ${T[t]}: ${stationIdleReason(t, level(done(t)[0])).split("; ").filter((q) => !q.includes("(enough)")).join("; ").slice(0, 400)}`);
    }
  }
  return run;
}

const arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1]; };
if (process.argv[1]?.replace(/\\/g, "/").endsWith("pacing-run.mts")) {
  const runs: PacingRun[] = [];
  for (const seed of (arg("--seeds") ?? "1,2,3,4").split(",").map(Number)) {
    const t = performance.now();
    const r = await runPacing({ seed, days: Number(arg("--days") ?? 13), difficulty: arg("--difficulty"), raids: !process.argv.includes("--no-raids"), rules: { raids: arg("--raids"), upkeep: arg("--upkeep"), start: arg("--start") }, // (fewer | more, light | strict)
      hire: !process.argv.includes("--no-hire"), log: process.argv.includes("--log") });
    runs.push(r);
    console.log(`seed ${seed} (${Math.round((performance.now() - t) / 1000)} s): ${JSON.stringify(r.milestones)}${r.fell ? ` FELL day ${r.fell}` : ""}, hero fell ${r.deaths} times`);
    if (arg("--json")) writeFileSync(arg("--json")!, JSON.stringify(runs));
  }
  process.exit(0);
}
