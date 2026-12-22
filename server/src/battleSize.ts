// Q3.0c battle size limit (Bannerlord style): at most battleSize.limit units of both sides fight on the map at once.
// The limit is split between the sides by their size; the rest wait as reinforcements, off the map like followers
// inside a building, and with the `ghost` flag far wagon convoys use (no unit AI, no chunk anchor). Once a second
// each side's empty places are filled in waves at that side's entry point (its rally point / where it came from).
// Battle state is in memory (REGIONS-PLAN.md section 5); waiting units are saved with the live ones (saves.ts) and
// a load puts them back on the map.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { BATTLE_REINFORCE_WAVE, BATTLE_SIZE_LIMIT } from "./constants.js";
import { colonists, mobs, raidGroups, state } from "./state.js";
import type { Colonist, Mob } from "./types.js";

// The setting: constant BATTLE_SIZE_LIMIT, or the server's SWORN_BATTLE_SIZE env (tests set battleSize.limit).
export const battleSize = { limit: BATTLE_SIZE_LIMIT };

type Point = { x: number; y: number };
interface BattleSide {
  mob: boolean;
  entry: Point; // pixels
  share: number; // this side's part of the limit
  ids: Set<string>; // its units on the map
  reserve: Array<Colonist | Mob>; // its units waiting, off the map
  sent: number; // reinforcements sent so far
}
export interface Battle { id: string; cell: Point; sides: [BattleSide, BattleSide]; }
export const battles = new Map<string, Battle>();

const live = (s: BattleSide, id: string) => ((s.mob ? mobs.get(id) : colonists.get(id))?.hp ?? 0) > 0;
const onMap = (s: BattleSide) => {
  let n = 0;
  for (const id of s.ids) if (live(s, id)) n++;
  else s.ids.delete(id);
  return n;
};

// Bannerlord's split: each side gets the limit in proportion to its size, never more than it has; what one side
// can't use goes to the other.
function shares(a: number, b: number, limit: number): [number, number] {
  if (a + b <= limit) return [a, b];
  let sa = Math.min(a, Math.max(1, Math.round((limit * a) / (a + b))));
  let sb = Math.min(b, limit - sa);
  sa = Math.min(a, limit - sb);
  return [sa, sb];
}

// A fight between `sideA` and `sideB` at `cell` (pixels). Returns null (and changes nothing) when both fit under the
// limit or a battle with this id is on. The units nearest the fight stay on the map; the rest wait.
export function startBattle(id: string, cell: Point, sideA: { units: Colonist[]; entry: Point }, sideB: { units: Mob[]; entry: Point }): Battle | null {
  if (battles.has(id)) return null;
  const a = sideA.units.filter((u) => u.hp > 0 && colonists.has(u.id) && !u.ghost);
  const b = sideB.units.filter((u) => u.hp > 0 && mobs.has(u.id));
  if (a.length + b.length <= battleSize.limit) return null;
  const [sa, sb] = shares(a.length, b.length, battleSize.limit);
  const near = (u: Point) => Math.hypot(u.x - cell.x, u.y - cell.y);
  const side = (units: Array<Colonist | Mob>, share: number, mob: boolean, entry: Point): BattleSide => {
    const sorted = [...units].sort((p, q) => near(p) - near(q));
    const s: BattleSide = { mob, entry, share, ids: new Set(sorted.slice(0, share).map((u) => u.id)), reserve: sorted.slice(share), sent: 0 };
    for (const u of s.reserve) hold(u, mob);
    return s;
  };
  const battle: Battle = { id, cell, sides: [side(a, sa, false, sideA.entry), side(b, sb, true, sideB.entry)] };
  battles.set(id, battle);
  return battle;
}

function hold(u: Colonist | Mob, mob: boolean) {
  if (mob) mobs.delete(u.id);
  else {
    colonists.delete(u.id);
    (u as Colonist).ghost = true;
  }
}

function send(s: BattleSide, u: Colonist | Mob) {
  u.x = s.entry.x + (Math.random() - 0.5) * 2 * TILE_SIZE;
  u.y = s.entry.y + (Math.random() - 0.5) * 2 * TILE_SIZE;
  u.path = [];
  if (s.mob) {
    const m = u as Mob;
    const g = m.groupId ? raidGroups.get(m.groupId) : undefined;
    if (g) g.memberIds.push(m.id);
    else m.groupId = null;
    m.passive = false;
    mobs.set(m.id, m);
  } else {
    delete (u as Colonist).ghost;
    colonists.set(u.id, u as Colonist);
  }
  s.ids.add(u.id);
  s.sent++;
}

// Once a second: fill each side's empty places in waves; a side with nobody left on the map or waiting ends it.
export function updateBattles() {
  if (battles.size === 0 || state.cycleTick % TICK_RATE !== 0) return;
  for (const b of battles.values()) {
    const n = b.sides.map(onMap);
    if (b.sides.some((s, i) => n[i] === 0 && s.reserve.length === 0)) {
      endBattle(b);
      continue;
    }
    b.sides.forEach((s, i) => {
      if (s.reserve.length === 0) return;
      const o = b.sides[1 - i];
      // A side out of reserves lends its empty places to the other.
      const room = s.share + (o.reserve.length === 0 ? Math.max(0, o.share - n[1 - i]) : 0) - n[i];
      const wave = Math.max(1, Math.ceil(s.share * BATTLE_REINFORCE_WAVE));
      if (room < Math.min(wave, s.reserve.length) && n[i] > 0) return;
      for (let k = Math.min(room, s.reserve.length); k > 0; k--) send(s, s.reserve.shift()!);
      n[i] = onMap(s);
    });
  }
}

// The winners' waiting units come back on the map at their entry point.
function endBattle(b: Battle) {
  battles.delete(b.id);
  for (const s of b.sides) while (s.reserve.length) send(s, s.reserve.shift()!);
}

// saves.ts: waiting units are saved with the live ones (a load puts them on the map; sweepGhosts clears the flag).
export function battleReservesForSave(): { colonists: Colonist[]; mobs: Mob[] } {
  const out = { colonists: [] as Colonist[], mobs: [] as Mob[] };
  for (const b of battles.values()) for (const s of b.sides) for (const u of s.reserve) {
    if (s.mob) out.mobs.push(u as Mob);
    else out.colonists.push({ ...(u as Colonist), ghost: undefined });
  }
  return out;
}
