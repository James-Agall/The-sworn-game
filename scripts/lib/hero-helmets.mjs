// Helmets cut from the game's own soldiers, sized and colour-matched to the hero, and painted onto his finished bodies (hero-helmets-bake.mjs).
// The bodies are never cut up in the game: it gets finished pictures of only the pixels a helmet changes.
// Each: src picture, outline in source pixels, scale, and at = where the cut-out's top-left goes, measured from the hero's own head box at (107,73) in body a0.
import { readPNG } from "./png.mjs";
const P = "client/public/sprites/", B = "client/public/paper-doll/hero-library/bodies/", R = "art-sources/paper-doll/hero-selected/registered/";
// Painted plates, in body a0 pixels. s(x, y, brightness) sets steel, c(x, y, rgb) any colour. Rolled edge, centre ridge, slots, rivets, lower plate.
function bevorPlate(s, c) {
  for (let x = 123; x <= 132; x++) { c(x, 88, [58, 36, 30]); c(x, 89, x < 125 ? [104, 64, 50] : [156, 102, 80]); c(x, 90, x < 125 ? [122, 78, 62] : [186, 130, 104]); }
  for (const [x, y] of [[126, 89], [127, 89], [128, 89], [128, 90], [131, 89]]) c(x, y, [26, 17, 16]);
  for (let y = 91; y <= 99; y++) { const l = y < 94 ? 121 : y < 96 ? 122 : y === 96 ? 123 : y === 97 ? 124 : y === 98 ? 126 : 128, r = y < 97 ? 133 : y < 99 ? 132 : 131;
    for (let x = l; x <= r; x++) { if (x === l || x === r || y === 99) { s(x, y, 26); continue; } let v = x < 129 ? 104 + (x - 121) * 9 : x === 129 ? 206 : 142 - (x - 130) * 24; v -= (y - 93) * 5; if (y === 91) v = x < 130 ? 150 + (x - 121) * 7 : 158; if (y === 92) v *= .66; const seam = x < 126 ? 95 : 96; if (y === seam) v *= .55; if (y > seam) v = v * .86 + (y === seam + 1 ? 22 : 0); s(x, y, v); } }
  for (const x of [124, 125, 126, 127, 131]) s(x, 93, 26);
  for (const x of [124, 125, 126, 127]) s(x, 94, 168 + (x - 124) * 6);
  s(122, 93, 196); }
function facePlate(s) {
  for (let y = 90; y <= 99; y++) { const l = y < 94 ? 119 : y < 96 ? 120 : y === 96 ? 121 : y === 97 ? 122 : y === 98 ? 124 : 127, r = y < 97 ? 132 : y < 99 ? 131 : 130;
    for (let x = l; x <= r; x++) { if (x === l || x === r || y === 99) { s(x, y, 26); continue; } let v = x < 129 ? 98 + (x - 119) * 8.5 : x === 129 ? 222 : 138 - (x - 130) * 26; v -= (y - 92) * 4.5; if (y === 90) v = x < 129 ? 202 : 160; if (y === 91) v *= .72; if (x === 121 && y < 96) v *= .55; if (y === 97) v = Math.min(228, v * 1.2 + 12); if (y === 98) v *= .7; s(x, y, v); } }
  for (const [x, y] of [[123, 93], [125, 93], [127, 93], [124, 95], [126, 95], [131, 93], [131, 95]]) s(x, y, 24);
  for (const [x, y] of [[120, 92], [120, 94]]) s(x, y, 188); }
export const HELMETS = {
  knight: { name: "Knight's closed helm", src: "knightWalk0", poly: [[57,20],[66,15],[80,15],[91,26],[91,42],[86,51],[80,53],[73,49.5],[65,46],[60,42],[57,32]], scale: .75, at: [3, 1] },
  grille: { name: "Grilled visor", src: "knightT2Walk0", poly: [[58,30],[66,20],[80,20],[91,34],[90,42],[87,50],[83,54],[77,52],[71,48.8],[65,45],[60,42.5]], scale: .82, at: [3, 1] },
  sallet: { name: "Open sallet", src: "spearmanWalk0", poly: [[56,50],[60,36],[69,28],[84,28],[92,40],[92,46],[86,44.5],[74,44.5],[71,45],[70,49.6],[57,50]], scale: .88, at: [-1, 0], face: 86, allSteel: true },
  nasal: { name: "Nasal helm", src: "spearmanWalk0", poly: [[64,43],[64,36],[69,28],[84,28],[89,37],[89.6,43.4]], scale: .94, at: [3, 0], face: 85, nose: [130, 86, 8], allSteel: true },
  visor: { name: "Sallet with face plate", src: "pikemanWalk0", poly: [[60,61],[64,48],[70,42],[84,42],[91,54],[90,58],[88,69],[84,71.5],[78,69.5],[73,66],[70,63],[60,63]], scale: .92, at: [1, 1], steelFace: true, lift: 14, plate: facePlate },
  bevor: { name: "Sallet and chin guard", src: "townKnightWalk0", poly: [[61,52],[65,38],[73,28],[88,28],[97,38],[98,50],[96,60],[90,60.5],[84,58],[78,55],[76,53],[61,53]], scale: .82, at: [0, 1], lift: 14, plate: bevorPlate } };
const grey = (r, g, b) => Math.max(r, g, b) > 45 && (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b) < .26;
function inside(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if ((b > y) !== (q > y) && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; } return c; }
const tone = (im, test) => { const s = [0, 0, 0]; let n = 0; for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const p = (y * im.w + x) * 4, [r, g, b, a] = im.data.subarray(p, p + 4); if (a > 200 && test(x, y) && grey(r, g, b)) { s[0] += r; s[1] += g; s[2] += b; n++; } } return s.map((v) => v / n); };
const cache = {};
export function cutHelmet(game, id) { if (cache[id]) return cache[id]; const H = HELMETS[id], im = readPNG(`${game}/${P}${H.src}.png`), hero = readPNG(`${game}/${B}foot-a3-0.png`), xs = H.poly.map((p) => p[0]), ys = H.poly.map((p) => p[1]), x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), k = H.scale;
  const want = tone(hero, (x, y) => y < 101), have = tone(im, (x, y) => inside(H.poly, x + .5, y + .5)), dev = (q, t, m) => { let s = 0, n = 0; for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) { const p = (y * q.w + x) * 4, c = q.data.subarray(p, p + 4); if (c[3] > 200 && t(x, y) && grey(c[0], c[1], c[2])) { s += (c[1] - m) ** 2; n++; } } return Math.sqrt(s / n); };
  const con = dev(hero, (x, y) => y < 101, want[1]) / dev(im, (x, y) => inside(H.poly, x + .5, y + .5), have[1]), wl = (want[0] + want[1] + want[2]) / 3, steel = (c) => { const v = c.map((q, m) => want[m] + (H.lift ?? 0) + (q - have[m]) * con), l = (v[0] + v[1] + v[2]) / 3; return v.map((q, m) => Math.max(18, Math.min(250, q * .35 + l * want[m] / wl * .65))); };
  const w = Math.ceil((Math.max(...xs) - x0) * k) + 2, h = Math.ceil((Math.max(...ys) - y0) * k) + 2, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0, c = [0, 0, 0]; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const sx = x0 + (x + (i + .5) / 4) / k, sy = y0 + (y + (j + .5) / 4) / k; if (!inside(H.poly, sx, sy) || sx < 0 || sy < 0) continue; const p = ((sy | 0) * im.w + (sx | 0)) * 4, q = im.data[p + 3] / 255, col = im.data.subarray(p, p + 3), g = grey(...col), l = col[0] * .3 + col[1] * .59 + col[2] * .11, brass = col[0] > 125 && col[0] - col[2] > 60, use = g ? steel([...col]) : H.allSteel && !brass ? steel(Array(3).fill(l > 40 ? l * 1.15 + 34 : l)) : H.steelFace && l > 70 ? steel([l * .97, l * .92, l * .92]) : col; a += q; for (let m = 0; m < 3; m++) c[m] += q * use[m]; }
    if (a > 7.5) d.set([...c.map((v) => Math.round(v / a)), a > 12 ? 255 : Math.round(a / 16 * 255)], (y * w + x) * 4); }
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0, rim = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) rim.push((y * w + x) * 4);
  for (const p of rim) for (let m = 0; m < 3; m++) d[p + m] = Math.round(d[p + m] * .3 + [30, 23, 21][m] * .7);
  return cache[id] = { w, h, data: d }; }
const head = (x, y) => x >= 107 && x <= 138 && y >= 73 && (y <= 95 || (y <= 97 && x >= 117) || (y <= 101 && x >= 122)), refs = {}, moved = {};
// How far the head has moved in this body, against pose a0 of the same outfit.
export function headShift(game, body, key, tier) { if (moved[key]) return moved[key]; const r = refs[tier] ??= readPNG(tier === 1 ? `${game}/${R}foot-a1-0.png` : `${game}/${B}foot-a${tier}-0.png`); let best = [1e18, 0, 0];
  for (let dy = -10; dy <= 26; dy++) for (let dx = -24; dx <= 24; dx++) { let e = 0; for (let y = 73; y <= 97 && e < best[0]; y += 1) for (let x = 107; x <= 137; x += 1) { if (!head(x, y)) continue; const p = (y * r.w + x) * 4, X = x + dx, Y = y + dy, q = X < 0 || Y < 0 || X >= body.w || Y >= body.h ? -1 : (Y * body.w + X) * 4, a = r.data[p + 3], b = q < 0 ? 0 : body.data[q + 3]; for (let m = 0; m < 3; m++) { const v = r.data[p + m] * a / 255 - (q < 0 ? 0 : body.data[q + m] * b / 255); e += v * v; } e += (a - b) ** 2; } if (e < best[0]) best = [e, dx, dy]; }
  return moved[key] = [best[1], best[2]]; }
export function wear(game, body, key, tier, id, fit) { const H = HELMETS[id], im = cutHelmet(game, id), [dx, dy] = headShift(game, body, key, tier), d = new Uint8Array(body.data), W = body.w;
  // Both arms cross in front of the head in the overhead tool pose: keep them whole. [from, to] in body pixels.
  const arms = /^foot-d\d-2$/.test(key) ? [[[114, 76], [126, 87]], [[133, 85], [131, 97]]] : [];
  const onArm = (x, y) => arms.some(([[a, b], [c, e]]) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2))); return Math.hypot(x - a - t * (c - a), y - b - t * (e - b)) < 4.6; });
  const hand = (x, y) => [fit.near, fit.far].some(([a, b]) => Math.hypot(x + .5 - a, y + .5 - b) < 6.5) || onArm(x + .5, y + .5), plate = refs.plate ??= readPNG(`${game}/${B}foot-a3-0.png`), own = refs.own ??= readPNG(`${game}/${R}foot-a1-0.png`);
  const old = new Set(); for (let y = 73; y <= 101; y++) for (let x = 107; x <= 138; x++) if (head(x, y) && !hand(x + dx, y + dy)) { const p = ((y + dy) * W + x + dx) * 4; if (d[p + 3]) { old.add(p); d[p + 3] = 0; } }
  // Riding heads are a little larger: loose hair behind the neck, clear of any raised hand.
  if (key.startsWith("mounted")) for (let y = 74; y <= 97; y++) for (let x = 100; x <= 112; x++) { const X = x + dx, Y = y + dy; if (X >= 0 && y < (tier === 1 ? 98 : 95) && ![fit.near, fit.far].some(([a, b]) => Math.hypot(X - a, Y - b) < 16)) d[(Y * W + X) * 4 + 3] = 0; }
  // Four riding poses hold the head lower: the old helmet's chin and neck edge reach further down there.
  if (/^mounted-(a2-3|a2-8|c2-8|b3-3)$/.test(key)) for (let y = 94; y <= 104; y++) for (let x = 98; x <= 142; x++) { const X = x + dx, Y = y + dy; if ((x <= 112 ? y <= 100 : x >= 124) && !hand(X, Y)) d[(Y * W + X) * 4 + 3] = 0; }
  // Mail collar, copied from the plate outfit's own neck: fills what the old head hid, and gives the mail shirt a collar under a helmet.
  const collar = (x, y) => { const q = (y * plate.w + x) * 4, c = plate.data.subarray(q, q + 4); return c[3] > 200 && c[0] < 125 ? [...c] : null; };
  for (let y = 90; y <= (tier === 1 ? 106 : 101); y++) for (let x = 114; x <= 127 + (y > 100 ? 2 : 0); x++) { const X = x + dx, Y = y + dy, p = (Y * W + X) * 4; if (hand(X, Y)) continue; const c = body.data.subarray(p, p + 3), skin = c[0] > 110 && c[0] - c[2] > 45, bare = !d[p + 3]; if (!bare && !(tier === 1 && ((skin && (y <= 100 || fit.near[1] > 109)) || y <= 100))) continue; const m = collar(x, y < 100 ? 100 + (y % 4) : Math.min(y, 104)); if (m) d.set(m, p); else if (bare || skin) d.set([44, 39, 37, 255], p); }
  // Open helmets: the hair is tucked under a mail coif, so only the hero's own face shows. Rows are [left edge, face starts] in body a0 pixels.
  if (H.face) for (let y = H.face; y <= 103; y++) { const back = y < 93 ? 111 : y < 97 ? 112 : 113, edge = y < 92 ? 122 : y < 95 ? 121 : y < 97 ? 122 : y < 99 ? 124 : 99, front = y < 99 ? 131 : y === 99 ? 130 : y === 100 ? 129 : 127;
    for (let x = 107; x <= 138; x++) { const X = x + dx, Y = y + dy, p = (Y * W + X) * 4; if (hand(X, Y)) continue; if (x < back || x > front) { if (y < 96) d[p + 3] = 0; continue; } const chin = y >= 99;
      if (!chin && x >= edge) { const q = (y * own.w + x) * 4; if (y < 90) d.set(x === front ? [30, 22, 20, 255] : y < 89 ? [96, 60, 46, 255] : [186, 124, 96, 255], p); else d.set(own.data.subarray(q, q + 4), p); if (x === front) d.set([30, 22, 20, 255], p); continue; }
      if (y > 100 && (x < 116 || fit.near[1] < 109)) continue;
      const rim = x === back || (chin && x === front) || (!chin && x === edge - 1), link = (x + (y >> 1)) % 2 ? 1.18 : .82, lit = 104 - (118 - x) ** 2 * .7 - (y - 88) * 1.6 - (y < 89 ? 34 : 0), v = Math.max(34, lit * link); d.set(rim ? [36, 31, 30, 255] : [v * 1.03, v * .98, v * .96, 255].map(Math.round), p); } }
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const s = (y * im.w + x) * 4, X = 107 + H.at[0] + dx + x, Y = 73 + H.at[1] + dy + y, a = im.data[s + 3] / 255; if (!a || hand(X, Y)) continue; const p = (Y * W + X) * 4, b = d[p + 3] / 255, t = a + b * (1 - a); for (let m = 0; m < 3; m++) d[p + m] = Math.round((im.data[s + m] * a + d[p + m] * b * (1 - a)) / t); d[p + 3] = Math.round(t * 255); }
  if (H.plate) { const c = (x, y, q) => { if (!hand(x + dx, y + dy)) d.set([...q.map((v) => Math.max(0, Math.min(255, Math.round(v)))), 255], ((y + dy) * W + x + dx) * 4); }; H.plate((x, y, v) => c(x, y, [v * 1.03, v * .985, v * .965]), c); }
  if (H.nose) { const [nx, ny, n] = H.nose; for (let j = 0; j < n; j++) for (let i = -1; i <= 1; i++) { const X = nx + dx + i, Y = ny + dy + j; if (hand(X, Y) || (j === n - 1 && i)) continue; d.set(i || j === n - 1 ? [34, 26, 24, 255] : [196 - j * 7, 186 - j * 7, 180 - j * 7, 255], (Y * W + X) * 4); } }
  // Specks of the old hair left behind the new helmet: small islands that touch nothing else.
  const x0 = Math.max(0, 94 + dx), x1 = Math.min(W - 1, 144 + dx), y0 = Math.max(0, 64 + dy), y1 = Math.min(body.h - 1, 106 + dy), seen = new Set();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y * W + x; if (!d[k * 4 + 3] || seen.has(k)) continue; const isle = [k]; let edge = false; seen.add(k);
    for (let i = 0; i < isle.length; i++) { const X = isle[i] % W, Y = (isle[i] / W) | 0; if (X === x0 || X === x1 || Y === y0 || Y === y1 || hand(X, Y)) edge = true; for (let j = -1; j <= 1; j++) for (let m = -1; m <= 1; m++) { const u = X + m, v = Y + j, q = v * W + u; if (u >= x0 && u <= x1 && v >= y0 && v <= y1 && d[q * 4 + 3] && !seen.has(q)) { seen.add(q); isle.push(q); } } }
    if (!edge && isle.length < 80) for (const q of isle) d.fill(0, q * 4, q * 4 + 4); }
  return { w: W, h: body.h, data: d }; }
