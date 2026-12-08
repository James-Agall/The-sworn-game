// News runners (QUEUE-ALL C6): a villager of yours with news you have not heard runs up and tells you, then goes back to
// what they were doing. One at a time for each hero, with a pause between.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import type { Colonist, Player } from "./types.js";
import { colonists, mobs, players, state } from "./state.js";
import { advanceAlongPath, findPath } from "./pathfinding.js";
import { isNightNow } from "./tiles.js";
import { COLONIST_SPEED } from "./constants.js";
import { markTold, tellingLine, tidingById, tidingsKnownBy, type Tiding } from "./tidings.js";
import { say } from "./village.js";
import { isCivilianKind } from "./colonists.js";
import { sendEvent } from "./construction.js";
import { sendJournal } from "./story.js";

export const RUN_RANGE_TILES = 25;
export const RUN_PAUSE_TICKS = TICK_RATE * 150;
export const RUN_GIVE_UP_TICKS = TICK_RATE * 40;
const ARRIVE_TILES = 2, DANGER_TILES = 8;

interface Run { hero: string; tidingId: number; until: number }
const runs = new Map<string, Run>(); // by colonist id
const lastRun = new Map<string, number>(); // by hero profile key
export function resetRunners() { runs.clear(); lastRun.clear(); }

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const tile = (e: { x: number; y: number }) => ({ x: Math.floor(e.x / TILE_SIZE), y: Math.floor(e.y / TILE_SIZE) });
const free = (c: Colonist) => !!c.person?.village && c.hp > 0 && isCivilianKind(c.kind) && !c.sheltering && !c.training && !c.callUp && !c.levyOf && !c.follow && !c.person.child;
const inDanger = (p: Player) => [...mobs.values()].some((m) => m.hp > 0 && !m.passive && dist(m, p) <= DANGER_TILES);
// Their pressing news this hero has not had from anyone.
const urgent = (c: Colonist, hero: string): Tiding | undefined => tidingsKnownBy(c).find((t) => !t.told.includes(hero) && t.kind !== "word");

// Once a second.
export function updateRunners() {
  for (const [id, r] of runs) if (r.until <= state.cycleTick || !colonists.has(id)) runs.delete(id);
  if (isNightNow()) return;
  for (const p of players.values()) {
    if (p.dead || p.interior) continue;
    const key = p.profileKey;
    if ([...runs.values()].some((r) => r.hero === key)) continue;
    if (state.cycleTick - (lastRun.get(key) ?? -RUN_PAUSE_TICKS) < RUN_PAUSE_TICKS || inDanger(p)) continue;
    let best: Colonist | undefined, news: Tiding | undefined, bestD = RUN_RANGE_TILES;
    for (const c of colonists.values()) {
      if ((c.clan ?? 0) !== (p.clan ?? 0) || !free(c)) continue;
      const d = dist(c, p);
      if (d > bestD) continue;
      const t = urgent(c, key);
      if (t) { best = c; news = t; bestD = d; }
    }
    if (!best || !news) continue;
    runs.set(best.id, { hero: key, tidingId: news.id, until: state.cycleTick + RUN_GIVE_UP_TICKS });
    lastRun.set(key, state.cycleTick);
  }
}

// Called from the colonist update; true while this colonist is running to someone.
export function newsStep(c: Colonist, dt: number): boolean {
  const r = runs.get(c.id);
  if (!r) return false;
  const p = [...players.values()].find((x) => x.profileKey === r.hero), t = tidingById(r.tidingId);
  if (!p || p.dead || p.interior || !t || t.told.includes(r.hero) || !free(c) || isNightNow()) { runs.delete(c.id); c.path = []; return false; }
  if (dist(c, p) <= ARRIVE_TILES) {
    runs.delete(c.id);
    c.path = [];
    c.state = "idle";
    markTold(t, r.hero);
    const line = tellingLine(t, c);
    say(c, line, p);
    sendEvent(p, "build", `${c.person!.name} runs up to you: "${line}"`);
    sendJournal(p);
    return true;
  }
  const goal = tile(p), end = c.path[c.path.length - 1];
  if (!end || Math.abs(end.x - goal.x) + Math.abs(end.y - goal.y) > 2) c.path = findPath(tile(c), goal) ?? [];
  if (!c.path.length) { runs.delete(c.id); return false; }
  advanceAlongPath(c, dt, COLONIST_SPEED * 1.3);
  c.state = "returning";
  return true;
}
