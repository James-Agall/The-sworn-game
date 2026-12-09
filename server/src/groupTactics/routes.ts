// Route helpers for the manoeuvre tactics (flank, pincer, target the archers, hold the choke): the enemy line's frame
// and a BOUNDED path check. Only run when a tactic is picked or a flank is sent, never per tick: each leg is a
// tile search confined to a box round its two ends (ROUTE_BOX_MARGIN_TILES), so it cannot flood the map.
import { TILE_SIZE } from "@colony/shared/protocol";
import { findPath, isWalkableTile } from "../pathfinding.js";
import { tileOfPixel, tileToPixelCenter } from "../tiles.js";
import type { EnemyUnit } from "../types.js";

export const ROUTE_BOX_MARGIN_TILES = 6;
// Tiles within this (Chebyshev) of an enemy soldier count as blocked: the route goes round the line, not through it.
const ROUTE_ENEMY_CLEARANCE_TILES = 1;

type P = { x: number; y: number };

// The enemy line as seen from (cx, cy): its centroid, the unit vector toward it (dx, dy), the lateral axis (lx, ly),
// its lateral extent (lo..hi) and its depth (back), all in pixels.
export interface LineFrame {
  ex: number; ey: number; dl: number; dx: number; dy: number; lx: number; ly: number; lo: number; hi: number; back: number;
  lat: (p: P) => number;
  dep: (p: P) => number;
}
export function lineFrame(soldiers: readonly EnemyUnit[], cx: number, cy: number): LineFrame {
  const ex = soldiers.reduce((s, u) => s + u.x, 0) / soldiers.length;
  const ey = soldiers.reduce((s, u) => s + u.y, 0) / soldiers.length;
  const dl = Math.hypot(ex - cx, ey - cy) || 1;
  const dx = (ex - cx) / dl;
  const dy = (ey - cy) / dl;
  const lx = -dy;
  const ly = dx;
  const lat = (p: P) => (p.x - ex) * lx + (p.y - ey) * ly;
  const dep = (p: P) => (p.x - ex) * dx + (p.y - ey) * dy;
  let lo = Infinity, hi = -Infinity, back = -Infinity;
  for (const u of soldiers) {
    lo = Math.min(lo, lat(u));
    hi = Math.max(hi, lat(u));
    back = Math.max(back, dep(u));
  }
  return { ex, ey, dl, dx, dy, lx, ly, lo, hi, back, lat, dep };
}

export function walkableAt(p: P): boolean {
  const t = tileOfPixel(p.x, p.y);
  return isWalkableTile(t.x, t.y);
}

export function centroid(list: readonly P[]): P {
  let x = 0, y = 0;
  for (const p of list) {
    x += p.x / list.length;
    y += p.y / list.length;
  }
  return { x, y };
}

// Whether a walker at `from` can get through every waypoint in turn, keeping clear of the enemy soldiers.
export function routeOpen(from: P, waypoints: readonly P[], soldiers: readonly P[]): boolean {
  const near = new Set<number>();
  for (const u of soldiers) {
    const t = tileOfPixel(u.x, u.y);
    for (let dy = -ROUTE_ENEMY_CLEARANCE_TILES; dy <= ROUTE_ENEMY_CLEARANCE_TILES; dy++) {
      for (let dx = -ROUTE_ENEMY_CLEARANCE_TILES; dx <= ROUTE_ENEMY_CLEARANCE_TILES; dx++) near.add((t.x + dx) * 65536 + t.y + dy);
    }
  }
  let a = tileOfPixel(from.x, from.y);
  for (const w of waypoints) {
    const b = tileOfPixel(w.x, w.y);
    const x0 = Math.min(a.x, b.x) - ROUTE_BOX_MARGIN_TILES, x1 = Math.max(a.x, b.x) + ROUTE_BOX_MARGIN_TILES;
    const y0 = Math.min(a.y, b.y) - ROUTE_BOX_MARGIN_TILES, y1 = Math.max(a.y, b.y) + ROUTE_BOX_MARGIN_TILES;
    const s = a;
    const blocked = (x: number, y: number) => {
      if (x < x0 || x > x1 || y < y0 || y > y1) return true;
      // The leg's own start may stand in the press of the fight.
      if (Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) <= 2) return false;
      return near.has(x * 65536 + y);
    };
    if (!findPath(a, b, blocked)) return false;
    a = b;
  }
  return true;
}


// The walkable tile nearest (within `search` tiles of) `tiles` tiles back from (cx, cy), away from (ex, ey); else
// the group's own centre. Rally points, a feigned retreat's trap, a band waiting for dark.
export function pointBehind(cx: number, cy: number, ex: number, ey: number, tiles: number, search = 3): P {
  const dl = Math.hypot(cx - ex, cy - ey) || 1;
  const back = tiles * TILE_SIZE;
  const t = tileOfPixel(cx + ((cx - ex) / dl) * back, cy + ((cy - ey) / dl) * back);
  for (let r = 0; r <= search; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !isWalkableTile(t.x + dx, t.y + dy)) continue;
        return tileToPixelCenter({ x: t.x + dx, y: t.y + dy });
      }
    }
  }
  return { x: cx, y: cy };
}

// One walkable tile each round `at` (nearest first, every tile once), for members holding a spot together.
export function spreadPosts(at: P, ids: readonly string[], maxRing = 4): Map<string, P> {
  const out = new Map<string, P>();
  const c = tileOfPixel(at.x, at.y);
  let i = 0;
  for (let r = 0; r <= maxRing && i < ids.length; r++) {
    for (let dy = -r; dy <= r && i < ids.length; dy++) {
      for (let dx = -r; dx <= r && i < ids.length; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !isWalkableTile(c.x + dx, c.y + dy)) continue;
        out.set(ids[i++], tileToPixelCenter({ x: c.x + dx, y: c.y + dy }));
      }
    }
  }
  for (; i < ids.length; i++) out.set(ids[i], at);
  return out;
}
