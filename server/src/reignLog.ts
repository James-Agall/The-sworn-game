// Q7.5: what a clan's reign has seen (ClanProgress.reign, saved): the tally and the lines of its timeline. Imports state only, so
// anything may note something here; reign.ts reads it.
import { ACHIEVEMENT_IDS, type AchievementId, type ReignLine } from "@colony/shared/reign";
import { TICK_RATE } from "@colony/shared/protocol";
import type { Player } from "./types.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { clans, state } from "./state.js";

export interface ReignLog {
  peak?: number;
  battles?: number;
  foes?: number;
  lost?: number;
  wintered?: true; // a town stood in winter
  prize?: true; // a pirate ship taken
  mined?: true; // a layer of a mine cleared
  lines?: ReignLine[];
  got?: Partial<Record<AchievementId, number>>; // earned in this world, and the day
}
// reign.ts sets these (it reads half the server, so the files it reads cannot import it).
export const reignHooks = { update: () => {}, show: (_p: Player) => {}, close: (_p: Player, _heir: string) => {} };
const LINES = 60, BATTLE_DEATHS = 5, BATTLE_GAP_TICKS = 60 * TICK_RATE;
export const reignDay = () => Math.floor(state.cycleTick / GAME_DAY_TICKS) + 1;
const clanOfId = (id: number) => clans.find((c) => c.id === id);
export const reignOf = (clanId: number): ReignLog => { const c = clanOfId(clanId); return c ? (c.progress.reign ??= {}) : {}; };

export function reignLine(clanId: number, text: string) {
  const r = reignOf(clanId);
  (r.lines ??= []).push({ day: reignDay(), text });
  if (r.lines.length > LINES) r.lines.splice(0, r.lines.length - LINES);
}

// A battle is five deaths or more with no lull of a minute between them.
const spells = new Map<number, { deaths: number; last: number }>();
export function resetReignSpells() { spells.clear(); }
export function noteDeath(clanId: number, foe: boolean) {
  const r = reignOf(clanId);
  if (foe) r.foes = (r.foes ?? 0) + 1;
  else r.lost = (r.lost ?? 0) + 1;
  let s = spells.get(clanId);
  if (!s || state.cycleTick - s.last > BATTLE_GAP_TICKS || s.last > state.cycleTick) spells.set(clanId, (s = { deaths: 0, last: 0 }));
  s.last = state.cycleTick;
  if (++s.deaths === BATTLE_DEATHS) r.battles = (r.battles ?? 0) + 1;
}

export function sanitizeReign(v: unknown): ReignLog | undefined {
  if (!v || typeof v !== "object") return undefined;
  const d = v as ReignLog, out: ReignLog = {};
  for (const k of ["peak", "battles", "foes", "lost"] as const) if (typeof d[k] === "number" && d[k]! > 0) out[k] = Math.floor(d[k]!);
  if (d.wintered === true) out.wintered = true;
  if (d.prize === true) out.prize = true;
  if (d.mined === true) out.mined = true;
  const lines = Array.isArray(d.lines) ? d.lines.filter((l) => l && typeof l.day === "number" && typeof l.text === "string").slice(-LINES).map((l) => ({ day: l.day, text: l.text.slice(0, 200) })) : [];
  if (lines.length) out.lines = lines;
  const got = Object.fromEntries(ACHIEVEMENT_IDS.filter((a) => typeof d.got?.[a] === "number").map((a) => [a, d.got![a]]));
  if (Object.keys(got).length) out.got = got;
  return Object.keys(out).length ? out : undefined;
}
