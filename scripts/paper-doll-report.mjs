// paper-doll-report.mjs: alignment numbers + contact sheets for the paper-doll slices (step 1 proof).
//
//   node scripts/slice-paper-doll.mjs && node scripts/paper-doll-report.mjs
//
// Reads client/public/paper-doll (slices + template.json) and the original hero-npc foot sheets; writes into docs/paper-doll/:
//   alignment.json                      per row / frame / tier numbers (see measure() below)
//   mix-<row>-<clip>-4x.png             4x4 contact sheet: tier legs (columns) under tier torso+head (rows), one frame per clip, 4x
//   mix-<row>-ingame.png                the same 4x4 grids for all 10 frames at in-game size (~25 px tall, shown x3 nearest)
//   sword-cleanout-t<tier>.png          original | sword cleaned out | recomposed with the tool layer, all 10 frames, 4x
//   sword-cleanout-ingame.png           original vs recomposed for all tiers and frames at in-game size (x3 nearest)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readPNG, writePNG } from './lib/png.mjs';
import { placeTool } from './lib/place-tool.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const PD = repo + 'client/public/paper-doll/legacy/', OUT = repo + 'docs/paper-doll/';
const T = JSON.parse(readFileSync(PD + 'template.json', 'utf8'));
const CW = 256, CH = 240, TIERS = [0, 1, 2, 3], BG = [111, 141, 78], GAME = 25 / 89; // the game draws the 89 px body ~25 px tall
const ROW_INDEX = { sword: 0, 'sword-shield': 1, spear: 2, 'spear-shield': 3, axe: 4, 'axe-shield': 5, bow: 6 };
const CLIPS = { idle: 0, walk: 3, attack: 7, hurt: 9 }; // representative frame per clip for the 4x sheets
mkdirSync(OUT, { recursive: true });

const sheets = TIERS.map((t) => readPNG(`${repo}client/public/sprites/hero-npc/armour-${t}-foot.png`));
const original = (t, r, f) => {
  const s = sheets[t], d = new Uint8Array(CW * CH * 4);
  for (let y = 0; y < CH; y++) d.set(s.data.subarray(((r * CH + y) * s.w + f * CW) * 4, ((r * CH + y) * s.w + f * CW + CW) * 4), y * CW * 4);
  return { w: CW, h: CH, data: d };
};
const layer = (t, k, row, f) => readPNG(`${PD}${t}/${k}/${row}-${f}.png`);
const blank = (w = CW, h = CH) => ({ w, h, data: new Uint8Array(w * h * 4) });
function over(dst, src, dx = 0, dy = 0) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= dst.w || Y >= dst.h) continue;
    const s = (y * src.w + x) * 4, d = (Y * dst.w + X) * 4, sa = src.data[s + 3] / 255; if (!sa) continue;
    const da = dst.data[d + 3] / 255, oa = sa + da * (1 - sa);
    for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round((src.data[s + c] * sa + dst.data[d + c] * da * (1 - sa)) / oa);
    dst.data[d + 3] = Math.round(oa * 255);
  }
}
// compose a paper doll: legs of tier L under torso / backarm / head of tier B; tool of tier B on B's hand (sword row only)
function doll(row, f, L, B, withTool = true) {
  const img = blank();
  over(img, layer(B, 'backarm', row, f)); over(img, layer(L, 'legs', row, f)); over(img, layer(B, 'torso', row, f)); over(img, layer(B, 'head', row, f));
  if (row === 'sword' && withTool) {
    const a = T.frames.sword[f].tiers[B], tool = T.tools.sword[B];
    placeTool(img, readPNG(PD + tool.file), tool.pivot, a.handFront, a.handAngle, a.handFlip, a.handScale);
  }
  return img;
}
const crop = (img, x0, y0, w, h) => { const o = blank(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y0 + y) * img.w + x0 + x) * 4; o.data.set(img.data.subarray(s, s + 4), (y * w + x) * 4); } return o; };
const flatten = (img) => { const o = blank(img.w, img.h); for (let i = 0; i < img.w * img.h; i++) { const a = img.data[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) o.data[i * 4 + c] = Math.round(BG[c] * (1 - a) + img.data[i * 4 + c] * a); o.data[i * 4 + 3] = 255; } return o; };
const scaleNearest = (img, s) => { const o = blank(img.w * s, img.h * s); for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const k = (((y / s) | 0) * img.w + ((x / s) | 0)) * 4; o.data.set(img.data.subarray(k, k + 4), (y * o.w + x) * 4); } return o; };
// area-average downscale (premultiplied), what a smooth GPU scaler does to the 256x240 cell in the game
function scaleArea(img, f) {
  const w = Math.max(1, Math.round(img.w * f)), h = Math.max(1, Math.round(img.h * f)), o = blank(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = x / f, x1 = (x + 1) / f, y0 = y / f, y1 = (y + 1) / f; let a = 0, A = 0; const c = [0, 0, 0];
    for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
      if (sx >= img.w || sy >= img.h) continue;
      const wgt = (Math.min(x1, sx + 1) - Math.max(x0, sx)) * (Math.min(y1, sy + 1) - Math.max(y0, sy)), k = (sy * img.w + sx) * 4, al = img.data[k + 3] / 255 * wgt;
      A += wgt; a += al; for (let ch = 0; ch < 3; ch++) c[ch] += img.data[k + ch] * al;
    }
    const k = (y * w + x) * 4; if (a > 0) { for (let ch = 0; ch < 3; ch++) o.data[k + ch] = Math.round(c[ch] / a); o.data[k + 3] = Math.round((a / A) * 255); }
  }
  return o;
}
// grid of equally sized flattened tiles with a 4 px dark gutter
function grid(tiles, cols, gap = 4) {
  const w = tiles[0].w, h = tiles[0].h, rows = Math.ceil(tiles.length / cols), o = blank(cols * (w + gap) - gap, rows * (h + gap) - gap);
  o.data.fill(0); for (let i = 3; i < o.data.length; i += 4) o.data[i] = 255; for (let i = 0; i < o.data.length; i += 4) { o.data[i] = 30; o.data[i + 1] = 30; o.data[i + 2] = 34; }
  tiles.forEach((t, i) => over(o, t, (i % cols) * (w + gap), Math.floor(i / cols) * (h + gap)));
  return o;
}
const BOX = [64, 52, 128, 116]; // body box inside the cell (x, y, w, h): covers raised swords and the widest stride
const big = (img) => scaleNearest(flatten(crop(img, ...BOX)), 4);
const small = (img) => scaleNearest(flatten(scaleArea(crop(img, ...BOX), GAME)), 3);

// ---------- numbers ----------
const alpha = (img, x, y) => img.data[(y * CW + x) * 4 + 3];
// horizontal extent of opaque pixels on row y within the body box
const span = (img, y) => { let l = -1, r = -1; for (let x = BOX[0]; x < BOX[0] + BOX[2]; x++) if (alpha(img, x, y) > 128) { if (l < 0) l = x; r = x; } return l < 0 ? null : [l, r]; };
function iou(a, b, y0, y1, dx) {
  let i = 0, u = 0;
  for (let y = y0; y < y1; y++) for (let x = BOX[0]; x < BOX[0] + BOX[2]; x++) { const A = alpha(a, x, y) > 128, B = alpha(b, x - dx, y) > 128; if (A && B) i++; if (A || B) u++; }
  return u ? i / u : 1;
}
const bestShift = (a, b, y0, y1) => { let best = [0, -1]; for (let dx = -12; dx <= 12; dx++) { const v = iou(a, b, y0, y1, dx); if (v > best[1]) best = [dx, v]; } return best; };
const r2 = (v) => Math.round(v * 100) / 100;

const report = { note: 'All offsets in px of the 256x240 cell (body is 89 px tall; the game shows it ~25 px tall, so divide by ~3.6 for screen px).', rows: {} };
for (const [row, r] of Object.entries(ROW_INDEX)) {
  report.rows[row] = [];
  for (let f = 0; f < 10; f++) {
    const fr = T.frames[row][f], orig = TIERS.map((t) => original(t, r, f));
    const legs = TIERS.map((t) => layer(t, 'legs', row === 'sword' ? 'sword-painted' : row, f));
    const torsos = TIERS.map((t) => layer(t, 'torso', row === 'sword' ? 'sword-painted' : row, f));
    const belts = fr.tiers.map((x) => x.belt).filter((v) => v != null), cxs = fr.tiers.map((x) => x.torsoCx), heads = fr.tiers.map((x) => x.headCx);
    // feet: best horizontal shift + IoU of the bottom 18 px (boots) against tier 0; whole-body silhouette IoU (pose identity)
    const feet = TIERS.slice(1).map((t) => { const [dx, v] = bestShift(orig[0], orig[t], 145, 164); return { tier: t, dx, iouAt0: r2(iou(orig[0], orig[t], 145, 164, 0)), iouBest: r2(v) }; });
    const body = TIERS.slice(1).map((t) => ({ tier: t, iou: r2(iou(orig[0], orig[t], BOX[1], BOX[1] + BOX[3], 0)) }));
    // waist seam: for every legs tier A under torso tier B, the step between B's torso edge and A's legs edge on the first
    // row of the overlap (left and right side); the worst pair is what a mixed doll shows at the waist
    const y = fr.legsCut; let worst = { step: 0 };
    for (const A of TIERS) for (const B of TIERS) {
      if (A === B) continue; const sl = span(legs[A], y + 1), st = span(torsos[B], y - 1); if (!sl || !st) continue;
      const step = Math.max(Math.abs(sl[0] - st[0]), Math.abs(sl[1] - st[1])); if (step > worst.step) worst = { step, legs: A, torso: B, legsSpan: sl, torsoSpan: st };
    }
    report.rows[row].push({
      frame: f, waist: fr.waist, beltSpread: belts.length ? r2(Math.max(...belts) - Math.min(...belts)) : null, belts: fr.tiers.map((x) => x.belt),
      torsoCxSpread: r2(Math.max(...cxs) - Math.min(...cxs)), headCxSpread: r2(Math.max(...heads) - Math.min(...heads)), feetVsTier0: feet, bodyIouVsTier0: body, waistSeamWorst: worst,
    });
  }
}
writeFileSync(OUT + 'alignment.json', JSON.stringify(report, null, 1));

// summary table to stdout (the markdown report quotes it)
const clipOf = (f) => Object.entries(T.animations).find(([, fs]) => fs.includes(f))[0];
console.log('row | clip | frames | belt spread max | feet |dx| max vs t0 | feet IoU min (best shift) | body IoU min vs t0 | waist seam step max');
for (const [row, list] of Object.entries(report.rows)) for (const [clip, fs] of Object.entries(T.animations)) {
  const L = list.filter((e) => fs.includes(e.frame));
  const m = (fn) => Math.max(...L.map(fn)), n = (fn) => Math.min(...L.map(fn));
  console.log(`${row} | ${clip} | ${fs.join(',')} | ${m((e) => e.beltSpread ?? 0)} | ${m((e) => Math.max(...e.feetVsTier0.map((x) => Math.abs(x.dx))))} | ${n((e) => Math.min(...e.feetVsTier0.map((x) => x.iouBest)))} | ${n((e) => Math.min(...e.bodyIouVsTier0.map((x) => x.iou)))} | ${m((e) => e.waistSeamWorst.step)}`);
}
void clipOf;

// ---------- contact sheets ----------
// rows = torso (+ head) tier, columns = legs tier; the diagonal is the original tier re-assembled from its own slices
for (const row of ['sword', 'bow']) {
  for (const [clip, f] of Object.entries(CLIPS)) {
    const tiles = []; for (const B of TIERS) for (const L of TIERS) tiles.push(big(doll(row, f, L, B)));
    writePNG(`${OUT}mix-${row}-${clip}-4x.png`, grid(tiles, 4, 8));
  }
  const frames = []; for (let f = 0; f < 10; f++) { const tiles = []; for (const B of TIERS) for (const L of TIERS) tiles.push(small(doll(row, f, L, B))); frames.push(grid(tiles, 4, 2)); }
  writePNG(`${OUT}mix-${row}-ingame.png`, grid(frames, 5, 12));
}

// ---------- sword clean-out trial ----------
for (const t of TIERS) {
  const tiles = [];
  for (let f = 0; f < 10; f++) tiles.push(big(original(t, 0, f)));
  for (let f = 0; f < 10; f++) tiles.push(big(doll('sword', f, t, t, false)));
  for (let f = 0; f < 10; f++) tiles.push(big(doll('sword', f, t, t, true)));
  writePNG(`${OUT}sword-cleanout-t${t}.png`, grid(tiles, 10, 6));
}
{
  const tiles = [];
  for (const t of TIERS) { for (let f = 0; f < 10; f++) tiles.push(small(original(t, 0, f))); for (let f = 0; f < 10; f++) tiles.push(small(doll('sword', f, t, t, true))); }
  writePNG(`${OUT}sword-cleanout-ingame.png`, grid(tiles, 10, 4));
}
console.log('wrote ' + OUT);
