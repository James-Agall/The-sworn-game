// Phase 7b mini games: the parts the games share (rhythm track, needle on a bar, heat band, tracing a line, an outline to
// shape to). Each is a small state plus pure functions; the matching drawings are in client/src/minigames/draw.ts.
import { MINI_DT, type BotAct, type MiniKey, type Rng, clamp } from "./engine.js";

// ---- rhythm: beats come at set times; a press near one is a hit ----
export interface Beat { at: number; lane: number; hit?: number }
export interface Rhythm { beats: Beat[]; time: number; window: number; hits: number; misses: number; last?: { lane: number; q: number; time: number } }
// n beats `gap` seconds apart (now and then a half beat), from `start`.
export function makeRhythm(rng: Rng, n: number, gap: number, window: number, lanes = 1, start = 1.6): Rhythm {
  const beats: Beat[] = [];
  let at = start;
  for (let i = 0; i < n; i++) {
    beats.push({ at, lane: rng.int(0, lanes - 1) });
    at += gap * (rng() < 0.25 ? 0.6 : 1);
  }
  return { beats, time: 0, window, hits: 0, misses: 0 };
}
export function stepRhythm(r: Rhythm) {
  r.time += MINI_DT;
  for (const b of r.beats) if (b.hit === undefined && r.time > b.at + r.window) { b.hit = 0; r.misses++; }
}
// The quality of the press, 0 (missed) to 1 (dead on).
export function pressRhythm(r: Rhythm, lane = 0): number {
  const b = r.beats.find((q) => q.hit === undefined && q.lane === lane && Math.abs(q.at - r.time) <= r.window);
  const q = b ? 1 - 0.6 * (Math.abs(b.at - r.time) / r.window) : 0;
  if (b) { b.hit = q; r.hits++; } else r.misses++;
  r.last = { lane, q, time: r.time };
  return q;
}
export const rhythmDone = (r: Rhythm) => r.beats.every((b) => b.hit !== undefined);
// 0-1: the beats' quality; every press in the empty takes a little off.
export function rhythmScore(r: Rhythm): number {
  const got = r.beats.reduce((a, b) => a + (b.hit ?? 0), 0);
  const wild = Math.max(0, r.misses - r.beats.filter((b) => b.hit === 0).length);
  return clamp((got - wild * 0.4) / Math.max(1, r.beats.length), 0, 1);
}
// The lane to press now (undefined: wait).
export const rhythmCue = (r: Rhythm) => r.beats.find((b) => b.hit === undefined && Math.abs(b.at - r.time) <= MINI_DT * 0.6)?.lane;

// ---- needle: swings to and fro on a bar 0-1; stop it in the band ----
export interface Needle { pos: number; speed: number; phase: number; from: number; to: number }
export const makeNeedle = (rng: Rng, speed: number, width: number): Needle => {
  const w = clamp(width, 0.04, 0.8), from = rng.range(0.12, 0.88 - w);
  return { pos: 0, speed, phase: rng(), from, to: from + w };
};
export function stepNeedle(n: Needle) {
  n.phase += n.speed * MINI_DT;
  const f = n.phase % 2;
  n.pos = f < 1 ? f : 2 - f;
}
// 1 in the middle of the band, 0.5 at its edge, falling to 0 one band's half width outside it.
export function needleQuality(n: Needle): number {
  const half = (n.to - n.from) / 2, d = Math.abs(n.pos - (n.from + half)) / half;
  return d <= 1 ? 1 - d * 0.5 : clamp(0.5 - (d - 1) * 0.5, 0, 0.5);
}

// ---- heat: falls by itself, rises while stoked; the time in the band counts ----
export interface Heat { v: number; vel: number; lo: number; hi: number; inBand: number; time: number; over: number }
export const makeHeat = (lo: number, hi: number, v = 0.2): Heat => ({ v, vel: 0, lo, hi, inBand: 0, time: 0, over: 0 });
export function stepHeat(h: Heat, stoking: boolean, rise = 0.9, fall = 0.55, drift = 0) {
  h.vel += ((stoking ? rise : -fall) + drift) * MINI_DT;
  h.vel = clamp(h.vel, -0.45, 0.5);
  h.v += h.vel * MINI_DT;
  if (h.v <= 0 || h.v >= 1) { h.v = clamp(h.v, 0, 1); h.vel = 0; }
  h.time += MINI_DT;
  if (h.v >= h.lo && h.v <= h.hi) h.inBand += MINI_DT;
  if (h.v > h.hi) h.over += MINI_DT;
}
// Whether the bot stokes: steers for the middle of the band.
export const heatCue = (h: Heat) => h.v + h.vel * 0.5 < (h.lo + h.hi) / 2;

// ---- tracing: follow a line with the button held ----
export interface Pt { x: number; y: number }
export interface Trace { pts: Pt[]; at: number; tol: number; err: number; n: number; slips: number; off: boolean }
export const makeTrace = (pts: Pt[], tol: number): Trace => ({ pts, at: 0, tol, err: 0, n: 0, slips: 0, off: false });
// The mouse at (x, y) with the button held: moves along the points it is near.
export function dragTrace(tr: Trace, x: number, y: number) {
  if (tr.at >= tr.pts.length) return;
  let best = -1, bd = Infinity;
  for (let i = Math.max(0, tr.at - 1); i < Math.min(tr.pts.length, tr.at + 8); i++) {
    const d = Math.hypot(tr.pts[i].x - x, tr.pts[i].y - y);
    if (d < bd) { bd = d; best = i; }
  }
  // Not started yet: the button must go down near the first point.
  if (tr.at === 0 && (best !== 0 && best > 3 || bd > tr.tol * 2)) return;
  const off = bd > tr.tol;
  if (off && !tr.off) tr.slips++;
  tr.off = off;
  tr.err += Math.min(1, bd / tr.tol);
  tr.n++;
  if (bd <= tr.tol * 1.6 && best >= tr.at) tr.at = best + 1;
}
export const traceDone = (tr: Trace) => tr.at >= tr.pts.length;
export function traceScore(tr: Trace): number {
  const done = tr.at / tr.pts.length;
  return clamp(done * (1.12 - 0.45 * (tr.n ? tr.err / tr.n : 1)) - tr.slips * 0.08, 0, 1);
}
// Points along a line through `knots`, about `step` apart (Catmull-Rom).
export function smoothPath(knots: Pt[], step = 9, closed = false): Pt[] {
  const out: Pt[] = [], n = knots.length, at = (i: number) => (closed ? knots[((i % n) + n) % n] : knots[clamp(i, 0, n - 1)]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, f = (p0: number, p1: number, p2: number, p3: number) =>
        0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      out.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
    }
  }
  if (!closed) out.push(knots[n - 1]);
  return out;
}

// ---- shaping: a turned profile (radius per band, bottom to top) worked towards an outline ----
export interface Shape { r: number[]; want: number[]; min: number; max: number }
export function shapeScore(s: Shape, strict = 4): number {
  const span = s.max - s.min;
  const off = s.r.reduce((a, r, i) => a + Math.abs(r - s.want[i]) / span, 0) / s.r.length;
  return clamp(1.04 - off * strict, 0, 1);
}
export const avg = (a: readonly number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// ---- marks: spots that light up for a while, one after another; strike each near its beat ----
export interface Mark { x: number; y: number; at: number; hit?: number }
export interface Marks { list: Mark[]; time: number; window: number; reach: number; wild: number; last?: { x: number; y: number; q: number; time: number } }
export const makeMarks = (list: Mark[], window: number, reach: number): Marks => ({ list, time: 0, window, reach, wild: 0 });
export function stepMarks(m: Marks) {
  m.time += MINI_DT;
  for (const k of m.list) if (k.hit === undefined && m.time > k.at + m.window) k.hit = 0;
}
// A strike at (x, y): its quality from the timing and the aim, 0 for a miss.
export function strikeMarks(m: Marks, x: number, y: number): number {
  const k = m.list.find((q) => q.hit === undefined && Math.abs(q.at - m.time) <= m.window && Math.hypot(q.x - x, q.y - y) <= m.reach);
  const q = k ? 1 - 0.35 * (Math.abs(k.at - m.time) / m.window) - 0.25 * (Math.hypot(k.x - x, k.y - y) / m.reach) : 0;
  if (k) k.hit = q; else m.wild++;
  m.last = { x, y, q, time: m.time };
  return q;
}
export const marksDone = (m: Marks) => m.list.every((k) => k.hit !== undefined);
export const marksScore = (m: Marks) => clamp((m.list.reduce((a, k) => a + (k.hit ?? 0), 0) - m.wild * 0.3) / Math.max(1, m.list.length), 0, 1);
export const marksCue = (m: Marks) => m.list.find((k) => k.hit === undefined && Math.abs(k.at - m.time) <= MINI_DT * 0.6);
// The bot's press: down now, up at the next step.
export const tap = (io: { held: Set<string> }, now: boolean, k: MiniKey = "a", x?: number, y?: number): BotAct[] => (io.held.has(k) ? [["up", k]] : now ? [["down", k, x, y]] : []);

// Working a turned shape by hand: the band at height y (y0 = foot, y1 = rim) moves towards radius `to`, its neighbours a little.
export function workShape(s: Shape, y: number, y0: number, y1: number, to: number, rate: number) {
  const at = ((y - y0) / (y1 - y0)) * (s.r.length - 1);
  s.r.forEach((r, i) => {
    const d = to - r, k = Math.exp(-(((i - at) / 0.75) ** 2)) * rate * MINI_DT;
    s.r[i] = clamp(r + clamp(d, -k, k), s.min, s.max);
  });
}
// A wavy outline between min and max for `n` bands.
export function makeOutline(rng: Rng, n: number, min: number, max: number): number[] {
  const mid = rng.range(0.42, 0.58), a = rng.range(0.18, 0.32) * (rng() < 0.5 ? -1 : 1), b = rng.range(0.05, 0.14), ph = rng.range(0, 6);
  return Array.from({ length: n }, (_, i) => min + (max - min) * clamp(mid + a * Math.sin((i / (n - 1)) * Math.PI) - a * 0.4 + b * Math.sin((i / (n - 1)) * 5 + ph), 0.05, 0.95));
}
// The band furthest from the outline (-1: all near enough).
export const worstBand = (s: Shape, near: number) => s.r.reduce((w, r, i) => { const d = Math.abs(r - s.want[i]); return d > near && (w < 0 || d > Math.abs(s.r[w] - s.want[w])) ? i : w; }, -1);
