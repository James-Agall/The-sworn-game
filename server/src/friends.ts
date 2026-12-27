// friends.ts (Q7.9): Settings > Play with a friend. The game listens on this computer only; while the host has it open, a
// second listener takes players of the same home network too, with a password made up for the session (access.ts guards
// both the same way). Closed again at every start. Closing it sends the guests away.
import { createServer, type Server } from "node:http";
import { networkInterfaces } from "node:os";
import type { FriendsStatus } from "@colony/shared/protocol";
import { isHostRequest, madeUpCode, setGuestPassword } from "./access.js";
import { answer, wss } from "./webServer.js";

const FIRST_PORT = Number(process.env.SWORN_FRIENDS_PORT) || 24817;
const TRIES = 10;
let lan: Server | null = null;
let port = 0;
let code = "";
let changing: Promise<unknown> = Promise.resolve();

// This computer's addresses on its networks, home networks first (virtual machines' own networks last).
function addresses(): string[] {
  const rank = (name: string, ip: string) => (/vethernet|wsl|virtual|vmware|docker|hyper-v/i.test(name) ? 3 : ip.startsWith("192.168.") ? 0 : /^(10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) ? 1 : 2);
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")).map((a) => ({ ip: a.address, r: rank(name, a.address) })))
    .sort((a, b) => a.r - b.r).map((a) => a.ip);
}

function listen(at: number): Promise<Server | null> {
  return new Promise((resolve) => {
    const s = createServer(answer);
    s.on("upgrade", (req, socket, head) => wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req)));
    s.once("error", () => resolve(null));
    s.listen(at, "0.0.0.0", () => { s.on("error", (e) => console.error("[friends]", e)); resolve(s); });
  });
}

const guests = new Set<import("ws").WebSocket>();
wss.on("connection", (ws, req) => { if (!isHostRequest(req)) { guests.add(ws); ws.once("close", () => guests.delete(ws)); } });

async function change(open: boolean) {
  if (open === !!lan) return;
  if (open) {
    for (let i = 0; i < TRIES && !lan; i++) if ((lan = await listen(FIRST_PORT + i))) port = FIRST_PORT + i;
    if (!lan) throw Error("No free port for guests.");
    setGuestPassword(code ||= madeUpCode());
    console.log(`[friends] open on port ${port}`);
  } else {
    const s = lan!;
    lan = null;
    setGuestPassword(null);
    for (const g of guests) g.close(1000, "The host closed the match to friends.");
    await new Promise((done) => { s.close(done); s.closeIdleConnections(); setTimeout(() => { s.closeAllConnections(); done(null); }, 2000).unref(); });
    console.log("[friends] closed");
  }
}
// One change at a time (a double click).
export function openToFriends(open: boolean): Promise<void> {
  const next = changing.then(() => change(open));
  changing = next.catch(() => {});
  return next;
}
export function friendsStatus(): FriendsStatus {
  return lan ? { open: true, addresses: addresses().map((ip) => `${ip}:${port}`), password: code, guests: guests.size } : { open: false, addresses: [], password: "", guests: 0 };
}
