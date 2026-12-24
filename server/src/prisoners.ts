// Q4.8: prisoners taken after a won battle, the data half (spoils.ts does the taking and the hero's choice). When the
// hero's troops gather a won field, one in PRISONER_ONE_IN of the beaten human enemies there (rounded up) turns out to be
// alive: that body leaves the field and joins a prisoner group on the Spoils screen (a CaptiveGroup with `enemy`, the
// kind of each). Monsters, beasts and engines are never taken.
import type { MobKind } from "@colony/shared/protocol";

export const PRISONER_ONE_IN = 3;
export const RENOWN_PER_FREED = 1;
// What each pays for its freedom, in gold, and what it fights as once recruited.
const KINDS: Partial<Record<MobKind, { gold: number; as: "militia" | "archer" }>> = {
  banditClubman: { gold: 8, as: "militia" },
  banditArcher: { gold: 10, as: "archer" },
  banditElite: { gold: 20, as: "militia" },
  townGuard: { gold: 12, as: "militia" },
  townArcher: { gold: 12, as: "archer" },
  townKnight: { gold: 30, as: "militia" },
};
export const canBePrisoner = (kind: unknown): kind is MobKind => typeof kind === "string" && Object.hasOwn(KINDS, kind);
export const prisonerTroop = (kind: MobKind) => KINDS[kind]?.as ?? "militia";
export const ransomOf = (kinds: MobKind[]) => kinds.reduce((n, k) => n + (KINDS[k]?.gold ?? 0), 0);
export const prisonersFrom = (beaten: number) => Math.ceil(beaten / PRISONER_ONE_IN);
