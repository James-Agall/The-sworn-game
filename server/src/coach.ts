// coach.ts: shows a new player the game on their real first day (PLAN-TUTORIAL-2026-12-28.md), one step at a time, in the
// order of their start (shared/src/coach.ts). A step is done when the server sees it done; one done early is passed over
// in silence. Nothing is locked, paused or paid. Each player has their own, from a new game or a newly founded clan.
import { COACH_HITS, COACH_PATH, COACH_READ, COACH_WALK_TILES, type CoachState, type CoachStep, type CoachView } from "@colony/shared/coach";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { isMounted } from "./animals.js";
import { tileIndicesOf, tileIndicesOfAny } from "./chunks.js";
import { clanIdAtIndex, clanOf, clanTownCenters, inClan, withClan } from "./clans.js";
import { coachHooks } from "./coachHooks.js";
import { structureHp } from "./combat.js";
import { GAME_DAY_TICKS, GOAL_WORKER_KINDS } from "./constants.js";
import { lifeOf } from "./herolife.js";
import { sendTo } from "./net.js";
import { isWalkableTile } from "./pathfinding.js";
import { raidForecastNow } from "./raids.js";
import { recruitsOf } from "./recruit/loyalty.js";
import { buildingHp, colonists, constructionSites, state } from "./state.js";
import { nearestTownTavern } from "./tavernTip.js";
import { inBounds, isNightNow, ownerAt, tileIndex } from "./tiles.js";
import { isSoldierKind } from "./unitKinds.js";
import type { Player } from "./types.js";

const HOMES = [TileType.House, TileType.BigHouse, TileType.HouseLevel2], FOOD_WORK = new Set(["farmer", "farmhand", "hunter", "forager"]);
const TAVERN_FOUND_TILES = 7, TREE_LOOK_TILES = 40;
export const coachOn = () => process.env.SWORN_COACH !== "0";
const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const path = (): readonly CoachStep[] => COACH_PATH[state.rules.start ?? "town"];

export function startCoach(p: Player) {
  if (!coachOn() || state.creative) return;
  lifeOf(p).coach = { done: [] };
}

const own = (kind: (k: string) => boolean) => [...colonists.values()].some((c) => inClan(c) && !c.callUp && kind(c.kind));
function damaged(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const k of buildingHp.keys()) {
    const [x, y] = k.split(",").map(Number), s = structureHp(x, y);
    if (s && s.hp < s.max && clanIdAtIndex(tileIndex(x, y)) === state.clan.id && ownerAt(tileIndex(x, y)) === 0) out.push({ x, y });
  }
  return out;
}
const DONE: Record<CoachStep, (p: Player, c: CoachState) => boolean> = {
  walk: (_, c) => (c.walked ?? 0) >= COACH_WALK_TILES,
  gather: (p) => (["woodcutting", "mining", "foraging"] as const).some((s) => (lifeOf(p).skills[s] ?? 0) > 0),
  books: () => false, // noteCoach: the tavern window was opened
  shift: () => !!state.progress.taverns?.some((t) => t.shift !== undefined || t.book.some((b) => b.shift !== undefined)),
  shelter: (p) => lifeOf(p).builds.length > 0 || clanTownCenters().length > 0,
  hunt: (p) => (lifeOf(p).skills.hunting ?? 0) > 0,
  camp: () => clanTownCenters().length > 0,
  ride: (p) => isMounted(p),
  troops: () => false, // noteCoach
  repair: (_, c) => c.hurt !== undefined && damaged().length < c.hurt,
  bar: () => false, // read: noteCoach
  home: () => [...constructionSites.values()].some((s) => HOMES.includes(s.target) && clanIdAtIndex(tileIndex(s.tx, s.ty)) === state.clan.id) || tileIndicesOfAny(HOMES).some((i) => clanIdAtIndex(i) === state.clan.id && ownerAt(i) === 0),
  job: () => own((k) => (GOAL_WORKER_KINDS as Set<string>).has(k)),
  food: () => own((k) => FOOD_WORK.has(k)),
  view: (_, c) => !!c.viewed, // the Build tab is up there
  ground: (p, c) => !!c.viewed && !p.view,
  goals: () => false, // read: noteCoach
  tavern: (p) => {
    if (recruitsOf(state.clan.id).length > 0) return true;
    const t = nearestTownTavern();
    return !t || Math.hypot(p.x / TILE_SIZE - t.x, p.y / TILE_SIZE - t.y) <= TAVERN_FOUND_TILES;
  },
  arm: () => own(isSoldierKind as (k: string) => boolean),
  fight: (_, c) => (c.hits ?? 0) >= COACH_HITS && !!c.dodged,
  night: () => state.progress.firstRaid !== undefined || (today() > 0 && isNightNow()),
  // A raid in which a hero was beaten does not count: combat.ts forgets it, and the next one is the next chance.
  dawn: () => state.progress.firstRaid !== undefined && today() > state.progress.firstRaid,
};
// The raid is coming: its step is shown before any other.
const nightDue = () => clanTownCenters().length > 0 && (raidForecastNow(state.clan.id) !== undefined || isNightNow());

function current(c: CoachState): CoachStep | undefined {
  const left = path().filter((s) => !c.done.includes(s));
  return left.includes("night") && nightDue() ? "night" : left[0];
}

// The straw target: on free ground a few tiles from the Town Center, moved if something is built there.
const freeForDummy = (x: number, y: number) => inBounds(x, y) && state.tiles[tileIndex(x, y)] === TileType.Empty && ownerAt(tileIndex(x, y)) === 0 && isWalkableTile(x, y);
function placeDummy(c: CoachState) {
  if (c.done.includes("fight")) return void delete c.dummy;
  if (c.dummy && freeForDummy(c.dummy[0], c.dummy[1])) return;
  delete c.dummy;
  const tc = clanTownCenters()[0];
  for (let r = 5; tc && r <= 12; r++) for (let a = 0; a < 16; a++) {
    const x = Math.round(tc.x + r * Math.cos((a * Math.PI) / 8)), y = Math.round(tc.y + r * Math.sin((a * Math.PI) / 8));
    if ([-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => freeForDummy(x + dx, y + dy)))) return void (c.dummy = [x, y]);
  }
}

const last = new WeakMap<Player, { x: number; y: number }>();
// From the player's own snapshots, not the sim: it goes on while strategy mode holds the day still.
function step(p: Player, c: CoachState) {
  const was = last.get(p), moved = was ? Math.hypot(p.x - was.x, p.y - was.y) / TILE_SIZE : 0;
  last.set(p, { x: p.x, y: p.y });
  if (moved < 20 && (c.walked ?? 0) < COACH_WALK_TILES) c.walked = Math.min(COACH_WALK_TILES, Math.round(((c.walked ?? 0) + moved) * 10) / 10);
  if (p.view) c.viewed = true;
  if (path().includes("repair") && c.hurt === undefined) c.hurt = damaged().length;
  placeDummy(c);
  for (const s of path()) if (!c.done.includes(s) && DONE[s](p, c)) c.done.push(s);
  if (path().every((s) => c.done.includes(s))) finish(p, c);
}
function finish(p: Player, c: CoachState) {
  c.off = true;
  delete c.dummy;
  sendTo(p, { type: "event", category: "milestone", text: "You have seen your first raid out. That is the start: the Guide (?) has the rest" });
}

// What only the player's messages show (index.ts).
export function noteCoach(p: Player, what: "troops" | CoachStep | "skip" | "off" | "restart") {
  if (what === "restart") {
    if (state.creative) return sendTo(p, { type: "event", category: "build", text: "The coach is for a normal game, not a creative one" });
    return startCoach(p);
  }
  const c = lifeOf(p).coach;
  if (!c || c.off) return;
  if (what === "off") {
    c.off = true;
    return void delete c.dummy;
  }
  const s = what === "skip" ? withClan(clanOf(p), () => current(c)) : what === "troops" || what === "books" || COACH_READ.includes(what) ? what : undefined;
  if (s && !c.done.includes(s)) c.done.push(s);
  shown.delete(c);
}

function nearestTree(p: Player) {
  const px = p.x / TILE_SIZE, py = p.y / TILE_SIZE, W = state.WORLD_TILES_X;
  let best: { x: number; y: number } | undefined, bestD = TREE_LOOK_TILES;
  for (const i of tileIndicesOf(TileType.Tree)) {
    const x = i % W, y = Math.floor(i / W), d = Math.hypot(x - px, y - py);
    if (d < bestD) (bestD = d), (best = { x, y });
  }
  return best;
}
type Shown = { coach?: CoachView; coachDummy?: [number, number] };
const LOOK_MS = 400, shown = new WeakMap<CoachState, { at: number; view: Shown }>();
// The hero's own snapshot (herolife.ts lifeSnapshot): the step shown now, and where the straw target stands. Looked at
// afresh a few times a second, and at once after the player did something (`now` in tests).
export function coachView(p: Player, now = false): Shown {
  const c = lifeOf(p).coach;
  if (!coachOn() || !c || c.off) return {};
  const was = shown.get(c);
  if (was && !now && Date.now() - was.at < LOOK_MS) return was.view;
  const view = withClan(clanOf(p), () => look(p, c));
  shown.set(c, { at: Date.now(), view });
  return view;
}
function look(p: Player, c: CoachState): Shown {
    if (!p.dead) step(p, c);
    const id = current(c), all = path();
    if (!id) return {};
    const view: CoachView = { id, n: all.indexOf(id) + 1, of: all.length };
    if (id === "gather") view.at = nearestTree(p);
    if (id === "repair") view.at = damaged()[0];
    if (id === "books" || id === "shift") { const t = state.progress.taverns?.[0]; if (t) view.at = { x: t.x, y: t.y }; }
    if (id === "fight") {
      view.count = [c.hits ?? 0, COACH_HITS];
      if (c.dummy) view.at = { x: c.dummy[0], y: c.dummy[1] };
    }
    if (id === "night" || id === "dawn") { const tc = clanTownCenters()[0]; if (tc) view.at = { x: tc.x, y: tc.y }; }
    if (id === "tavern") { const t = nearestTownTavern(); if (t) { view.at = { x: t.x, y: t.y }; view.place = t.town; } }
    if (!view.at) delete view.at;
    return { coach: view, ...(c.dummy ? { coachDummy: c.dummy } : {}) };
}

coachHooks.view = (p) => coachView(p);
coachHooks.target = (p) => {
  const c = lifeOf(p).coach, d = c && !c.off ? c.dummy : undefined;
  return d ? { x: (d[0] + 0.5) * TILE_SIZE, y: (d[1] + 0.5) * TILE_SIZE, hit: () => { c!.hits = Math.min(COACH_HITS, (c!.hits ?? 0) + 1); shown.delete(c!); } } : null;
};
coachHooks.dodged = (p) => { const c = lifeOf(p).coach; if (c && !c.off) c.dodged = true; };
