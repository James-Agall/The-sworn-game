// Phase 7b: what the mini games keep with the clan (state.progress.minigames; optional: older saves have none).
import { addItem } from "../items.js";
import { state } from "../state.js";
import { gameDay } from "../today.js";

export interface MiniSave {
  day: number;
  // Rounds paid today, by "game:x,y" (the bonus falls off: MINI_FALLOFF).
  rounds: Record<string, number>;
  // Q7b.6: cheese on the rack of the dairy at `key`: how many, their grade, the day laid down, the days turned well.
  wheels?: { key: string; n: number; grade: number; day: number; turns: number[] }[];
  // What good work left behind for a while, by name: its strength, through day `until`.
  effects?: Record<string, { v: number; until: number }>;
}
export const WHEEL_TURNS = 3;
export const WHEEL_DAYS = 6;

export function miniSave(): MiniSave {
  const m = (state.progress.minigames ??= { day: gameDay(), rounds: {} });
  if (m.day !== gameDay()) newDay(m);
  return m;
}
function newDay(m: MiniSave) {
  m.day = gameDay();
  m.rounds = {};
  // Ripe wheels, and those left lying too long, go into the stores.
  for (const w of m.wheels ?? []) if (wheelDone(w)) addItem("cheese", w.n, w.turns.length >= WHEEL_TURNS ? w.grade + 1 : w.grade);
  if (m.wheels) m.wheels = m.wheels.filter((w) => !wheelDone(w));
  if (!m.wheels?.length) delete m.wheels;
  for (const [k, e] of Object.entries(m.effects ?? {})) if (e.until < m.day) delete m.effects![k];
}
const wheelDone = (w: { day: number; turns: number[] }) => w.turns.length >= WHEEL_TURNS || gameDay() - w.day >= WHEEL_DAYS;
// The strength of a lasting effect now (0: none).
export function miniEffect(name: string): number {
  const e = state.progress.minigames?.effects?.[name];
  return e && e.until >= gameDay() ? e.v : 0;
}
// Sets it for `days` days, today included; a weaker one never replaces a stronger.
export function setMiniEffect(name: string, v: number, days = 1) {
  const m = miniSave(), old = miniEffect(name);
  (m.effects ??= {})[name] = { v: Math.max(old, v), until: gameDay() + days - 1 };
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
// For the save and on load: a clean copy, or undefined.
export function sanitizeMini(raw: unknown): MiniSave | undefined {
  const r = raw as Partial<MiniSave> | undefined;
  if (!r || typeof r !== "object" || typeof r.day !== "number") return undefined;
  const out: MiniSave = { day: r.day, rounds: {} };
  for (const [k, v] of Object.entries(r.rounds ?? {}).slice(0, 500)) out.rounds[k] = Math.floor(num(v, 0, 99));
  if (Array.isArray(r.wheels) && r.wheels.length) {
    out.wheels = r.wheels.slice(0, 100).filter((w) => w && typeof w.key === "string").map((w) => ({
      key: w.key, n: Math.floor(num(w.n, 0, 999)), grade: Math.floor(num(w.grade, 1, 3)), day: num(w.day, 0, 1e9), turns: Array.isArray(w.turns) ? w.turns.filter((d) => typeof d === "number").slice(0, WHEEL_TURNS) : [],
    }));
  }
  const fx = Object.entries(r.effects ?? {}).slice(0, 200).filter(([, e]) => e && typeof e.v === "number" && typeof e.until === "number");
  if (fx.length) out.effects = Object.fromEntries(fx.map(([k, e]) => [k, { v: num(e.v, -1e6, 1e6), until: e.until }]));
  return out;
}
