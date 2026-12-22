// Turns an agreed recruit into a real follower soldier standing beside the hero.
import type { Candidate } from "@colony/shared/recruit";
import type { ColonistKind } from "@colony/shared/protocol";
import type { TroopKind } from "@colony/shared/towns";
import type { Player } from "../types.js";
import { spawnSoldierAt } from "../creative.js";
import { settlementKeyNear, spawnColonistForPost } from "../colonists.js";
import { clanById, withClan } from "../clans.js";
import { findAdjacentWalkable } from "../pathfinding.js";
import { noteHired } from "./talk.js";
import { hired } from "../townLedger.js";

const KIND: Record<Candidate["cls"], ColonistKind> = { fighter: "knight", ranger: "archer", healer: "bishop" };

// Returns an error text, or null when the recruit now follows `p`.
export function hireRecruit(p: Player, cand: Candidate): string | null {
  const at = findAdjacentWalkable(Math.floor(p.x / 32), Math.floor(p.y / 32));
  if (!at) return "There is no room beside you for them to stand.";
  const level = Math.max(1, Math.min(3, Math.ceil(cand.level / 2)));
  // A healer serves as a bishop, who is not a soldier kind the soldier spawner will take.
  const c = cand.cls === "healer"
    ? withClan(clanById(p.clan ?? 0), () => spawnColonistForPost(at.x, at.y, "bishop", level))
    : spawnSoldierAt(KIND[cand.cls], (at.x + 0.5) * 32, (at.y + 0.5) * 32, p.clan ?? 0, { gear: 2, level });
  if (!c) return "They cannot join right now.";
  if (cand.cls === "healer") {
    // Spawned on a tile, so fix up whose they are; and unlike a church's bishop they march where they are told.
    if (p.clan) c.clan = p.clan;
    else delete c.clan;
    c.settlementId = settlementKeyNear(at.x, at.y, p.clan ?? 0);
    c.hiredHealer = true;
  }
  c.heroName = cand.name;
  c.follow = p.profileKey;
  noteHired(cand.id, c.id);
  // Q3.5: a tavern fighter is a mercenary like a Towns one: same army list, full wage, same leave rule (healers are not soldiers).
  if (cand.cls !== "healer") hired.set(c.id, { clan: p.clan ?? 0, kind: c.kind as TroopKind, unpaid: 0 });
  return null;
}
