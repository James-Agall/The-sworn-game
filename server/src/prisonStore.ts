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
import type { Colonist, Person, Player } from "./types.js";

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
  // Where they are kept: walking behind the hero `by` (player id) or the soldier `by` (clearing.ts), at the Town Hall, or (missing) in a cell. With x, y (px)
  // they are out in the open: also on the way to their cell. captives.ts moves them.
  at?: "hero" | "hall" | "troop";
  by?: string;
  x?: number;
  y?: number;
}
// Locked up: they eat, listen and come over.
export const inCell = (h: Held) => !h.at && h.x === undefined;
export const prisonTiles = (clan: number) => tileIndicesOf(TileType.Prison).filter((i) => ownerAt(i) === 0 && clanIdAtIndex(i) === clan);
export const cellsOf = (clan: number) => prisonTiles(clan).length * PRISON.CELLS;
export const heldBy = (clan: Clan): Held[] => clan.progress.prison ?? [];
export const freeCells = (clan: Clan) => Math.max(0, cellsOf(clan.id) - heldBy(clan).filter((h) => !h.at).length);
export function holdNew(clan: Clan, kind: MobKind): Held {
  const list = (clan.progress.prison ??= []), h: Held = { id: String(list.reduce((m, o) => Math.max(m, Number(o.id) || 0), 0) + 1), kind, done: 0 };
  list.push(h);
  return h;
}

// Locks up as many of `kinds` as there are cells for; how many went in.
export function lockUp(clan: Clan, kinds: MobKind[]): number {
  const n = Math.min(kinds.length, freeCells(clan));
  for (const kind of kinds.slice(0, n)) holdNew(clan, kind);
  return n;
}

// They eat what a villager does, after the town has eaten (colonists.ts applyDailyFoodConsumption). `eat` takes that much
// out of the stores and says whether it was all there.
const MEAL = Math.ceil(FOOD_PER_COLONIST_PER_DAY);
// (Those on the march with the hero live off the pack.)
const fed = () => heldBy(state.clan).filter((h) => h.at !== "hero" && h.at !== "troop");
export const prisonFood = () => fed().length * MEAL;
export function feedPrisoners(eat: (amount: number) => boolean) {
  for (const h of fed()) {
    if (eat(MEAL)) delete h.hungry;
    else h.hungry = true;
  }
}

// `waiting`: the groups older saves kept on the Spoils screen (spoils.captives): they stand at the Town Hall now.
export function sanitizePrison(v: unknown, waiting?: unknown): Held[] | undefined {
  const old = (Array.isArray(waiting) ? waiting : []).flatMap((g) => (Array.isArray(g?.enemy) ? g.enemy : [])).map((kind, i) => ({ id: String(100000 + i), kind, done: 0, at: "hall" }));
  const out = [...(Array.isArray(v) ? v : []), ...old].slice(0, 500).filter((h) => h && typeof h === "object" && typeof h.id === "string" && canBePrisoner(h.kind)).map((h): Held => ({
    id: h.id.slice(0, 12), kind: h.kind, done: Math.max(0, Math.min(1, Number(h.done) || 0)), ...(h.person && typeof h.person.name === "string" ? { person: h.person } : {}),
    ...(h.hungry === true ? { hungry: true } : {}), ...(Number.isFinite(h.talked) ? { talked: h.talked } : {}), ...(Number.isFinite(h.gift) ? { gift: h.gift } : {}),
    ...(h.at === "hero" || h.at === "hall" || h.at === "troop" ? { at: h.at } : {}), ...(typeof h.by === "string" ? { by: h.by.slice(0, 64) } : {}), ...(Number.isFinite(h.x) && Number.isFinite(h.y) ? { x: h.x, y: h.y } : {}),
  }));
  return out.length ? out : undefined;
}

// What herolife.ts and construction.ts ask of prison.ts, filled in by it.
export const prisonHooks: {
  page: (p: Player, arg?: string) => { text: string; choices: { label: string; action: "prison"; arg: string; disabled?: string }[] };
  info: (clan: number, hall?: boolean) => PrisonInfo | undefined;
} = { page: () => ({ text: "", choices: [] }), info: () => undefined };
// What units.ts and the snapshot ask of captives.ts: a soldier's step on guard duty.
export const escortHooks: { step: (c: Colonist, dt: number, speed: number) => boolean; afloat: (p: Player) => boolean } = { step: () => false, afloat: () => false };
