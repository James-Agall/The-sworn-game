// Q4.14: the strategy view's overlays (happiness, food reach, weak points in the walls, work cover, road traffic), asked
// for while one is on. Each is a set of tinted tiles, marks and rings with a few lines of legend; `tone` runs from 0 (bad) to
// 100 (good). The client (client/src/strategy/overlays.ts) only draws them.
import { TileType, isRoadTile } from "@colony/shared/protocol";
import type { OverlayKind, StrategyOverlay } from "@colony/shared/overlays";
import { VILLAGE } from "@colony/shared/village";
import { BARN_FARM_RADIUS_TILES, FORAGER_WORK_RADIUS_TILES, HUNTER_WORK_RADIUS_TILES, TAVERN_HAPPINESS_RADIUS_TILES } from "./constants.js";
import { colonists, farmPlots, state } from "./state.js";
import { clanIdAt } from "./clans.js";
import { byColumn, tileIndicesOf } from "./chunks.js";
import { breachStepCost, isBreachObstacle } from "./combat.js";
import { colonyHappinessParts, computeColonyHappiness } from "./colonists.js";
import { fieldStatus, isBarnStaffed, isFieldCutOff } from "./economy.js";
import { colonyWeakSpots } from "./groupTactics/assault.js";
import { raidBox } from "./raids.js";
import { ownerAt, tileOfPixel } from "./tiles.js";
import { busiestTiles } from "./traffic.js";
import { workCover } from "./work.js";

const TRAFFIC_TILES = 1200;
const PART_LABEL: Record<string, string> = {
  foodVariety: "Kinds of food", scenery: "Trees", tavern: "Taverns near work", food: "Cooked food", tableware: "Tableware", rooms: "Homes",
  drink: "Drinks", ale: "Ale", friends: "Friends", court: "Court", festival: "Festival", passion: "Loved work", comfort: "Fine furniture", carvings: "Carvings", bells: "Church bells",
  winterCold: "Winter cold", coldHomes: "Homes without fuel", sickness: "Sickness",
};
const COLD = new Set(["winterCold", "coldHomes", "sickness"]);

// The active clan's (state.clan) buildings of a type (a town's own, ownerAt, are no clan's: clanIdAt gives 0 there).
function own(type: TileType): { x: number; y: number }[] {
  return byColumn(tileIndicesOf(type)).filter((i) => ownerAt(i) === 0).map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X) })).filter((t) => clanIdAt(t.x, t.y) === state.clan.id);
}

function happiness(o: StrategyOverlay) {
  const parts = Object.entries(colonyHappinessParts()).map(([k, v]) => ({ k, v: COLD.has(k) ? -v : v })).filter((p) => Math.abs(p.v) >= 0.5).sort((a, b) => b.v - a.v);
  o.lines.push(`Happiness ${computeColonyHappiness()}%`, ...parts.map((p) => `${PART_LABEL[p.k] ?? p.k} ${p.v > 0 ? "+" : ""}${Math.round(p.v)}`));
  for (const t of own(TileType.Tavern)) o.rings.push({ ...t, r: TAVERN_HAPPINESS_RADIUS_TILES, tone: 100 });
  let n = 0;
  for (const c of colonists.values()) {
    const m = c.person?.village;
    if (!m || (c.clan ?? 0) !== state.clan.id) continue;
    n++;
    o.marks.push({ ...tileOfPixel(c.x, c.y), tone: Math.round(((m.opinion - VILLAGE.OPINION_MIN) / (VILLAGE.OPINION_MAX - VILLAGE.OPINION_MIN)) * 100) });
  }
  o.lines.push(n ? "Dots: what each villager thinks of you" : "No villagers yet", "Rings: work a tavern cheers");
}

function food(o: StrategyOverlay) {
  let tended = 0, cut = 0, idle = 0;
  for (const key of farmPlots.keys()) {
    const [x, y] = key.split(",").map(Number);
    if (clanIdAt(x, y) !== state.clan.id) continue;
    const off = isFieldCutOff(x, y), bad = fieldStatus(x, y) !== "";
    if (off) cut++; else if (bad) idle++; else tended++;
    o.tiles.push(x, y, off ? 0 : bad ? 35 : 100);
  }
  const huts = [[TileType.HunterHut, HUNTER_WORK_RADIUS_TILES, "Hunters"], [TileType.ForagerHut, FORAGER_WORK_RADIUS_TILES, "Foragers"]] as const;
  for (const b of own(TileType.BarnPost)) {
    const staffed = isBarnStaffed(b.x, b.y);
    o.rings.push({ ...b, r: BARN_FARM_RADIUS_TILES, square: true, tone: staffed ? 100 : 0 });
    o.marks.push({ ...b, tone: staffed ? 100 : 0, text: staffed ? "Barn" : "Barn: no farmer" });
  }
  for (const [type, r, label] of huts) for (const h of own(type)) {
    const staffed = workCover(state.clan.id).some((p) => p.x === h.x && p.y === h.y && p.have > 0);
    o.rings.push({ ...h, r, tone: staffed ? 100 : 0 });
    o.marks.push({ ...h, tone: staffed ? 100 : 0, text: staffed ? label : `${label}: nobody` });
  }
  o.lines.push(`Fields tended ${tended}`, `Fields no Barn reaches or has hands for ${idle}`, `Fields cut off by raiders ${cut}`, "Outlines: how far each food building's people go");
}

function walls(o: StrategyOverlay) {
  const w = colonyWeakSpots(state.clan.id, raidBox(), { obstacle: isBreachObstacle, cost: breachStepCost });
  if (w.why) o.lines.push(w.why);
  for (const s of w.spots) {
    o.tiles.push(s.x, s.y, s.first ? 0 : 45);
    // One label for red spots side by side.
    const near = o.marks.some((m) => m.text && Math.abs(m.x - s.x) + Math.abs(m.y - s.y) <= 5);
    if (s.first) o.marks.push({ x: s.x, y: s.y, tone: 0, text: near ? undefined : s.kind === "gap" ? "Gap" : s.kind === "gate" ? "Weak gate" : "Weak wall" });
  }
  if (w.spots.length) o.lines.push("Red: where a night raid is likeliest to strike", "Yellow: where it may strike, as raiders judge by eye", "Guards, towers and sound stone nearby put them off");
}

function work(o: StrategyOverlay) {
  let have = 0, places = 0, empty = 0;
  for (const p of workCover(state.clan.id)) {
    have += p.have;
    places += p.places;
    if (!p.have) empty++;
    o.marks.push({ x: p.x, y: p.y, tone: p.places ? Math.round((p.have / p.places) * 100) : 100, text: `${p.have}/${p.places}` });
  }
  o.lines.push(places ? `Places filled ${have} of ${places}` : "No workplaces yet", `Workplaces with nobody ${empty}`);
}

function traffic(o: StrategyOverlay) {
  const top = busiestTiles(state.clan.id, TRAFFIC_TILES), most = top[0]?.n ?? 1;
  let onRoad = 0, all = 0;
  // Busy ground without a road is what to pave, so it is red; a road is green; quiet ground fades.
  for (const t of top) {
    const road = isRoadTile(state.tiles[t.y * state.WORLD_TILES_X + t.x]);
    all += t.n;
    if (road) onRoad += t.n;
    o.tiles.push(t.x, t.y, road ? 100 : Math.round(60 * (1 - t.n / most)));
  }
  o.lines.push(top.length ? `Steps on roads ${Math.round((onRoad / all) * 100)}%` : "Nobody has walked anywhere yet", "Red: busy ground with no road", "Green: roads in use");
}

const DRAW: Record<OverlayKind, (o: StrategyOverlay) => void> = { happiness, food, walls, work, traffic };
export const isOverlayKind = (k: unknown): k is OverlayKind => typeof k === "string" && Object.hasOwn(DRAW, k);
// Runs in the asking player's clan context.
export function strategyOverlay(kind: OverlayKind): StrategyOverlay {
  const o: StrategyOverlay = { kind, tiles: [], marks: [], rings: [], lines: [] };
  DRAW[kind](o);
  return o;
}
