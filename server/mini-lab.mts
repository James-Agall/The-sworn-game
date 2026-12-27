// Phase 7b: the bench the mini game tests share. A small hand-built map with one building, a hero inside at its
// crafting block (or beside it), and a player that plays rounds through the real message handler.
import assert from "node:assert/strict";
import { MINI_GAMES, MINI_HZ, botRound, type MiniCfg, type MiniRound } from "@colony/shared/minigames";
import { TILE_SIZE as TS, TileType } from "@colony/shared/protocol";
import { PROGRESSION, type ItemId } from "@colony/shared/progression";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { enterInterior, standAtCraftBlock } from "./src/interiors.js";
import { lifeOf, resetHeroLifeSessions } from "./src/herolife.js";
import { handleMiniGame, resetMiniSessions } from "./src/minigames/index.js";
import { buildingHp, buildingLevel, clans, colonists, mobs, players, state } from "./src/state.js";
import { resourceKey } from "./src/tiles.js";
import type { Player } from "./src/types.js";

export const W = 48, H = 48, BX = 24, BY = 24;
export const px = (t: number) => (t + 0.5) * TS;
export const sent: any[] = [];
let passed = 0;
export const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
export const seeded = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function hand(id = "hero1", x = px(BX), y = px(BY + 1)): Player {
  const p = { id, profileKey: id, clan: 0, dead: false, hp: 100, x, y, input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (s: string) => sent.push(JSON.parse(s)) } } as unknown as Player;
  players.set(id, p);
  Object.assign(lifeOf(p), { pack: {}, meals: undefined });
  return p;
}
// A fresh world with `tile` at (BX, BY); inside: the hero stands at its crafting block.
export function bench(tile: TileType, o: { seed?: number; level?: number; inside?: boolean } = {}): Player {
  Math.random = seeded(o.seed ?? 7);
  Object.assign(state, {
    WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H),
    cellHead: new Int32Array(W * H).fill(-1), townCenters: [{ x: BX - 8, y: BY, level: 1 }], testUnlockAll: true, instantBuild: true, seasonsOff: true, difficulty: "normal",
    isPaused: false, pausedBy: null, cycleTick: 10 * GAME_DAY_TICKS + 2000, buildingTargetsDirty: true,
  });
  for (const m of [colonists, mobs, players, buildingHp] as Map<any, any>[]) m.clear();
  resetMiniSessions();
  resetHeroLifeSessions();
  delete clans[0].progress.minigames;
  restock();
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 1000;
  state.tiles[(BY) * W + BX - 8] = TileType.TownCenter;
  state.tiles[BY * W + BX] = tile;
  if (o.level) buildingLevel.set(resourceKey(BX, BY), o.level);
  else buildingLevel.delete(resourceKey(BX, BY));
  markTileRegistryStale();
  sent.length = 0;
  const p = hand();
  if (o.inside !== false) {
    const why = enterInterior(p, BX, BY);
    assert.equal(why, "", `into the building: ${why}`);
    standAtCraftBlock(p);
  }
  return p;
}
// The stores hold every tool and ten of each material, and none of what is named.
export function restock(...none: ItemId[]) {
  state.progress.items = {};
  for (const [id, i] of Object.entries(PROGRESSION.items) as [ItemId, { group: string }][]) if (!none.includes(id)) state.progress.items[id] = [i.group === "tool" ? 1 : 10, 0, 0];
}
export const gradeOf = (id: ItemId) => [3, 2, 1].find((g) => (state.progress.items[id]?.[g - 1] ?? 0) > 0) ?? 0;
export const lastOf = (op: string) => [...sent].reverse().find((m) => m.type === "miniGame" && m.op === op);

// One round from Start to the pay. good: the share of the bot's moves that are played. Time runs as fast as it likes.
let clock = 1_000_000;
export function playRound(p: Player, game: string, o: { good?: number; recipe?: string; at?: [number, number]; play?: (cfg: MiniCfg) => MiniRound } = {}) {
  const [tx, ty] = o.at ?? [BX, BY];
  sent.length = 0;
  handleMiniGame(p, { op: "start", game, tx, ty, recipe: o.recipe }, clock);
  const start = lastOf("round");
  assert(start, `${game} starts: ${lastOf("refused")?.why}`);
  const r = o.play ? o.play(start.cfg) : botRound(MINI_GAMES[game], start.cfg, o.good ?? 1);
  clock += (r.t / MINI_HZ) * 1000 + 50;
  handleMiniGame(p, { op: "finish", end: r.t, log: JSON.parse(JSON.stringify(r.log)) }, clock);
  const res = lastOf("result");
  assert(res, `${game} pays: ${lastOf("refused")?.why}`);
  assert.equal(res.score, r.score(), "the server's replay gives the player's own score");
  return { ...res, round: r, start } as { score: number; grade: 1 | 2 | 3; text: string; round: MiniRound; start: any };
}
export const now = () => clock;
// The score the bot gets over a few seeds, played well and played badly.
export function spread(game: string, data?: any, seeds = 6): { good: number; bad: number; worst: number } {
  const run = (g: number) => Array.from({ length: seeds }, (_, i) => botRound(MINI_GAMES[game], { seed: 1000 + i * 77, ease: 1, data }, g).score());
  const a = run(1), b = run(0), mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  return { good: mean(a), bad: mean(b), worst: Math.min(...a) };
}
export function skillShows(game: string, data?: any) {
  const s = spread(game, data);
  ok(s.worst >= 80 && s.bad < s.good - 15, `${game}: good play scores ${s.good.toFixed(0)} (never under ${s.worst}), careless play ${s.bad.toFixed(0)}`);
}
export const finishTest = () => { console.log(`${passed} checks passed`); process.exit(0); };
