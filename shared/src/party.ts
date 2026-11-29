// party.ts: the hero's party of followers (server/src/followers.ts; COMPANIONS-2026-11-29.md section 2).
// Followers are never killed: at 0 HP they are knocked out and carried to the nearest own Church, where the hero
// revives them (FOLLOW_REVIVE_GOLD clan gold). A revived follower recovers for FOLLOW_RECOVER_DAYS game days at
// FOLLOW_REVIVE_HP_MULT of its max HP and FOLLOW_REVIVE_DAMAGE_MULT of its damage.
export const FOLLOW_REVIVE_GOLD = 15;
export const FOLLOW_REVIVE_HP_MULT = 0.75;
export const FOLLOW_REVIVE_DAMAGE_MULT = 0.75;
export const FOLLOW_RECOVER_DAYS = 3;
// The hero revives at an own Church: inside it, or within this many tiles of it outside.
export const FOLLOW_REVIVE_RANGE_TILES = 4;

// PlayerSnapshot.party: this hero's knocked-out followers (church: the Church tile they lie in; null = no Church yet).
export interface PartyDownSnapshot {
  id: string;
  name: string;
  kind: string;
  church: { x: number; y: number } | null;
}
export interface PartySnapshot {
  down: PartyDownSnapshot[];
  // True when the hero stands at / in an own Church (the Revive buttons work).
  atChurch: boolean;
}
