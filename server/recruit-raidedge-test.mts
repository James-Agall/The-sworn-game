import assert from "node:assert/strict";
import http from "node:http";
let reply: unknown = { choice: "west", reason: "weak gate" }; let calls = 0;
const srv = http.createServer((req, res) => { calls++; req.resume(); req.on("end", () => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ message: { content: JSON.stringify(reply) }, done: true })); }); });
await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
process.env.SWORN_LLM_URL = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
const { TileType } = await import("@colony/shared/protocol");
const { state } = await import("./src/state.js");
const { llm } = await import("./src/llm/client.js");
const rs = await import("./src/raidStrategy.js");
const w = 100;
Object.assign(state, { WORLD_TILES_X: w, WORLD_TILES_Y: w, worldWidth: w * 32, worldHeight: w * 32, tiles: new Uint8Array(w * w) });
state.townCenters.push({ x: 50, y: 50 } as (typeof state.townCenters)[number]);
// Walls: 3 north, 1 east, 0 south, 2 west... south is bare.
for (const [x, y] of [[50, 40], [51, 40], [52, 40], [60, 50], [40, 50], [40, 51]]) state.tiles[y * w + x] = TileType.StoneWall;
const d = rs.edgeDefence(); assert.deepEqual(d, { north: 3, south: 0, west: 2, east: 1 });
assert.equal(rs.leastDefended(d), "south");

llm.setMode("off");
assert.equal(await rs.adviseRaidEdge(1), null); assert.equal(rs.takeRaidEdgePreference(), null); assert.equal(calls, 0, "model off: raids stay random, no calls");

llm.setMode("talk");
let dec = await rs.adviseRaidEdge(2); assert.deepEqual([dec?.id, dec?.by, rs.takeRaidEdgePreference()], ["west", "model", "west"], "model picks a legal edge");
reply = { choice: "up", reason: "x" };
dec = await rs.adviseRaidEdge(3); assert.deepEqual([dec?.id, dec?.by, rs.takeRaidEdgePreference()], ["south", "code", "south"], "invalid answer -> least defended edge");
llm.setMode("off"); await rs.adviseRaidEdge(4); assert.equal(rs.takeRaidEdgePreference(), null, "turning the model off clears the preference");
srv.closeAllConnections(); srv.close();
console.log("PASS raid edge advice"); console.log("ALL PASS");
