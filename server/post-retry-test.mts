// Workers who cannot reach their post must not use up the turns of those who can (server/src/colonists.ts, 2026-12-16),
// and someone who takes a job in a talk goes on talking (server/src/herolife.ts).
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { makeVillage } from "./talk-multi-lib.mjs";
import { colonists, players, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { updateStationaryWorkerReturning } from "./src/colonists.js";
import { conversationActive } from "./src/conversationHold.js";
import { handleDialogueChoice, handleTypedTalk, startTalk, updateHeroLife } from "./src/herolife.js";
import { llm } from "./src/llm/client.js";
import type { Colonist, Player } from "./src/types.js";

const village = makeVillage(), all = [...village.values()];
llm.setMode("talk"); // typing is only open with the model on; what this asks is answered by code alone
state.tiles[20 * 200 + 5] = TileType.TownCenter;
state.townCenters.push({ x: 5, y: 20, level: 1, hp: 100, clan: 0 } as never);

// ---- four walled-in posts first in the list, one free post last ----
for (let k = 0; k < 4; k++) {
  const x = 60 + k * 6;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) state.tiles[(60 + dy) * 200 + x + dx] = TileType.Wall;
}
state.tiles[70 * 200 + 60] = TileType.Bakery;
markTileRegistryStale();
const worker = (i: number, postX: number, postY: number): Colonist => ({ ...all[0], id: `w${i}`, kind: "artisan", x: (50 + i) * TILE_SIZE + 16, y: 80 * TILE_SIZE + 16, path: [], postX, postY }) as Colonist;
const stuck = [0, 1, 2, 3].map((k) => worker(k, 60 + k * 6, 60)), free = worker(5, 60, 70);
const from = free.y;
for (let t = 0; t < 20; t++) { state.cycleTick++; for (const c of [...stuck, free]) updateStationaryWorkerReturning(c, 0.05); }
assert.ok(free.path.length > 0 && free.y < from, "the fifth worker is on the way within a second");
assert.ok(stuck.every((c) => !c.path.length));
// The wall comes down: they set off after the wait.
for (let dy = -2; dy <= 2; dy++) state.tiles[(60 + dy) * 200 + 58] = TileType.Empty;
markTileRegistryStale();
for (let t = 0; t < 60; t++) { state.cycleTick++; updateStationaryWorkerReturning(stuck[0], 0.05); }
assert.ok(stuck[0].path.length > 0, "and the stuck one goes once there is a way");
console.log("PASS workers out of reach of their post leave the others their turn, and try again");

// ---- the talk goes on after "Yes, start there." ----
const hew = village.get("Hew")!, sent: { type: string; npcText?: string; text?: string }[] = [];
const hero = {
  id: "hero", profileKey: "hero", clan: 0, x: hew.x + 20, y: hew.y, hp: 100, dead: false, input: { dx: 0, dy: 0 }, isHost: true,
  socket: { OPEN: 1, readyState: 1, send: (s: string) => void sent.push(JSON.parse(s)) },
} as unknown as Player;
players.set(hero.id, hero);
startTalk(hero, { role: "villager", name: "Hew", d: 0, colonist: hew } as never);
assert.ok(conversationActive(hero, hew));
const other = { ...hero, id: "other", profileKey: "other", socket: { OPEN: 1, readyState: 1, send() {} } } as unknown as Player;
players.set(other.id, other);
startTalk(other, { role: "villager", name: "Hew", d: 0, colonist: hew } as never);
assert.ok(conversationActive(other, hew));
await handleTypedTalk(hero, "Could you work at the bakery?");
const asked = JSON.stringify(sent.at(-1));
assert.match(asked, /Shall I start/);
const yes = (JSON.parse(asked) as { choices?: { label?: string }[] }).choices ?? (JSON.parse(asked).dialogue?.choices ?? []);
handleDialogueChoice(hero, yes.findIndex((c: { label?: string } | string) => /Yes, start there/.test(JSON.stringify(c))));
const moved = colonists.get(hew.id)!;
assert.notEqual(moved, hew); assert.equal(moved.kind, "artisan");
assert.match(JSON.stringify(sent.at(-1)), /I will go there now/);
for (let t = 0; t < 25; t++) { state.cycleTick++; updateHeroLife(); }
assert.ok(conversationActive(hero, moved), "the talk is still open a second later");
assert.ok(conversationActive(other, moved), "also for another hero talking to them");
console.log("PASS a new job does not cut the talk short");
process.exit(0);
