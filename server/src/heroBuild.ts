// heroBuild.ts (Q5.12): the hero lends a hand at a construction site: E held beside one adds work to it like a builder's,
// quicker with the Building skill, slower when tired or freezing. It teaches Building and costs energy as felling does.
import { TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import type { HeroWork } from "@colony/shared/herolife";
import { clanIdAt } from "./clans.js";
import { constructionSites } from "./state.js";
import { anchorOfTile, resourceKey } from "./tiles.js";
import type { ConstructionSiteState, Player } from "./types.js";

export interface BuildJob { key: string; ticks: number }
const LESSON_TICKS = 3 * TICK_RATE;

// The own site touching the hero's tile: the faced one first, then the nearest.
export function siteBesideHero(p: Player, faced?: { x: number; y: number }): { key: string; site: ConstructionSiteState } | null {
  const mx = Math.floor(p.x / TILE_SIZE), my = Math.floor(p.y / TILE_SIZE);
  let best: { key: string; site: ConstructionSiteState; d: number } | null = null;
  for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx + 1; x++) {
    const a = anchorOfTile(x, y), key = resourceKey(a.x, a.y), site = constructionSites.get(key);
    if (!site || clanIdAt(site.tx, site.ty) !== (p.clan ?? 0)) continue;
    const d = faced && faced.x === x && faced.y === y ? -1 : Math.hypot((x + 0.5) * TILE_SIZE - p.x, (y + 0.5) * TILE_SIZE - p.y);
    if (!best || d < best.d) best = { key, site, d };
  }
  return best;
}

// One tick of it at `rate` builders. "stop": out of reach or finished; "lesson": three more seconds of work are done.
export function stepHeroBuild(p: Player, job: BuildJob, rate: number): "stop" | "lesson" | "" {
  const site = constructionSites.get(job.key);
  if (!site || site.progress >= site.totalTicks || !besideStill(p, job.key)) return "stop";
  site.progress = Math.min(site.totalTicks, site.progress + rate);
  return ++job.ticks % LESSON_TICKS === 0 ? "lesson" : "";
}
function besideStill(p: Player, key: string): boolean {
  const mx = Math.floor(p.x / TILE_SIZE), my = Math.floor(p.y / TILE_SIZE);
  for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx + 1; x++) {
    const a = anchorOfTile(x, y);
    if (resourceKey(a.x, a.y) === key) return true;
  }
  return false;
}

export function heroBuildSnapshot(job: BuildJob): { label: string; p: number; work: HeroWork } | undefined {
  const site = constructionSites.get(job.key);
  if (!site) return undefined;
  const p = Math.round(100 * Math.min(1, site.progress / site.totalTicks)) / 100;
  return { label: "Building", p, work: { act: "build", tx: site.tx, ty: site.ty } };
}
