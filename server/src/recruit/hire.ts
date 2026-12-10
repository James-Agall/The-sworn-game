// Turns an agreed recruit into a real follower soldier standing beside the hero.
import type { Candidate } from "@colony/shared/recruit";
import type { ColonistKind } from "@colony/shared/protocol";
import type { Player } from "../types.js";
import { spawnSoldierAt } from "../creative.js";
import { findAdjacentWalkable } from "../pathfinding.js";
import { noteHired } from "./talk.js";

const KIND: Record<Candidate["cls"], ColonistKind> = { fighter: "knight", ranger: "archer", healer: "bishop" };

// Returns an error text, or null when the recruit now follows `p`.
export function hireRecruit(p: Player, cand: Candidate): string | null {
  const at = findAdjacentWalkable(Math.floor(p.x / 32), Math.floor(p.y / 32));
  if (!at) return "There is no room beside you for them to stand.";
  const c = spawnSoldierAt(KIND[cand.cls], (at.x + 0.5) * 32, (at.y + 0.5) * 32, p.clan ?? 0, { gear: 2, level: Math.max(1, Math.min(3, Math.ceil(cand.level / 2))) });
  if (!c) return "They cannot join right now.";
  c.heroName = cand.name;
  c.follow = p.profileKey;
  noteHired(cand.id, c.id);
  return null;
}
