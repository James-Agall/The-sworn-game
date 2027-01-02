// The tavern owner: the evening's sums, what makes traffic, buying a town's house, building one by a road, the kitchen
// shift, a town that turns on you, wages without gold, the save, and the start. In-process, seeded.
import assert from "node:assert/strict";

import "./src/starts.js";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { reignGoal } from "./src/starts.js";
import { clans, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { seedDice } from "./src/repeatable.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { handleTavern, noteShift, taverns, tavernDawn, tavernView, trafficAt } from "./src/taverns.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { activeGoals } from "./src/goals.js";
import { adjustRelation } from "./src/sites.js";
import { setTile, tileIndicesOf } from "./src/chunks.js";
import { inBounds, ownerAt, tileIndex } from "./src/tiles.js";
import { siteByNum } from "./src/siteLookup.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { TAVERN_BUILD_COST, tavernEvening } from "@colony/shared/tavern";
import type { Player } from "./src/types.js";

const base = { price: "fair", menu: "plain", staff: { hand: 0, cook: 0, bard: 0 }, fame: 2 } as const;
{
  const quiet = tavernEvening(base, 3, 1), busy = tavernEvening(base, 14, 1), hands = tavernEvening({ ...base, staff: { hand: 1, cook: 0, bard: 0 } }, 14, 1);
  assert.ok(busy.guests > quiet.guests && busy.away > 0 && busy.tip.includes("serving hand"), "a busy road outruns one pair of hands");
  assert.ok(hands.guests > busy.guests && hands.income - hands.costs > busy.income - busy.costs, "a hand pays for themselves there");
  assert.ok(tavernEvening({ ...base, staff: { hand: 4, cook: 1, bard: 1 } }, 2, 1).income < tavernEvening({ ...base, staff: { hand: 4, cook: 1, bard: 1 } }, 2, 1).costs, "and a full staff ruins a quiet one");
  assert.ok(tavernEvening({ ...base, price: "cheap" }, 8, 1).want > tavernEvening({ ...base, price: "dear" }, 8, 1).want);
  assert.ok(tavernEvening({ ...base, shift: 90 }, 8, 1).income > tavernEvening(base, 8, 1).income && tavernEvening({ ...base, shift: 90 }, 4, 1).fame > tavernEvening(base, 4, 1).fame - 1, "a shift brings more");
  assert.ok(tavernEvening({ ...base, menu: "feast" }, 8, 1).fame < tavernEvening({ ...base, menu: "feast", staff: { hand: 1, cook: 1, bard: 0 } }, 8, 1).fame, "a feast without a cook is talked about");
}
console.log("PASS the evening's sums");

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const sent: { type: string; op?: string; why?: string; offers?: { game: string; why: string }[]; text?: string }[] = [];
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: 0, y: 0, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { if (typeof m === "string") sent.push(JSON.parse(m)); } },
} as unknown as Player;
players.set(p.id, p);
state.testRaidsDisabled = true;
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const go = (m: Record<string, unknown>) => in0(() => handleTavern(p, m));
const stand = (x: number, y: number) => { p.x = (x + 0.5) * TILE_SIZE; p.y = (y + 0.5) * TILE_SIZE; };
const dawn = () => { state.cycleTick += GAME_DAY_TICKS; in0(tavernDawn); };
const reload = () => applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);

seedDice(65); await resetWorld("normal", 256, false, false, { start: "tavern" });
const mine = in0(taverns);
assert.equal(mine.length, 1); assert.equal(state.townCenters.length, 0); assert.ok(state.solo); assert.ok(state.stock.gold >= 60);
assert.ok(in0(() => trafficAt(mine[0].x, mine[0].y)).total >= 4, `it stands where people pass: ${JSON.stringify(trafficAt(mine[0].x, mine[0].y))}`);
assert.deepEqual([state.soloSpawn!.x, state.soloSpawn!.y], [mine[0].x, mine[0].y + 1], "you begin at its door");
assert.equal(in0(reignGoal)!.done, false); mine[0].fame = 8; assert.equal(in0(reignGoal)!.done, true); mine[0].fame = 2;
console.log("PASS the tavern keeper's start");

{
  const t = mine[0], was = state.stock.gold;
  dawn();
  assert.ok(state.stock.gold > was, "the first evening pays"); assert.equal(t.book.length, 1); assert.equal(t.earned, state.stock.gold - was);
  in0(tavernDawn); assert.equal(t.book.length, 1, "no evening is paid twice");
  stand(t.x, t.y + 1); sent.length = 0;
  in0(() => handleMiniGame(p, { op: "open", tx: t.x, ty: t.y }));
  assert.equal(sent.find((m) => m.op === "offer")?.offers?.[0].game, "kitchen", "a shift can be worked there");
  in0(() => { noteShift(t.x, t.y, 80); noteShift(t.x, t.y, 40); }); assert.equal(t.shift, 80, "the best shift counts");
  dawn(); assert.equal(t.shift, undefined); assert.equal(t.book.at(-1)!.shift, 80); assert.ok(t.book[1].income > t.book[0].income);
  go({ op: "set", x: t.x, y: t.y, price: "dear", menu: "hearty", name: "  The <b>Old</b> Boot " }); go({ op: "staff", x: t.x, y: t.y, role: "hand", n: 99 });
  assert.deepEqual([t.price, t.menu, t.name, t.staff.hand], ["dear", "hearty", "The bOld/b Boot", 4]);
  go({ op: "set", x: t.x, y: t.y, price: "toString", menu: 4 }); assert.equal(t.price, "dear");
  state.stock.gold = 0; go({ op: "staff", x: t.x, y: t.y, role: "cook", n: 1 }); go({ op: "staff", x: t.x, y: t.y, role: "bard", n: 1 });
  go({ op: "set", x: t.x, y: t.y, price: "cheap", menu: "feast" }); const real = Object.entries(t.staff).length; assert.equal(real, 3);
  t.fame = 0; const e = tavernEvening(t, trafficAt(t.x, t.y).total, 1);
  dawn(); assert.ok(state.stock.gold >= 0); if (e.income < e.costs) assert.equal(t.staff.hand, 0, "nobody works for nothing");
  state.stock.gold = 500; go({ op: "enlarge", x: t.x, y: t.y }); assert.equal(in0(() => tavernView(p)).taverns[0].level, 2); assert.equal(state.stock.gold, 380);
}
assert.equal(in0(activeGoals)[0].progress().progress, 1, "the shift is the first goal"); assert.ok(in0(activeGoals).some((g) => g.title.includes("second tavern")));
console.log("PASS running it: books, shift, choices, wages, enlarging");

const inn = [...tileIndicesOf(TileType.Tavern)].map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X), site: siteByNum(ownerAt(i)) })).find((q) => q.site);
assert.ok(inn, "a town has a tavern");
{
  const { x, y, site } = inn, town = site!;
  state.stock.gold = 5000; stand(x + 30, y); go({ op: "buy", x, y }); assert.equal(in0(taverns).length, 1, "not from afar");
  stand(x, y + 1); state.stock.gold = 5; go({ op: "buy", x, y }); assert.equal(in0(taverns).length, 1, "not without gold");
  sent.length = 0; in0(() => handleMiniGame(p, { op: "open", tx: x, ty: y })); assert.ok(!sent.some((m) => m.op === "offer"), "nobody cooks in another's kitchen");
  adjustRelation(0, town.id, -100); state.stock.gold = 5000; go({ op: "buy", x, y }); assert.equal(in0(taverns).length, 1, "not where you are hated");
  adjustRelation(0, town.id, 100);
  const sale = in0(() => tavernView(p)).sale!; assert.deepEqual([sale.x, sale.y, sale.why], [x, y, ""]);
  go({ op: "buy", x, y }); assert.equal(in0(taverns).length, 2); assert.equal(state.stock.gold, 5000 - sale.gold); assert.equal(ownerAt(tileIndex(x, y)), town.num, "the ground stays the town's");
  go({ op: "buy", x, y }); assert.equal(in0(taverns).length, 2, "once is enough");
  sent.length = 0; in0(() => handleMiniGame(p, { op: "open", tx: x, ty: y })); assert.ok(sent.some((m) => m.op === "offer"), "your own kitchen now");
  dawn(); const t = in0(taverns).find((q) => q.town)!; assert.ok(t.book.at(-1)!.guests > 0);
  adjustRelation(0, town.id, -150); const was = t.earned; dawn(); assert.equal(t.earned, was, "a hostile town keeps the door shut"); assert.ok(in0(() => tavernView(p)).taverns.some((q) => q.shut));
  adjustRelation(0, town.id, 150);
  reload(); assert.equal(in0(taverns).length, 2); assert.equal(in0(taverns).find((q) => q.town)!.town, town.id); assert.equal(in0(taverns).find((q) => !q.town)!.name, "The bOld/b Boot");
}
console.log("PASS a town's tavern: bought at its door, runs on its ground, shuts when hated, saved");

{
  let at: { x: number; y: number } | undefined;
  for (let y = 20; y < 236 && !at; y++) for (let x = 20; x < 236 && !at; x++) if ([-1, 0, 1, 2].every((dx) => [-1, 0, 1, 2].every((dy) => inBounds(x + dx, y + dy) && state.tiles[tileIndex(x + dx, y + dy)] === TileType.Empty && ownerAt(tileIndex(x + dx, y + dy)) === 0))) at = { x, y };
  stand(at!.x, at!.y); const before = in0(() => trafficAt(at!.x, at!.y)).total;
  for (let dx = -4; dx <= 4; dx++) if (state.tiles[tileIndex(at!.x + dx, at!.y - 1)] === TileType.Empty) in0(() => setTile(tileIndex(at!.x + dx, at!.y - 1), TileType.CobbleRoad));
  assert.ok(in0(() => trafficAt(at!.x, at!.y)).total > before, "a road brings guests");
  Object.assign(state.stock, { wood: 5, rock: 50, gold: 50 }); go({ op: "build" }); assert.equal(in0(taverns).length, 2, "not without the timber");
  state.stock.wood = 50; go({ op: "build" }); assert.equal(in0(taverns).length, 3); assert.equal(state.stock.wood, 50 - TAVERN_BUILD_COST.wood);
  const t = in0(taverns).at(-1)!; in0(() => setTile(tileIndex(t.x, t.y), TileType.Empty)); assert.equal(in0(taverns).length, 2, "a house that burns is gone from the books");
}
const second = in0(() => trafficAt(mine[0].x + 3, mine[0].y)), first = in0(() => trafficAt(mine[0].x, mine[0].y));
assert.ok(second.shared >= 1 && second.total <= first.total * 0.75, "two houses side by side share their guests");
console.log("PASS built by a road without a town, and lost when it burns");
assert.ok(sites.size > 0);
process.exit(0);
