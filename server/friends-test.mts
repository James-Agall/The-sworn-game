// Q7.9 co-op: Settings > Play with a friend (server/src/friends.ts), a shared town and separate towns with two players,
// and the language model answering two at once. Boots its own private server. `npm test -- friends`.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { LlmClient } from "./src/llm/client.js";

const PORT = Number(process.env.PORT_A ?? 18963), LAN_PORT = PORT + 1;
const DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX = [path.join(DIR, "node_modules/tsx/dist/cli.mjs"), path.join(DIR, "../node_modules/tsx/dist/cli.mjs")].find((p) => existsSync(p))!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => unknown, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (fn()) return true; return !!fn(); };

// 1. Two players talk at once: both are answered, in the order they asked, before other talk; the second one's time
// starts when its turn comes.
{
  const order: string[] = [];
  const model = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const who = JSON.parse(body).messages.at(-1).content;
      order.push(who);
      setTimeout(() => res.end(JSON.stringify({ message: { content: `Aye, ${who}.` }, done: true }) + "\n"), 600);
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", r));
  const llm = new LlmClient({ url: `http://127.0.0.1:${(model.address() as any).port}`, mode: "talk", timeoutMs: 1000 });
  const ask = (who: string, waited: boolean) => llm.chatStream([{ role: "user", content: who }], waited ? () => false : (undefined as any), { timeoutMs: 1000 });
  const all = [ask("first", true), ask("chatter", false), ask("second", true)];
  const got = await Promise.all(all);
  assert.deepEqual(order.slice(0, 2), ["first", "second"]);
  assert.equal(got[0], "Aye, first.");
  assert.equal(got[2], "Aye, second.", "0.6 s of waiting did not eat its second");
  llm.setMode("off");
  model.closeAllConnections(); model.close();
  console.log("PASS the model: two players are answered in turn, ahead of idle talk");
}

const dir = mkdtempSync(path.join(tmpdir(), "colony-friends-"));
const env: Record<string, string | undefined> = { ...process.env };
delete env.COLONY_HOST; delete env.SWORN_PASSWORD; delete env.SWORN_ORIGINS;
const proc = spawn(process.execPath, [TSX, "src/index.ts"], {
  cwd: DIR, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32",
  env: { ...env, PORT: String(PORT), SWORN_FRIENDS_PORT: String(LAN_PORT), COLONY_WORLD_SIZE: "96", COLONY_SAVE_DIR: dir, SWORN_LLM_MODE: "off" } as any,
});
let log = "";
proc.stdout.on("data", (d) => (log += d)); proc.stderr.on("data", (d) => (log += d));
const friends = async (open?: boolean, headers: Record<string, string> = { "X-Colony-Quit": "1" }) => {
  const res = await fetch(`http://127.0.0.1:${PORT}/friends${open === undefined ? "" : `?open=${open ? 1 : 0}`}`, open === undefined ? {} : { method: "POST", headers });
  return { status: res.status, ...(await res.json()) } as any;
};
const join = (address: string, query: string) => new Promise<any>((resolve) => {
  const ws = new WebSocket(`ws://${address}/?${query}`);
  const c: any = { ws, status: 101, closed: 0, events: [], snap: null, welcome: null, send: (m: unknown) => ws.send(JSON.stringify(m)) };
  ws.on("message", (raw) => { const m = JSON.parse(raw.toString()); if (m.type === "welcome") c.welcome = m; else if (m.type === "snapshot") c.snap = m; else if (m.type === "event") c.events.push(m.text); });
  ws.on("unexpected-response", (_q, res) => { c.status = res.statusCode; resolve(c); ws.terminate(); });
  ws.on("error", () => { c.status ||= 0; resolve({ ...c, status: c.status === 101 ? 0 : c.status }); });
  ws.on("close", (code) => { c.closed = code; });
  ws.on("open", async () => { await until(() => c.snap, 10000); resolve(c); });
});
try {
  assert.ok(await until(() => log.includes("[access]"), 90000), log.slice(-800));
  // 2. Closed at first; only the host opens it; the password is needed.
  assert.equal((await friends()).open, false);
  assert.equal((await join(`127.0.0.1:${LAN_PORT}`, "clan=0")).status, 0, "nothing listens");
  assert.equal((await friends(true, {})).status, 403, "not without the game's own header");
  const s = await friends(true);
  assert.equal(s.open, true);
  assert.match(s.password, /^[a-z2-9]{10}$/);
  assert.ok(s.addresses.every((a: string) => a.endsWith(`:${LAN_PORT}`)));
  console.log(`PASS closed at first; opened by the host: ${s.addresses.length} address(es), a password`);
  if (s.addresses.length > 0) {
    const at = s.addresses[0], ok = `password=${s.password}`;
    assert.equal((await join(at, "clan=0")).status, 401);
    assert.equal((await join(at, "clan=0&password=wrong")).status, 401);
    assert.equal((await fetch(`http://${at}/friends`)).status, 403, "a guest cannot read or change it");
    const match = await (await fetch(`http://${at}/match?${ok}`)).json() as any;
    assert.ok(match.clans.length >= 1);
    const host = await join(`127.0.0.1:${PORT}`, "clan=0&profile=host");
    // 3. A shared town: one stock, the same buildings.
    const guest = await join(at, `clan=0&profile=guest&${ok}`);
    assert.equal(guest.status, 101);
    assert.equal(guest.welcome.run ?? 1, host.welcome.run ?? 1);
    await until(() => guest.snap.players?.length === 2, 5000);
    assert.equal(guest.snap.players.length, 2, "they see each other");
    assert.equal(guest.snap.wood, host.snap.wood, "one stock");
    guest.send({ type: "restart", difficulty: "normal" });
    await sleep(600);
    assert.ok(guest.events.some((e: string) => /host/i.test(e)), `a guest cannot restart the world: ${guest.events}`);
    assert.equal((await friends()).guests, 1);
    console.log("PASS a shared town: the guest joins by address and password, sees the host and the same stores");
    // 4. A town of their own.
    const other = await join(at, `clan=new&profile=other&${ok}`);
    await until(() => other.events.some((e: string) => /clan/i.test(e)), 4000);
    const again = await (await fetch(`http://${at}/match?${ok}`)).json() as any;
    assert.equal(again.clans.length, match.clans.length + 1, `a second town: ${JSON.stringify(again.clans)}`);
    console.log("PASS separate towns: another guest founds one in the same world");
    // 5. Closing it sends the guests away, not the host; opened again it has the same password.
    await friends(false);
    assert.ok(await until(() => guest.closed && other.closed, 5000));
    assert.equal(host.closed, 0);
    assert.equal((await join(at, `clan=0&${ok}`)).status, 0);
    const b = await friends(true);
    assert.equal(b.password, s.password);
    assert.equal((await join(b.addresses[0], `clan=0&${ok}`)).status, 101);
    console.log("PASS closed: the guests leave, the host plays on; opened again with the same password");
  } else console.log("SKIP no network on this computer");
  assert.ok(!/failed:|TypeError|Unhandled/.test(log), log.match(/.*(failed:|TypeError|Unhandled).*/)?.[0]);
  console.log("ALL PASS");
} finally {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
  else try { process.kill(-proc.pid!, "SIGKILL"); } catch { /* gone */ }
  await sleep(400);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
