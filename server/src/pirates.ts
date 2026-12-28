// Q4c.7 the pirate ships at sea and the boarding fights under way: the store only, a leaf that saves.ts can read (seaFight.ts
// runs them). A fight is not saved: its ships are kept apart again, each with those of its people who still stand.
import type { MobKind } from "@colony/shared/protocol";
import type { Boat } from "./boats.js";
import { decks } from "./decks.js";
import { mobs } from "./state.js";
import type { Mob } from "./types.js";

export interface Pirate { id: string; boat: Boat; crew: MobKind[]; gold: number; restUntil?: number; day: number }
export interface Fight {
  id: string; clan: number; pirate: Pirate; boats: Boat[]; tiles: number[]; since: number;
  // Where the clan's boats were going, and the voyage of the host they carry.
  way: Map<string, { route?: Boat["route"]; bound?: string }>;
  // When fire arrows may be loosed again.
  fireAt?: number;
  resume?: { key: string; to: { x: number; y: number }; attack?: string };
}
export const pirates = new Map<string, Pirate>();
export const fights = new Map<string, Fight>();
// Sharks and the sea serpent (seaBeasts.ts runs them); never saved, and gone when a game is loaded.
export interface Beast {
  id: string; kind: "shark" | "seaSerpent"; x: number; y: number; dir: number; hp: number; phase: "follow" | "hold" | "leave" | "dead"; since: number;
  // Whose boat, or whose host on its voyage, it is after.
  clan: number; boat?: string; journey?: string;
  mob?: string; turn: number;
  // Its next blow, when the last began, and where that falls (px).
  next: number; struck?: number; at?: { x: number; y: number }; landed?: boolean;
  tiles?: number[]; way?: { route?: Boat["route"]; bound?: string }; resume?: Fight["resume"]; fleet?: string[];
}
export const beasts = new Map<string, Beast>();
export const hands = (p: Pirate): Mob[] => [...mobs.values()].filter((m) => m.deck === p.id && m.hp > 0);

export const piratesForSave = (): Pirate[] => [...pirates.values()].map((p) => { const { fight, fire: _fire, ...boat } = p.boat; return { ...p, boat, crew: fight ? hands(p).map((m) => m.kind) : p.crew }; });
export function restorePirates(saved?: Pirate[]) {
  pirates.clear(); fights.clear(); beasts.clear(); decks.clear();
  for (const p of saved ?? []) pirates.set(p.id, structuredClone(p));
}
