// Q3.0d river systems and coast (worldgen version 26+, region worlds of 128+ tiles). A world mixes three kinds of
// country: a coast with open sea along one map edge, river-rich lowlands, and hills inland (one half of them dry).
// The plan works on a coarse grid (WATER_CELL tiles a cell): an elevation field rises away from the sea, a
// priority flood from the sea and the lakes gives every land cell one downstream neighbour (no pits), and the rain
// each cell gathers flows down that tree. Cells that gather enough rain are river: they start at a spring or in the
// hills, join and widen downstream, and always end in a lake or the sea. waterTiles() draws the plan onto the tile
// grid (per-tile WaterKind); the coarse cells keep each river's flow direction (waterFlowAt) for shores, currents
// and wading (Q3.0e/f). Everything here is a pure function of (width, height, seed): no Math.random.
import { TileType, isBridgeTile, isWaterTile } from './protocol.js';
export const WATER_CELL = 8;
export enum WaterKind { None = 0, Stream = 1, River = 2, BigRiver = 3, Lake = 4, Sea = 5 }
export type Country = 'coast' | 'lowland' | 'hills' | 'sea';
const COUNTRIES: Country[] = ['coast', 'lowland', 'hills', 'sea'];
// Flow directions 1..8 (0 = still water or land), clockwise from east.
export const FLOW_DIRS: readonly [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
// Rain (wetness-weighted cells) a cell must gather to be a stream / river / big river.
const STREAM_AT = 22, RIVER_AT = 80, BIG_RIVER_AT = 300;
// A river cell falling at least this steeply (see `fast` in planWater) is white water.
const FAST_SLOPE = 2.5;
// Start clearing: no river or lake within this many tiles of the home start (its protected radius is 20).
const START_CLEAR = 34;

export interface WaterPlan {
 width: number; height: number; cell: number; cols: number; rows: number;
 coast: 'N' | 'E' | 'S' | 'W';
 kind: Uint8Array;      // per coarse cell: WaterKind (lake / sea: its centre tile is lake / sea)
 dir: Uint8Array;       // per coarse cell: flow direction 1..8 toward `down` (river cells), else 0
 down: Int32Array;      // per coarse cell: downstream cell, -1 for sea / lake / unrouted
 acc: Float32Array;     // per coarse cell: rain gathered
 country: Uint8Array;   // per coarse cell: index into COUNTRIES
 dry: Uint8Array;       // per coarse cell: 1 = the dry hills (no springs)
 fast: Uint8Array;      // per coarse cell: 1 = white water (a river cell on a steep drop)
 lakes: { x: number; y: number; r: number; k: number }[];
 seaAt(x: number, y: number): boolean;
 lakeAt(x: number, y: number): boolean;
 coastDistance(x: number, y: number): number; // 0 at the sea edge of the map .. 1 at the far edge
 seaReach: number;                            // no sea tile lies further than this coastDistance
}

// The plan as stored in a RegionPlan (JSON-friendly): one character per coarse cell, kind * 9 + dir; fast lists the
// white-water cells (Q3.0e; missing in Q3.0d saves and where there is none).
export interface WaterSummary { cell: number; cols: number; rows: number; coast: 'N' | 'E' | 'S' | 'W'; cells: string; fast?: number[] }
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function hash(x: number, y: number, s: number): number {
 let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 0x27d4eb2d);
 h = Math.imul(h ^ (h >>> 13), 1274126177);
 return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, s: number): number {
 const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
 const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
 const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
 return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// Fractal noise in -1..1.
function fbm(x: number, y: number, s: number, octaves = 3): number {
 let sum = 0, amp = 1, norm = 0;
 for (let o = 0; o < octaves; o++) { sum += noise(x, y, s + o * 101) * amp; norm += amp; amp *= .5; x *= 2; y *= 2; }
 return (sum / norm - .5) * 2;
}

export function planWater(width: number, height: number, seed: number): WaterPlan {
 const s = (seed ^ 0x5bd1e995) >>> 0;
 const C = WATER_CELL, cols = Math.ceil(width / C), rows = Math.ceil(height / C), n = cols * rows;
 const coast = (['N', 'E', 'S', 'W'] as const)[Math.floor(hash(1, 2, s) * 4)];
 const deep = coast === 'N' || coast === 'S' ? height : width, along = coast === 'N' || coast === 'S' ? width : height;
 // u: 0 at the sea edge .. 1 at the far edge; v: position along the coast, 0..1.
 const u = (x: number, y: number) => (coast === 'N' ? y : coast === 'S' ? height - 1 - y : coast === 'W' ? x : width - 1 - x) / deep;
 const v = (x: number, y: number) => (coast === 'N' || coast === 'S' ? x : y) / along;
 const scale = Math.max(width, height);
 // The sea: a band about 12% of the map deep (up to .347 at the deepest bay) with bays and headlands, and a ragged edge.
 const depth = (x: number, y: number) => .12 + .15 * fbm(v(x, y) * 2.2, .5, s + 11, 3);
 const seaAt = (x: number, y: number) => u(x, y) < .347 && u(x, y) + .07 * fbm(x / scale * 5, y / scale * 5, s + 13, 3) + .007 * fbm(x / 20, y / 20, s + 15, 2) < depth(x, y);
 // Countries use a warped distance from the coast so their borders wander.
 const warped = (x: number, y: number) => u(x, y) + .13 * fbm(x / scale * 3, y / scale * 3, s + 17, 3) + .04 * fbm(x / scale * 12, y / scale * 12, s + 18, 2);
 const dryLow = hash(3, 4, s) < .5;
 const dryAt = (x: number, y: number) => { const t = v(x, y) + .35 * fbm(x / scale * 2.5, y / scale * 2.5, s + 19, 3) + .06 * fbm(x / scale * 10, y / scale * 10, s + 20, 2); return dryLow ? t < .5 : t > .5; };
 const cx0 = Math.floor(width / 2), cy0 = Math.floor(height / 2);
 const kind = new Uint8Array(n), country = new Uint8Array(n), dry = new Uint8Array(n), blocked = new Uint8Array(n);
 const elev = new Float32Array(n), rain = new Float32Array(n);
 for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
  const c = cy * cols + cx, x = Math.min(width - 1, cx * C + C / 2), y = Math.min(height - 1, cy * C + C / 2);
  const w = warped(x, y), d = depth(x, y);
  if (seaAt(x, y)) { kind[c] = WaterKind.Sea; country[c] = 3; }
  else country[c] = w < d + .13 ? 0 : w > .68 ? 2 : 1;
  dry[c] = country[c] === 2 && dryAt(x, y) ? 1 : 0;
  blocked[c] = Math.hypot(x - cx0, y - cy0) < START_CLEAR ? 1 : 0;
  elev[c] = w + .06 * fbm(x / scale * 6, y / scale * 6, s + 23, 3) + .02 * fbm(x / 70, y / 70, s + 27, 2) + (w > .68 ? (w - .68) * 1.2 + .05 * fbm(x / scale * 14, y / scale * 14, s + 25, 2) : 0) + hash(cx, cy, s + 29) * .004;
  const wet = country[c] === 3 ? 0 : dry[c] ? 0 : country[c] === 0 ? .75 : country[c] === 2 ? .85 : 1;
  rain[c] = blocked[c] ? 0 : wet * (.75 + .5 * noise(x / 60, y / 60, s + 31));
 }
 // Lakes: round-ish basins in the lowlands and wet hills, away from the sea, the start and each other.
 const lakes: WaterPlan['lakes'] = [];
 const want = Math.max(1, Math.round(width * height / (1024 * 1024) * 7));
 const maxR = Math.max(9, Math.min(24, Math.floor(scale / 14)));
 for (let attempt = 0; attempt < 400 && lakes.length < want; attempt++) {
  const r = Math.round(maxR * (.5 + .5 * hash(attempt, 7, s + 37)));
  const x = Math.floor(r + 6 + hash(attempt, 1, s + 41) * (width - 2 * r - 12)), y = Math.floor(r + 6 + hash(attempt, 2, s + 41) * (height - 2 * r - 12));
  const w = warped(x, y);
  if (w < depth(x, y) + .16 || w > .9 || country[Math.floor(y / C) * cols + Math.floor(x / C)] === 2 && dryAt(x, y)) continue;
  if (Math.hypot(x - cx0, y - cy0) < START_CLEAR + 10 + r * 1.3) continue;
  if (lakes.some(l => Math.hypot(l.x - x, l.y - y) < l.r * 1.3 + r * 1.3 + 40)) continue;
  lakes.push({ x, y, r, k: .7 + .6 * hash(attempt, 3, s + 43) });
 }
 const lakeAt = (x: number, y: number) => {
  for (const l of lakes) {
   const dx = (x - l.x) / (l.r * 1.3), dy = (y - l.y) / (l.r * 1.3);
   if (dx * dx + dy * dy > 1) continue;
   if (Math.hypot((x - l.x) / l.k, (y - l.y) * l.k) / l.r + .28 * fbm(x / 9, y / 9, s + 47, 2) < 1) return true;
  }
  return false;
 };
 for (let c = 0; c < n; c++) if (kind[c] !== WaterKind.Sea) {
  const x = Math.min(width - 1, (c % cols) * C + C / 2), y = Math.min(height - 1, Math.floor(c / cols) * C + C / 2);
  if (lakeAt(x, y)) { kind[c] = WaterKind.Lake; rain[c] = 0; }
 }
 // Priority flood from every sea and lake cell: each land cell drains to the neighbour it was reached from.
 // The start's cells are reached but never drain anything (rivers go round the home start).
 const down = new Int32Array(n).fill(-1), order: number[] = [], seen = new Uint8Array(n);
 const heapP: number[] = [], heapC: number[] = [], heapS: number[] = [];
 let seq = 0;
 const less = (a: number, b: number) => heapP[a] < heapP[b] || heapP[a] === heapP[b] && heapS[a] < heapS[b];
 const swap = (a: number, b: number) => { [heapP[a], heapP[b]] = [heapP[b], heapP[a]]; [heapC[a], heapC[b]] = [heapC[b], heapC[a]]; [heapS[a], heapS[b]] = [heapS[b], heapS[a]]; };
 const push = (p: number, c: number) => {
  let i = heapP.length; heapP.push(p); heapC.push(c); heapS.push(seq++);
  while (i > 0) { const up = (i - 1) >> 1; if (!less(i, up)) break; swap(i, up); i = up; }
 };
 const pop = () => {
  const c = heapC[0], p = heapP[0], last = heapP.length - 1;
  swap(0, last); heapP.pop(); heapC.pop(); heapS.pop();
  let i = 0;
  for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heapP.length && less(l, m)) m = l; if (r < heapP.length && less(r, m)) m = r; if (m === i) break; swap(i, m); i = m; }
  return [c, p];
 };
 const fill = Float32Array.from(elev);
 for (let c = 0; c < n; c++) if (kind[c] === WaterKind.Sea || kind[c] === WaterKind.Lake) { seen[c] = 1; push(elev[c], c); }
 // A world with no sea cell (never on a 128+ map) still routes: its far-edge cells drain off the map.
 if (!heapP.length) for (let c = 0; c < cols; c++) { seen[c] = 1; push(elev[c], c); }
 while (heapP.length) {
  const [c, p] = pop();
  order.push(c);
  if (blocked[c] && kind[c] === WaterKind.None) continue;
  const cx = c % cols, cy = Math.floor(c / cols);
  for (let d = 1; d <= 8; d++) {
   const nx = cx + FLOW_DIRS[d][0], ny = cy + FLOW_DIRS[d][1];
   if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
   const m = ny * cols + nx;
   if (seen[m]) continue;
   seen[m] = 1; down[m] = c;
   fill[m] = Math.max(elev[m], p + 1e-5 + hash(nx, ny, s + 53) * 1e-3);
   push(fill[m], m);
  }
 }
 // Off the flooded flats, a cell drains to its steepest lower neighbour (by filled level, so still no pits).
 for (let c = 0; c < n; c++) {
  if (down[c] < 0 || kind[c] !== WaterKind.None || fill[c] > elev[c] + 1e-4) continue;
  const cx = c % cols, cy = Math.floor(c / cols);
  let best = down[c], bestSlope = (fill[c] - fill[best]) / Math.hypot((best % cols) - cx, Math.floor(best / cols) - cy);
  for (let d = 1; d <= 8; d++) {
   const nx = cx + FLOW_DIRS[d][0], ny = cy + FLOW_DIRS[d][1];
   if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
   const m = ny * cols + nx;
   if (blocked[m] && kind[m] === WaterKind.None || fill[m] >= fill[c]) continue;
   const slope = (fill[c] - fill[m]) / (d % 2 ? 1 : Math.SQRT2);
   if (slope > bestSlope) { bestSlope = slope; best = m; }
  }
  down[c] = best;
 }
 // Cells only the start's ring could reach drain through it after all (none on a normal map).
 for (let c = 0; c < n; c++) if (!seen[c]) { seen[c] = 1; order.push(c); }
 const acc = new Float32Array(n);
 for (let k = order.length - 1; k >= 0; k--) {
  const c = order[k];
  acc[c] += rain[c];
  if (down[c] >= 0 && kind[c] === WaterKind.None) acc[down[c]] += acc[c];
 }
 const dir = new Uint8Array(n);
 for (let c = 0; c < n; c++) {
  if (kind[c] !== WaterKind.None || down[c] < 0 || blocked[c] || acc[c] < STREAM_AT) continue;
  kind[c] = acc[c] >= BIG_RIVER_AT ? WaterKind.BigRiver : acc[c] >= RIVER_AT ? WaterKind.River : WaterKind.Stream;
  const dx = (down[c] % cols) - (c % cols), dy = Math.floor(down[c] / cols) - Math.floor(c / cols);
  dir[c] = FLOW_DIRS.findIndex(([fx, fy]) => fx === dx && fy === dy);
 }
 // White water: a river cell whose level drops steeply to its downstream cell. The slope is measured in map depths
 // per map depth (1 = the plain's usual fall to the sea), so the same country has rapids at every map size.
 const fast = new Uint8Array(n);
 for (let c = 0; c < n; c++) {
  if (!dir[c]) continue;
  const slope = (fill[c] - fill[down[c]]) * (deep / C) / (dir[c] % 2 ? 1 : Math.SQRT2);
  if (slope >= FAST_SLOPE) fast[c] = 1;
 }
 return { width, height, cell: C, cols, rows, coast, kind, dir, down, acc, country, dry, fast, lakes, seaAt, lakeAt, coastDistance: u, seaReach: .347 };
}

export function countryName(i: number): Country { return COUNTRIES[i] ?? 'lowland'; }

// A river cell's point on the tile grid: its centre, nudged so rivers do not run on a lattice.
function riverPoint(p: WaterPlan, c: number): [number, number] {
 const cx = c % p.cols, cy = Math.floor(c / p.cols), C = p.cell;
 if (p.kind[c] === WaterKind.Sea || p.kind[c] === WaterKind.Lake) return [cx * C + C / 2, cy * C + C / 2];
 return [cx * C + C / 2 + (hash(cx, cy, 71) - .5) * 4.5, cy * C + C / 2 + (hash(cx, cy, 73) - .5) * 4.5];
}
// River half-width in tiles for the rain a cell gathers.
function riverRadius(acc: number): number {
 if (acc >= BIG_RIVER_AT) return Math.min(3.2, 2 + Math.log2(acc / BIG_RIVER_AT) * .45);
 if (acc >= RIVER_AT) return 1 + Math.min(.45, (acc - RIVER_AT) / (BIG_RIVER_AT - RIVER_AT) * .45);
 return .5;
}

// The plan drawn onto tiles: per tile WaterKind (None for land). Rivers are thick polylines from each river cell's
// point to its downstream cell's point (a lake / sea cell's centre tile is always lake / sea), so a river has no gap
// from its first cell to the lake or sea. Every step is 4-connected, so streams one tile wide join edge to edge.
export function waterTiles(p: WaterPlan): Uint8Array {
 const { width: W, height: H } = p, out = new Uint8Array(W * H);
 for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p.seaAt(x, y)) out[y * W + x] = WaterKind.Sea;
 for (const l of p.lakes) {
  const R = Math.ceil(l.r * 1.3) + 1;
  for (let y = Math.max(0, l.y - R); y <= Math.min(H - 1, l.y + R); y++) for (let x = Math.max(0, l.x - R); x <= Math.min(W - 1, l.x + R); x++)
   if (!out[y * W + x] && p.lakeAt(x, y)) out[y * W + x] = WaterKind.Lake;
 }
 const put = (x: number, y: number, k: number) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = y * W + x;
  if (out[i] < k) out[i] = k;
 };
 const stamp = (x: number, y: number, r: number, k: number) => {
  if (r <= .5) { put(Math.floor(x), Math.floor(y), k); return; }
  for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++)
   if (Math.hypot(xx + .5 - x, yy + .5 - y) <= r) put(xx, yy, k);
 };
 const line = (ax: number, ay: number, bx: number, by: number, r: number, k: number) => {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * (r > .5 ? 2 : 4)));
  let lx = Math.floor(ax), ly = Math.floor(ay);
  for (let t = 0; t <= steps; t++) {
   const x = ax + (bx - ax) * t / steps, y = ay + (by - ay) * t / steps, tx = Math.floor(x), ty = Math.floor(y);
   // A diagonal step also fills the corner, so a one-tile stream stays edge-connected.
   if (tx !== lx && ty !== ly) stamp(tx + .5, ly + .5, r, k);
   stamp(x, y, r, k);
   lx = tx; ly = ty;
  }
 };
 for (let c = 0; c < p.kind.length; c++) {
  const k = p.kind[c];
  if (k < WaterKind.Stream || k > WaterKind.BigRiver) continue;
  const d = p.down[c], [ax, ay] = riverPoint(p, c), [bx, by] = riverPoint(p, d), r = riverRadius(p.acc[c]);
  // A bend: the midpoint is pushed sideways a little, the same for every river through these two cells.
  const len = Math.hypot(bx - ax, by - ay), off = (hash(c, d, 79) - .5) * len * .45;
  const mx = (ax + bx) / 2 - (by - ay) / len * off, my = (ay + by) / 2 + (bx - ax) / len * off;
  line(ax, ay, mx, my, r, k); line(mx, my, bx, by, r, k);
 }
 return out;
}

export function summariseWater(p: WaterPlan): WaterSummary {
 let cells = '';
 const fast: number[] = [];
 for (let c = 0; c < p.kind.length; c++) { cells += ALPHABET[p.kind[c] * 9 + p.dir[c]]; if (p.fast[c]) fast.push(c); }
 return { cell: p.cell, cols: p.cols, rows: p.rows, coast: p.coast, cells, ...(fast.length ? { fast } : {}) };
}

// The river cell a tile's water comes from: the river cell it lies in or, failing that, the nearest river cell around
// it (river tiles spill a few tiles past their cell); -1 for none.
function riverCellNear(w: WaterSummary, x: number, y: number): number {
 const cx = Math.floor(x / w.cell), cy = Math.floor(y / w.cell);
 let best = -1, bestD = Infinity;
 for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
  const nx = cx + dx, ny = cy + dy;
  if (nx < 0 || ny < 0 || nx >= w.cols || ny >= w.rows) continue;
  if (!(ALPHABET.indexOf(w.cells[ny * w.cols + nx]) % 9)) continue;
  const d = Math.hypot((nx + .5) * w.cell - x, (ny + .5) * w.cell - y);
  if (d < bestD) { bestD = d; best = ny * w.cols + nx; }
 }
 return best;
}

// Flow direction at a tile ([dx, dy] steps, [0, 0] for still water or land), from riverCellNear.
export function waterFlowAt(w: WaterSummary, x: number, y: number): readonly [number, number] {
 const c = riverCellNear(w, x, y);
 return FLOW_DIRS[c < 0 ? 0 : ALPHABET.indexOf(w.cells[c]) % 9];
}

// Q3.0e white water: true where a tile's river (riverCellNear) runs down a steep drop. Q3.0f pushes waders there
// along waterFlowAt and hurts them a little.
const fastSets = new WeakMap<WaterSummary, Set<number>>();
export function waterFastAt(w: WaterSummary, x: number, y: number): boolean {
 if (!w.fast?.length) return false;
 let set = fastSets.get(w);
 if (!set) fastSets.set(w, set = new Set(w.fast));
 return set.has(riverCellNear(w, x, y));
}

// The WaterKind of a coarse cell in a stored summary.
export function waterCellKind(w: WaterSummary, cx: number, cy: number): WaterKind {
 return Math.floor(ALPHABET.indexOf(w.cells[cy * w.cols + cx]) / 9);
}

// ---- Q3.0f crossing water ----
// How deep a tile's water is, read from the tiles round it (nothing is stored, so a bridge built or a moat dug changes
// it at once). Every lake, river and pond has a shallow band along its banks: WADE_BAND tiles wide in a stream, small
// river or pond (so a small river, at most 4 tiles wide, is shallow all across), one tile at the edge of a big river or
// a lake. Their middle is deep, the sea is deep from its shore. A big river has a ford where it begins (fordAt): there
// it is shallow all across. Server movement and collision, unit paths and the speeds the client predicts with (the
// server sends each hero's speed) all read this one function.
export enum WaterDepth { Land = 0, Shallow = 1, Deep = 2 }
export const WADE_BAND = 2;
// Speed while wading, times the walking speed: still water (a lake or pond edge), and on a river by heading against the
// current: with it, across it, against it (in between, by the angle).
export const WADE_STILL = .55, WADE_DOWNSTREAM = .7, WADE_ACROSS = .5, WADE_UPSTREAM = .4;
// White water (waterFastAt) carries a wader downstream at this many pixels a second and hurts WHITE_WATER_DAMAGE hp a
// second, never below WHITE_WATER_HP_FLOOR of full health (a wader is knocked about, not drowned).
export const WHITE_WATER_PUSH = 36, WHITE_WATER_DAMAGE = 1, WHITE_WATER_HP_FLOOR = .25;

// A bank: dry ground. Bridges and a moat are not one. A tile becoming or ceasing to be a bank changes the depth of water
// up to WADE_BAND tiles off (server chunks.ts setTile tells the paths cached beside it).
export const isWaterBank = (t: number) => t >= 0 && !isWaterTile(t) && !isBridgeTile(t) && t !== TileType.Drawbridge && t !== TileType.Moat;
const bank = isWaterBank;
// Q3.0h route costs, in plain tiles' walking time on top of the wading speed: stepping into the water at all (a bridge or a
// road round it is taken when it is less than this much further), and each tile of white water (crossed only where
// there is no other way).
export const WADE_ENTRY_TILES = 3, WHITE_WATER_TILES = 25;
// tileAt: the tile at (x, y), -1 off the map. water: the world's summary (its fords), if it has one.
export function waterDepthAt(tileAt: (x: number, y: number) => number, x: number, y: number, water?: WaterSummary): WaterDepth {
 const t = tileAt(x, y);
 if (!isWaterTile(t)) return WaterDepth.Land;
 if (t === TileType.SeaWater) return WaterDepth.Deep;
 if (t === TileType.DeepWater && water && fordAt(water, x + .5, y + .5)) return WaterDepth.Shallow;
 const band = t === TileType.Water ? WADE_BAND : 1;
 for (let dy = -band; dy <= band; dy++) for (let dx = -band; dx <= band; dx++)
  if ((dx || dy) && bank(tileAt(x + dx, y + dy))) return WaterDepth.Shallow;
 return WaterDepth.Deep;
}

// Fords: the first cell of each big river (no big river flows into it), where it is narrowest. Tile coordinates.
const fordSets = new WeakMap<WaterSummary, Set<number>>();
export function fordAt(w: WaterSummary, x: number, y: number): boolean {
 let set = fordSets.get(w);
 if (!set) {
  fordSets.set(w, set = new Set());
  const code = (c: number) => ALPHABET.indexOf(w.cells[c]);
  for (let c = 0; c < w.cells.length; c++) {
   if (Math.floor(code(c) / 9) !== WaterKind.BigRiver) continue;
   const cx = c % w.cols, cy = Math.floor(c / w.cols);
   let fed = false;
   for (let d = 1; d <= 8 && !fed; d++) {
    const nx = cx + FLOW_DIRS[d][0], ny = cy + FLOW_DIRS[d][1];
    if (nx < 0 || ny < 0 || nx >= w.cols || ny >= w.rows) continue;
    const m = code(ny * w.cols + nx), [fx, fy] = FLOW_DIRS[m % 9];
    fed = Math.floor(m / 9) === WaterKind.BigRiver && nx + fx === cx && ny + fy === cy;
   }
   if (!fed) set.add(c);
  }
 }
 return set.size > 0 && set.has(riverCellNear(w, x, y));
}

// Wading speed factor for a heading (hx, hy) through water flowing along `flow` (waterFlowAt; [0, 0] still water).
// No heading: the still-water factor.
export function wadeSpeedMult(flow: readonly [number, number], hx: number, hy: number): number {
 const fl = Math.hypot(flow[0], flow[1]), hl = Math.hypot(hx, hy);
 if (!fl || !hl) return WADE_STILL;
 const a = (flow[0] * hx + flow[1] * hy) / (fl * hl);
 return a >= 0 ? WADE_ACROSS + a * (WADE_DOWNSTREAM - WADE_ACROSS) : WADE_ACROSS + a * (WADE_ACROSS - WADE_UPSTREAM);
}
