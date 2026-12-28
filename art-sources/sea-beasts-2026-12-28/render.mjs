// The beasts of the sea and the fire on a ship, drawn like the boats (../boats-raised-2026-12-27/render.mjs: same view, light and
// rim; what lies under the water is tinted by it). node render.mjs shark | serpent | shadow | fire -> client/public/sprites/sea.
import { Mesh, render } from "../boats-raised-2026-12-27/render.mjs";
import { writePNG } from "../boats-raised-2026-12-27/png.mjs";
import { fileURLToPath } from "node:url";
const OUT = fileURLToPath(new URL("../../client/public/sprites/sea/", import.meta.url));
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y); return (hash(X,Y)*(1-u)+hash(X+1,Y)*u)*(1-v)+(hash(X,Y+1)*(1-u)+hash(X+1,Y+1)*u)*v; };
const mix = (a, b, t) => a.map((q, i) => q + (b[i] - q) * t), lerp = (a, b, t) => a + (b - a) * t, clamp = (t) => Math.max(0, Math.min(1, t)), T = Math.PI * 2;
const sub = (a, b) => a.map((q, i) => q - b[i]), len = (v) => Math.hypot(...v), norm = (v) => { const l = len(v) || 1; return v.map((q) => q / l); }, cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
// A body along a line of points [x, y, z, radius]; its skin is asked with the way along (px) and round it (0 back, 1 belly).
// up: which way its back points at a place; flat: how much lower than wide.
function body(M, line, skin, { up = () => [0, 0, 1], flat = 1, n = 16, cap = true } = {}) {
  M.part(); let along = 0;
  const rings = line.map((p, i) => { const a = line[Math.max(0, i-1)], b = line[Math.min(line.length-1, i+1)], d = norm(sub(b.slice(0, 3), a.slice(0, 3))), u0 = up(i / (line.length - 1)), s = norm(cross(d, u0)), u = cross(s, d); if (i) along += len(sub(p.slice(0, 3), line[i-1].slice(0, 3)));
    return { l: along, at: Array.from({ length: n + 1 }, (_, k) => { const g = k / n * T; return [0,1,2].map((q) => p[q] + (u[q] * Math.cos(g) * flat + s[q] * Math.sin(g)) * p[3]); }) }; });
  const round = (k) => { const q = k / n * 2; return q > 1 ? 2 - q : q; };
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < n; k++) { const A = rings[i-1], B = rings[i]; M.quad(A.at[k], B.at[k], B.at[k+1], A.at[k+1], [A.l, round(k)], [B.l, round(k)], [B.l, round(k+1)], [A.l, round(k+1)], skin); }
  if (cap) for (const [r, p] of [[rings[0], line[0]], [rings.at(-1), line.at(-1)]]) for (let k = 0; k < n; k++) M.quad(p.slice(0, 3), r.at[k], r.at[k+1], p.slice(0, 3), [r.l, .5], [r.l, round(k)], [r.l, round(k+1)], [r.l, .5], skin);
}
// a thin fin: a fan of points round the first, both sides seen
const fin = (M, pts, skin) => { M.part(); for (let i = 2; i < pts.length; i++) M.quad(pts[0], pts[i-1], pts[i], pts[0], [0, 0], [6, i], [6, i+1], [0, 0], skin); };
const ball = (M, c, r, skin, squash = 1) => { M.part(); const n = 10, P = (i, j) => { const a = i / n * T, b = j / n * Math.PI; return [c[0] + r*Math.sin(b)*Math.cos(a), c[1] + r*Math.sin(b)*Math.sin(a), c[2] + r*Math.cos(b)*squash]; }; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M.quad(P(i,j), P(i+1,j), P(i+1,j+1), P(i,j+1), [i,j],[i+1,j],[i+1,j+1],[i,j+1], skin); };
const plain = (c, a = .16) => (u, v) => { const k = 1 - a/2 + a * noise(u * .5, v * 3); return c.map((q) => q * k); };
const UNDER = 1e-9, ALL = [{ parts: [0], shade: [0] }]; // so slight a sinking tints what is under the water and moves nothing
const sheet = (file, W, H, n, cols, draw) => { const w = W*cols, h = H*Math.ceil(n/cols), A = new Uint8Array(w*h*4); for (let i = 0; i < n; i++) { const im = draw(i); for (let y = 0; y < H; y++) A.set(im.subarray(y*W*4, (y+1)*W*4), ((Math.floor(i/cols)*H+y)*w+(i%cols)*W)*4); } writePNG(OUT + file + ".png", { w, h, width: w, height: h, data: A }); console.log(file, w, h); };
// broken water round the places [x, y, r] where something comes through it
function foam(im, W, H, spots, f) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y*W+x)*4, A = im[p+3]/255; if (A > .97) continue; let a = 0;
  for (const [cx, cy, r] of spots) { const d = Math.hypot(x-cx, (y-cy)/.72) / r, t = noise(x*.24 + f*5, y*.34 + f*3); a = Math.max(a, Math.exp(-(((d-1.05)/.2)**2)) * clamp(t*2.3-.45), Math.exp(-(((d-1.5)/.16)**2)) * clamp(t*2-.8) * .6); }
  a *= .9 * (1 - A); const o = a + A || 1; [222, 236, 238].forEach((q, n) => { im[p+n] = (im[p+n]*A + q*a) / o; }); im[p+3] = Math.round((a + A) * 255); } return im; }

// ---- shark: about 70 px long, its back fin through the water; open jaws at the bite ----
const sharkSkin = (u, v) => { const c = v > .62 ? [196, 202, 200] : mix([84, 98, 108], [104, 118, 126], v), k = .9 + .2 * noise(u * .3, v * 6); return c.map((q) => q * k); }, GILL = plain([58, 68, 76]), MAW = plain([120, 38, 40]), TOOTH = plain([236, 230, 212], .05), EYE = () => [16, 16, 18];
function shark(sway, bite = 0) {
  const M = new Mesh(), N = 22, line = Array.from({ length: N + 1 }, (_, i) => { const t = i / N, x = lerp(-36, 34, t), k = Math.max(0, .55 - t) / .55, r = t > .62 ? 9.4 * Math.sqrt(Math.max(.02, 1 - ((t - .62) / .4) ** 2)) : lerp(2.6, 9.4, Math.sin(t / .62 * Math.PI / 2));
    return [x, Math.sin(sway - (1 - t) * 3.4) * 8 * k * k, -12.5 + bite * 30 * Math.pow(Math.max(0, (t - .3) / .7), 1.4), r]; }), at = (t) => line[Math.round(t * N)];
  body(M, line, sharkSkin, { flat: .86 });
  const d = at(.56), z = d[2] + 7; fin(M, [[d[0]-8, d[1], z], [d[0]+8, d[1], z], [d[0]+1, d[1], z+13], [d[0]-8, d[1], z+20], [d[0]-7, d[1], z+9]], plain([78, 90, 100])); M.tube([d[0]+7, d[1], z], [d[0]-7.5, d[1], z+19.5], 1.9, .6, plain([78, 90, 100]), true, 6);
  const q = line[0], w = line[1], e = [q[0]-w[0], q[1]-w[1]], g = Math.atan2(e[1], e[0]), tail = (l, h, a = 0) => [q[0] + Math.cos(g+a)*l, q[1] + Math.sin(g+a)*l, q[2] + h];
  fin(M, [tail(-2, 0), tail(3, 5), tail(13, 16), tail(7, 3), tail(9, -8), tail(2, -3)], plain([80, 92, 102]));
  for (const s of [-1, 1]) { const p = at(.68); fin(M, [[p[0]+4, p[1]+s*7, p[2]-2], [p[0]-5, p[1]+s*7, p[2]-3], [p[0]-15, p[1]+s*21, p[2]-5], [p[0]-6, p[1]+s*20, p[2]-4]], plain([88, 102, 112])); const h = at(.9); ball(M, [h[0], h[1]+s*6.2, h[2]+2.6], 1.3, EYE); for (let k = 0; k < 3; k++) { const y = at(.73 + k*.02); M.tube([y[0]+k*1.5, y[1]+s*8.8, y[2]+3], [y[0]+k*1.5-1, y[1]+s*9, y[2]-3], .5, .5, GILL); } }
  if (bite) { const h = at(1), o = bite * 5.5; ball(M, [h[0]-6, h[1], h[2]-6.2-o*.2], 4.4, MAW, .5 + bite*.35); body(M, [[h[0]-16, h[1], h[2]-6-o*.4, 5.4], [h[0]-8, h[1], h[2]-7-o*.9, 4.6], [h[0]-2, h[1], h[2]-7-o*1.2, 2]], sharkSkin, { flat: .4, up: () => [0,0,1] });
    for (let k = -3; k <= 3; k++) { const y = k*1.5, x = h[0]-1 - k*k*.42; M.tube([x, h[1]+y, h[2]-1.4], [x, h[1]+y, h[2]-4.6], .75, .1, TOOTH, true, 5); M.tube([x-1.5, h[1]+y, h[2]-6-o], [x-1.5, h[1]+y, h[2]-3.6-o], .7, .1, TOOTH, true, 5); } }
  M.wl = [[0, 0]]; return { M };
}

// ---- the sea serpent of the old sea charts: neck and head over the rail, coils out to either side; it faces the viewer ----
const BACK = [52, 84, 74], SIDE = [82, 112, 88], BELLY = [188, 176, 130];
const scale = (u, v) => { const row = Math.floor(u / 5), q = (((v * 30 + (row & 1) * .5) % 1) + 1) % 1, e = ((u % 5) + 5) % 5; if (v > .68) { const c = mix(SIDE, BELLY, clamp((v - .68) / .08)), k = e < 1 ? .74 : 1.02; return c.map((x) => x * k); }
  const c = mix(BACK, SIDE, clamp(v / .6)), k = (e < 1.1 || q < .13 ? .76 : 1) * (.88 + .26 * noise(u * .09, v * 5)); return c.map((x) => x * k); };
const FIN = (u, v) => { const k = .82 + .3 * (((Math.round(v) % 2) + 2) % 2); return [150 * k, 92 * k, 62 * k]; }, HORN = plain([206, 194, 158]), GOLD = () => [240, 190, 60];
// up 0-1: how far out of the water; t: where in its swaying; blow 0-1: how far the head has come down over the deck.
function serpent(up, t, blow, gape) {
  const M = new Mesh(), low = (1 - up) * -150, N = 26, sw = Math.sin(t) * 7 * (1 - blow), back = blow < 0 ? -blow * 16 : 0, b = Math.max(0, blow);
  // The neck: an S out of the water; at the blow it arches over and the head comes down in front.
  const neck = Array.from({ length: N + 1 }, (_, i) => { const k = i / N, h = lerp(-22, 104 - 34 * b + back * .4, Math.sin(Math.min(1, k * 1.06) * Math.PI / 2)); return [sw * k * k + Math.sin(k * 4.2 + t * .5) * 9 * (1 - k * .5), -8 - Math.sin(k * Math.PI) * (13 + back) + Math.pow(k, 2.4) * (30 + 62 * b), h - Math.pow(k, 5) * 34 * b + low, lerp(17, 9.5, Math.pow(k, .8))]; });
  body(M, neck, scale, { up: (k) => k < .6 ? [0, -1, .2] : [0, -1 + b * .6, .5 + b * .5] });
  for (let i = 3; i < N; i += 1) { const p = neck[i], q = neck[i+1], u = i / N, s = 9 * Math.sin(u * 3) + 5; const bk = [0, -1, .3 + b * u]; const l = len(bk); const o = (e, r) => [e[0], e[1] + bk[1]/l*r, e[2] + bk[2]/l*r]; M.part(); M.quad(o(p, p[3]-1), o(q, q[3]-1), o(q, q[3] + s*.55), o(p, p[3] + s), [0,i],[4,i],[4,i],[0,i], FIN); }
  // The head: skull and upper jaw, lower jaw hanging by `gape`, horns, cheek fins, eyes.
  const h = neck[N], dirY = .96, dz = -.28 - b * .55, f = (a, s, z) => [h[0] + s, h[1] + a * dirY - z * dz * .6, h[2] + a * dz + z];
  body(M, [[...f(-7, 0, 2), 9], [...f(3, 0, 4), 12.4], [...f(13, 0, 3), 11], [...f(24, 0, 1), 8.2], [...f(33, 0, 0), 6.6], [...f(38, 0, -1), 3.6]], scale, { flat: .62, up: () => [0, .25 + b * .4, 1] });
  body(M, [[...f(4, 0, -5 - gape * 2), 9], [...f(14, 0, -7 - gape * 8), 7.6], [...f(25, 0, -8 - gape * 14), 5.4], [...f(32, 0, -8 - gape * 17), 2.8]], scale, { flat: .4, up: () => [0, -.2, -1] });
  if (gape > .1) { body(M, [[...f(5, 0, -3 - gape*2), 7.4], [...f(15, 0, -4 - gape*5), 6.6], [...f(24, 0, -5 - gape*8), 4]], MAW, { flat: .5 + gape * .5 });
    for (const s of [-1, 1]) for (const [a, r, l] of [[33, 3.8, 6.5], [27, 5.6, 4.2], [21, 6.6, 3.6]]) { M.tube(f(a, s*r, -3), f(a, s*r*.94, -3 - l*(.5+gape*.5)), 1.2, .15, HORN, true, 6); M.tube(f(a-3, s*r*.8, -7 - gape*12*(a/33)), f(a-3, s*r*.8, -3.5 - gape*11*(a/33)), 1, .15, HORN, true, 6); } }
  for (const s of [-1, 1]) { ball(M, f(15, s*8.4, 6.6), 2.9, GOLD); ball(M, f(16.4, s*9.4, 7), 1.5, EYE); M.path([f(9, s*7, 9.8), f(15, s*9.6, 10.4), f(20, s*7.2, 7.6)], 1.7, plain(BACK));
    M.tube(f(1, s*7, 8), f(-10, s*11, 17), 2.6, 1.7, HORN); M.tube(f(-10, s*11, 17), f(-19, s*10, 28), 1.7, .3, HORN); ball(M, f(35, s*2.6, 3.4), 1, EYE);
    fin(M, [f(0, s*9, 0), f(3, s*12, 9), f(-7, s*27, 13), f(-9, s*23, 5), f(-8, s*28, -1), f(-6, s*20, -6), f(-2, s*20, -12), f(1, s*10, -8)], FIN); }
  // The coils: two humps on the one side, one and the tail on the other.
  const hump = (x0, x1, top, r, y, lag) => { const lift = Math.sin(t + lag) * 4, n = 16, L = Array.from({ length: n + 1 }, (_, i) => { const k = i / n; return [lerp(x0, x1, k), y + Math.sin(k * Math.PI) * -5, lerp(-24, top + lift, Math.sin(k * Math.PI)) + low * .7, r * (.86 + .14 * Math.sin(k * Math.PI))]; }); body(M, L, scale, { up: (k) => [(k - .5) * 1.6, -.12, 1] });
    for (let i = 3; i < n - 3; i++) { const p = L[i], q = L[i+1]; M.part(); const g = (e, k, s) => { const w = (k - .5) * 1.6, l = Math.hypot(w, 1); return [e[0] + w/l*s, e[1], e[2] + s/l]; }; M.quad(g(p, i/n, p[3]-1), g(q, (i+1)/n, q[3]-1), g(q, (i+1)/n, q[3]+4), g(p, i/n, p[3]+7), [0,i],[4,i],[4,i],[0,i], FIN); } };
  hump(-34, -86, 23, 14, 2, .8); hump(-92, -128, 11, 10.5, 6, 2); hump(34, 88, 25, 14, 0, 2.6);
  const z = Math.sin(t + 1.2) * 6, L = Array.from({ length: 15 }, (_, i) => { const k = i / 14; return [lerp(100, 122, k) + Math.sin(k * 3) * 8 + z * k * k, 6, lerp(-20, 44, k) + low * .8, lerp(9, 1.4, k)]; }); body(M, L, scale, { up: () => [-1, 0, .2] }); const e = L[14]; fin(M, [e.slice(0, 3), [e[0]-9, 6, e[2]+8], [e[0]-3, 6, e[2]+17], [e[0]+3, 6, e[2]+9], [e[0]+11, 6, e[2]+10], [e[0]+6, 6, e[2]-1]], FIN);
  M.wl = [[0, 0]]; return { M };
}

const what = process.argv[2];
if (what === "shark") { // 16 headings x 4 beats of the tail; then the bite, 16 headings x 3
  const W = 100, H = 92, swim = [0, 1, 2, 3].map((k) => shark(k / 4 * T)), bite = [.45, 1, .6].map((k, i) => shark(i * 1.3, k));
  sheet("shark", W, H, 112, 16, (i) => { const r = i >> 4, f = (i & 15) / 16 * T, im = render(r < 4 ? swim[r] : bite[r-4], f, W, H, 50, 50, ALL, UNDER)[0]; for (let p = 3; p < im.length; p += 4) if (im[p] < 250 && im[p]) { for (const c of [1, 2, 3]) im[p-c] *= .5; im[p] = Math.min(235, im[p] * 1.5); }
    return r < 4 ? foam(im, W, H, [[50 + Math.cos(f)*-1, 50 + Math.sin(f)*-.8, 7]], r) : foam(im, W, H, [[50 + Math.cos(f)*17, 50 + Math.sin(f)*13, 15]], r); });
} else if (what === "serpent") { // 0-3 rising (played back: diving), 4-9 swaying, 10-13 the blow
  const W = 300, H = 264, X = 150, Y = 172, spots = (u) => [[X, Y-6, 24*u+4], [X-42, Y+2, 19*u], [X-80, Y+2, 17*u], [X-95, Y+5, 13*u], [X-126, Y+5, 12*u], [X+40, Y, 19*u], [X+84, Y, 18*u], [X+100, Y+5, 13*u]];
  const F = [...[.22, .5, .76, .93].map((u, i) => [u, i*.5, 0, u > .7 ? .5 : 0]), ...[0,1,2,3,4,5].map((k) => [1, k/6*T, 0, k === 2 || k === 3 ? .35 : .12]), [1, 0, -1, .5], [1, 0, .55, 1], [1, 0, 1, .85], [1, 0, .5, .3]];
  sheet("serpent", W, H, 14, 7, (i) => foam(render(serpent(...F[i]), 0, W, H, X, Y, ALL, UNDER)[0], W, H, spots(Math.min(1, F[i][0]*1.2)), i));
} else if (what === "shadow") { // the serpent under the water, seen from straight above, head to the right: the game turns and flattens it
  const W = 190, H = 70; sheet("serpentShadow", W, H, 6, 1, (f) => { const im = new Uint8Array(W*H*4), pts = Array.from({ length: 60 }, (_, i) => { const k = i/59; return [12 + k*164, 35 + Math.sin(k*8.5 - f/6*T) * 17 * (1 - k*.55), k > .93 ? 6.5 : 2.5 + 7.5*Math.sin(Math.min(1, k*1.25)*Math.PI/2)]; });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let d = 99; for (const [a, b, r] of pts) d = Math.min(d, Math.hypot(x-a, y-b) - r); const a = clamp(1 - (d+2)/6) * (.5 + .12*noise(x*.12, y*.2)), p = (y*W+x)*4; im[p] = 8; im[p+1] = 24; im[p+2] = 34; im[p+3] = Math.round(a*255); } return im; });
} else if (what === "fire") { // 8 moments of a flame (top row), 4 puffs of smoke (below)
  const W = 40, H = 56, RAMP = [[70, 14, 8], [168, 44, 14], [230, 104, 22], [250, 178, 52], [255, 236, 150]];
  sheet("fire", W, H, 16, 8, (i) => { const im = new Uint8Array(W*H*4), smoke = i > 7, put = (p, c, a) => { im[p] = c[0]; im[p+1] = c[1]; im[p+2] = c[2]; im[p+3] = Math.round(clamp(a)*255); };
    if (smoke && i > 11) return im;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y*W+x)*4;
      if (smoke) { const d = Math.hypot(x-20, y-28)/17, n = noise(x*.2 + i*9, y*.2)*.6 + noise(x*.45, y*.45 + i*7)*.4; put(p, [62 + 40*n, 56 + 36*n, 52 + 34*n], (1 - d*d) * (n*1.7 - .25) * .8); continue; }
      const q = (H-3-y)/(H-5), wob = (noise(i*1.7 + q*3.2, 4) - .5) * 15 * q, wid = 13.5 * Math.pow(Math.max(0, 1-q), .7) * (q < .12 ? .62 + q*3.2 : 1), lick = noise(x*.24 + 7*i, y*.13 + i*1.37), e = q < 0 ? 0 : 1 - Math.abs(x - 20 - wob)/Math.max(.5, wid) - (lick - .35) * (.35 + q), heat = clamp(e * 1.25) * (1.12 - q*.62);
      if (e <= .02) continue; const h = Math.min(3.99, heat*4.4), k = Math.floor(h); put(p, mix(RAMP[k], RAMP[k+1], h-k), e < .1 ? .75 : 1); } return im; });
}
