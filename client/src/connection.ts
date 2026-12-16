// connection.ts: the game's line to the server (2026-12-16). Looks like the one WebSocket it replaces (readyState, OPEN,
// send, "message" listeners) but survives a dropped line: it says so, keeps trying, and comes back on a new socket; the
// server puts the hero back where they stood (`session`, server/src/rejoin.ts). A server that was restarted has another
// world in memory, so then it stops and offers the main menu instead of joining that world.
import { matchHttpUrl } from "./startup";

export type ConnectionState =
  | { state: "online" }
  // `first`: there never was a connection (the server is not running).
  | { state: "lost"; first: boolean }
  | { state: "restarted" }
  | { state: "refused"; reason: string };

export interface ConnectionDeps {
  // The full socket address. Asked again for every attempt (`again`: this page has been in the game before).
  url(again: boolean): string;
  password?: string;
  onState(s: ConnectionState): void;
}

const RETRY_MS = [500, 1000, 2000, 3000];
const ASK_TIMEOUT_MS = 4000;

export class GameConnection {
  readonly OPEN = WebSocket.OPEN;
  private ws: WebSocket | null = null;
  private listeners: ((e: MessageEvent) => void)[] = [];
  private run: string | null = null;
  private attempt = 0;
  private timer = 0;
  private leaving = false;

  constructor(private deps: ConnectionDeps) {
    // Leaving the page closes the socket too: no notice for that.
    window.addEventListener("pagehide", () => { this.leaving = true; });
    window.addEventListener("pageshow", () => { this.leaving = false; if (this.readyState === WebSocket.CLOSED) this.lost(); });
    this.open();
  }

  get readyState(): number {
    return this.ws?.readyState ?? WebSocket.CLOSED;
  }
  send(data: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(data);
  }
  addEventListener(_type: "message", fn: (e: MessageEvent) => void) {
    this.listeners.push(fn);
  }
  // Every welcome names the server run it comes from.
  welcomed(run: string | undefined) {
    this.run = run ?? null;
    this.attempt = 0;
    this.deps.onState({ state: "online" });
  }
  // "Try now": skips the rest of the wait.
  retryNow() {
    if (!this.timer) return;
    window.clearTimeout(this.timer);
    this.timer = 0;
    void this.retry();
  }

  private open() {
    const ws = new WebSocket(this.deps.url(this.run !== null));
    this.ws = ws;
    ws.addEventListener("message", (e) => { if (ws === this.ws) for (const fn of this.listeners) fn(e); });
    ws.addEventListener("close", () => { if (ws === this.ws && !this.leaving) this.lost(); });
  }

  private lost() {
    if (this.timer) return;
    this.deps.onState({ state: "lost", first: this.run === null });
    this.timer = window.setTimeout(() => { this.timer = 0; void this.retry(); }, RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)]);
  }

  private async retry() {
    try {
      const url = new URL(this.deps.url(this.run !== null));
      const ask = matchHttpUrl(url.origin, "/match") + (this.deps.password ? `?password=${encodeURIComponent(this.deps.password)}` : "");
      const res = await fetch(ask, { signal: AbortSignal.timeout(ASK_TIMEOUT_MS), cache: "no-store" });
      const info = (await res.json()) as { run?: string; error?: string };
      if (res.status === 401 || res.status === 403) return this.deps.onState({ state: "refused", reason: info.error ?? "The host refused the connection." });
      if (!res.ok) throw new Error(String(res.status));
      if (this.run !== null && info.run !== this.run) return this.deps.onState({ state: "restarted" });
    } catch {
      return this.lost();
    }
    this.open();
  }
}

// The notice over the game (#connection-lost in index.html).
export function createConnectionNotice(opts: { onRetry: () => void; onMenu: () => void }): (s: ConnectionState) => void {
  const root = document.getElementById("connection-lost")!;
  const title = document.getElementById("connection-title")!, note = document.getElementById("connection-note")!;
  const retry = document.getElementById("connection-retry") as HTMLButtonElement;
  retry.addEventListener("click", opts.onRetry);
  document.getElementById("connection-menu")!.addEventListener("click", opts.onMenu);
  return (s) => {
    root.hidden = s.state === "online";
    if (s.state === "online") return;
    retry.hidden = s.state !== "lost";
    const [head, text] =
      s.state === "restarted" ? ["The game was restarted", "Your world was saved when the game closed normally. Go to the main menu and choose Continue."]
      : s.state === "refused" ? ["The host refused the connection", s.reason]
      : s.first ? ["The game is not answering", "Trying again. If this lasts, check that the game is running."]
      : ["Connection lost", "Trying to reconnect. You will be back where you stood."];
    title.textContent = head;
    note.textContent = text;
  };
}
