// Q6.6: the event director's plan, as plain sums raids.ts and director.ts share: how big and how frequent the nights are.
// The style comes from the world's Raids setting (Q6.4): fewer = gentle, normal = steady, more = wild.
import { clans, state } from "./state.js";

export type DirectorStyle = "gentle" | "steady" | "wild";
export const directorStyle = (): DirectorStyle => (state.rules.raids === "fewer" ? "gentle" : state.rules.raids === "more" ? "wild" : "steady");
// swing: how far a night strays from the ordinary size; quiet: nights off after a hard one; gap: days between the small
// events; chance: of one on a calm day; fire: how likely it is a fire.
export const DIRECTOR: Record<DirectorStyle, { swing: number; quiet: number; gap: number; chance: number; fire: number }> = {
  gentle: { swing: 0.1, quiet: 2, gap: 3, chance: 0.5, fire: 0.5 },
  steady: { swing: 0.15, quiet: 1, gap: 2, chance: 0.5, fire: 1 },
  wild: { swing: 0.6, quiet: 1, gap: 1, chance: 0.65, fire: 2 },
};
export const DIRECTOR_WAVE_DAYS = 5;
export const HARD_NIGHT_SIZE = 1.35; // a night this much above the ordinary (a Blood Night too) counts as a hard one

// The saved part (clan progress): the nights off, the last small event, and what was lost since dawn.
export interface DirectorState { quietUntil?: number; eventDay?: number; lost?: number; big?: true }

// 0 to 1, the same for a day in the same world.
export function dayDice(day: number, salt: number): number {
  let h = Math.imul(day + 1, 0x9e3779b1) ^ Math.imul((state.worldNoiseSalt * 1000) | 0, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// The size of a night against the ordinary: it rises and falls over DIRECTOR_WAVE_DAYS; a wild world throws dice instead.
export function raidSwing(day: number): number {
  const style = directorStyle(), w = DIRECTOR[style];
  return 1 + w.swing * (style === "wild" ? dayDice(day, 1) * 2 - 1 : Math.sin((2 * Math.PI * day) / DIRECTOR_WAVE_DAYS));
}
// The active clan is catching its breath after a hard night.
export const quietNight = (day: number) => day < (state.progress.director?.quietUntil ?? 0);

export function sanitizeDirector(v: unknown): DirectorState | undefined {
  if (!v || typeof v !== "object") return undefined;
  const d = v as Record<string, unknown>, num = (k: string) => (typeof d[k] === "number" && Number.isFinite(d[k]) ? { [k]: d[k] as number } : {});
  const out: DirectorState = { ...num("quietUntil"), ...num("eventDay"), ...num("lost"), ...(d.big === true ? { big: true as const } : {}) };
  return Object.keys(out).length ? out : undefined;
}
// A soldier or villager of a clan died (1), or a building was knocked down (0.5).
export function noteLoss(clanId: number, points: number) {
  const clan = clans.find((c) => c.id === clanId);
  if (!clan) return;
  const d = (clan.progress.director ??= {});
  d.lost = (d.lost ?? 0) + points;
}
