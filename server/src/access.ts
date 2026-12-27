// access.ts: who may talk to this server (2026-12-16). Imports nothing of the game's own.
//  - The server listens on this computer only, unless COLONY_HOST says otherwise (0.0.0.0: the local network).
//  - A browser page may connect only from this computer, from the same host name as the server, or from a site listed in
//    SWORN_ORIGINS (comma separated). Any other website is refused.
//  - "The host" is whoever connects from this computer by its local name. Everyone else is a guest, also through a tunnel
//    that ends on this computer: guests need the match password (SWORN_PASSWORD; on an open server without one, a code
//    is made up at each start and printed in the log) and may not load, save or replace the world.
//  - That name is the visitor's own word. A request that says it was passed on by a proxy is a guest's, but a tunnel that
//    passes raw TCP looks exactly like this computer: do not point one at this server.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const LISTEN_HOST = process.env.COLONY_HOST || "127.0.0.1";

const isLoopbackAddress = (a: string | undefined) => !!a && (/^127\./.test(a) || a === "::1" || /^::ffff:127\./.test(a));
const isLocalName = (h: string) => h === "localhost" || h === "[::1]" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h);
export const listensLocally = () => isLocalName(LISTEN_HOST);

// No look-alike letters or digits.
const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const madeUp = !process.env.SWORN_PASSWORD && !listensLocally();
export const madeUpCode = () => Array.from({ length: 10 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const START_PASSWORD = process.env.SWORN_PASSWORD || (madeUp ? madeUpCode() : "");
let PASSWORD = START_PASSWORD;
// friends.ts: open to the home network with this password; null: as it was at the start.
export function setGuestPassword(p: string | null) { PASSWORD = p ?? START_PASSWORD; }

export function accessNote(): string {
  if (!PASSWORD) return "this computer only";
  return madeUp ? `open to guests with the match password: ${PASSWORD}` : "open to guests with the match password";
}

function hostNameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}
const requestHost = (req: IncomingMessage) => hostNameOf(`http://${req.headers.host ?? ""}`);

const EXTRA_ORIGINS = new Set((process.env.SWORN_ORIGINS ?? "").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean));
// No Origin header: not a browser page (the desktop app's server check, scripts, tests).
export function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  const name = /^https?:/.test(origin) ? hostNameOf(origin) : null;
  return !!name && (isLocalName(name) || name === requestHost(req) || EXTRA_ORIGINS.has(origin));
}

// What web proxies and tunnels add when they pass a request on.
const passedOn = (req: IncomingMessage) => ["x-forwarded-for", "x-real-ip", "forwarded", "cf-connecting-ip"].some((h) => req.headers[h] !== undefined);

export function isHostRequest(req: IncomingMessage): boolean {
  const name = requestHost(req);
  return !passedOn(req) && isLoopbackAddress(req.socket.remoteAddress) && !!name && isLocalName(name);
}

const digest = (s: string) => createHash("sha256").update(s).digest();
// Wrong passwords per address: after MAX_WRONG within a minute, even the right one waits until the minute is over.
const MAX_WRONG = 10;
const WRONG_WINDOW_MS = 60_000;
const wrong = new Map<string, { count: number; until: number }>();

export type Access = { ok: true; host: boolean } | { ok: false; status: 400 | 401 | 403 | 429; reason: string };

export function checkAccess(req: IncomingMessage, now = Date.now()): Access {
  // An address that is none ("//") would throw here and wherever it is read next, and take the server down.
  if (!URL.canParse(req.url ?? "/", "http://localhost")) return { ok: false, status: 400, reason: "Bad address." };
  if (!originAllowed(req)) return { ok: false, status: 403, reason: "This website may not connect to the game." };
  if (isHostRequest(req)) return { ok: true, host: true };
  if (!PASSWORD) return { ok: false, status: 403, reason: "This game is not open to other players." };
  const from = req.socket.remoteAddress ?? "";
  for (const [key, w] of wrong) if (w.until <= now) wrong.delete(key);
  const tries = wrong.get(from);
  if (tries && tries.count >= MAX_WRONG) return { ok: false, status: 429, reason: "Too many wrong passwords. Wait a minute." };
  const given = new URL(req.url ?? "/", "http://localhost").searchParams.get("password") ?? "";
  if (timingSafeEqual(digest(given), digest(PASSWORD))) return { ok: true, host: false };
  if (!given) return { ok: false, status: 401, reason: "This match needs a password." };
  wrong.set(from, { count: (tries?.count ?? 0) + 1, until: tries?.until ?? now + WRONG_WINDOW_MS });
  return { ok: false, status: 401, reason: "That password is not right." };
}

// Guests play in the world; only the host replaces, saves or loads it, or changes what runs on the host's computer.
export const HOST_ONLY_MESSAGES: ReadonlySet<string> = new Set(["restart", "setDifficulty", "saveGame", "loadGame", "llmSetting"]);
// The biggest message a client may send (templates from the editors are the largest real ones).
export const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;
