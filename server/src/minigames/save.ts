// Phase 7b: what the mini games keep with the clan (state.progress.minigames; optional: older saves have none).
import { addItem } from "../items.js";
import { QUALITY_GRADES } from "@colony/shared/progression";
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
  // Goods in the stockpile (clothes, jewellery) made Good and Fine: [good, fine]. The best sell first.
  graded?: Record<string, [number, number]>;
  // Q7b.24: how good the furniture is that went into each upgraded house, 1-3 (average).
  homes?: Record<string, number>;
  // Q7b.25: carvings set up in the town: [good, fine].
  carvings?: [number, number];
  // Q7b.18: cut blocks waiting for the Mason: each makes one carving a grade better.
  blocks?: number;
  // Q7b.2: the tavern's name among travellers, 0-10; it fades by one a day.
  fame?: number;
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
  if (m.fame) m.fame = Math.max(0, m.fame - 1);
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

// Its strength, and it is over.
export function takeMiniEffect(name: string): number {
  const v = miniEffect(name);
  if (v) delete state.progress.minigames!.effects![name];
  return v;
}
// Q7b.2: a famous tavern: more visitors at once (0-2), and likelier guests (x1-1.5).
export const tavernFame = () => state.progress.minigames?.fame ?? 0;
export const fameVisitors = () => Math.floor(tavernFame() / 4);
export const fameChance = () => 1 + tavernFame() / 20;

// Goods the stockpile keeps without a grade: the mini games note how many are Good or Fine.
export function noteGraded(good: string, n: number, grade: number) {
  if (grade < 2 || n <= 0) return;
  ((miniSave().graded ??= {})[good] ??= [0, 0])[grade - 2] += n;
}
// What `n` pieces about to be sold are worth, in Poor pieces; the best go first and come off the tally. have: how many there are.
export function gradedWorth(good: string, n: number, have: number): number {
  const g = state.progress.minigames?.graded?.[good];
  if (!g) return n;
  g[1] = Math.min(g[1], have);
  g[0] = Math.min(g[0], have - g[1]);
  const fine = Math.min(n, g[1]), fair = Math.min(n - fine, g[0]);
  g[1] -= fine;
  g[0] -= fair;
  if (!g[0] && !g[1]) delete state.progress.minigames!.graded![good];
  return n + fine * (QUALITY_GRADES[2].value - 1) + fair * (QUALITY_GRADES[1].value - 1);
}
// Q7b.9: Fine wool in a batch about to use `n` wool (have: all in the stockpile) makes the Tailor's work a grade better.
export function fineWool(n: number, have: number): number {
  const g = state.progress.minigames?.graded?.wool;
  if (!n || !g || g[1] < n) return 0;
  gradedWorth("wool", n, have);
  return 1;
}
// Happiness: homes furnished with Good and Fine pieces (the average over the upgraded houses, up to HOME_COMFORT_MAX).
export const HOME_COMFORT_MAX = 4;
export function noteHome(key: string, grades: number[]) {
  if (grades.length) (miniSave().homes ??= {})[key] = Math.round((grades.reduce((a, b) => a + b, 0) / grades.length) * 100) / 100;
}
export function homeComfortHappiness(): number {
  const h = Object.values(state.progress.minigames?.homes ?? {});
  return h.length ? ((h.reduce((a, b) => a + b, 0) / h.length - 1) / 2) * HOME_COMFORT_MAX : 0;
}
// Happiness: carvings standing in the town, half a point for a Good one and one for a Fine one, up to CARVINGS_MAX.
export const CARVINGS_MAX = 5;
export function carvingHappiness(): number {
  const c = state.progress.minigames?.carvings;
  return c ? Math.min(CARVINGS_MAX, c[0] * 0.5 + c[1]) : 0;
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
  const pairs = (v: unknown): [number, number] | undefined => (Array.isArray(v) ? [Math.floor(num(v[0], 0, 1e6)), Math.floor(num(v[1], 0, 1e6))] : undefined);
  const graded = Object.entries(r.graded ?? {}).slice(0, 50).map(([k, v]) => [k, pairs(v)] as const).filter(([, v]) => v && v[0] + v[1] > 0);
  if (graded.length) out.graded = Object.fromEntries(graded) as MiniSave["graded"];
  const homes = Object.entries(r.homes ?? {}).slice(0, 5000).filter(([, v]) => typeof v === "number");
  if (homes.length) out.homes = Object.fromEntries(homes.map(([k, v]) => [k, num(v, 1, 3)]));
  if (typeof r.fame === "number") out.fame = num(r.fame, 0, 10);
  if (typeof r.blocks === "number" && r.blocks >= 1) out.blocks = Math.floor(num(r.blocks, 0, 999));
  const carved = pairs(r.carvings);
  if (carved && carved[0] + carved[1]) out.carvings = carved;
  return out;
}
