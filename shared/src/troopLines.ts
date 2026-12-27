// Q4.9: troop lines. Every town raises soldiers in its region's way: which kinds it offers at each standing, what they
// are called, how they are promoted and what they are better at. A line is a set of the plain troop kinds (towns.ts
// TROOPS: art, cost, wage), so it needs no new units. Every line offers as many soldiers as the others at a standing.
import type { RelationTier } from "./protocol.js";
import { PROMOTIONS, TROOPS, type TroopKind } from "./towns.js";

export type TroopLineId = "riders" | "guild" | "hill" | "marsh";
export type LineSoldier = Exclude<TroopKind, "villager">;
export interface TroopLine {
  label: string;
  // Said in the Towns window.
  about: string;
  names: Partial<Record<LineSoldier, string>>;
  offers: Partial<Record<RelationTier, [LineSoldier, number][]>>;
  promotions: Partial<Record<TroopKind, { to: LineSoldier; level: number; cost: number }[]>>;
  // Against a plain soldier of the same kind and level (1 = the same).
  hp: number;
  damage: number;
  speed: number;
}
export const TROOP_LINES: Record<TroopLineId, TroopLine> = {
  riders: {
    label: "Vale Riders", about: "Quick on their feet (+10% speed); their spearmen can go straight to the saddle.",
    names: { militia: "Vale drover", spearman: "Vale lancer", archer: "Vale hunter", knight: "Vale squire", cavalry: "Vale rider" },
    offers: { neutral: [["militia", 2]], friendly: [["militia", 2], ["spearman", 2]], allied: [["spearman", 3], ["archer", 1], ["cavalry", 2]], vassal: [["spearman", 2], ["knight", 2], ["cavalry", 3]] },
    promotions: { militia: [{ to: "spearman", level: 2, cost: 30 }, { to: "archer", level: 2, cost: 35 }], spearman: [{ to: "cavalry", level: 3, cost: 95 }, { to: "knight", level: 3, cost: 60 }], archer: [{ to: "cavalry", level: 3, cost: 90 }], knight: [{ to: "cavalry", level: 3, cost: 50 }] },
    hp: 1, damage: 1, speed: 1.1,
  },
  guild: {
    label: "Free Guard", about: "Well armoured and steady (+15% health); townsmen who become pikemen and knights.",
    names: { militia: "Guard recruit", spearman: "Guard spearman", archer: "Guard archer", pikeman: "Guard pikeman", knight: "Guard captain" },
    offers: { neutral: [["militia", 2]], friendly: [["militia", 2], ["spearman", 1], ["archer", 1]], allied: [["spearman", 2], ["archer", 1], ["pikeman", 2], ["knight", 1]], vassal: [["archer", 2], ["pikeman", 3], ["knight", 2]] },
    promotions: { militia: [{ to: "spearman", level: 2, cost: 30 }, { to: "archer", level: 2, cost: 35 }], spearman: [{ to: "pikeman", level: 3, cost: 35 }, { to: "knight", level: 3, cost: 55 }], pikeman: [{ to: "knight", level: 4, cost: 50 }] },
    hp: 1.15, damage: 1, speed: 1,
  },
  hill: {
    label: "Hill Clans", about: "Hard hitters (+12% damage); born bowmen who come cheap to train.",
    names: { militia: "Hill herder", spearman: "Hill axeman", archer: "Hill bowman", knight: "Hill champion" },
    offers: { neutral: [["militia", 2]], friendly: [["militia", 2], ["archer", 2]], allied: [["spearman", 2], ["archer", 3], ["knight", 1]], vassal: [["archer", 4], ["knight", 3]] },
    promotions: { militia: [{ to: "archer", level: 2, cost: 20 }, { to: "spearman", level: 2, cost: 30 }], spearman: [{ to: "knight", level: 3, cost: 55 }], archer: [{ to: "knight", level: 4, cost: 70 }] },
    hp: 1, damage: 1.12, speed: 1,
  },
  marsh: {
    label: "Marsh Wardens", about: "Wiry and stubborn (+8% health and damage); spears and pikes, no riders or knights.",
    names: { militia: "Marsh poleman", spearman: "Marsh spearman", archer: "Marsh fowler", pikeman: "Marsh warden" },
    offers: { neutral: [["militia", 2]], friendly: [["militia", 1], ["spearman", 2], ["archer", 1]], allied: [["spearman", 3], ["archer", 1], ["pikeman", 2]], vassal: [["spearman", 1], ["archer", 2], ["pikeman", 4]] },
    promotions: { militia: [{ to: "spearman", level: 2, cost: 20 }, { to: "archer", level: 2, cost: 35 }], spearman: [{ to: "pikeman", level: 3, cost: 30 }], archer: [{ to: "pikeman", level: 3, cost: 30 }] },
    hp: 1.08, damage: 1.08, speed: 1,
  },
};
export const isTroopLine = (v: unknown): v is TroopLineId => typeof v === "string" && Object.hasOwn(TROOP_LINES, v);
export const troopName = (kind: TroopKind, line?: TroopLineId): string => (line && kind !== "villager" ? TROOP_LINES[line]?.names[kind] : undefined) ?? TROOPS[kind].label;
export const promotionsFor = (kind: TroopKind, line?: TroopLineId): { to: TroopKind; level: number; cost: number }[] => ((line && TROOP_LINES[line]?.promotions) || PROMOTIONS)[kind] ?? [];
