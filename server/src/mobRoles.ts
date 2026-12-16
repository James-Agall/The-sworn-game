// mobRoles.ts: the part each kind of mob plays in a fight.
import { isRearRole, MOB_ROLE, type CombatRole } from "@colony/shared/protocol";
import type { Mob } from "./types.js";

export function mobRole(m: Mob): CombatRole {
  const role = MOB_ROLE[m.kind] ?? "frontline";
  if (role === "siege") return role;
  if (!m.melee) return isRearRole(role) ? role : "ranged";
  return isRearRole(role) ? "frontline" : role;
}

export function isRearMob(m: Mob): boolean {
  return isRearRole(mobRole(m), m.kind);
}
