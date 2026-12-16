// recording.ts (QUEUE-ENGINE-2026-12-16.md E15): writes a game down so it can be played again exactly.
// COLONY_RECORD=<folder>: every save that is loaded starts a recording there: the save itself, the seed of the dice,
// everyone connected, every message with the simulation step it came after, and now and then a short sum of the world.
// COLONY_REPLAY=<recording folder>: the server loads that save, gives the same messages at the same steps as fast as it
// can, compares the sums and stops (scripts/replay.mjs). Nothing else starts or is saved.
// Not repeatable: what a language model answered (a recording with the model on says so in its first line).
import { createHash, randomInt } from "node:crypto";
import { copyFileSync, createWriteStream, mkdirSync, readFileSync, type WriteStream } from "node:fs";
import path from "node:path";
import { clans, colonists, mobs, players, state, wildlife } from "./state.js";
import { diceState, seedDice, setMessageTime, unseedDice } from "./repeatable.js";
import type { Player } from "./types.js";

const FOLDER = process.env.COLONY_RECORD;
export const REPLAY = process.env.COLONY_REPLAY;
const SUM_EVERY_STEPS = 100;

export interface Guest { id: string; url: string }
interface Head { seed: number; save: string; guests: Guest[]; model: boolean; env: Record<string, string> }
type Line =
  | { s: number; sum: string; n: number[] }
  | { s: number; t: number; p: string; m: unknown }
  | { s: number; join: Guest }
  | { s: number; leave: string };

let out: WriteStream | null = null;
let step = 0;
const urls = new Map<string, string>();

// What must be equal in both games. Positions unrounded: a difference in the last digit grows within seconds.
export function worldSum(): { sum: string; n: number[] } {
  const h = createHash("sha1");
  h.update(`${state.cycleTick} ${diceState()}`);
  for (const p of players.values()) h.update(`|${p.id} ${p.x} ${p.y} ${p.hp}`);
  for (const c of colonists.values()) h.update(`|${c.id} ${c.kind} ${c.x} ${c.y} ${c.hp}`);
  for (const m of mobs.values()) h.update(`|${m.id} ${m.kind} ${m.x} ${m.y} ${m.hp}`);
  for (const w of wildlife.values()) h.update(`|${w.x} ${w.y} ${w.hp}`);
  for (const c of clans) h.update(`|${JSON.stringify(c.stock)}`);
  return { sum: h.digest("hex").slice(0, 16), n: [players.size, colonists.size, mobs.size, wildlife.size] };
}

const write = (line: Line) => void out?.write(JSON.stringify(line) + "\n");

// From readSave, once the file is read and just before the world is put in place.
export function recordLoad(saveFile: string, model: boolean) {
  if (!FOLDER || REPLAY) return;
  out?.end();
  const dir = path.join(FOLDER, new Date().toISOString().replace(/[:.]/g, "-")), save = path.basename(saveFile), seed = randomInt(2 ** 32);
  mkdirSync(dir, { recursive: true });
  copyFileSync(saveFile, path.join(dir, save));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => v !== undefined && /^(COLONY|SWORN)_/.test(k) && !/PASSWORD|KEY|TOKEN|SECRET|SAVE_DIR|RECORD|REPLAY|HOST|PORT/.test(k))) as Record<string, string>;
  const head: Head = { seed, save, guests: [...players.values()].map((p) => ({ id: p.id, url: urls.get(p.id) ?? "/" })), model, env };
  out = createWriteStream(path.join(dir, "game.jsonl"));
  out.write(JSON.stringify(head) + "\n");
  step = 0;
  seedDice(seed);
  console.log(`[record] ${dir}`);
}
export function recordJoin(p: Player, url: string) {
  const known = url.replace(/([?&])(password|pw)=[^&]*/g, "$1");
  urls.set(p.id, known);
  write({ s: step, join: { id: p.id, url: known } });
}
export function recordLeave(p: Player) {
  urls.delete(p.id);
  write({ s: step, leave: p.id });
}
// Another world is coming: this recording ends with the one it began with.
export function endRecording() {
  if (!out) return;
  out.end();
  out = null;
  unseedDice();
}
// About files and worlds, not about the game being played.
const NOT_PLAY = new Set(["restart", "loadGame", "saveGame", "listSaves", "cancelLoad", "requestChunks"]);
export function recordMessage(p: Player, m: { type: string }) {
  if (out && !NOT_PLAY.has(m.type)) write({ s: step, t: Date.now(), p: p.id, m });
}
export function recordStep() {
  if (out && ++step % SUM_EVERY_STEPS === 0) write({ s: step, ...worldSum() });
}

// What index.ts lends the replay.
export interface ReplayGame {
  join(guest: Guest): Player;
  leave(p: Player): void;
  message(p: Player, m: unknown): void;
  load(saveFile: string, seed: () => void): Promise<string | null>;
  step(): void;
}
export async function replay(game: ReplayGame): Promise<boolean> {
  const dir = REPLAY!, [first, ...rest] = readFileSync(path.join(dir, "game.jsonl"), "utf8").split("\n").filter(Boolean);
  const head = JSON.parse(first) as Head;
  const guests = new Map<string, Player>(), at = performance.now();
  for (const g of head.guests) guests.set(g.id, game.join(g));
  const error = await game.load(path.join(dir, head.save), () => seedDice(head.seed));
  if (error) { console.log(`[replay] FAIL ${error}`); return false; }
  if (head.model) console.log("[replay] a language model was on in this game: what it decided is not in the recording");
  let sums = 0;
  for (const text of rest) {
    let line: Line;
    try { line = JSON.parse(text) as Line; } catch { break; } // the last line of a game that was stopped halfway
    // A breath after each step, as between two ticks: what was promised in the step is done before the next.
    while (step < line.s) { game.step(); step++; await new Promise(setImmediate); }
    if ("sum" in line) {
      const now = worldSum();
      if (now.sum !== line.sum) {
        console.log(`[replay] FAIL different between step ${step - SUM_EVERY_STEPS} and ${step}: players, people, mobs, animals ${line.n.join(", ")} in the recording, ${now.n.join(", ")} here`);
        return false;
      }
      sums++;
    } else if ("join" in line) guests.set(line.join.id, game.join(line.join));
    else if ("leave" in line) { const p = guests.get(line.leave); if (p) game.leave(p); }
    else {
      const p = guests.get(line.p);
      setMessageTime(line.t);
      if (p) game.message(p, line.m);
      setMessageTime(null);
    }
  }
  console.log(`[replay] ${sums ? "PASS" : "FAIL nothing to compare:"} ${step} steps, ${sums} sums the same, ${Math.round(performance.now() - at)} ms, world ${worldSum().sum}`);
  return sums > 0;
}
