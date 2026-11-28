// slice-paper-doll.mjs: cut the hero-npc FOOT sheets into paper-doll layers (step 1 of ~/docs/colony2d/SPEC-paper-doll-hero.md).
//
//   node scripts/slice-paper-doll.mjs [OUTPUT_DIRECTORY]      (default client/public/paper-doll)
//
// The output is deliberately NOT under client/public/sprites/: scripts/pack-atlas.mjs packs every PNG there into the game's
// runtime atlas, and these ~1,400 proof slices must not change what the game loads.
//
// Input: client/public/sprites/hero-npc/armour-<tier>-foot.png (10 cols x 7 rows of 256x240 cells, ground anchor (120,163)).
// Output, every image a full 256x240 cell so layers stack with no offsets:
//   <tier>/{backarm,legs,torso,head}/<row>-<frame>.png    the 7 weapon rows; weapons are still painted in, EXCEPT:
//   <tier>/{backarm,legs,torso,head}/sword-<frame>.png    the sword row with the sword cleaned out (repainted underneath)
//   <tier>/{...}/sword-painted-<frame>.png                the raw sword-row slice (sword still painted in), for comparison
//   <tier>/tool/sword.png                                 one clean sword per tier, blade pointing right (+x), pivot = grip
//   template.json                                         cut lines + anchors per row per frame, per-tier measurements
// Layer order, back to front: backarm, legs, torso, head, tool.
//
// Cut lines are horizontal per frame (shared by all four tiers): collar (head / torso) and legsCut (torso / legs), with OVERLAP px
// of overlap so the front layer hides the seam. legsCut sits below the longest tunic / tabard hem, so each torso keeps its own skirt
// (and a few px of its own thigh); the legs layer is everything under it. Measurements are automatic (see measure*), approximate to
// ~1-2 px; PAPER-DOLL-STEP1-2026-11-28.md reports how well the four tiers actually line up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readPNG, writePNG } from './lib/png.mjs';
import { placeTool } from './lib/place-tool.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const SRC = repo + 'client/public/sprites/hero-npc/';
const OUT = (process.argv[2] ?? repo + 'client/public/paper-doll').replace(/\/$/, '') + '/';
const ROWS = ['sword', 'sword-shield', 'spear', 'spear-shield', 'axe', 'axe-shield', 'bow'];
const TIERS = [0, 1, 2, 3], CW = 256, CH = 240, GROUND = [120, 163], OVERLAP = 3;
const SKIRT = 15;      // legsCut = waist + SKIRT: below the longest hem (tabards of tiers 2-3 reach ~15 px under the belt at idle)
const NECK = 22;       // collar = waist - NECK: chin / helmet bottom at idle sits ~22-24 px above the belt
const HEAD_HALF = 17;  // head layer = above the collar and within +-HEAD_HALF px of the head's centre column
const BACK_ARM = 17;   // back arm = torso pixels further than this right of the torso centre, below the shoulders

const sheets = TIERS.map((t) => readPNG(`${SRC}armour-${t}-foot.png`));
const cell = (t, r, f) => {
  const s = sheets[t], d = new Uint8Array(CW * CH * 4);
  for (let y = 0; y < CH; y++) d.set(s.data.subarray(((r * CH + y) * s.w + f * CW) * 4, ((r * CH + y) * s.w + f * CW + CW) * 4), y * CW * 4);
  return { w: CW, h: CH, data: d };
};
const blank = () => ({ w: CW, h: CH, data: new Uint8Array(CW * CH * 4) });
const at = (img, x, y) => { const k = (y * CW + x) * 4; return img.data.subarray(k, k + 4); };
const lum = (p) => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
const sat = (p) => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const r1 = (v) => Math.round(v * 10) / 10;

// ---------- measurements ----------
// torso centre x: the same band the sheet slicer centred on (42-72 % of the 89 px body above the ground)
function torsoCx(img) { let s = 0, n = 0; for (let y = 99; y < 127; y++) for (let x = 0; x < CW; x++) if (at(img, x, y)[3] > 128) { s += x; n++; } return n ? s / n : GROUND[0]; }
// belt: a 3-6 px brown leather band with darker edges above and below, 14 px wide near the torso centre
const brownish = (p) => p[0] > p[2] + 20 && p[1] >= p[2] - 5 && p[0] < 175;
function belt(img, ylo, yhi) {
  let best = null;
  for (let x0 = 104; x0 <= 128; x0 += 2) for (let y0 = ylo; y0 <= yhi; y0++) for (let h = 3; h <= 6; h++) {
    let e = 0, b = 0, n = 0;
    for (let x = x0; x < x0 + 14; x++) {
      const a = at(img, x, y0 - 1), top = at(img, x, y0), bot = at(img, x, y0 + h - 1), c = at(img, x, y0 + h);
      if (a[3] < 200 || c[3] < 200) continue;
      n++; e += Math.max(0, lum(top) - lum(a)) / 60 + Math.max(0, lum(bot) - lum(c)) / 60;
      let bb = 0; for (let y = y0; y < y0 + h; y++) bb += brownish(at(img, x, y)) ? 1 : 0; b += bb / h;
    }
    if (n < 8) continue;
    const sc = Math.min(1, e / n / 2) * 0.5 + (b / n) * 0.5;
    if (!best || sc > best.score) best = { score: sc, y: y0 + (h - 1) / 2 };
  }
  return best;
}
// head centre column: mean x of the opaque pixels in the 16 rows above the collar, near the torso
function headCx(img, collar, cx) { let s = 0, n = 0; for (let y = collar - 18; y < collar - 2; y++) for (let x = Math.round(cx) - 25; x < cx + 30; x++) if (at(img, x, y)[3] > 128) { s += x; n++; } return n ? s / n : cx; }

// ---------- sword (row 0) ----------
// Blade axis of the idle frame per tier, read off 10x zooms of row 0 frame 0 (base = blade root at the guard, tip).
const SWORD_IDLE = { 0: [[111.5, 132.5], [135.5, 149.5]], 1: [[112.5, 134], [135.5, 150.5]], 2: [[110, 134.5], [138, 150]], 3: [[110.5, 135], [137, 151.5]] };
const distSeg = (x, y, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1]; let u = ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy); u = Math.max(0, Math.min(1, u)); return Math.hypot(x - a[0] - u * vx, y - a[1] - u * vy); };
const isBlade = (p) => p[3] > 200 && sat(p) < 48 && lum(p) > 95;
const isRim = (p) => p[3] > 60 && lum(p) < 75;

// Harvest the sword from the tier's idle frame: blade (light, unsaturated, inside a capsule around the axis) + its dark rim +
// the leather guard across the root. Returned normalised: blade along +x, pivot (grip, inside the fist) at a fixed point.
function harvestSword(t) {
  const img = cell(t, 0, 0), [B, T] = SWORD_IDLE[t];
  const len = Math.hypot(T[0] - B[0], T[1] - B[1]), d = [(T[0] - B[0]) / len, (T[1] - B[1]) / len], n = [-d[1], d[0]];
  const mask = new Uint8Array(CW * CH);
  for (let y = 110; y < 170; y++) for (let x = 90; x < 160; x++) if (isBlade(at(img, x, y)) && distSeg(x, y, B, [T[0] + d[0], T[1] + d[1]]) < 3.6) mask[y * CW + x] = 1;
  // guard: short leather bar across the blade root, slightly towards the hand
  const g0 = [B[0] - 1.5 * d[0] - 5 * n[0], B[1] - 1.5 * d[1] - 5 * n[1]], g1 = [B[0] - 1.5 * d[0] + 5 * n[0], B[1] - 1.5 * d[1] + 5 * n[1]];
  for (let y = 110; y < 170; y++) for (let x = 90; x < 160; x++) {
    const p = at(img, x, y); if (p[3] < 200) continue;
    if (distSeg(x, y, g0, g1) < 1.8 && brownish(p) && p[0] < 200) mask[y * CW + x] = 2;
  }
  // 1 px dark rim around what we have, staying close to the axis / guard
  const grown = mask.slice();
  for (let y = 110; y < 170; y++) for (let x = 90; x < 160; x++) {
    if (mask[y * CW + x]) continue; const p = at(img, x, y); if (!isRim(p)) continue;
    let nb = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (mask[(y + j) * CW + x + i]) nb++;
    if (nb && (distSeg(x, y, B, [T[0] + 2 * d[0], T[1] + 2 * d[1]]) < 5 || distSeg(x, y, g0, g1) < 3)) grown[y * CW + x] = 3;
  }
  // pivot: on the axis, 3 px behind the blade root (the grip inside the fist)
  const pivot = [B[0] - 3 * d[0], B[1] - 3 * d[1]], angle = Math.atan2(d[1], d[0]);
  // normalise: rotate by -angle about the pivot into a canvas with the pivot at PIV (bilinear, premultiplied)
  const W = 48, Hh = 20, PIV = [8, 10], out = { w: W, h: Hh, data: new Uint8Array(W * Hh * 4) };
  const src = (x, y) => (x < 0 || y < 0 || x >= CW || y >= CH || !grown[y * CW + x] ? [0, 0, 0, 0] : at(img, x, y));
  const ca = Math.cos(angle), sa = Math.sin(angle);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const lx = x + 0.5 - PIV[0], ly = y + 0.5 - PIV[1], sx = pivot[0] + lx * ca - ly * sa - 0.5, sy = pivot[1] + lx * sa + ly * ca - 0.5;
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    let a = 0, rgb = [0, 0, 0];
    for (const [ox, oy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const p = src(ix + ox, iy + oy), al = p[3] * w; a += al; for (let k = 0; k < 3; k++) rgb[k] += p[k] * al;
    }
    if (a > 0) { const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) out.data[o + k] = Math.round(rgb[k] / a); out.data[o + 3] = Math.round(a); }
  }
  return { img: out, pivot: PIV, harvestedAt: { pivot: pivot.map(r1), angle: r1(angle * 180 / Math.PI) }, bladeLength: r1(len) };
}

// Find where the tier's sword sits in a frame: brute-force pivot position x angle x mirror x length, scoring the colour match of all
// harvested sword pixels (blade, rim, guard) against the frame (transparent frame pixel = heavy penalty).
function findSword(img, sword) {
  const pts = [];
  for (let y = 0; y < sword.img.h; y++) for (let x = 0; x < sword.img.w; x++) {
    const k = (y * sword.img.w + x) * 4; if (sword.img.data[k + 3] < 230) continue;
    const p = sword.img.data.subarray(k, k + 4);
    pts.push([x + 0.5 - sword.pivot[0], y + 0.5 - sword.pivot[1], p[0], p[1], p[2]]);
  }
  // sc shortens the sword along its own axis (foreshortened thrusts and raised swords show a shorter blade)
  const score = (px, py, deg, flip, sc) => {
    const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a); let e = 0;
    for (const [lx0, ly0, r, g, b] of pts) {
      const lx = lx0 * sc, ly = flip ? -ly0 : ly0, x = Math.round(px + lx * ca - ly * sa - 0.5), y = Math.round(py + lx * sa + ly * ca - 0.5);
      if (x < 0 || y < 0 || x >= CW || y >= CH) { e += 200; continue; }
      const q = at(img, x, y); e += q[3] < 128 ? 200 : (Math.abs(q[0] - r) + Math.abs(q[1] - g) + Math.abs(q[2] - b)) / 3;
    }
    return e / pts.length;
  };
  // candidate grips: opaque, not blade, within 6 px of a blade-coloured pixel (the fist is right next to the blade)
  const near = new Uint8Array(CW * CH);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (isBlade(at(img, x, y)))
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < CW && Y < CH) near[Y * CW + X] = 1; }
  let best = { e: Infinity };
  for (let py = 20; py < 185; py++) for (let px = 40; px < 210; px++) {
    const q = at(img, px, py); if (!near[py * CW + px] || q[3] < 128 || isBlade(q)) continue; // the grip is inside the opaque fist
    for (let deg = -180; deg < 180; deg += 3) for (const flip of [false, true]) for (const sc of [0.6, 0.75, 0.9, 1]) { const e = score(px, py, deg, flip, sc); if (e < best.e) best = { e, px, py, deg, flip, sc }; }
  }
  const c = { ...best };
  for (let deg = c.deg - 3; deg <= c.deg + 3; deg += 0.5) for (let py = c.py - 2; py <= c.py + 2; py += 0.5) for (let px = c.px - 2; px <= c.px + 2; px += 0.5) for (let sc = c.sc - 0.08; sc <= Math.min(1.05, c.sc + 0.08); sc += 0.04) {
    const e = score(px, py, deg, c.flip, sc); if (e < best.e) best = { e, px, py, deg, flip: c.flip, sc };
  }
  return { pivot: [best.px, best.py], angle: best.deg, flip: best.flip, scale: r1(best.sc * 100) / 100, error: r1(best.e) };
}

// Remove the sword from a frame: the found sword's footprint (blade + guard + rim, dilated 1 px) where the frame pixel looks like
// sword (blade-light, rim-dark or guard-brown; near-black outline within 2 px). Then repaint: removed pixels enclosed by the body are filled inwards
// (onion peel, averaging the neighbours' colours), the rest become transparent, and the new silhouette edge gets the dark rim.
function cleanSword(layers, frame, sword, found) {
  const foot = blank(); placeTool(foot, sword.img, sword.pivot, found.pivot, found.angle, found.flip, found.scale);
  const rm = new Uint8Array(CW * CH);
  for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
    let near = 0, near2 = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const v = at(foot, Math.min(CW - 1, Math.max(0, x + i)), Math.min(CH - 1, Math.max(0, y + j)))[3]; near2 = Math.max(near2, v); if (Math.abs(i) <= 1 && Math.abs(j) <= 1) near = Math.max(near, v); }
    if (near2 < 100) continue;
    const p = at(frame, x, y); if (p[3] < 20) continue;
    const s = at(foot, x, y);
    if ((near >= 40 && isBlade(p)) || (near >= 100 && isRim(p)) || (near2 >= 100 && lum(p) < 45) || (s[3] > 100 && Math.abs(p[0] - s[0]) + Math.abs(p[1] - s[1]) + Math.abs(p[2] - s[2]) < 90)) rm[y * CW + x] = 1;
  }
  const removed = [];
  for (const L of layers) {
    const keep = new Uint8Array(CW * CH); // 1 = known painted pixel of this layer
    for (let i = 0; i < CW * CH; i++) if (L.data[i * 4 + 3] > 0 && !rm[i]) keep[i] = 1;
    const hole = []; for (let i = 0; i < CW * CH; i++) if (rm[i] && L.data[i * 4 + 3] > 0) { hole.push(i); L.data[i * 4 + 3] = 0; }
    removed.push(hole.length);
    // a hole pixel is inside the body when, along at least two of the four axes, both directions reach painted pixels of this
    // layer within 12 px (crossing only other hole pixels); the rest was blade over background and stays transparent
    const isHole = new Uint8Array(CW * CH); for (const i of hole) isHole[i] = 1;
    const reach = (x, y, dx, dy) => { for (let s = 1; s <= 12; s++) { const X = x + dx * s, Y = y + dy * s; if (X < 0 || Y < 0 || X >= CW || Y >= CH) return false; const q = Y * CW + X; if (keep[q]) return true; if (!isHole[q]) return false; } return false; };
    const inside = hole.filter((i) => { const x = i % CW, y = (i / CW) | 0; let n = 0; for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) if (reach(x, y, dx, dy) && reach(x, y, -dx, -dy)) n++; return n >= 2; });
    // onion peel inwards: each pass fills the inside pixels touching the most painted neighbours with their average colour
    let pending = inside, changed = true;
    while (changed && pending.length) {
      changed = false; const fill = [];
      for (const i of pending) {
        const x = i % CW, y = (i / CW) | 0; let n = 0; const c = [0, 0, 0];
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const q = (y + j) * CW + x + k; if ((j || k) && keep[q]) { n++; for (let ch = 0; ch < 3; ch++) c[ch] += L.data[q * 4 + ch]; } }
        if (n) fill.push([i, c.map((v) => Math.round(v / n)), n]);
      }
      if (fill.length) { const most = Math.max(...fill.map((q) => q[2])); fill.splice(0, fill.length, ...fill.filter((q) => q[2] >= Math.min(most, 3))); }
      for (const [i, c] of fill) { L.data.set([...c, 255], i * 4); keep[i] = 1; changed = true; }
      const done = new Set(fill.map((f) => f[0])); pending = pending.filter((i) => !done.has(i));
    }
    // rim the new edge: a filled pixel touching transparency where the sword used to be gets the outline colour
    for (const i of hole) {
      if (!keep[i]) continue; const x = i % CW, y = (i / CW) | 0;
      let open = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!L.data[((y + dy) * CW + x + dx) * 4 + 3]) open = true;
      if (open) L.data.set([25, 20, 20, 255], i * 4);
    }
    // drop slivers of the sword's outline left floating once the blade is gone (opaque islands under 15 px)
    const seen = new Uint8Array(CW * CH);
    for (let i0 = 0; i0 < CW * CH; i0++) {
      if (seen[i0] || !L.data[i0 * 4 + 3]) continue;
      const comp = [i0]; seen[i0] = 1;
      for (let q = 0; q < comp.length; q++) { const x = comp[q] % CW, y = (comp[q] / CW) | 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const X = x + k, Y = y + j, n = Y * CW + X; if (X >= 0 && Y >= 0 && X < CW && Y < CH && !seen[n] && L.data[n * 4 + 3]) { seen[n] = 1; comp.push(n); } } }
      if (comp.length < 15) for (const n of comp) L.data[n * 4 + 3] = 0;
    }
  }
  return removed;
}

// ---------- slicing ----------
function split(img, cut) {
  const L = { backarm: blank(), legs: blank(), torso: blank(), head: blank() };
  const copy = (dst, x, y) => { const k = (y * CW + x) * 4; dst.data.set(img.data.subarray(k, k + 4), k); };
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    if (!img.data[(y * CW + x) * 4 + 3]) continue;
    const inHead = Math.abs(x + 0.5 - cut.headCx) <= HEAD_HALF;
    if (y >= cut.legsCut - OVERLAP) copy(L.legs, x, y);
    if (inHead && y < cut.collar + OVERLAP) copy(L.head, x, y);
    if (y < cut.legsCut + OVERLAP && !(inHead && y < cut.collar - OVERLAP)) {
      if (x > cut.torsoCx + BACK_ARM && y > cut.collar + 8) copy(L.backarm, x, y); else copy(L.torso, x, y);
    }
  }
  return L;
}

const template = {
  version: 1, source: 'client/public/sprites/hero-npc/armour-<tier>-foot.png', cell: [CW, CH], ground: GROUND, overlap: OVERLAP,
  layers: ['backarm', 'legs', 'torso', 'head', 'tool'], tiers: TIERS, rows: [...ROWS, 'sword-painted'],
  animations: { idle: [0, 1], walk: [2, 3, 4, 5], attack: [6, 7, 8], hurt: [9] },
  notes: 'Every layer image is a full 256x240 cell; stack them at (0,0) in layer order. Cut lines are shared per frame; anchors at the frame level are the template (tier 0, the canonical skeleton) and per-tier measurements sit under tiers[t]. The head belongs on the TORSO tier\'s neck and the tool on the TORSO tier\'s handFront (the hand is part of the torso layer). Row "sword" has the sword cleaned out of every layer and comes with tool/sword.png; "sword-painted" is the raw slice. handFront / handAngle / handFlip / handScale (length along the blade, for foreshortened swings) are measured for the sword row only; handBack is not measured in step 1.',
  frames: {}, tools: { sword: {} },
};

const swords = TIERS.map(harvestSword);
for (const t of TIERS) {
  mkdirSync(`${OUT}${t}/tool`, { recursive: true });
  writePNG(`${OUT}${t}/tool/sword.png`, swords[t].img);
  template.tools.sword[t] = { file: `${t}/tool/sword.png`, size: [swords[t].img.w, swords[t].img.h], pivot: swords[t].pivot, angleZero: 'blade points to +x', harvestedFrom: { row: 'sword', frame: 0, ...swords[t].harvestedAt }, bladeLength: swords[t].bladeLength };
}

for (let r = 0; r < ROWS.length; r++) {
  const row = ROWS[r]; template.frames[row] = [];
  if (r === 0) template.frames['sword-painted'] = [];
  for (let f = 0; f < 10; f++) {
    const imgs = TIERS.map((t) => cell(t, r, f));
    const cxs = imgs.map(torsoCx);
    // belt per tier, constrained to +-4 px of the cross-tier median of an unconstrained first pass (rejects strays)
    const first = imgs.map((im) => belt(im, 114, 138)?.y ?? 126), m = median(first);
    const belts = imgs.map((im) => belt(im, Math.max(114, Math.round(m - 4)), Math.min(140, Math.round(m + 4))));
    const waist = Math.round(median(belts.map((b) => b?.y ?? m)));
    const collar = waist - NECK, legsCut = waist + SKIRT;
    const heads = imgs.map((im, t) => headCx(im, collar, cxs[t]));
    const entry = {
      waist, collar, legsCut,
      hip: [r1(cxs[0]), waist], neck: [r1(heads[0]), collar], handFront: null, handAngle: null, handBack: null,
      tiers: TIERS.map((t) => ({ torsoCx: r1(cxs[t]), belt: belts[t] ? r1(belts[t].y) : null, beltScore: belts[t] ? r1(belts[t].score) : 0, headCx: r1(heads[t]), handFront: null, handAngle: null })),
    };
    for (const t of TIERS) {
      const cut = { collar, legsCut, headCx: heads[t], torsoCx: cxs[t] };
      const L = split(imgs[t], cut);
      const name = r === 0 ? 'sword-painted' : row;
      for (const k of Object.keys(L)) { mkdirSync(`${OUT}${t}/${k}`, { recursive: true }); writePNG(`${OUT}${t}/${k}/${name}-${f}.png`, L[k]); }
      if (r === 0) {
        const found = findSword(imgs[t], swords[t]);
        // clean the whole frame first (so the repaint can see across the cut lines), then split it like any other frame
        const clean = { w: CW, h: CH, data: imgs[t].data.slice() };
        const removed = cleanSword([clean], imgs[t], swords[t], found);
        const C = split(clean, cut);
        for (const k of Object.keys(C)) writePNG(`${OUT}${t}/${k}/sword-${f}.png`, C[k]);
        Object.assign(entry.tiers[t], { handFront: found.pivot.map(r1), handAngle: r1(found.angle), handFlip: found.flip, handScale: found.scale, swordMatchError: found.error, removedPx: removed.reduce((a, b) => a + b, 0) });
      }
    }
    if (r === 0) {
      Object.assign(entry, { handFront: entry.tiers[0].handFront, handAngle: entry.tiers[0].handAngle });
      template.frames['sword-painted'].push({ ...entry, handFront: null, handAngle: null, tiers: entry.tiers.map((x) => ({ ...x, handFront: null, handAngle: null })) });
    }
    template.frames[row].push(entry);
  }
  console.log(`${row}: 4 tiers x 10 frames sliced`);
}
writeFileSync(OUT + 'template.json', JSON.stringify(template, null, 1));
console.log('wrote ' + OUT + 'template.json');
