// repeatable.ts (QUEUE-ENGINE-2026-12-16.md E15): the same start, the same seed and the same messages give the same game.
// The whole server throws its dice with Math.random (world-gen swaps in its own for a while), so seeding that one
// function seeds everything. Ids of people, mobs and things come from newId, because some choices hash them.
import { randomUUID } from "node:crypto";

const unseeded = Math.random;
let dice: number | null = null;

// From here on every throw follows from `seed`.
export function seedDice(seed: number) {
  dice = seed >>> 0;
  Math.random = () => {
    dice = (dice! + 0x6d2b79f5) >>> 0;
    let t = dice;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function unseedDice() {
  dice = null;
  Math.random = unseeded;
}
// How far the dice have come: two games that threw a different number of times differ here at once.
export const diceState = (): number | null => dice;
// A game that must be repeatable cannot let the computer's speed decide anything.
export const repeatable = (): boolean => dice !== null;

// World-gen's own id stream (worldbase.ts withWorldSeed sets it from the world seed): the ids made while a world is
// generated (sites, camps, hearths, its first mobs) follow from the seed, so the same seed gives the same world (town
// personalities hash the site id). A stream of its own, so the world-gen draws (and so the tiles) stay as they were.
let idStream: (() => number) | null = null;
export function setWorldgenIdStream(rng: (() => number) | null) {
  idStream = rng;
}

export function newId(): string {
  if (dice === null && idStream === null) return randomUUID();
  const rng = dice !== null ? Math.random : idStream!;
  const hex = () => Math.floor(rng() * 0x100000000).toString(16).padStart(8, "0");
  const a = hex(), b = hex(), c = hex(), d = hex();
  return `${a}-${b.slice(0, 4)}-4${b.slice(5)}-8${c.slice(1, 4)}-${c.slice(4)}${d}`;
}

// The clock the limits on messages use ("one a second"). In a replay: the time the message came in the recording.
let messageTime: number | null = null;
export const clockMs = (): number => messageTime ?? Date.now();
export function setMessageTime(ms: number | null) {
  messageTime = ms;
}
