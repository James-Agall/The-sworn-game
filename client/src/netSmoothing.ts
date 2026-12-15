// Network smoothing, pure (no Pixi, no DOM) so it can be tested on its own.
//
//  1. ServerClock + sampleAt: buffered snapshot interpolation (Gaffer on Games "Snapshot Interpolation"; Gambetta
//     "Entity Interpolation"). Every snapshot carries the server's network tick. The client places each unit's
//     snapshot positions on that timeline and draws the unit INTERP_DELAY_MS behind the newest data, between the two
//     samples that surround that moment. A snapshot that arrives a little late no longer freezes the unit.
//  2. HeroPredictor: client-side prediction for the player's own hero (Gambetta "Client-Side Prediction and Server
//     Reconciliation"). Every input is numbered. The hero is drawn at the last server position plus the inputs the
//     server has not applied yet, walked at the speed the server reported; a snapshot only corrects the difference,
//     which is eased out instead of snapped.

export const NET_TICK_MS = 50;
// How far behind the newest snapshot units are drawn: two ticks, so one late or lost snapshot is absorbed.
export const INTERP_DELAY_MS = 100;
// A late snapshot: keep moving along the last velocity for at most this long, then hold.
const EXTRAPOLATE_MAX_MS = 75;
// Samples further apart than this are not one movement (a unit that came back into view, a teleport): no gliding.
const SAMPLE_GAP_MAX_MS = 400;
const MAX_SAMPLES = 8;

// Maps the server's tick numbers to this client's clock. The offset follows the snapshots that arrived EARLIEST
// (least delayed), so network jitter becomes buffer depth instead of timeline shifts; it drifts up slowly so a
// permanently slower connection is adopted after a while.
export class ServerClock {
  private offset = NaN;
  observe(tick: number, clientNow: number) {
    const o = clientNow - tick * NET_TICK_MS;
    if (!Number.isFinite(this.offset) || o < this.offset) this.offset = o;
    else this.offset += (o - this.offset) * 0.005;
  }
  get ready(): boolean {
    return Number.isFinite(this.offset);
  }
  // The server time (ms on the tick timeline) at client time `clientNow`.
  serverTime(clientNow: number): number {
    return clientNow - this.offset;
  }
  // Where the timeline of snapshots is drawn from: INTERP_DELAY_MS behind the present.
  renderTime(clientNow: number, extraDelayMs = 0): number {
    return this.serverTime(clientNow) - INTERP_DELAY_MS - extraDelayMs;
  }
  reset() {
    this.offset = NaN;
  }
}

export interface Sample {
  t: number;
  x: number;
  y: number;
}

// Adds a sample (ordered by t). Returns false when the unit jumped farther than `snapPx` (or the gap in time is too
// big): the old samples are dropped, the unit appears at its new place.
export function pushSample(samples: Sample[], t: number, x: number, y: number, snapPx: number): boolean {
  const last = samples[samples.length - 1];
  let continuous = true;
  if (last) {
    if (t <= last.t) {
      // Out of order or repeated: keep the newer position at that time.
      if (t === last.t) {
        last.x = x;
        last.y = y;
      }
      return true;
    }
    if (t - last.t > SAMPLE_GAP_MAX_MS || Math.abs(x - last.x) > snapPx || Math.abs(y - last.y) > snapPx) continuous = false;
  }
  if (!continuous) samples.length = 0;
  samples.push({ t, x, y });
  if (samples.length > MAX_SAMPLES) samples.shift();
  return continuous;
}

// The drawn position at timeline moment `rt`. Written into `out` (no allocation per unit per frame).
export function sampleAt(samples: Sample[], rt: number, out: { x: number; y: number }): boolean {
  const n = samples.length;
  if (n === 0) return false;
  const last = samples[n - 1];
  if (n === 1 || rt <= samples[0].t) {
    out.x = samples[0].x;
    out.y = samples[0].y;
    return true;
  }
  if (rt >= last.t) {
    const prev = samples[n - 2];
    const span = last.t - prev.t;
    const ahead = Math.min(rt - last.t, EXTRAPOLATE_MAX_MS);
    if (span > 0 && span <= 200 && ahead > 0) {
      out.x = last.x + ((last.x - prev.x) / span) * ahead;
      out.y = last.y + ((last.y - prev.y) / span) * ahead;
    } else {
      out.x = last.x;
      out.y = last.y;
    }
    return true;
  }
  let i = n - 2;
  while (i > 0 && samples[i].t > rt) i--;
  const a = samples[i];
  const b = samples[i + 1];
  const k = (rt - a.t) / (b.t - a.t);
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  return true;
}

interface InputEntry {
  seq: number;
  t: number;
  dx: number;
  dy: number;
}

// Own-hero prediction. Call `record` whenever an input is sent (direction change and the 50 ms repeat), `onServer`
// for each snapshot, `predicted` every frame.
export class HeroPredictor {
  private log: InputEntry[] = [];
  private seq = 0;
  private server = { x: 0, y: 0, has: false };
  private spd = 150;
  // The entry the server last confirmed, and how long (ms) it had already been applying it when it built the snapshot.
  private ackSeq = 0;
  private ackAge = 0;
  // Snapshots in a row in which the server did not move along an axis the input pushes: a wall on that side.
  private stillX = 0;
  private stillY = 0;
  // The correction still to ease out: drawn position minus the prediction target.
  errX = 0;
  errY = 0;
  private lastPred: { x: number; y: number } | null = null;

  // Records (and numbers) the input the client is about to send.
  record(dx: number, dy: number, now: number): number {
    const len = Math.hypot(dx, dy);
    this.seq++;
    this.log.push({ seq: this.seq, t: now, dx: len ? dx / len : 0, dy: len ? dy / len : 0 });
    if (this.log.length > 120) this.log.splice(0, this.log.length - 120);
    return this.seq;
  }

  reset() {
    this.log.length = 0;
    this.server.has = false;
    this.ackSeq = 0;
    this.errX = this.errY = 0;
    this.lastPred = null;
    this.stillX = this.stillY = 0;
  }

  // `age`: PlayerSnapshot.sa (ms from receiving input `seq` to the moment this tick was due; negative when the input
  // came in between that moment and a tick that ran late).
  // The drawn position stays continuous: what the prediction for `now` changed by is eased out. (Both sides are taken at
  // `now`; comparing with the last DRAWN position instead lost the time since that frame at every snapshot.)
  onServer(x: number, y: number, seq: number | undefined, age: number | undefined, spd: number | undefined, now: number) {
    const before = this.lastPred && this.target(now);
    this.apply(x, y, seq, age, spd);
    const after = before && this.target(now);
    if (before && after) {
      this.errX += before.x - after.x;
      this.errY += before.y - after.y;
    }
  }

  private apply(x: number, y: number, seq: number | undefined, age: number | undefined, spd: number | undefined) {
    if (seq === undefined) {
      this.server = { x, y, has: false };
      return;
    }
    const movedX = this.server.has ? Math.abs(x - this.server.x) : 1;
    const movedY = this.server.has ? Math.abs(y - this.server.y) : 1;
    const entry = this.log.find((e) => e.seq === seq);
    // The server stood still although the confirmed input was a walk: a wall (or a fight) is in the way. Do not draw
    // the hero ahead of it then. Per axis, so a diagonal walk along a wall slides instead of sinking into it.
    this.stillX = entry?.dx && movedX < 0.05 ? this.stillX + 1 : 0;
    this.stillY = entry?.dy && movedY < 0.05 ? this.stillY + 1 : 0;
    if (spd !== undefined && spd > 0) this.spd = spd;
    this.server = { x, y, has: true };
    this.ackSeq = seq;
    this.ackAge = Math.max(-150, Math.min(150, age ?? 0));
    // Entries before the confirmed one are history.
    const i = this.log.findIndex((e) => e.seq === seq);
    if (i > 0) this.log.splice(0, i);
  }

  // The server position plus the walk the server has not seen yet. null: no prediction (old server, no snapshot yet).
  target(now: number): { x: number; y: number } | null {
    if (!this.server.has) return null;
    let x = this.server.x;
    let y = this.server.y;
    const goX = this.stillX < 2;
    const goY = this.stillY < 2;
    const log = this.log;
    for (let i = 0; i < log.length; i++) {
      const e = log[i];
      if (e.seq < this.ackSeq) continue;
      const start = e.seq === this.ackSeq ? e.t + this.ackAge : e.t;
      const end = i + 1 < log.length ? log[i + 1].t : now;
      const ms = Math.max(0, Math.min(end, now) - start);
      if (ms > 0 && (e.dx || e.dy)) {
        if (goX) x += e.dx * this.spd * (ms / 1000);
        if (goY) y += e.dy * this.spd * (ms / 1000);
      }
    }
    return { x, y };
  }

  // The position to draw this frame, eased toward the target. `dtMs`: time since the last frame.
  predicted(now: number, dtMs: number, snapPx: number): { x: number; y: number } | null {
    const t = this.target(now);
    if (!t) {
      this.lastPred = null;
      return null;
    }
    if (Math.hypot(this.errX, this.errY) > snapPx) this.errX = this.errY = 0;
    const decay = Math.exp(-dtMs / 70);
    this.errX *= decay;
    this.errY *= decay;
    if (Math.abs(this.errX) < 0.01) this.errX = 0;
    if (Math.abs(this.errY) < 0.01) this.errY = 0;
    const p = { x: t.x + this.errX, y: t.y + this.errY };
    this.lastPred = p;
    return p;
  }
}
