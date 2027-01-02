// What each town culture's armour looks like on the painted hero besides its helmet: a painted shield and a dyed cloak
// fastened over the shoulders. Used by hero-helmets-bake.mjs on finished bodies; the game gets only the pixels that change.
// Muted plant and iron dyes, as James wants the gear realistic.
export const CULTURES = {
  hearthmoor: { cloak: [116, 46, 38], trim: [190, 148, 74], field: [126, 48, 38], charge: [206, 184, 140] },
  riverwatch: { cloak: [44, 74, 98], trim: [196, 190, 172], field: [46, 82, 108], charge: [212, 206, 188] },
  ironhold: { cloak: [66, 62, 62], trim: [170, 128, 58], field: [50, 48, 50], charge: [184, 142, 62] },
};
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return n - Math.floor(n); };
function inside(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if ((b > y) !== (q > y) && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; } return c; }

// ---- the shield: outline [x, y] and painted field on the face of the game's own (34 x 45, seen at an angle; drawn here on a 28 x 40 grid) ----
const RIM = [30, 23, 21];
const SHAPES = {
  round: (x, y) => ((x - 14) / 13.6) ** 2 + ((y - 20) / 19.6) ** 2,
  // Pointed below, flat across the top with rounded corners.
  heater: (x, y) => Math.max(Math.abs(x - 14) / (y < 18 ? 12.8 : 12.8 * Math.sqrt(Math.max(0, 1 - ((y - 18) / 23) ** 2)) + 0.01), (2.2 - y + Math.abs(x - 14) * 0.08) / 3 + 1, 0) ** 2,
  kite: (x, y) => (y < 14 ? ((x - 14) / 12.6) ** 2 + ((y - 14) / 13.4) ** 2 : (Math.abs(x - 14) / (12.6 * (1 - ((y - 14) / 33) ** 1.6) + 0.01)) ** 2),
};
const FACES = {
  hearthmoor: { shape: "round", on: (x, y) => (x < 15) !== (y < 20) },
  riverwatch: { shape: "kite", on: (x, y) => { const c = (y - 15 - Math.abs(x - 15) * 0.55); return (c > 0 && c < 5) || (c > 9 && c < 13); } },
  ironhold: { shape: "heater", on: (x, y) => Math.abs(x - 15.5) < 2.2 || Math.abs(y - 15.5) < 2.4 },
};
export function cultureShield(culture, tier) {
  const c = CULTURES[culture], f = FACES[culture], grid = SHAPES[f.shape], SX = 34 / 28, SY = 45 / 40, at = (x, y) => grid(x / SX, y / SY), on = (x, y) => f.on(x / SX, y / SY), w = 34, h = f.shape === "kite" ? 54 : 46, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let cover = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (at(x + (i + 0.5) / 3, y + (j + 0.5) / 3) <= 1) cover++;
    if (cover < 5) continue;
    const r = at(x + 0.5, y + 0.5), edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => at(x + 0.5 + i, y + 0.5 + j) > 1), band = [[2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6], [1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]].some(([i, j]) => at(x + 0.5 + i, y + 0.5 + j) > 1);
    // Lit from the upper left, darker toward the far side.
    const light = 1.14 - x * 0.012 - y * 0.008 + (hash(x, y) - 0.5) * 0.09;
    let p;
    if (edge) p = RIM;
    else if (band) { const v = (tier < 2 ? 128 : tier === 2 ? 142 : 158) * (x + y < 24 ? 1.22 : x + y > 44 ? 0.72 : 0.96) * (0.97 + hash(x, y) * 0.08); p = [v * 1.0, v * 0.965, v * 0.95]; }
    else {
      const mark = on(x + 0.5, y + 0.5), q = mark ? c.charge : c.field, seam = tier < 3 && (x === 11 || x === 17 || x === 23) ? 0.8 : 1, worn = hash(x * 3.1, y * 1.7) > 0.95 ? 0.84 : 1;
      p = q.map((v) => v * light * seam * worn);
      if (mark !== on(x - 0.5, y + 0.5) || mark !== on(x + 0.5, y - 0.5)) p = p.map((v) => v * 0.82);
    }
    const bx = x + 0.5 - 18.8, by = y + 0.5 - (f.shape === "round" ? 22.5 : 17.5), b = Math.hypot(bx, by * 0.92);
    if (b < 5.4) { const v = b > 4.4 ? 44 : 150 - (bx + by) * 15 + (b < 1.8 ? 22 : 0); p = [v, v * 0.96, v * 0.94]; }
    d.set([...p.map(clamp), 255], (y * w + x) * 4);
  }
  return { im: { w, h, data: d }, meta: { pivot: [17, f.shape === "round" ? 22.5 : 20] } };
}

// ---- the cloak, hung from the neck behind the finished body. `neck` is the nape; `blow` how far the hem swings back. ----
export function cloak(w, h, culture, { neck: [nx, ny], hem, blow = 0, lean = 0 }) {
  const c = CULTURES[culture], d = new Uint8Array(w * h * 4), len = Math.max(12, hem - ny);
  // Rows from the nape down: the back edge bellies out, the front edge stays under the body.
  const back = (t) => nx - 6 - Math.sin(Math.min(1, t * 2.4) * 1.57) * 10 - t * t * (7 + blow) + lean * t, front = (t) => nx + 9 - t * 2 + lean * t - t * t * blow * 0.5;
  for (let y = ny; y <= hem + 2; y++) for (let x = 0; x < w; x++) {
    const t = (y - ny) / len, l = back(t), r = front(t), wave = Math.sin((x - l) * 0.62 + 0.6) * 1.3;
    if (x < l || x > r || y > hem + wave) continue;
    const u = (x - l) / (r - l), edge = x - l < 1 || y > hem + wave - 1 || y - ny < 1, trim = y > hem + wave - 4 && !edge;
    // Long folds that open toward the hem.
    const fold = Math.sin(u * (5.5 + t * 4) + 0.7 + t * 0.8), light = 0.92 + fold * 0.24 * (0.45 + t * 0.55) - t * 0.08 + (u < 0.16 ? 0.14 : 0) + (hash(x, y) - 0.5) * 0.07;
    const q = edge ? c.cloak.map((v) => v * 0.24 + 8) : (trim ? c.trim.map((v) => v * 0.74) : c.cloak).map((v) => v * light);
    d.set([...q.map(clamp), 255], (y * w + x) * 4);
  }
  return { w, h, data: d };
}
// The part that lies over the shoulders, fastened at the throat; drawn on top of the body.
export function mantle(d, W, culture, [nx, ny], keep) {
  const c = CULTURES[culture];
  for (let y = 0; y < 9; y++) { const l = nx - 4 - Math.min(5, y * 1.1), r = nx + 10 - y * 0.9; for (let x = Math.round(l); x <= r; x++) {
    const X = x, Y = ny + y, p = (Y * W + X) * 4; if (!d[p + 3] || keep(X, Y)) continue;
    const low = 8 - (x - l) * 0.28; if (y > low) continue;
    const edge = y + 1 > low || x === Math.round(l), light = 1.16 - y * 0.05 + Math.sin(x * 1.1 + y * 0.35) * 0.16;
    d.set((edge ? c.cloak.map((v) => v * 0.3 + 8) : c.cloak.map((v) => v * light)).map(clamp), p);
  } }
  for (const [i, j, v] of [[9, 1, 1.15], [10, 1, 0.8], [9, 2, 0.9], [10, 2, 0.6]]) { const p = ((ny + j) * W + nx + i) * 4; if (d[p + 3] && !keep(nx + i, ny + j)) d.set(c.trim.map((q) => clamp(q * v)), p); }
}
