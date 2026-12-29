// A leaf (no import loop): the sum of the clan's building perks (perks.ts fills it in).
import type { TileType } from "@colony/shared/protocol";
import type { WorkType } from "@colony/shared/work";
export interface PerkSum { mood: number; army: number; trade: number; work: Partial<Record<WorkType, number>> }
export const NO_PERKS: PerkSum = { mood: 0, army: 0, trade: 0, work: {} };
export const perkHooks: { of: (clan: number) => PerkSum; done: (t: TileType, name: string) => void } = { of: () => NO_PERKS, done: () => {} };
// Off (the older scripted tests, which measure exact numbers): SWORN_PERKS=0.
export const perksOn = () => process.env.SWORN_PERKS !== "0";
export const workPerk = (clan: number, w: WorkType | undefined) => 1 + (w ? perkHooks.of(clan).work[w] ?? 0 : 0) / 100;
export const armyPerk = (clan: number) => 1 + perkHooks.of(clan).army / 100;
