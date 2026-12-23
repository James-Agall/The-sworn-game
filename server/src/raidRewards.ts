// raidRewards.ts: Q3b.6 raid rewards (QUEUE-2026-12-19.md Phase 3b). What a fallen camp or fort pays beyond its
// stockpile (hearths.ts destroyHearth) and who its freed captives are (people.ts rescuePrisoners):
// - its difficulty (campDifficulty): a templated camp's tier (an old-style camp 1), a fort 2 + its tier, +1 for a big
//   garrison;
// - the leader's chest (rollLeaderChest): gold growing with difficulty, a chance at a rare piece (RARE_GEAR, better
//   with difficulty; it goes onto the loot screen) and a chance at a lead;
// - a lead (pickLead): a map or notes marking a stronger standing camp or a hidden dungeon (a cave, ruin or camp
//   entrance the clan has not explored) near the camp; hearths.ts revealLead uncovers it on the map;
// - freed captives (queueCaptives): a group on the clan's loot screen, from the nearest standing town, waiting for the
//   hero to settle, recruit or return them (spoils.ts).
// Every roll is seeded by the world seed and the camp's id (no Math.random): the same world pays the same. A leaf:
// state, constants, the tile registry and the world seed only.
import { TileType } from "@colony/shared/protocol";
import {
  RAID_BIG_GARRISON, RAID_CHEST_GOLD_PER_LEVEL, RAID_CHEST_RARE_CHANCE, RAID_DIFFICULTY_MAX, RAID_LEAD_CHANCE, RAID_LEAD_RANGE_TILES, RARE_GEAR,
} from "./constants.js";
import { hearths, sites, state, type Clan } from "./state.js";
import { tileIndicesOf } from "./chunks.js";
import { currentWorldSeed } from "./worldbase.js";
import { spoilsOfClan, type CaptiveGroup } from "./spoilsData.js";
import type { HearthState, SiteState } from "./types.js";

// A random stream from the world seed and `key`.
export function raidRand(key: string): () => number {
  let a = 2166136261;
  const k = `${currentWorldSeed() ?? 0}:${key}:raid`;
  for (let i = 0; i < k.length; i++) a = Math.imul(a ^ k.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function campDifficulty(h: Pick<HearthState, "siteId" | "siteKind" | "garrison" | "campTier">): number {
  const base = h.siteKind === "fort" ? 2 + Math.max(1, sites.get(h.siteId)?.tier ?? 1) : Math.max(1, h.campTier ?? 1);
  return Math.max(1, Math.min(RAID_DIFFICULTY_MAX, base + (h.garrison >= RAID_BIG_GARRISON ? 1 : 0)));
}

export interface LeaderChest { difficulty: number; gold: number; rare?: (typeof RARE_GEAR)[number]; lead: boolean; rand: () => number }
// The leader's chest of a fallen camp; `rand` goes on to pick the lead.
export function rollLeaderChest(h: Pick<HearthState, "siteId" | "siteKind" | "garrison" | "campTier">): LeaderChest {
  const d = campDifficulty(h), rand = raidRand(`chest:${h.siteId}`);
  const gold = Math.round(RAID_CHEST_GOLD_PER_LEVEL * d * (0.75 + 0.5 * rand()));
  const rareRoll = rand(), pick = rand();
  const pool = RARE_GEAR.filter((g) => g.tier <= Math.min(4, d + 1));
  const rare = rareRoll < RAID_CHEST_RARE_CHANCE[d - 1] && pool.length ? pool[Math.floor(pick * pool.length)] : undefined;
  return { difficulty: d, gold, ...(rare ? { rare } : {}), lead: rand() < RAID_LEAD_CHANCE[d - 1], rand };
}

export interface RaidLead { kind: "camp" | "dungeon"; x: number; y: number; label: string }
const DUNGEONS: [TileType, string][] = [[TileType.CaveEntrance, "a hidden cavern"], [TileType.RuinEntrance, "buried ruins"], [TileType.CampEntrance, "a bandit hideout"]];
// A lead from (x, y): a standing camp or fort harder than `difficulty` (or as hard, at the top), or a dungeon entrance,
// within RAID_LEAD_RANGE_TILES; places the map hides (not explored) first, then the nearest. Null when there is none.
export function pickLead(at: { x: number; y: number; siteId?: string }, difficulty: number, rand: () => number): RaidLead | null {
  const dist = (x: number, y: number) => Math.hypot(x - at.x, y - at.y);
  const known = (x: number, y: number) => !!state.explored[y * state.WORLD_TILES_X + x];
  const camps: RaidLead[] = [], dungeons: RaidLead[] = [];
  for (const o of hearths.values()) {
    if (o.destroyed || o.siteId === at.siteId || o.siteKind === undefined || dist(o.x, o.y) > RAID_LEAD_RANGE_TILES) continue;
    const s: SiteState | undefined = sites.get(o.siteId);
    if (s && (s.faction === "human" || s.cleared || s.captured)) continue;
    const od = campDifficulty(o);
    if (od < Math.min(RAID_DIFFICULTY_MAX, difficulty + 1)) continue;
    camps.push({ kind: "camp", x: o.x, y: o.y, label: o.siteKind === "fort" ? `the fort of ${s?.name ?? "a warlord"}` : `a stronger ${o.faction} camp` });
  }
  for (const [tile, label] of DUNGEONS) {
    for (const i of tileIndicesOf(tile)) {
      const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
      if (dist(x, y) <= RAID_LEAD_RANGE_TILES && dist(x, y) > 2) dungeons.push({ kind: "dungeon", x, y, label });
    }
  }
  const order = (l: RaidLead[]) => l.sort((a, b) => Number(known(a.x, a.y)) - Number(known(b.x, b.y)) || dist(a.x, a.y) - dist(b.x, b.y) || a.y - b.y || a.x - b.x).slice(0, 3);
  const first = rand() < 0.5 ? [order(camps), order(dungeons)] : [order(dungeons), order(camps)];
  const list = first[0].length ? first[0] : first[1];
  return list.length ? list[Math.floor(rand() * list.length)] : null;
}

// The standing town nearest (x, y): a freed captive's home.
export function captiveHome(x: number, y: number): SiteState | undefined {
  let best: SiteState | undefined, bestD = Infinity;
  for (const s of sites.values()) {
    if (s.faction !== "human" || s.cleared || s.captured) continue;
    const d = Math.hypot(s.keepX - x, s.keepY - y);
    if (d < bestD) (best = s), (bestD = d);
  }
  return best;
}

// `n` freed captives of camp `h` wait on the clan's loot screen for the hero `by` (a player id) to choose.
export function queueCaptives(clan: Clan, h: Pick<HearthState, "siteId" | "x" | "y">, n: number, from: string, by: string): CaptiveGroup {
  const sp = spoilsOfClan(clan), home = captiveHome(h.x, h.y);
  const g: CaptiveGroup = { id: `c${sp.next++}`, n, hearth: h.siteId, x: h.x, y: h.y, from, ...(home ? { home: home.id, homeName: home.name } : {}), by };
  (sp.captives ??= []).push(g);
  return g;
}
