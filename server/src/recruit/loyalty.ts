// Loyalty of the people you recruited: one record per recruit, changed by pay, promises, victories and losses.
// Code only. No imports from game modules, so the rules can be tested on their own.
import type { PledgeKind, RecruitSource } from "@colony/shared/recruit";

export const PLEDGE_DAYS = 7;          // a promised house or rank is due this many days after joining
export const GRUMBLE_BELOW = 30;
export const LEAVE_AT = 15;            // at or below: one warning dawn, then they go
export const REMEMBER_BROKEN_DAYS = 14; // how long word of a broken promise puts other recruits off
const BASE: Record<RecruitSource, number> = { tavern: 60, mercenary: 50, bandit: 35, settlement: 55 };
export const LOYALTY = { paid: 4, missed: -25, kept: 10, broken: -30, victory: 2, comradeDied: -5 } as const;

export interface Pledge { kind: PledgeKind; due: number; status: "open" | "kept" | "broken" }
export interface Recruit {
  colonistId: string; candidateId: string; name: string; owner: string; clan: number; source: RecruitSource;
  loyalty: number; joinedDay: number; pledges: Pledge[]; warnedDay?: number; victoryDay?: number;
}

const roster: Recruit[] = [];
let broken: { clan: number; day: number }[] = [];
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export const recruitsOf = (clan: number) => roster.filter((r) => r.clan === clan);
export const recruitByColonist = (id: string) => roster.find((r) => r.colonistId === id);
export const loyaltyWords = (n: number) => (n >= 70 ? "devoted" : n >= 45 ? "content" : n >= GRUMBLE_BELOW ? "restless" : n > LEAVE_AT ? "grumbling" : "ready to leave");
export const changeLoyalty = (r: Recruit, delta: number) => { r.loyalty = clamp(r.loyalty + delta); };

export function addRecruit(o: { colonistId: string; candidateId: string; name: string; owner: string; clan: number; source: RecruitSource; traitLoyalty: number; day: number; pledges: PledgeKind[] }): Recruit {
  const r: Recruit = {
    colonistId: o.colonistId, candidateId: o.candidateId, name: o.name, owner: o.owner, clan: o.clan, source: o.source,
    loyalty: clamp(BASE[o.source] + (o.traitLoyalty - 50) / 5), joinedDay: o.day,
    pledges: o.pledges.map((kind) => ({ kind, due: o.day + PLEDGE_DAYS, status: "open" as const })),
  };
  roster.push(r);
  return r;
}

export function removeRecruit(colonistId: string): Recruit | undefined {
  const i = roster.findIndex((r) => r.colonistId === colonistId);
  return i < 0 ? undefined : roster.splice(i, 1)[0];
}

export function keepPledge(r: Recruit, kind: PledgeKind): boolean {
  const p = r.pledges.find((x) => x.kind === kind && x.status === "open");
  if (!p) return false;
  p.status = "kept";
  changeLoyalty(r, LOYALTY.kept);
  return true;
}

// A won fight counts once per recruit per day.
export function noteVictory(colonistId: string, day: number) {
  const r = recruitByColonist(colonistId);
  if (!r || r.victoryDay === day) return;
  r.victoryDay = day;
  changeLoyalty(r, LOYALTY.victory);
}

export function noteDeath(colonistId: string): Recruit | undefined {
  const dead = removeRecruit(colonistId);
  if (dead) for (const r of recruitsOf(dead.clan)) changeLoyalty(r, LOYALTY.comradeDied);
  return dead;
}

export const brokenPenalty = (clan: number, day: number) => Math.min(60, 40 * broken.filter((b) => b.clan === clan && day - b.day < REMEMBER_BROKEN_DAYS).length);

// Once per dawn, after wages. Overdue promises break; the unhappy grumble, warn, then leave.
export function loyaltyDawn(clan: number, day: number, laidUp: (colonistId: string) => boolean = () => false): { quit: string[]; notices: string[] } {
  const quit: string[] = [], notices: string[] = [];
  for (const r of recruitsOf(clan)) {
    if (laidUp(r.colonistId)) continue;
    for (const p of r.pledges) {
      if (p.status !== "open" || day <= p.due) continue;
      p.status = "broken";
      changeLoyalty(r, LOYALTY.broken);
      broken.push({ clan, day });
      notices.push(`${r.name} was promised a ${p.kind === "house" ? "house" : "sergeant's rank"} and never got it. Word of it spreads.`);
    }
    if (r.loyalty > LEAVE_AT) {
      r.warnedDay = undefined;
      if (r.loyalty < GRUMBLE_BELOW) notices.push(`${r.name} is grumbling about how they are treated.`);
    } else if (r.warnedDay === undefined) {
      r.warnedDay = day;
      notices.push(`${r.name} says they will be gone by the next dawn unless things change.`);
    } else if (day > r.warnedDay) {
      quit.push(r.colonistId);
      notices.push(`${r.name} has left your service.`);
    }
  }
  for (const id of quit) removeRecruit(id);
  broken = broken.filter((b) => day - b.day < REMEMBER_BROKEN_DAYS);
  return { quit, notices };
}

export const loyaltyForSave = () => ({ roster: JSON.parse(JSON.stringify(roster)) as Recruit[], broken: broken.map((b) => ({ ...b })) });
export function restoreLoyalty(raw: unknown) {
  roster.length = 0; broken = [];
  const s = raw as { roster?: unknown; broken?: unknown } | undefined;
  if (Array.isArray(s?.roster)) for (const r of s.roster as Recruit[]) {
    if (!r || typeof r.colonistId !== "string" || typeof r.owner !== "string" || !Number.isFinite(r.loyalty) || !(r.source in BASE)) continue;
    roster.push({ ...r, loyalty: clamp(r.loyalty), clan: Number(r.clan) || 0, pledges: Array.isArray(r.pledges) ? r.pledges.filter((p) => p && (p.kind === "house" || p.kind === "rank") && Number.isFinite(p.due)) : [] });
  }
  if (Array.isArray(s?.broken)) for (const b of s.broken as { clan?: unknown; day?: unknown }[]) if (b && Number.isFinite(b.day)) broken.push({ clan: Number(b.clan) || 0, day: b.day as number });
}
