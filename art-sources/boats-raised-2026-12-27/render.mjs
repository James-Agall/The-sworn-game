// Solid boats in the world's own view: planks sampled from the painted boats, light from the upper left, dark rim.
// node render.mjs <look> writes its sheets to client/public/sprites/boats/raised; "node render.mjs wake" the wakes and the plank.
// Parts (rig): 0 hull, 1 masts and ropes, 2 set sails, 3 rolled-up sails.
import { readPNG, writePNG } from "./png.mjs";
import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL(".", import.meta.url)), ART = HERE + "../chatgpt-2026-12-25/for-queue-branch/boats/", OUT = HERE + "../../client/public/sprites/boats/raised/";
const now = { phase: 0, stroke: -1 }; // the moment drawn: the ripple of the sails, the stroke of the oars (-1: shipped)
const ship = readPNG(ART + "seaShip.png"), pir = readPNG(ART + "pirateShip.png");
const E = 50 * Math.PI / 180, KY = Math.sin(E), KZ = Math.cos(E), SS = 4;
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((a) => a / l); }, sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const L = norm([-0.5, 0.42, 0.95]);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, f = (t) => t * t * (3 - 2 * t), u = f(a), v = f(b); return (hash(X,Y)*(1-u)+hash(X+1,Y)*u)*(1-v)+(hash(X,Y+1)*(1-u)+hash(X+1,Y+1)*u)*v; };
// painted deck planks (they run along the boat), mirrored so they repeat without a seam
const patch = (im, x0, y0, w, h) => (u, v) => { const m = (t, n) => { t = ((Math.floor(t) % (2*n)) + 2*n) % (2*n); return t < n ? t : 2*n-1-t; }; const p = ((y0 + m(v, h)) * (im.w ?? im.width) + x0 + m(u, w)) * 4; return [im.data[p], im.data[p+1], im.data[p+2]]; };
const deckTex = patch(ship, 40, 29, 13, 38), pirTex = patch(pir, 40, 29, 13, 38);
const wood = (tex, k, seam = 0) => (u, v, s) => { const c = tex(u, v), n = .9 + .2 * noise(u * .25, v * 1.3); let f = k * n; if (seam) { const q = ((v % seam) + seam) % seam; if (q < .9) f *= .5; else if (q < 1.8) f *= 1.16; const row = Math.floor(v / seam), j = (((u + row * 23) % 46) + 46) % 46; if (j < .8) f *= .62; } const g = c[0]*.35+c[1]*.5+c[2]*.15; return c.map((x) => (x*(1-DULL)+g*DULL) * f); };
const DULL = .2;
const flat = (c, a = .12) => (u, v) => { const n = 1 - a / 2 + a * noise(u * .5, v * .5); return c.map((x) => x * n); };
const cloth = (c, stripe) => Object.assign((u, v) => { const q = ((u % 14) + 14) % 14, n = .93 + .12 * noise(u * .12, v * .1) - (q < .8 ? .16 : 0); const k = stripe && Math.floor(u / 14) % 2 ? stripe : c; return k.map((x) => x * n); }, { cloth: 1 });
const mats = (dark) => { const t = dark ? pirTex : deckTex, b = deckTex, h = dark ? 1.05 : .98; return { deck: wood(t, dark ? 1.15 : 1.12), side: wood(dark ? pirTex : b, h, 6.2), inner: wood(t, .8, 6.2), rail: wood(b, dark ? 1.05 : 1.38), beam: wood(b, dark ? .85 : 1.16), mast: wood(b, dark ? 1 : 1.28), crate: wood(b, 1.5, 4), keg: wood(b, .95, 3.2), rope: flat([196, 160, 104]), iron: flat([88, 88, 96]), darkhole: flat([30, 22, 20]) }; };

export class Mesh {
  constructor() { this.t = []; this.id = 0; this.rig = 0; }
  part() { return ++this.id; }
  quad(a, b, c, d, ua, ub, uc, ud, m) { for (const [p, q] of [[[a, b, c], [ua, ub, uc]], [[a, c, d], [ua, uc, ud]]]) this.t.push({ p, q, m, id: this.id, rig: this.rig }); }
  box(x0, x1, y0, y1, z0, z1, m, top = m) { this.part(); const f = (a, b, c, d, w, h, k) => this.quad(a, b, c, d, [0, 0], [w, 0], [w, h], [0, h], k), X = x1-x0, Y = y1-y0, Z = z1-z0;
    f([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],X,Y,top); f([x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1],X,Z,m); f([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],X,Z,m); f([x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1],Y,Z,m); f([x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1],Y,Z,m); }
  tube(a, b, r0, r1, m, cap = true, n = 10, same = false) { if (!same) this.part(); const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[2]) > .9 ? [1,0,0] : [0,0,1])), t = cross(d, s), len = Math.hypot(...sub(b, a)); const at = (c, r, i) => { const g = i / n * Math.PI * 2, x = Math.cos(g) * r, y = Math.sin(g) * r; return [0,1,2].map((k) => c[k] + s[k]*x + t[k]*y); };
    for (let i = 0; i < n; i++) { const u = i / n * 2 * Math.PI * r0; this.quad(at(a,r0,i), at(b,r1,i), at(b,r1,i+1), at(a,r0,i+1), [0,u],[len,u],[len,u+2],[0,u+2], m); if (cap) { this.quad(b, at(b,r1,i), at(b,r1,i+1), b, [2,2],[2,3],[3,3],[2,2], m); this.quad(a, at(a,r0,i), at(a,r0,i+1), a, [2,2],[2,3],[3,3],[2,2], m); } } }
  path(pts, r, m) { this.part(); for (let i = 1; i < pts.length; i++) this.tube(pts[i-1], pts[i], r, r, m, true, 6, true); }
}
const lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
// hull: L length, W half width, low = share of the width at the waterline, sheer(t), deck height
function hull(M, o, m) {
  const N = 36, x = (t) => (t - .5) * o.L, w = (t) => { const a = o.bow ?? .55, s = o.stern ?? .72; if (t > a) { const k = (t - a) / (1 - a); return o.W * Math.sqrt(Math.max(0, 1 - Math.pow(k, o.full ?? 2.1))) ; } const k = 1 - t / a; return o.W * lerp(1, s, k * k); };
  const z = (t) => o.side + (o.up ?? 8) * Math.pow(Math.max(0, (t - .45) / .55), 2.2) + (o.upS ?? 4) * Math.pow(Math.max(0, (.45 - t) / .45), 2);
  const low = o.low ?? .74, T = o.thick ?? 2.6, ts = Array.from({ length: N + 1 }, (_, i) => i / N), rake = (t, h) => x(t) - (t > .8 ? (t - .8) / .2 * (o.rake ?? 9) * (1 - h) : 0) + (t < .15 ? (.15 - t) / .15 * 4 * (1 - h) : 0);
  const H = [0, .3, .6, 1], wid = (t, h) => w(t) * lerp(low, 1, Math.pow(h, .7));
  for (const s of [-1, 1]) {
    M.part(); for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = ts[i], b = ts[i+1], P = (t, h) => [rake(t, h), s * wid(t, h), z(t) * h]; M.quad(P(a,H[j]), P(b,H[j]), P(b,H[j+1]), P(a,H[j+1]), [x(a), z(a)*H[j]], [x(b), z(b)*H[j]], [x(b), z(b)*H[j+1]], [x(a), z(a)*H[j+1]], m.side); }
    M.part(); for (let i = 0; i < N; i++) { const a = ts[i], b = ts[i+1], P = (t, zz) => [x(t) - (t > .97 ? T : 0), s * Math.max(0, w(t) - T), zz]; M.quad(P(a,o.deck), P(b,o.deck), P(b,z(b)), P(a,z(a)), [x(a), 0], [x(b), 0], [x(b), z(b)-o.deck], [x(a), z(a)-o.deck], m.inner); }
    const edge = ts.map((t) => [x(t), s * w(t), z(t) + .6]); M.path(edge, o.rail ?? 2, m.rail);
    if (o.wale) M.path(ts.map((t) => [rake(t, .55), s * (wid(t, .55) + .4), z(t) * .55]), 1.5, m.beam);
    for (let t = .06; t < .95; t += (o.rib ?? .13)) M.tube([x(t), s * w(t), z(t) - 5], [x(t), s * (w(t) + .5), z(t) + 2.6], 2, 2, m.beam);
  }
  M.part(); for (let i = 0; i < N; i++) { const a = ts[i], b = ts[i+1], wa = Math.max(0, w(a) - T), wb = Math.max(0, w(b) - T); M.quad([x(a),-wa,o.deck],[x(b),-wb,o.deck],[x(b),wb,o.deck],[x(a),wa,o.deck],[x(a),-wa],[x(b),-wb],[x(b),wb],[x(a),wa],m.deck); }
  const w0 = w(0), z0 = z(0); M.part(); M.quad([rake(0,0),-w0*low,0],[rake(0,0),w0*low,0],[x(0),w0,z0],[x(0),-w0,z0],[-w0*low,0],[w0*low,0],[w0,z0],[-w0,z0],m.side); M.part(); M.quad([x(0)+T,-w0+T,o.deck],[x(0)+T,w0-T,o.deck],[x(0)+T,w0-T,z0],[x(0)+T,-w0+T,z0],[-w0,0],[w0,0],[w0,z0],[-w0,z0],m.inner); M.path([[x(0),-w0,z0+.6],[x(0),w0,z0+.6]], o.rail ?? 2, m.rail);
  M.path([[x(1) - (o.rake ?? 9), 0, 0], [x(1) - 1, 0, z(1) * .6], [x(1) + 2, 0, z(1) + (o.stem ?? 5)]], (o.rail ?? 2) + .5, m.beam);
  M.wl = [...ts.map((t) => [rake(t, 0), -wid(t, 0)]), ...ts.slice().reverse().map((t) => [rake(t, 0), wid(t, 0)])];
  return { x, w, z };
}
// a raised castle over part of the hull: deck, walls and rail that follow the hull's own width
function castle(M, h, t0, t1, z0, z1, wall, m) {
  const n = 10, ts = Array.from({ length: n + 1 }, (_, i) => lerp(t0, t1, i / n)), W = (t) => h.w(t) + 1.5, X = h.x;
  M.part(); for (let i = 0; i < n; i++) { const a = ts[i], b = ts[i+1]; M.quad([X(a),-W(a),z1],[X(b),-W(b),z1],[X(b),W(b),z1],[X(a),W(a),z1],[X(a),-W(a)],[X(b),-W(b)],[X(b),W(b)],[X(a),W(a)],m.deck); }
  for (const s of [-1, 1]) { M.part(); for (let i = 0; i < n; i++) { const a = ts[i], b = ts[i+1]; M.quad([X(a),s*W(a),z0],[X(b),s*W(b),z0],[X(b),s*W(b),z1+2],[X(a),s*W(a),z1+2],[X(a),z0],[X(b),z0],[X(b),z1+2],[X(a),z1+2],m.side); }
    M.path(ts.map((t) => [X(t), s*W(t), z1 + wall]), 1.7, m.rail); for (let i = 0; i <= n; i += 2) M.tube([X(ts[i]), s*W(ts[i]), z1], [X(ts[i]), s*W(ts[i]), z1 + wall + 1.5], 1.5, 1.5, m.beam); }
  for (const t of [t0, t1]) { if (W(t) < 4) continue; M.part(); M.quad([X(t),-W(t),z0],[X(t),W(t),z0],[X(t),W(t),z1+2],[X(t),-W(t),z1+2],[-W(t),z0],[W(t),z0],[W(t),z1+2],[-W(t),z1+2],m.side); if (t === (t0 < .4 ? t0 : t1) ) M.path([[X(t),-W(t),z1+wall],[X(t),W(t),z1+wall]], 1.7, m.rail); }
}
function mast(M, x, z0, H, r, m) { M.rig = 1; M.tube([x,0,z0],[x,0,z0+H], r, r*.62, m.mast); M.tube([x,0,z0],[x,0,z0+4], r+1.6, r+1.6, m.beam); M.rig = 1; }
function squareSail(M, x, z0, z1, hw, belly, m, col, stripe, torn) {
  M.rig = 1; M.tube([x+3,-hw-3,z1],[x+3,hw+3,z1], 1.9, 1.9, m.mast); furled(M, x, z1 - 3, hw, m, col); M.rig = 2; M.part(); const nu = 16, nv = 12, c = cloth(col, stripe);
  const P = (i, j) => { const u = i/nu*2-1, v = j/nv, b = Math.sin(Math.PI*Math.min(1, v*.92+.04))*(1-.55*u*u)*belly + Math.sin(u*2.6 + v*4.2 - now.phase)*1.9*Math.min(1, v*2.5); const cut = torn && v === 1 ? 7 * hash(i, 3) : 0; return [x+4+b, u*hw*lerp(1,.93,Math.sin(Math.PI*v)*.6), lerp(z1, z0, v) + 5*(1-u*u)*v + cut]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (torn && hash(i*3.3, j*7.7) > .975) continue; const U = (a, b) => [a/nu*2*hw, b/nv*(z1-z0)]; M.quad(P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1),U(i,j),U(i+1,j),U(i+1,j+1),U(i,j+1),c); }
  for (let i = 0; i <= nu; i += 2) { const p = P(i, 0); M.tube([p[0]-1,p[1],z1-2.4],[p[0]-1,p[1],z1+2.4], 1.1, 1.1, m.rope, false, 5); }
}
function furled(M, x, z, hw, m, col) { M.rig = 3; const c = cloth(col); for (let k = -3; k < 3; k++) { const a = k/3*hw, b = (k+1)/3*hw, q = (a+b)/2; M.tube([x+4,a+.6,z],[x+4,q,z-1.5],2.4,4.2,c); M.tube([x+4,q,z-1.5],[x+4,b-.6,z],4.2,2.4,c,true,10,true); } }
function triSail(M, a, b, c, belly, m, col) { M.rig = 3; const mid = [0,1,2].map((q) => (a[q]+c[q])/2 - (q === 2 ? 1 : 0)); M.tube(a, mid, 1, 2.4, cloth(col)); M.tube(mid, c, 2.4, 1.2, cloth(col), true, 10, true); M.rig = 2; M.part(); const n = 10, k = cloth(col), P = (i, j) => { const u = i/n, v = j/n, w = 1-u; const p = [0,1,2].map((q) => a[q]*w + (b[q]*(1-v)+c[q]*v)*u); p[1] += Math.sin(Math.PI*u)*Math.sin(Math.PI*v)*(belly + 2.2*Math.sin(u*3 + v*3 - now.phase)); return p; }; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M.quad(P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1),[i*6,j*6],[i*6+6,j*6],[i*6+6,j*6+6],[i*6,j*6+6],k); }
const stays = (M, x, top, pts, m) => { M.rig = 1; for (const p of pts) M.path([[x, 0, top], p], .55, m.rope); };
const flag = (M, x, z, col) => { for (const rig of [2, 3]) flagOn(M, x, z, col, rig); M.rig = 1; };
const flagOn = (M, x, z, col, rig) => { M.rig = rig; M.part(); const c = cloth(col); for (let i = 0; i < 8; i++) { const f = (k) => [x - 2 - k*2.6, Math.sin(k*.9 - now.phase)*2, z], h = (k) => 7*(1-k/9); const a = f(i), b = f(i+1); M.quad(a, b, [b[0],b[1],z-h(i+1)], [a[0],a[1],z-h(i)], [i*3+2,2],[i*3+5,2],[i*3+5,8],[i*3+2,8], c); } };
const barrel = (M, x, y, z, r, h, m) => { M.tube([x,y,z],[x,y,z+h*.5], r*.85, r, m.keg); M.tube([x,y,z+h*.5],[x,y,z+h], r, r*.85, m.keg, true, 10, true); for (const k of [.22,.75]) M.tube([x,y,z+h*k],[x,y,z+h*k+1.6], r*1.02, r*1.02, m.iron, false); };
const crate = (M, x, y, z, s, m) => { M.box(x-s,x+s,y-s,y+s,z,z+s*1.7,m.crate,m.crate); const T = z+s*1.7; for (const q of [-1,1]) { M.box(x-s-.4,x+s+.4,y+q*(s-1)-1,y+q*(s-1)+1,T-.5,T+1,m.beam); M.box(x+q*(s-1)-1,x+q*(s-1)+1,y-s,y+s,T-.5,T+1,m.beam); } };
const net = (M, x, y, z, r, m) => { for (let k = 0; k < 3; k++) { const R = r - k*2.6, pts = Array.from({ length: 15 }, (_, i) => [x+Math.cos(i/14*6.283)*R, y+Math.sin(i/14*6.283)*R, z+1.5+k*1.7]); M.path(pts, 1.6, m.rope); } };

const CREAM = [226, 206, 168], RED = [158, 52, 40], BUFF = [201, 164, 112], GREEN = [92, 108, 66];
const ladder = (M, h, x, z0, top, m) => { for (const s of [-1, 1]) stays(M, x, top, [-9, -3, 3].map((d) => [x + d - 3, s * h.w((x+d)/h.L+.5), z0]), m); };
const dim = (f, k) => (u, v) => f(u, v).map((c) => c * k);
// An oar over the rim: trailing along the side when shipped, else at one of 6 moments of the stroke.
function oar(M, x, s, w, z, m) {
  const k = now.stroke, t = k / 6 * Math.PI * 2, a = k < 0 ? -1.08 : Math.cos(t) * .62, lift = k < 0 ? -.2 : Math.sin(t) > .1 ? -.42 : .1; // pulls while the blade is down
  const d = [Math.sin(a) * Math.cos(lift), s * Math.cos(a) * Math.cos(lift), Math.sin(lift)], p = [x, s * w, z], at = (l) => p.map((q, i) => q + d[i] * l);
  M.tube(at(-9), at(21), 1.15, 1.15, m.mast); M.tube(at(20), at(23), 1.2, 2.7, m.rail, true, 8); M.tube(at(23), at(32), 2.7, 2.5, m.rail, true, 8, true); M.tube([x, s * w, z - 1.5], [x, s * w, z + 1.5], 1.7, 1.7, m.iron);
}
// The boat lying grappled: broad, low-sided and clear of cargo, its deck as large as the ground of the fight (server seaFight.ts DECK).
export function fightBoat(look, m) {
  const M = new Mesh(), ship = /ship/i.test(look), barge = /barge/i.test(look), o = ship ? { L: 262, W: 64, side: 21, deck: 14 } : barge ? { L: 208, W: 64, side: 12, deck: 6 } : { L: 114, W: 34, side: look === "rowboat" ? 8 : 11, deck: look === "rowboat" ? 3 : 6 };
  // (The painted dark deck is too narrow a sample for one this broad: the light one, darkened.)
  if (look === "pirateShip") m = { ...m, deck: wood(deckTex, .62) };
  hull(M, { ...o, up: 5, upS: 2, stern: .95, bow: .8, full: 4, low: .86, rail: ship ? 2.4 : 1.9, rib: ship ? .08 : .12, wale: ship || barge ? 1 : 0, stem: 4, rake: 5 }, m);
  const D = o.deck, hatch = (x, w, d) => { M.box(x-w, x+w, -d, d, D, D+1.2, m.rail, m.darkhole); for (let k = x-w+3; k < x+w; k += 5) M.box(k, k+1.8, -d, d, D+1, D+1.8, m.rail); };
  const rigged = (x, H, hw, col) => { mast(M, x, D, H, ship ? 4 : 2.6, m); M.tube([x+3,-hw,D+H*.86],[x+3,hw,D+H*.86], 1.8, 1.8, m.mast); furled(M, x, D+H*.86-3, hw-3, m, col); M.rig = 0; };
  if (ship) hatch(-34, 13, 13);
  if (look === "seaShip") { rigged(30, 140, 30, CREAM); flag(M, 30, 154, RED); }
  if (look === "pirateShip") { rigged(30, 140, 30, RED); flag(M, 30, 154, [38, 34, 36]); }
  if (look === "seaShipTwoMast") { rigged(44, 140, 28, CREAM); rigged(-74, 112, 20, CREAM); flag(M, 44, 154, GREEN); }
  if (look === "riverBarge") hatch(0, 16, 12);
  if (look === "riverBargeCabin") rigged(24, 96, 24, CREAM);
  if (look === "fishingBoat") rigged(12, 70, 15, CREAM);
  if (look === "fishingBoatSail") rigged(12, 74, 17, BUFF);
  if (look === "rowboat") for (const x of [-26, 26]) M.box(x-3, x+3, -30, 30, D, D+1.6, m.rail);
  return { M, deck: D };
}
export const BOATS = {
  rowboat(m) { const R = { ...m, deck: dim(m.deck, .6), inner: dim(m.inner, .86), rail: dim(m.rail, 1.22) }, M = new Mesh(), h = hull(M, { L: 75, W: 16.5, side: 11, deck: 3, up: 5, upS: 2, rail: 1.9, rib: 9, stem: 3, rake: 6, thick: 2 }, R);
    for (const x of [-21, 18]) { const w = h.w(x/75+.5) - 1; M.box(x-3.6, x+3.6, -w, w, 7.5, 9.4, R.rail); }
    for (const s of [-1, 1]) oar(M, 3, s, h.w(3/75+.5), 12.5, R); return { M, deck: 3 }; },
  fishingBoat(m) { const M = new Mesh(), h = hull(M, { L: 99, W: 20, side: 16, deck: 6, up: 8, upS: 3, rail: 1.8, rib: .14, wale: 1, stem: 5 }, m); net(M, -34, 0, 6, 10, m); M.box(20, 38, -8, 8, 6, 11, m.beam, m.darkhole); const fish = flat([168, 178, 184], .5); for (let i = 0; i < 7; i++) M.tube([22+i*2.2, -6+(i*5%11), 11],[27+i*2, -4+(i*5%11), 12], 1.7, .6, fish); barrel(M, -12, 10, 6, 5, 11, m); mast(M, 10, 6, 74, 2.4, m); squareSail(M, 10, 26, 68, 17, 8, m, CREAM); stays(M, 10, 76, [[46,0,24],[-46,8,17],[-46,-8,17]], m); return { M, deck: 6 }; },
  fishingBoatSail(m) { const M = new Mesh(), h = hull(M, { L: 99, W: 20, side: 16, deck: 6, up: 8, upS: 3, rail: 1.8, rib: .14, wale: 1, stem: 5 }, m); net(M, -34, 0, 6, 10, m); barrel(M, -14, 10, 6, 5, 11, m); crate(M, -14, -9, 6, 5, m); mast(M, 14, 6, 84, 2.4, m); squareSail(M, 14, 30, 78, 20, 9, m, BUFF); stays(M, 14, 86, [[46,0,24],[-46,8,17],[-46,-8,17]], m); return { M, deck: 6 }; },
  riverBarge(m) { const M = new Mesh(); hull(M, { L: 153, W: 27, side: 14, deck: 6, up: 5, upS: 2, stern: .92, bow: .74, full: 2.6, rail: 2, rib: .1, wale: 1, stem: 2 }, m); for (const [x,y] of [[-62,-14],[-62,2],[-48,-13]]) crate(M, x, y, 6, 6.5, m); barrel(M, -47, 6, 6, 6, 13, m); barrel(M, 48, -12, 6, 6, 13, m); barrel(M, 48, 3, 6, 6, 13, m); crate(M, 34, -13, 6, 6, m); M.path([[-40,18,15],[45,18,15]], 1.3, m.mast); return { M, deck: 6 }; },
  riverBargeCabin(m) { const M = new Mesh(); hull(M, { L: 153, W: 27, side: 14, deck: 6, up: 5, upS: 2, stern: .92, bow: .74, full: 2.6, rail: 2, rib: .1, wale: 1, stem: 2 }, m);
    M.box(-66, -30, -17, 17, 6, 30, m.side); const c = cloth(CREAM); M.part(); const R = (i) => { const a = i/8*Math.PI; return [Math.cos(a)*20, 28 + Math.sin(a)*15]; }; for (let i = 0; i < 8; i++) { const [y0,z0] = R(i), [y1,z1] = R(i+1); M.quad([-70,y0,z0],[-26,y0,z0],[-26,y1,z1],[-70,y1,z1],[0,i*7],[44,i*7],[44,i*7+7],[0,i*7+7],c); for (const x of [-70,-26]) M.quad([x,0,28],[x,y0,z0],[x,y1,z1],[x,0,28],[2,2],[4,4],[6,4],[2,2],m.side); } M.box(-30.5,-29.4,-5,5,6,25,m.darkhole);
    for (const [x,y] of [[30,-14],[30,1],[44,-8]]) crate(M, x, y, 6, 6.5, m); barrel(M, 46, 9, 6, 6, 13, m); mast(M, 16, 6, 96, 3, m); squareSail(M, 16, 42, 92, 26, 10, m, CREAM); stays(M, 16, 100, [[72,0,19],[-72,20,15],[-72,-20,15]], m); return { M, deck: 6 }; },
  seaShip(m, o = {}) { const M = new Mesh(), h = hull(M, { L: 184, W: 39, side: 28, deck: 14, up: 12, upS: 6, rail: 2.4, rib: .1, wale: 1, stem: 6, rake: 14, low: .7 }, m); h.L = 184; castle(M, h, 0, .2, 30, 46, 11, m); if (!o.open) castle(M, h, .82, .985, 36, 48, 9, m);
    M.box(-32, -14, -10, 10, 14, 17, m.rail, m.darkhole); for (let k = -28; k < -14; k += 5) M.box(k, k+1.6, -10, 10, 16.8, 18, m.rail); barrel(M, 2, 26, 14, 6, 14, m); barrel(M, -10, 28, 14, 6, 14, m); crate(M, 2, -24, 14, 7, m);
    const H = 150; mast(M, 26, 14, H, 4, m); squareSail(M, 26, 58, 142, 41, 17, m, o.sail ?? CREAM, o.stripe, o.torn); M.tube([26,0,148],[26,0,157], 6.5, 8, m.beam); ladder(M, h, 26, 30, 146, m); stays(M, 26, 160, [[96,0,48]], m); M.tube([26,0,157],[26,0,178], 1.3, 1, m.mast); flag(M, 26, 177, o.flag ?? RED); return { M, deck: 14 }; },
  seaShipTwoMast(m, o = {}) { const M = new Mesh(), h = hull(M, { L: 184, W: 36, side: 28, deck: 14, up: 15, upS: 9, rail: 2.4, rib: .1, wale: 1, stem: 4, rake: 18, low: .68 }, m); h.L = 184; castle(M, h, 0, .24, 34, 50, 11, m);
    M.path([[86,0,40],[122,0,56]], 2.6, m.mast); M.box(-16, 2, -9, 9, 14, 17, m.rail, m.darkhole); barrel(M, -28, 24, 14, 6, 14, m); crate(M, 60, 0, 14, 6, m);
    mast(M, 30, 14, 146, 3.8, m); squareSail(M, 30, 56, 138, 38, 15, m, CREAM); ladder(M, h, 30, 30, 146, m); mast(M, -44, 14, 116, 3, m); triSail(M, [-42,0,124], [-86,0,64], [-42,0,62], 9, m, CREAM); M.tube([-44,0,60],[-90,0,64],1.6,1.4,m.mast); triSail(M, [32,0,138],[118,0,56],[46,0,60], 9, m, CREAM); flag(M, 30, 160, GREEN); return { M, deck: 14 }; },
  pirateShip(m) { return BOATS.seaShip(m, { sail: RED, flag: [38, 34, 36], torn: true }); },
};
BOATS.pirateShip.dark = 1;

function raster(tris, W, H, proj) { // depth, triangle, and the point's place in it
  const z = new Float32Array(W * H).fill(-1e9), own = new Int32Array(W * H).fill(-1), b1 = new Float32Array(W * H), b2 = new Float32Array(W * H);
  tris.forEach((t, n) => { const [a, b, c] = t.w.map(proj), A = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]); if (Math.abs(A) < 1e-6) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0],b[0],c[0]))), x1 = Math.min(W-1, Math.ceil(Math.max(a[0],b[0],c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1],b[1],c[1]))), y1 = Math.min(H-1, Math.ceil(Math.max(a[1],b[1],c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x+.5, py = y+.5, u = ((px-a[0])*(c[1]-a[1])-(c[0]-a[0])*(py-a[1]))/A, v = ((b[0]-a[0])*(py-a[1])-(px-a[0])*(b[1]-a[1]))/A; if (u < -1e-4 || v < -1e-4 || u+v > 1.0001) continue; const d = a[2]+(b[2]-a[2])*u+(c[2]-a[2])*v, i = y*W+x; if (d > z[i]) { z[i] = d; own[i] = n; b1[i] = u; b2[i] = v; } } });
  return { z, own, b1, b2 }; }

// layers: { parts drawn, over: parts that hide it, shade: parts that throw shadow, sea: with the shadow and foam round the hull }.
// sink: 0-1, how far it has gone under.
export function render(boat, th, W, H, ox, oy, layers, sink = 0) {
  const { M } = boat, c = Math.cos(th), s = Math.sin(th), len = M.wl.reduce((n, p) => Math.max(n, p[0]), 0), pitch = sink * .62, heel = sink * .5, down = len * (.1 * sink + .62 * sink * sink);
  const go = (p) => { if (!sink) return p; const y = p[1]*Math.cos(heel)-p[2]*Math.sin(heel), z = p[1]*Math.sin(heel)+p[2]*Math.cos(heel); return [p[0]*Math.cos(pitch)+z*Math.sin(pitch), y, z*Math.cos(pitch)-p[0]*Math.sin(pitch)-down]; };
  const rot = (q) => { const p = go(q); return [p[0]*c-p[1]*s, p[0]*s+p[1]*c, p[2]]; };
  const tris = M.t.map((t) => { const w = t.p.map(rot); let n = norm(cross(sub(w[1], w[0]), sub(w[2], w[0]))); if (n[1]*KZ + n[2]*KY < 0) n = n.map((q) => -q); return { ...t, w, n }; });
  const w = W*SS, h = H*SS, proj = (p) => [(ox+p[0])*SS, (oy+p[1]*KY-p[2]*KZ)*SS, p[1]*KZ+p[2]*KY];
  const X = norm(cross([0,0,1], L)), Y = cross(L, X), SM = 420, sp = (p) => [(p[0]*X[0]+p[1]*X[1]+p[2]*X[2])*1.4+SM/2, (p[0]*Y[0]+p[1]*Y[1]+p[2]*Y[2])*1.4+SM/2, p[0]*L[0]+p[1]*L[1]+p[2]*L[2]];
  const out = [];
  for (const lay of layers) { const layer = lay.sea ? 0 : 1, sh = raster(tris.filter((t) => lay.shade.includes(t.rig)), SM, SM, sp), hide = lay.over ? raster(tris.filter((t) => lay.over.includes(t.rig)), w, h, proj).z : null;
    const T = tris.filter((t) => lay.parts.includes(t.rig)), R = raster(T, w, h, proj), col = new Float32Array(w*h*4);
    for (let i = 0; i < w*h; i++) { const k = R.own[i]; if (k < 0) continue; if (hide && hide[i] > R.z[i] + .4) { R.own[i] = -2; continue; } const t = T[k], u = R.b1[i], v = R.b2[i], mix = (q, d) => q[0][d]+(q[1][d]-q[0][d])*u+(q[2][d]-q[0][d])*v;
      const p = [mix(t.w,0), mix(t.w,1), mix(t.w,2)], g = sp(p); let lit = 0; for (const [a, b] of [[0,0],[1.2,0],[0,1.2],[-1.2,0],[0,-1.2]]) { const q = Math.floor(g[1]+b)*SM+Math.floor(g[0]+a); if (!(sh.z[q] > g[2] + 3.2)) lit += .2; }
      const d = Math.max(0, t.n[0]*L[0]+t.n[1]*L[1]+t.n[2]*L[2]), k2 = .5 + .2*Math.max(0, t.n[2]) + .5*d*(.25+.75*lit) + (t.m.cloth ? .26 : 0), base = t.m(mix(t.q,0), mix(t.q,1)); const low = layer === 0 ? Math.min(1, .72 + p[2]*.035) : 1;
      col[i*4] = base[0]*k2*low*1.02; col[i*4+1] = base[1]*k2*low; col[i*4+2] = base[2]*(k2*low*.94+.05); col[i*4+3] = 1;
      if (sink && p[2] < 1.6) { const wet = Math.min(1, -p[2] / 16), foam = p[2] > -2.2 && noise(p[0]*.4, p[1]*.4) > .3; if (foam) { col[i*4] = 214; col[i*4+1] = 232; col[i*4+2] = 236; } else if (p[2] < 0) { [40, 84, 112].forEach((q, n) => { col[i*4+n] = col[i*4+n]*(1-wet)*.6 + q*(.4+.6*wet); }); col[i*4+3] = Math.max(.001, .62 * (1 - wet)); } } }
    // dark lines where one part ends in front of another, and the dark rim round the whole
    const ink = new Float32Array(w*h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y*w+x, me = R.own[i]; if (me < 0 || (sink && col[i*4+3] < 1)) continue; let e = 0; for (let q = 1; q <= 6; q++) for (const [a, b] of [[q,0],[-q,0],[0,q],[0,-q]]) { const X2 = x+a, Y2 = y+b, j = Y2*w+X2, o = X2 < 0 || Y2 < 0 || X2 >= w || Y2 >= h ? -1 : R.own[j]; if (o === -2) continue; if (o < 0) { const thin = T[me].m && layer === 1 ? .55 : .85; e = Math.max(e, q <= 5 ? thin : 0); } else if (q <= 3 && T[o].id !== T[me].id && R.z[j] > R.z[i] + 1.1) e = Math.max(e, .62); } ink[i] = e; }
    const im = new Uint8Array(W*H*4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r=0,g=0,b=0,a=0; for (let q = 0; q < SS*SS; q++) { const i = (y*SS+(q>>2))*w+x*SS+(q&3); if (!col[i*4+3]) continue; const e = ink[i], q4 = col[i*4+3]; r += (col[i*4]*(1-e)+30*e)*q4; g += (col[i*4+1]*(1-e)+20*e)*q4; b += (col[i*4+2]*(1-e)+17*e)*q4; a += q4; } const p = (y*W+x)*4; if (a) { im[p] = Math.min(255,r/a); im[p+1] = Math.min(255,g/a); im[p+2] = Math.min(255,b/a); im[p+3] = Math.round(a/16*255); } }
    if (lay.sea && sink) seethe(im, W, H, ox, oy, len, sink);
    else if (lay.sea) { const wl = M.wl.map(([a, b]) => { const p = rot([a, b, 0]); return [ox+p[0], oy+p[1]*KY]; }); const dist = (x, y) => { let d = 1e9, ins = false; for (let i = 0, j = wl.length-1; i < wl.length; j = i++) { const [a,b] = wl[i], [e,f] = wl[j], l = (e-a)**2+(f-b)**2 || 1, t = Math.max(0, Math.min(1, ((x-a)*(e-a)+(y-b)*(f-b))/l)); d = Math.min(d, Math.hypot(x-a-t*(e-a), y-b-t*(f-b))); if ((b > y) !== (f > y) && x < (e-a)*(y-b)/(f-b)+a) ins = !ins; } return ins ? -d : d; };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y*W+x)*4, A = im[p+3]/255; if (A >= 1) continue; const d = dist(x+.5, y+.5), d2 = dist(x-5, y-3.5); let c0 = [10,26,44], a0 = d2 < 0 ? .38 : d2 < 4 ? .38*(1-d2/4) : 0; const f = d > -1 && d < 3.4 ? (1-Math.abs(d-1.1)/2.4)*Math.max(0, Math.min(1, noise(x*.33+7, y*.33)*2.1-.45)) : 0; if (f > 0) { const F = f*.8; c0 = c0.map((q, i) => (q*a0*(1-F)+[214,232,236][i]*F)/(a0*(1-F)+F)); a0 = a0*(1-F)+F; } const o = A+a0*(1-A); if (o <= 0) continue; for (let i = 0; i < 3; i++) im[p+i] = Math.round((im[p+i]*A+c0[i]*a0*(1-A))/o); im[p+3] = Math.round(o*255); } }
    out.push(im); }
  return out; }
// broken water round a boat going down, and the rings it leaves
function seethe(im, W, H, ox, oy, len, sink) { const r = len * (1.02 - .3 * sink); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y*W+x)*4, A = im[p+3]/255; if (A >= 1) continue; const d = Math.hypot(x-ox, (y-oy)/KY) / r, n = noise(x*.22 + sink*9, y*.3), ring = Math.exp(-(((d - .55 - .4*sink) / .13) ** 2)) * n * 1.1, mid = d < .8 ? sink * Math.max(0, n * 1.7 - .75) * (1 - d) * 1.6 : 0, a = Math.min(.85, ring + mid) * (sink > .95 ? .7 : 1) * (1-A); if (a < .02) continue; const o = A + a; [214,232,236].forEach((c, i) => { im[p+i] = Math.round((im[p+i]*A + c*a) / o); }); im[p+3] = Math.round(o*255); } }
export const SIZE = (n) => /ship/i.test(n) ? [256, 260, 128, 168] : /barge/i.test(n) ? [190, 190, 95, 118] : [132, 132, 66, 82];
const FIGHT = (n) => /ship/i.test(n) ? [300, 236, 150, 168] : /barge/i.test(n) ? [240, 176, 120, 110] : [136, 120, 68, 80];
const sheet = (file, W, H, n, cols, draw) => { if (process.argv[3] && !file.includes(process.argv[3])) return; const w = W*cols, h = H*Math.ceil(n/cols), A = new Uint8Array(w*h*4); for (let i = 0; i < n; i++) { const im = draw(i); for (let y = 0; y < H; y++) A.set(im.subarray(y*W*4, (y+1)*W*4), ((Math.floor(i/cols)*H+y)*w+(i%cols)*W)*4); } writePNG(OUT + file + ".png", { w, h, width: w, height: h, data: A }); };
const HULL = { parts: [0], shade: [0, 1, 3], sea: 1 }, MAST = { parts: [1], over: [0], shade: [0, 1, 3] }, SET = { parts: [2], over: [0, 1], shade: [0, 1, 2] }, ROLLED = { parts: [3], over: [0, 1], shade: [0, 1, 3] };
// (Read by ../sea-beasts-2026-12-28 too: then it draws nothing itself.) A second word draws only the sheets whose name holds it.
const n = process.argv[1]?.includes("boats-raised") ? process.argv[2] : undefined;
if (n === "wake") { // seen from straight above, bow to the right: the game turns it and flattens it to the view. [length, half width] of each hull
  [["rowboat", 75, 16], ["fishingBoat", 99, 20], ["riverBarge", 153, 27], ["seaShip", 184, 38]].forEach(([k, len, wid]) => { const W = Math.ceil(len*1.9), H = Math.ceil(wid*4.6), bow = W - len*.1, P = 48;
    const loop = (x, y) => { const X = ((x % P) + P) % P, q = X / P; return noise(X*.25, y*.25)*(1-q) + noise((X-P)*.25, y*.25)*q; };
    sheet(k + "-wake", W, H, 4, 1, (f) => { const im = new Uint8Array(W*H*4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const back = bow - x, v = Math.abs(y + .5 - H/2), t = back / W; if (back < 0) continue; const tex = loop(x + f*P/4, y), arm = wid*.55 + back*.2 + 2, fade = Math.max(0, 1 - t*1.05) ** 1.1;
      let a = Math.exp(-(((v - arm) / (2 + back*.028)) ** 2)) * .9 * Math.min(1, back/10); const aft = back - len*.92; if (aft > 0) a = Math.max(a, Math.exp(-((v / (wid*.62 + aft*.06)) ** 4)) * Math.max(0, 1 - aft/(len*.85)) * (.45 + .5*tex)); a *= fade * Math.max(0, Math.min(1, tex*2.4 - .62)); const p = (y*W+x)*4; im[p] = 220; im[p+1] = 236; im[p+2] = 240; im[p+3] = Math.round(Math.min(.8, a)*255); } return im; }); });
  const m = mats(0), M = new Mesh(); M.box(-6, 6, -17, 17, 0, 2.2, m.crate); for (const y of [-11, 11]) M.box(-6, 6, y-1.2, y+1.2, 2, 3.4, m.beam); M.wl = [[-6,-17]]; sheet("plank", 24, 44, 1, 1, () => render({ M }, 0, 24, 44, 12, 23, [{ parts: [0], shade: [0] }])[0]);
} else if (n) { const dark = BOATS[n].dark, m = mats(dark), [W, H, ox, oy] = SIZE(n), T = Math.PI*2, make = (phase = 0, stroke = -1) => { now.phase = phase; now.stroke = stroke; return BOATS[n](m); }, b = make(), sails = b.M.t.some((t) => t.rig === 2), one = (B, i, L) => render(B, i/16*T, W, H, ox, oy, [L])[0];
  sheet(n + "-hull", W, H, 16, 8, (i) => one(b, i, HULL));
  if (n === "rowboat") { const B = Array.from({ length: 6 }, (_, k) => make(0, k)); sheet(n + "-row", W, H, 96, 16, (i) => one(B[i>>4], i&15, HULL)); }
  if (sails) { sheet(n + "-mast", W, H, 16, 8, (i) => one(b, i, MAST)); sheet(n + "-rolled", W, H, 16, 8, (i) => one(b, i, ROLLED)); const B = Array.from({ length: 4 }, (_, k) => make(k/4*T)); sheet(n + "-sail", W, H, 64, 16, (i) => one(B[i>>4], i&15, SET)); }
  // Going down: rocks, storms, fire, sharks and the serpent (server seaPerils.ts, seaBeasts.ts).
  { const all = [0, 1, sails ? 2 : 0]; sheet(n + "-sink", W, H, 48, 8, (i) => render(b, (i&7)/8*T, W, H, ox, oy, [{ parts: all, shade: all, sea: 1 }], ((i>>3)+1)/6)[0]); }
  const [w, h, x, y] = FIGHT(n), fb = fightBoat(n, m); sheet(n + "-fight", w, h, 1, 1, () => render(fb, 0, w, h, x, y, [{ parts: [0, 1, 3], shade: [0, 1, 3], sea: 1 }])[0]); console.log(n, "decks", b.deck, fb.deck);
}
