// rejoin.ts: a player whose connection drops comes back where they stood (2026-12-16). Each page load has its own
// `?session=` token; a connection with a token seen before takes over that player's place, also when the server has not
// yet noticed that the old line is dead. Kept in memory for REJOIN_MS and only within one world (a load or a restart
// forgets everyone). Indoors counts as at the door: `x` / `y` stay there.
import type { Player } from "./types.js";
import { players } from "./state.js";

export const REJOIN_MS = 10 * 60_000;

type Place = Pick<Player, "x" | "y" | "hp" | "clan" | "profileKey" | "dead" | "heirPending" | "downed" | "creativeGod" | "poisonTicksRemaining" | "poisonDamagePerTick">;
const away = new Map<string, { place: Place; until: number }>();

const placeOf = (p: Player): Place => ({
  x: p.x, y: p.y, hp: p.hp, clan: p.clan, profileKey: p.profileKey, dead: p.dead, heirPending: p.heirPending, downed: p.downed, creativeGod: p.creativeGod,
  poisonTicksRemaining: p.poisonTicksRemaining, poisonDamagePerTick: p.poisonDamagePerTick,
});

export const sessionFrom = (raw: string | null) => (raw && /^[\w-]{16,64}$/.test(raw) ? raw : undefined);

export function rememberPlace(p: Player, now = Date.now()) {
  for (const [key, a] of away) if (a.until <= now) away.delete(key);
  if (p.session) away.set(p.session, { place: placeOf(p), until: now + REJOIN_MS });
}

export function forgetPlaces() {
  away.clear();
}

// The place to take over, or null for a new arrival. `leave` removes the old connection's player.
export function takePlace(session: string | undefined, profileKey: string, leave: (old: Player) => void, now = Date.now()): Place | null {
  if (!session) return null;
  for (const p of players.values()) if (p.session === session) leave(p);
  const a = away.get(session);
  away.delete(session);
  return a && a.until > now && a.place.profileKey === profileKey ? a.place : null;
}
