// prisonStore.ts (F12): who sits in a clan's prisons (ClanProgress.prison, saved) and what they eat. Kept apart from
// prison.ts (converting, talking, the choice) so the food, loot and talk code can use it without an import loop.
import { TileType, type MobKind } from "@colony/shared/protocol";
import { PRISON, type PrisonInfo } from "@colony/shared/prison";
import { FOOD_PER_COLONIST_PER_DAY } from "./constants.js";
import { state, type Clan } from "./state.js";
import { tileIndicesOf } from "./chunks.js";
import { ownerAt } from "./tiles.js";
import { clanIdAtIndex } from "./clans.js";
import { canBePrisoner } from "./prisoners.js";
import type { Person, Player } from "./types.js";

export interface Held {
  id: string;
  kind: MobKind;
  // Rolled when they are locked up; it stays theirs when they come over.
  person?: Person;
  // How far they have come over, 0 to 1.
  done: number;
  hungry?: boolean;
  // The day the hero last talked to them, and last brought a gift.
  talked?: number;
  gift?: number;
}
export const prisonTiles = (clan: number) => tileIndicesOf(TileType.Prison).filter((i) => ownerAt(i) === 0 && clanIdAtIndex(i) === clan);
export const cellsOf = (clan: number) => prisonTiles(clan).length * PRISON.CELLS;
export const heldBy = (clan: Clan): Held[] => clan.progress.prison ?? [];
export const freeCells = (clan: Clan) => Math.max(0, cellsOf(clan.id) - heldBy(clan).length);

// Locks up as many of `kinds` as there are cells for; how many went in.
export function lockUp(clan: Clan, kinds: MobKind[]): number {
  const n = Math.min(kinds.length, freeCells(clan)), list = (clan.progress.prison ??= []);
  let next = list.reduce((m, h) => Math.max(m, Number(h.id) || 0), 0) + 1;
  for (const kind of kinds.slice(0, n)) list.push({ id: String(next++), kind, done: 0 });
  return n;
}

// They eat what a villager does, after the town has eaten (colonists.ts applyDailyFoodConsumption). `eat` takes that much
// out of the stores and says whether it was all there.
const MEAL = Math.ceil(FOOD_PER_COLONIST_PER_DAY);
export const prisonFood = () => heldBy(state.clan).length * MEAL;
export function feedPrisoners(eat: (amount: number) => boolean) {
  for (const h of heldBy(state.clan)) {
    if (eat(MEAL)) delete h.hungry;
    else h.hungry = true;
  }
}

export function sanitizePrison(v: unknown): Held[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, 500).filter((h) => h && typeof h === "object" && typeof h.id === "string" && canBePrisoner(h.kind)).map((h): Held => ({
    id: h.id.slice(0, 12), kind: h.kind, done: Math.max(0, Math.min(1, Number(h.done) || 0)), ...(h.person && typeof h.person.name === "string" ? { person: h.person } : {}),
    ...(h.hungry === true ? { hungry: true } : {}), ...(Number.isFinite(h.talked) ? { talked: h.talked } : {}), ...(Number.isFinite(h.gift) ? { gift: h.gift } : {}),
  }));
  return out.length ? out : undefined;
}

// What herolife.ts and construction.ts ask of prison.ts, filled in by it.
export const prisonHooks: {
  page: (p: Player, arg?: string) => { text: string; choices: { label: string; action: "prison"; arg: string; disabled?: string }[] };
  info: (clan: number) => PrisonInfo | undefined;
} = { page: () => ({ text: "", choices: [] }), info: () => undefined };
