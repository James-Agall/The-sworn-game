// Q7.13: moods with reasons. A named villager's mood (0 to 100, 50 = ordinary) is what lifts and lowers it now (home, warmth,
// health, friends, work they love, the town's happiness) plus what happened lately (VillagerMemory.moods: a friend killed,
// a fine meal, a wedding), each for some days. The person card lists the reasons. Very low: slower work, sulking, and after
// some dawns they leave. Very high: a burst of faster, better work. This is not their opinion of the hero (village.ts).
import { GAME_DAY_TICKS } from "./constants.js";
import { TICK_RATE, TileType } from "@colony/shared/protocol";
import { MOOD, moodWord, type MoodView } from "@colony/shared/village";
import { atPassion } from "./personStats.js";
import { colonists, state } from "./state.js";
import { clanById, withClan } from "./clans.js";
import { inBounds, tileIndex } from "./tiles.js";
import { isSick } from "./agri.js";
import { roomAt, sleepQualityAt, warmRoomAt } from "./structures.js";
import { inColdHome } from "./winter.js";
import { winterNow } from "./today.js";
import { moodHooks, moodWork } from "./moodMult.js";
import type { Colonist } from "./types.js";

const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);

// Everything on their mind now, strongest first.
export function moodReasons(c: Colonist): [number, string][] {
  const p = c.person!, m = p.village!, out: [number, string][] = [];
  const add = (d: number, text: string) => { if (d) out.push([d, text]); };
  const town = withClan(clanById(c.clan ?? 0), () => Math.max(-10, Math.min(10, Math.round((state.colonyHappiness - 60) / 4))));
  add(Math.abs(town) >= 3 ? town : 0, town > 0 ? "the town is content" : "the town is unhappy");
  if (p.homeX < 0) add(-10, "no home of their own");
  else if (inBounds(p.homeX, p.homeY)) {
    const q = sleepQualityAt(p.homeX, p.homeY), room = state.tiles[tileIndex(p.homeX, p.homeY)] === TileType.Bed ? roomAt(p.homeX, p.homeY) : null;
    if (q > 0.2) add(6, "a good bedroom");
    else if (q < -0.2) add(-5, "a poor place to sleep");
    if (room && room.stats.beauty >= 75) add(6, "fine decor at home");
    if (winterNow() && warmRoomAt(p.homeX, p.homeY)) add(5, "a warm house");
  }
  if (inColdHome(c)) add(-12, "a cold house");
  if (withClan(clanById(c.clan ?? 0), () => isSick(c))) add(-12, "sick");
  if (m.friendNear) add(5, "a friend close by");
  if (atPassion(c)) add(7, "work they love");
  for (const [d, text, until] of m.moods ?? []) if (until > today()) add(d, text);
  return out.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
}
export const moodOf = (c: Colonist) => Math.max(0, Math.min(100, MOOD.base + moodReasons(c).reduce((n, r) => n + r[0], 0)));
export function moodView(c: Colonist): MoodView | undefined {
  if (!c.person?.village) return undefined;
  const v = moodOf(c), m = c.person.village;
  return {
    v, word: moodWord(v), why: moodReasons(c).map(([d, t]) => `${d > 0 ? "+" : ""}${d} ${t}`),
    ...((m.burstUntil ?? 0) > state.cycleTick ? { burst: true } : {}),
  };
}

// sim.ts, every tick: a fifth of the people each second.
export function updateMoods() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const turn = (state.cycleTick / TICK_RATE) % 5;
  let i = 0;
  for (const c of colonists.values()) if (c.person?.village && i++ % 5 === turn) applyMood(c);
  if (turn === 0) for (const id of moodWork.keys()) if (!colonists.has(id)) moodWork.delete(id);
}
export function applyMood(c: Colonist) {
  const m = c.person!.village!, v = moodOf(c);
  if (v >= MOOD.high && state.cycleTick >= (m.burstNext ?? 0)) {
    m.burstUntil = state.cycleTick + MOOD.burstSeconds * TICK_RATE;
    m.burstNext = state.cycleTick + MOOD.burstEveryDays * GAME_DAY_TICKS;
  }
  if ((m.burstUntil ?? 0) > state.cycleTick) moodWork.set(c.id, MOOD.burstWork);
  else if (v <= MOOD.low) moodWork.set(c.id, MOOD.lowWork);
  else moodWork.delete(c.id);
}
// village.ts, at dawn: true when they have been this low for too long, and go.
export function moodDawn(c: Colonist): boolean {
  const m = c.person!.village!;
  if (m.moods) { m.moods = m.moods.filter((x) => x[2] > today()); if (!m.moods.length) delete m.moods; }
  if (moodOf(c) > MOOD.leave) { delete m.sadDays; return false; }
  m.sadDays = (m.sadDays ?? 0) + 1;
  return m.sadDays >= MOOD.leaveDays;
}
// village.ts reaches these through the hooks: importing this file there would close an import loop.
moodHooks.view = moodView;
moodHooks.dawn = moodDawn;
