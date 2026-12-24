// Phase 7b mini games (Q7b.1): the frame every game is built on. A game is pure, seeded logic on a fixed step: the
// client plays it, records its inputs, and the server replays that log against the round's seed to get the score, so
// a score can't be faked. Nothing here touches the DOM or the server.
import type { TileType } from "../protocol.js";
import type { HeroSkill } from "../herolife.js";

// The play field every game draws and takes the mouse in.
export const MINI_W = 640;
export const MINI_H = 380;
export const MINI_HZ = 30;
export const MINI_DT = 1 / MINI_HZ;
// A log longer than this is refused (one mouse move per step plus the keys).
export const MINI_LOG_MAX = 9000;
// The bonus on a perfect round (a yield game's extra output), and what is left of it by round of the day at one building.
export const MINI_BONUS_MAX = 0.5;
export const MINI_FALLOFF = [1, 1, 1, 0.5, 0.25];
export const miniFalloff = (roundsToday: number) => MINI_FALLOFF[roundsToday] ?? 0;
// Score -> quality grade (1 Poor, 2 Good, 3 Fine: QUALITY_GRADES).
export const MINI_GOOD = 50;
export const MINI_FINE = 85;
export const miniGrade = (score: number): 1 | 2 | 3 => (score >= MINI_FINE ? 3 : score >= MINI_GOOD ? 2 : 1);
// The yield bonus: 0 at score 0, +50% at 100, times the day's falloff.
export const miniBonus = (score: number, falloff: number) =>
  Math.min(MINI_BONUS_MAX, (MINI_BONUS_MAX * Math.max(0, Math.min(100, score)) * falloff) / 100);

// Keys: "a" the main action (Space / E / left button), "l" / "r" / "u" / "d" the arrows or WASD, "1".."9" choices.
// down = pressed, up = let go, move = the mouse (x, y in field units).
export type MiniKey = "a" | "l" | "r" | "u" | "d" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
export const MINI_KEYS: readonly MiniKey[] = ["a", "l", "r", "u", "d", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
export type MiniInput =
  | { t: number; e: "down" | "up"; k: MiniKey; x: number; y: number }
  | { t: number; e: "move"; x: number; y: number };

export interface MiniCfg {
  seed: number;
  // Timing windows are this wide (1 = normal): the hero's skill and the world's difficulty.
  ease: number;
  // What the server knows and the round needs (the field's tiles, the wind, the opponent ...).
  data?: any;
}
// Held keys and the mouse, kept by the frame.
export interface MiniIo { held: Set<MiniKey>; x: number; y: number }

export interface MiniGame<S = any> {
  id: string;
  // The work queue item.
  item: string;
  label: string;
  // The buildings it is played at (its craft block, or beside it).
  tiles: readonly TileType[];
  skill: HeroSkill;
  // The round's length; it may end sooner (done).
  seconds: number;
  help: readonly string[];
  // "grade": the score sets the quality; "yield": more of the output; "other": the game's own reward.
  pays: "grade" | "yield" | "other";
  init(rng: Rng, cfg: MiniCfg): S;
  step(s: S, io: MiniIo, t: number): void;
  input(s: S, i: MiniInput, io: MiniIo): void;
  done?(s: S): boolean;
  // 0-100.
  score(s: S): number;
  // A player for the tests: what to press at step t (skilled plays well; otherwise clumsily).
  bot(s: S, t: number, io: MiniIo): BotAct[];
}
export type BotAct = ["down" | "up", MiniKey, number?, number?] | ["move", number, number];

// ---- seeded random ----
export interface Rng { (): number; int(a: number, b: number): number; range(a: number, b: number): number; pick<T>(a: readonly T[]): T; shuffle<T>(a: T[]): T[] }
export function miniRng(seed: number): Rng {
  let a = seed | 0;
  const f = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(f() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  return f;
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const clampScore = (v: number) => (Number.isFinite(v) ? Math.round(clamp(v, 0, 100)) : 0);

// ---- a round ----
// One round under way: the client steps it in real time, the server and the tests as fast as they can.
export class MiniRound<S = any> {
  s: S;
  t = 0;
  io: MiniIo = { held: new Set(), x: MINI_W / 2, y: MINI_H / 2 };
  log: MiniInput[] = [];
  readonly steps: number;
  constructor(readonly game: MiniGame<S>, readonly cfg: MiniCfg) {
    this.s = game.init(miniRng(cfg.seed), cfg);
    this.steps = Math.round(game.seconds * MINI_HZ);
  }
  get over() { return this.t >= this.steps || !!this.game.done?.(this.s); }
  // Rounded to 0.1 so that the log says exactly what was played.
  push(e: "down" | "up" | "move", k: MiniKey | undefined, x: number, y: number) {
    if (this.over || this.log.length >= MINI_LOG_MAX) return;
    const at = { x: Math.round(clamp(x, 0, MINI_W) * 10) / 10, y: Math.round(clamp(y, 0, MINI_H) * 10) / 10 };
    const i: MiniInput = e === "move" ? { t: this.t, e, ...at } : { t: this.t, e, k: k!, ...at };
    // One mouse move a step is enough.
    const last = this.log[this.log.length - 1];
    if (e === "move" && last?.e === "move" && last.t === this.t) return;
    if (this.apply(i)) this.log.push(i);
  }
  // false: nothing changed (a key already down / up).
  private apply(i: MiniInput): boolean {
    if (i.e === "down" && this.io.held.has(i.k)) return false;
    if (i.e === "up" && !this.io.held.has(i.k)) return false;
    this.io.x = i.x;
    this.io.y = i.y;
    if (i.e === "down") this.io.held.add(i.k);
    else if (i.e === "up") this.io.held.delete(i.k);
    this.game.input(this.s, i, this.io);
    return true;
  }
  step() {
    if (this.over) return;
    this.game.step(this.s, this.io, this.t);
    this.t++;
  }
  score() { return clampScore(this.game.score(this.s)); }
}

// The input log as sent by a client: checked, or undefined if it isn't one.
export function cleanMiniLog(raw: unknown): MiniInput[] | undefined {
  if (!Array.isArray(raw) || raw.length > MINI_LOG_MAX) return undefined;
  let t = 0;
  for (const i of raw as Record<string, unknown>[]) {
    if (!i || typeof i !== "object" || !Number.isInteger(i.t) || (i.t as number) < t) return undefined;
    t = i.t as number;
    if (typeof i.x !== "number" || typeof i.y !== "number" || !(i.x >= 0 && i.x <= MINI_W && i.y >= 0 && i.y <= MINI_H)) return undefined;
    if (i.e !== "move" && !((i.e === "down" || i.e === "up") && MINI_KEYS.includes(i.k as MiniKey))) return undefined;
  }
  return raw as MiniInput[];
}
// Replays a log up to step `end`.
export function replayMini<S>(game: MiniGame<S>, cfg: MiniCfg, log: readonly MiniInput[], end: number): MiniRound<S> {
  const r = new MiniRound(game, cfg);
  let i = 0;
  while (!r.over && r.t < end) {
    while (i < log.length && log[i].t <= r.t) { const q = log[i++]; r.push(q.e, q.e === "move" ? undefined : q.k, q.x, q.y); }
    r.step();
  }
  while (i < log.length && log[i].t <= r.t) { const q = log[i++]; r.push(q.e, q.e === "move" ? undefined : q.k, q.x, q.y); }
  return r;
}
// The tests' player. good: 1 plays the bot's moves; less drops that share of them.
export function botRound<S>(game: MiniGame<S>, cfg: MiniCfg, good = 1): MiniRound<S> {
  const r = new MiniRound(game, cfg), miss = miniRng(cfg.seed ^ 0x5bd1e995);
  while (!r.over) {
    for (const a of game.bot(r.s, r.t, r.io)) {
      if (miss() >= good) continue;
      if (a[0] === "move") r.push("move", undefined, a[1], a[2]);
      else r.push(a[0], a[1], a[2] ?? r.io.x, a[3] ?? r.io.y);
    }
    r.step();
  }
  return r;
}
