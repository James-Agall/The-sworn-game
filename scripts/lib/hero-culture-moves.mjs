// The culture's helmet, cloak and mantle on the painted hero moves (client/public/hero-sprites/extra). The head is found by
// laying the plate outfit's upright head on each drawing, turned until it fits; the same turn then carries the new head.
// Nothing here is a rig: the results are finished pictures, and the game gets only the pixels that differ.
import { readPNG } from "./png.mjs";
import { cloak, mantle } from "./hero-culture.mjs";

// [how far the body leans forward in degrees (the cloak follows the back), cloak length]. Drawn head turns are searched
// near `turn`; `hands` are circles that stay in front of the head. The roll has no head to dress.
export const MOVES = {
  fall0: [4, 50, { turn: -30 }], fall1: [26, 42], fall2: [52, 42], fall3: [74, 40, { turn: 20 }], fall4: [88, 40, { at: [188, 148], turn: 100 }],
  rise0: [62, 40], rise1: [44, 42, { at: [171, 113] }], rise2: [30, 44], rise3: [0, 50],
  dodge0: [46, 42], dodge1: [70, 40], dodge2: null, dodge3: [22, 44], dodge4: [0, 50],
  kick0: [5, 50], kick1: [6, 50], kick2: [6, 50], kick3: [2, 50],
  cast0: [5, 50], cast1: [6, 50], cast2: [4, 50, { hands: [[135, 87, 9], [136, 98, 8], [173, 91, 8], [170, 102, 8]] }], cast3: [12, 48], cast4: [26, 44], cast5: [0, 50],
  build0: [2, 50], build1: [4, 50], build2: [4, 50, { hands: [[146, 86, 7], [142, 96, 7], [140, 105, 7]] }], build3: [14, 48], build4: [40, 42], build5: [6, 50],
  gather0: [30, 44], gather1: [36, 42], gather2: [30, 42], gather3: [18, 46], gather4: [0, 50],
};
const W = 320, H = 256, HEAD = [122, 87], lum = (d, p) => d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11;
// The head's place in an upright body (library coordinates, 256 wide).
const inHead = (x, y) => x >= 104 && x <= 139 && y >= 68 && (y <= 96 || (y <= 99 && x >= 116) || (y <= 101 && x >= 122));
const turned = (x, y, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

// Where the head of `name` is and how it is turned: [x, y, degrees].
const found = new Map();
export function headOf(game, name) {
  const spec = MOVES[name];
  if (!spec) return null;
  if (found.has(name)) return found.get(name);
  const opt = spec[2] ?? {}, im = readPNG(`${game}/client/public/hero-sprites/extra/t3-${name}.png`), t = readPNG(`${game}/client/public/hero-sprites/extra/t3-gather4.png`);
  // The upright drawing's own head: its box top centre fixes the middle.
  const top = (q) => { for (let y = 40; y < H; y++) { let n = 0, sx = 0; for (let x = 0; x < W; x++) if (q.data[(y * W + x) * 4 + 3] > 200) { n++; sx += x; } if (n > 6) return [sx / n, y]; } };
  const [tx, ty] = top(t), cx = Math.round(tx) + 1, cy = ty + 14, pts = [];
  for (let y = -13; y <= 13; y += 1) for (let x = -15; x <= 15; x += 1) if (Math.hypot(x, y) < 15) pts.push([x, y, lum(t.data, ((cy + y) * W + cx + x) * 4), t.data[((cy + y) * W + cx + x) * 4 + 3]]);
  let best = [1e18];
  const near = opt.turn ?? 0, [x0, x1, y0, y1] = opt.at ? [opt.at[0] - 12, opt.at[0] + 12, opt.at[1] - 10, opt.at[1] + 10] : [100, 200, 60, 150];
  const score = (X, Y, a, step, cap) => { let e = 0; for (let i = 0; i < pts.length && e < cap; i += step) { const [x, y, v, al] = pts[i], [u, w] = turned(x, y, a), px = Math.round(X + u), py = Math.round(Y + w), p = (py * W + px) * 4, b = py >= 0 && py < H ? im.data[p + 3] : 0; e += al > 128 ? (b > 128 ? Math.min(6000, (lum(im.data, p) - v) ** 2) : 9000) : b > 128 ? 1500 : 0; } return e * step; };
  for (let a = near - 36; a <= near + 48; a += 6) for (let Y = y0; Y <= y1; Y += 2) for (let X = x0; X <= x1; X += 2) { const e = score(X, Y, a, 3, best[0] / 3); if (e < best[0]) best = [e, X, Y, a]; }
  const [, bx, by, ba] = best; best = [1e18];
  for (let a = ba - 5; a <= ba + 5; a++) for (let Y = by - 2; Y <= by + 2; Y++) for (let X = bx - 2; X <= bx + 2; X++) { const e = score(X, Y, a, 1, best[0]); if (e < best[0]) best = [e, X, Y, a]; }
  // The outline of the plate head itself, so that only the head is cleared and never the shoulder behind it.
  const mask = (x, y) => { const X = cx + Math.round(x), Y = cy + Math.round(y); return Math.hypot(x, y) < 17 && y < 13 && t.data[(Y * W + X) * 4 + 3] > 0; };
  const r = [best[1], best[2], best[3], mask];
  found.set(name, r);
  return r;
}

// Lays `src` (library coordinates, 256 wide) on `dst` turned about `from`, which lands on `to`. test(x, y, X, Y) picks pixels.
function lay(dst, src, from, to, deg, test, under) {
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const [u, v] = turned(X - to[0], Y - to[1], -deg), x = Math.round(from[0] + u), y = Math.round(from[1] + v);
    if (x < 0 || y < 0 || x >= src.w || y >= src.h || !test(x, y, X, Y)) continue;
    const s = (y * src.w + x) * 4, p = (Y * W + X) * 4, a = under ? dst[p + 3] / 255 : src.data[s + 3] / 255;
    if (!src.data[s + 3]) continue;
    const top = under ? dst.slice(p, p + 3) : src.data.subarray(s, s + 3), low = under ? src.data.subarray(s, s + 3) : dst.slice(p, p + 3), lowA = (under ? src.data[s + 3] : dst[p + 3]) / 255, t = a + lowA * (1 - a);
    if (!t) continue;
    for (let c = 0; c < 3; c++) dst[p + c] = Math.round((top[c] * a + low[c] * lowA * (1 - a)) / t);
    dst[p + 3] = Math.round(t * 255);
  }
}
// The move's drawing in the culture's gear. `upright` is the outfit's standing body already wearing the helmet.
export function dressMove(game, name, tier, culture, upright) {
  const plain = readPNG(`${game}/client/public/hero-sprites/extra/t${tier}-${name}.png`), at = headOf(game, name), d = new Uint8Array(plain.data);
  if (!at) return { w: W, h: H, data: d };
  const [lean, len, opt = {}] = MOVES[name], [hx, hy, turn] = at, hand = (X, Y) => (opt.hands ?? []).some(([a, b, r]) => Math.hypot(X + 0.5 - a, Y + 0.5 - b) < r);
  // The old head goes: the plate head's own outline, and in the mail outfit the loose hair round it with its dark edge.
  const gone = [], brown = (p) => { const m = Math.max(d[p], d[p + 1], d[p + 2]); return m > 40 && d[p] > d[p + 2] * 1.35 && (m - Math.min(d[p], d[p + 1], d[p + 2])) / m > 0.34 && lum(d, p) < 150; };
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const [u, v] = turned(X - hx, Y - hy, -turn), p = (Y * W + X) * 4;
    if (!hand(X, Y) && d[p + 3] && (at[3](u, v) || at[3](u - 1, v) || at[3](u + 1, v) || at[3](u, v + 1) || (Math.hypot(u, v) < 24 && ((v < 0 && u > -8) || (u > 6 && v < 9))) || (tier === 1 && Math.hypot(u, v) < 22 && v < 12 && brown(p)))) gone.push(p);
  }
  for (const p of gone) d[p + 3] = 0;
  for (let n = 0, ring = gone; n < 2 && tier === 1; n++) { const next = []; for (const p of ring) for (const q of [p - 4, p + 4, p - W * 4, p + W * 4]) { const X = (q / 4) % W, Y = Math.floor(q / 4 / W); if (d[q + 3] && lum(d, q) < 62 && Math.hypot(X - hx, Y - hy) < 24 && turned(X - hx, Y - hy, -turn)[1] < 11 && !hand(X, Y)) { d[q + 3] = 0; next.push(q); } } ring = next; }
  // Thin lines left of the old helmet's rim.
  for (let n = 0; n < 3; n++) { const thin = []; for (let Y = Math.round(hy) - 26; Y < hy + 14; Y++) for (let X = Math.round(hx) - 26; X < hx + 26; X++) { const p = (Y * W + X) * 4, bare = (i, j) => !d[((Y + j) * W + X + i) * 4 + 3]; if (d[p + 3] && !hand(X, Y) && Math.hypot(X - hx, Y - hy) < 26 && lum(d, p) < 80 && ((bare(-1, 0) || bare(-2, 0)) && (bare(1, 0) || bare(2, 0)))) thin.push(p); } for (const p of thin) d[p + 3] = 0; }
  const [nu, nv] = turned(116 - HEAD[0], 101 - HEAD[1], lean > 20 ? Math.max(turn * 0.6, lean * 0.9) : turn * 0.6), neck = [hx + nu, hy + nv];
  // The mantle on solid cloth first, then only where there is a body to lie on.
  const solid = new Uint8Array(256 * H * 4).fill(1); mantle(solid, 256, culture, [116, 101], () => false);
  lay(d, { w: 256, h: H, data: solid }, [116, 101], neck, Math.min(lean, 60), (x, y, X, Y) => solid[(y * 256 + x) * 4 + 3] === 255 && d[(Y * W + X) * 4 + 3] > 0 && !hand(X, Y));
  lay(d, upright, HEAD, [hx, hy], turn, (x, y, X, Y) => (inHead(x, y) || (y > 96 && y <= 102 && x >= 112 && x <= 129)) && !hand(X, Y));
  // A mail collar behind it all, where the old neck went with the old head.
  for (let Y = Math.floor(neck[1] - 9); Y <= neck[1] + 8; Y++) for (let X = Math.floor(neck[0] - 9); X <= neck[0] + 12; X++) { const p = (Y * W + X) * 4, [u, v] = turned(X - neck[0], Y - neck[1], -turn); if (Y < 161 && !d[p + 3] && Math.hypot(u - 4, v + 1) < 6) d.set((X + (Y >> 1)) % 2 ? [74, 68, 66, 255] : [50, 45, 44, 255], p); }
  lay(d, cloak(256, H, culture, { neck: [116, 101], hem: 101 + len, blow: 3 }), [116, 101], neck, lean, (x, y, X, Y) => Y <= 160, true);
  // Specks of the old hair that touch nothing.
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { if (!d[i * 4 + 3] || seen[i]) continue; const isle = [i]; seen[i] = 1; for (let n = 0; n < isle.length; n++) for (const j of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) { const q = isle[n] + j; if (q >= 0 && q < W * H && d[q * 4 + 3] && !seen[q]) { seen[q] = 1; isle.push(q); } } if (isle.length < 60) for (const q of isle) d.fill(0, q * 4, q * 4 + 4); }
  return { w: W, h: H, data: d };
}
