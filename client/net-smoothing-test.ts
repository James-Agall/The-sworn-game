import assert from "node:assert/strict";
import { HeroPredictor, INTERP_DELAY_MS, NET_TICK_MS, ServerClock, pushSample, sampleAt, type Sample } from "./src/netSmoothing.js";

const out = { x: 0, y: 0 };

// Clock: follows the earliest arrivals, so jitter does not move the timeline.
const clock = new ServerClock();
clock.observe(10, 1000 + 10 * NET_TICK_MS); // offset 1000
clock.observe(11, 1000 + 11 * NET_TICK_MS + 40); // 40 ms late: offset unchanged (almost)
assert(Math.abs(clock.serverTime(2000) - 1000) < 1);
assert.equal(clock.renderTime(2000), clock.serverTime(2000) - INTERP_DELAY_MS);

// Interpolation: a unit moving 8 px per tick is drawn on the line between samples, not at the newest one.
const s: Sample[] = [];
for (let tick = 0; tick < 5; tick++) pushSample(s, tick * NET_TICK_MS, tick * 8, 0, 96);
sampleAt(s, 2.5 * NET_TICK_MS, out);
assert.equal(out.x, 20, "halfway between tick 2 and 3");
// Late snapshot: keeps going on the last velocity for a short while, then holds (never runs away).
sampleAt(s, 4 * NET_TICK_MS + 25, out);
assert.equal(out.x, 36, "25 ms past the newest sample: extrapolated 4 px");
sampleAt(s, 4 * NET_TICK_MS + 5000, out);
assert(out.x <= 32 + 12.1, "extrapolation is capped");
// A teleport drops the old samples.
assert.equal(pushSample(s, 5 * NET_TICK_MS, 5000, 0, 96), false);
assert.equal(s.length, 1);
// Out of order / duplicate ticks do not corrupt order.
const d: Sample[] = [];
pushSample(d, 100, 1, 0, 96); pushSample(d, 150, 2, 0, 96); pushSample(d, 120, 9, 0, 96);
assert.deepEqual(d.map((v) => v.t), [100, 150]);

// Prediction: walking right at 150 px/s, 50 ms inputs, server 100 ms behind.
const p = new HeroPredictor();
let t = 0;
const seqs: number[] = [];
for (; t <= 300; t += 50) seqs.push(p.record(1, 0, t));
// Server has applied input 3 (sent at t=100, received later) for 20 ms and stands at x = 100.
p.onServer(100, 0, seqs[2], 20, 150, 300);
let tg = p.target(300)!;
// Pending walk: input 3 from t=120 to 300 = 180 ms, = 27 px.
assert(Math.abs(tg.x - (100 + 150 * 0.18)) < 0.01, `pending walk ${tg.x}`);
// Stop pressing: a zero input at t=300 ends the walk.
p.record(0, 0, 300);
tg = p.target(500)!;
assert(Math.abs(tg.x - (100 + 150 * 0.18)) < 0.01, "no more movement after the stop input");
// The correction is eased: a snapshot that disagrees by 6 px is not drawn as a jump.
const q = new HeroPredictor();
q.record(1, 0, 0);
q.onServer(0, 0, 1, 0, 150, 50);
const before = q.predicted(100, 16, 96)!; // 15 px
q.onServer(9, 0, 1, 0, 150, 100); // the server is 9 px ahead of the guess at the same time
const after = q.predicted(100, 0.001, 96)!;
assert(Math.abs(after.x - before.x) < 0.5, `continuous across the correction (${before.x} -> ${after.x})`);
const later = q.predicted(100, 400, 96)!;
assert(Math.abs(later.x - 24) < 0.5, "settles on the target");
// Blocked by a wall: the server stays put although input is held, so the hero is not drawn ahead of it.
const w = new HeroPredictor();
for (let i = 0; i < 6; i++) w.record(1, 0, i * 50);
for (let i = 1; i <= 4; i++) w.onServer(50, 0, i, 0, 150, 300);
assert.equal(w.target(300)!.x, 50, "no lead against a wall");
// A diagonal walk along a wall: held on the wall's axis only.
const sl = new HeroPredictor();
for (let i = 0; i < 6; i++) sl.record(1, 1, i * 50);
for (let i = 1; i <= 4; i++) sl.onServer(50, i * 5, i, 0, 150, 300);
assert.equal(sl.target(300)!.x, 50, "not drawn into the wall");
assert(sl.target(300)!.y > 25, "still slides along it");
// A steady walk is drawn at a steady speed although snapshots land between frames (each one used to swallow the time
// since the last frame: 180 px/s, then 64, twenty times a second).
const st = new HeroPredictor();
const seen: number[] = [];
let drawn = NaN, sentAt = 0, snapAt = 57, tick = 1;
for (let f = 0; f < 240; f++) {
  const now = f * (1000 / 60);
  while (sentAt <= now) { st.record(1, 0, sentAt); sentAt += 50; }
  while (snapAt <= now) { st.onServer(tick * 7.5, 0, tick, 45, 150, snapAt); tick++; snapAt += 50; }
  const at = st.predicted(now, 1000 / 60, 96);
  if (at && f > 60) seen.push(((at.x - drawn) * 60));
  drawn = at ? at.x : NaN;
}
assert(Math.max(...seen) < 165 && Math.min(...seen) > 135, `steady speed, got ${Math.min(...seen).toFixed(0)}..${Math.max(...seen).toFixed(0)} px/s`);
// No seq from the server (old server): no prediction.
const o = new HeroPredictor();
o.onServer(10, 10, undefined, undefined, undefined, 0);
assert.equal(o.target(0), null);
console.log("PASS server clock, buffered interpolation, extrapolation cap, teleport reset, prediction replay, eased reconciliation, wall block, wall slide, steady speed, old server");
