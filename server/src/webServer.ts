// webServer.ts: the HTTP server and the websocket server on it (net.ts has what is sent over them).
import { WebSocketServer } from "ws";
import { type RequestListener, createServer } from "node:http";
import { SERVER_RUN, setSockets } from "./net.js";
import type { MatchInfo } from "@colony/shared/protocol";
import { MAX_MESSAGE_BYTES, checkAccess, isHostRequest, originAllowed } from "./access.js";
import { recentLog } from "./recentLog.js";
import { modsStatus } from "./mods.js";
import { strategyLog } from "./llm/strategy.js";
import { chooseDialogueMode, dialogueStatus } from "./llm/remembered.js";
import { clans, players, state } from "./state.js";
import { listSaves, saveOnShutdown } from "./saves.js";

// One HTTP server on PORT: websocket upgrades go to `wss`; plain GET /saves lists the save slots for
// the main menu (which has no websocket open yet).
// Main menu Exit: POST /quit autosaves and stops the server. The host only (access.ts); the custom header makes browsers
// preflight it, and the preflight is answered only for an allowed page, so no other website can trigger it.
export const answer: RequestListener = (req, res) => {
  // A page that may not connect gets no readable answer either.
  const pageOrigin = req.headers.origin;
  const readable: Record<string, string> = pageOrigin && originAllowed(req) ? { "Access-Control-Allow-Origin": pageOrigin, Vary: "Origin" } : {};
  const json = { "Content-Type": "application/json", "Cache-Control": "no-store", ...readable };
  if (req.url?.split("?")[0] === "/quit") {
    const origin = pageOrigin;
    const ok = isHostRequest(req) && originAllowed(req);
    const cors = ok && origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "X-Colony-Quit" } : {};
    if (req.method === "OPTIONS") { res.writeHead(ok ? 204 : 403, cors); res.end(); return; }
    if (req.method !== "POST" || !ok || req.headers["x-colony-quit"] !== "1") { res.writeHead(403, cors); res.end(); return; }
    res.writeHead(200, cors);
    res.end("stopping");
    console.log("[quit] Exit pressed on the main menu");
    setTimeout(() => saveOnShutdown("quit"), 150);
    return;
  }
  // Q5.2 the dialogue setting, read and changed from Settings (also before a game starts). The host only, guarded as /quit is.
  if (req.url?.split("?")[0] === "/dialogue") {
    const ok = isHostRequest(req) && originAllowed(req);
    if (req.method === "OPTIONS") { res.writeHead(ok ? 204 : 403, ok ? { ...readable, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "X-Colony-Quit" } : {}); res.end(); return; }
    const mode = new URL(req.url, "http://x").searchParams.get("mode");
    const set = req.method === "POST" && req.headers["x-colony-quit"] === "1" && (mode === "off" || mode === "talk");
    if (!ok || (req.method !== "GET" && !set)) { res.writeHead(403, json); res.end("{}"); return; }
    if (set) chooseDialogueMode(mode, true);
    void dialogueStatus().then((status) => { res.writeHead(200, json); res.end(JSON.stringify(status)); });
    return;
  }
  // Q7.9 Settings > Play with a friend (friends.ts). The host only, guarded as /quit is.
  if (req.url?.split("?")[0] === "/friends") {
    const ok = isHostRequest(req) && originAllowed(req);
    if (req.method === "OPTIONS") { res.writeHead(ok ? 204 : 403, ok ? { ...readable, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "X-Colony-Quit" } : {}); res.end(); return; }
    const open = new URL(req.url, "http://x").searchParams.get("open");
    const set = req.method === "POST" && req.headers["x-colony-quit"] === "1" && (open === "0" || open === "1");
    if (!ok || (req.method !== "GET" && !set)) { res.writeHead(403, json); res.end("{}"); return; }
    (async () => {
      const { friendsStatus, openToFriends } = await import("./friends.js");
      if (set) await openToFriends(open === "1");
      res.writeHead(200, json); res.end(JSON.stringify(friendsStatus()));
    })().catch((err) => { console.error("[friends]", err); res.writeHead(500, json); res.end("{}"); });
    return;
  }
  // Q7.12 Settings > Mods: what is on and what was refused. The host only: it names a folder.
  if (req.method === "GET" && req.url?.split("?")[0] === "/mods") {
    const ok = isHostRequest(req) && originAllowed(req);
    res.writeHead(ok ? 200 : 403, json);
    res.end(ok ? JSON.stringify(modsStatus()) : "{}");
    return;
  }
  // Q5.6 Settings > Copy log: the newest server lines, for a bug report. The host only: they can name files and players.
  if (req.method === "GET" && req.url?.split("?")[0] === "/log") {
    const ok = isHostRequest(req) && originAllowed(req);
    res.writeHead(ok ? 200 : 403, json);
    res.end(JSON.stringify({ lines: ok ? recentLog() : [] }));
    return;
  }
  // Developer panel: the strategy engine's last decisions. Only with SWORN_STRATEGY_DEBUG=1.
  if(req.method==='GET'&&req.url?.split('?')[0]==='/debug/strategy'&&process.env.SWORN_STRATEGY_DEBUG==='1'&&isHostRequest(req)){
    res.writeHead(200,json);res.end(JSON.stringify(strategyLog));return;
  }
  if(req.method==='GET'&&req.url?.split('?')[0]==='/match'){
    const access=checkAccess(req);
    if(!access.ok){res.writeHead(access.status,json);res.end(JSON.stringify({error:access.reason}));return;}
    const counts=new Map<number,number>();for(const p of players.values())counts.set(p.clan??0,(counts.get(p.clan??0)??0)+1);
    const match:MatchInfo={run:SERVER_RUN,worldSize:{width:state.WORLD_TILES_X,height:state.WORLD_TILES_Y},difficulty:state.difficulty,creative:state.creative,players:players.size,clans:clans.map(c=>({id:c.id,name:c.name,players:counts.get(c.id)??0}))};
    res.writeHead(200,json);res.end(JSON.stringify(match));return;
  }
  if (req.method === "GET" && req.url?.split("?")[0] === "/saves") {
    if (!isHostRequest(req) || !originAllowed(req)) { res.writeHead(403, json); res.end(JSON.stringify({ error: "Only the host can see the saved games." })); return; }
    void listSaves().then((saves) => {
      res.writeHead(200, json);
      res.end(JSON.stringify({ saves }));
    });
    return;
  }
  res.writeHead(404, readable);
  res.end();
};
export const httpServer = createServer(answer);

export const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: ({ req }, done) => {
    const access = checkAccess(req);
    if (access.ok) done(true);
    else done(false, access.status, access.reason);
  },
});
setSockets(() => wss.clients);
