// Q3.14 Companion roles. A clan's Keep heroes (heroes.ts: named and levelled, each with a saved "hero:<id>" profile)
// can each take one role: quartermaster, steward or captain (PARTY_ROLES in shared/src/partyLife.ts). A role uses one
// or two of the hero's skills (the profile's life.skills: the same XP and levels as the player hero's skills,
// WORKER_XP_LEVELS); the role's level is the mean of those skills' levels, rounded down. Practice at the role raises
// them. One hero holds at most one role. A hero who falls or leaves the clan leaves the role empty, with a notice
// (partyLife.ts checkRoleHolders); assigning is done from the party screen (partyLife.ts setPartyRole).
// Hooks for later queue items: quartermasterFoodMult (Q3.4 logistics, Q4b.5 supplies), roleHolder("steward")
// (Q4b.4 orders), captainSlot / roleLevel("captain") (Q4.2 regiments).
import { levelForXp } from "@colony/shared/progression";
import { NEED_MAX } from "@colony/shared/herolife";
import { PARTY_ROLES, type PartyRoleId } from "@colony/shared/partyLife";
import { ARMY_FOOD_WASTE, CAPTAIN_XP_PER_MEMBER, HERO_KEY_PREFIX, QM_WASTE_CUT_PER_LEVEL, STEWARD_XP_PER_DAY } from "./constants.js";
import { colonists, heroProfiles, state, type Clan } from "./state.js";
import { broadcastEvent } from "./net.js";

export const ROLE_BY_ID = new Map(PARTY_ROLES.map((r) => [r.id, r]));
export const clanRoles = (c: Clan = state.clan) => (c.progress.roles ??= {});
export const roleHolder = (role: PartyRoleId, c: Clan = state.clan): string | undefined => c.progress.roles?.[role];
export const roleOf = (heroId: string, c: Clan = state.clan): PartyRoleId | undefined =>
  PARTY_ROLES.find((r) => c.progress.roles?.[r.id] === heroId)?.id;
export const captainSlot = (c: Clan = state.clan): number | undefined => c.progress.roles?.captainSlot;

const heroSkills = (heroId: string) => {
  const prof = heroProfiles.get(HERO_KEY_PREFIX + heroId);
  return prof && (prof.life ??= { pack: {}, food: NEED_MAX, rest: NEED_MAX, skills: {}, flags: {}, builds: [] }).skills;
};
// The levels of the skills a role uses, for a hero (whether or not it holds the role).
export function roleSkillLevels(heroId: string, role: PartyRoleId) {
  const skills = heroSkills(heroId) ?? {};
  return ROLE_BY_ID.get(role)!.skills.map((id) => ({ id, level: levelForXp(skills[id] ?? 0) }));
}
// A hero's level at a role: 1 to 4.
export function heroRoleLevel(heroId: string, role: PartyRoleId): number {
  const levels = roleSkillLevels(heroId, role);
  return Math.floor(levels.reduce((n, s) => n + s.level, 0) / levels.length);
}
// The level of whoever holds the role; 0 when it is empty.
export function roleLevel(role: PartyRoleId, c: Clan = state.clan): number {
  const id = roleHolder(role, c);
  return id ? heroRoleLevel(id, role) : 0;
}

// Practice: `xp` to each of the role's skills; a new role level is announced.
export function practiseRole(role: PartyRoleId, xp: number, c: Clan = state.clan) {
  const id = roleHolder(role, c), skills = id ? heroSkills(id) : undefined;
  if (!id || !skills || xp <= 0) return;
  const before = heroRoleLevel(id, role);
  for (const s of ROLE_BY_ID.get(role)!.skills) skills[s] = (skills[s] ?? 0) + xp;
  const after = heroRoleLevel(id, role);
  if (after > before) broadcastEvent("milestone", `${heroProfiles.get(HERO_KEY_PREFIX + id)?.heroName ?? "Your companion"} is now a level ${after} ${ROLE_BY_ID.get(role)!.label.toLowerCase()}`);
}

// Gives `role` to `heroId` (undefined: empties it). A hero holding another role leaves that one. Returns the notice.
export function assignRole(c: Clan, role: PartyRoleId, heroId: string | undefined, name: string, slot?: number): string {
  const roles = clanRoles(c), label = ROLE_BY_ID.get(role)!.label;
  if (!heroId) {
    delete roles[role];
    if (role === "captain") delete roles.captainSlot;
    return `The ${label.toLowerCase()} role is empty`;
  }
  const old = roleOf(heroId, c);
  if (old && old !== role) clearRole(c, old);
  roles[role] = heroId;
  if (role === "captain") {
    if (slot !== undefined) roles.captainSlot = slot;
    else delete roles.captainSlot;
  }
  return `${name} is now your ${label.toLowerCase()}${old && old !== role ? ` (no longer ${ROLE_BY_ID.get(old)!.label.toLowerCase()})` : ""}${role === "captain" && slot !== undefined ? `, leading task force ${slot}` : ""}`;
}
export function clearRole(c: Clan, role: PartyRoleId) {
  const roles = c.progress.roles;
  if (!roles) return;
  delete roles[role];
  if (role === "captain") delete roles.captainSlot;
}

// ---- quartermaster (hook for Q3.4 / Q4b.5: carry capacity and resupply join here) ----
// What the army eats per ration: 1 with no quartermaster, less the waste the quartermaster saves.
export function quartermasterFoodMult(c: Clan = state.clan): number {
  return 1 - ARMY_FOOD_WASTE * Math.min(1, roleLevel("quartermaster", c) * QM_WASTE_CUT_PER_LEVEL);
}

// ---- dawn practice of the steward and the captain (the quartermaster's is at the meal: colonists.ts) ----
// Steward: a day of running the town, so only while the host is away (steward.ts). Captain: the living members
// of the task force it leads.
export function rolesDawn() {
  const roles = state.clan.progress.roles;
  if (!roles) return;
  if (state.clan.progress.steward?.away) practiseRole("steward", STEWARD_XP_PER_DAY);
  const slot = roles.captainSlot, ids = slot !== undefined ? state.taskForces.get(slot) : undefined;
  if (ids) practiseRole("captain", ids.filter((id) => id !== roles.captain && (colonists.get(id)?.hp ?? 0) > 0).length * CAPTAIN_XP_PER_MEMBER);
}

// Save / load: only known roles holding a string id; the captain's slot only with a captain.
export function sanitizeRoles(raw: unknown): Clan["progress"]["roles"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, out: NonNullable<Clan["progress"]["roles"]> = {};
  for (const def of PARTY_ROLES) if (typeof r[def.id] === "string") out[def.id] = r[def.id] as string;
  if (out.captain && Number.isInteger(r.captainSlot)) out.captainSlot = r.captainSlot as number;
  return Object.keys(out).length ? out : undefined;
}
