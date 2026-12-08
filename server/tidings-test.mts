// Tidings: who knows what, and when; the journal keeps what you were told (server/src/tidings.ts).
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { colonists, sites, state } from "./src/state.js";
import { newPerson } from "./src/colonists.js";
import type { Colonist, Player, SiteState } from "./src/types.js";
import { SPREAD_TICKS, KEEP_TICKS, addTiding, endTiding, knowsHow, markTold, newsFor, restoreTidings, tellingLine, tidingFacts, tidingJournalEntries, tidingsDawn, tidingsForSave, tidingsKnownBy } from "./src/tidings.js";

const person = (id: string, x: number, y: number) => {
  const c = { id, kind: "farmer", hp: 10, x: x * TILE_SIZE, y: y * TILE_SIZE, person: { ...newPerson("start"), name: id, village: { trait: "gossip", opinion: 0, reasons: [] } } } as unknown as Colonist;
  colonists.set(id, c);
  return c;
};
const near = person("near", 12, 10), far = person("far", 150, 150);
const hero = { profileKey: "hero" } as Player;
state.cycleTick = 100;

const t = addTiding(0, "death", "death:x", "Wat was killed.", { x: 10, y: 10 })!;
assert.equal(addTiding(0, "death", "death:x", "again", { x: 10, y: 10 }), undefined, "recorded once");
assert.deepEqual([knowsHow(t, near), knowsHow(t, far)], ["saw", null]);
assert.match(tellingLine(t, near), /I saw it myself/);
assert.deepEqual(tidingFacts(far), []);
state.cycleTick += SPREAD_TICKS;
assert.equal(knowsHow(t, far), "heard");
assert.match(tellingLine(t, far), /from others/);
assert.match(tidingFacts(far)[0], /^News you heard from others: Wat was killed\./);
console.log("PASS saw and heard");

assert.deepEqual(tidingJournalEntries(hero), [], "nothing until told");
assert.equal(newsFor(near, "hero")?.key, "death:x");
markTold(t, "hero");
assert.equal(newsFor(near, "hero"), undefined);
assert.equal(tidingJournalEntries(hero)[0].status, "active");
console.log("PASS journal keeps what you were told");

sites.set("camp", { id: "camp", name: "Blackthorn Camp", faction: "bandit", x0: 10, y0: 60, x1: 14, y1: 64 } as unknown as SiteState);
const { clans } = await import("./src/state.js");
const { townCentersOfClan } = await import("./src/clans.js");
const centres = townCentersOfClan(0);
if (centres.length === 0) state.townCenters.push({ x: 12, y: 20, level: 1 } as never);
tidingsDawn(clans.map((c) => c.id));
const camp = tidingsKnownBy(far).find((q) => q.key === "camp:camp") ?? (state.cycleTick += SPREAD_TICKS, tidingsKnownBy(far).find((q) => q.key === "camp:camp"));
assert.ok(camp, "a nearby camp is news");
assert.match(camp!.what, /Blackthorn Camp, a bandit camp, lies to the south/);
sites.get("camp")!.cleared = true;
tidingsDawn([0]);
assert.match(tellingLine(camp!, far), /cleared out/);
console.log("PASS camps appear and end");

const saved = JSON.parse(JSON.stringify(tidingsForSave()));
restoreTidings(saved);
assert.equal(tidingsForSave().tidings.length, saved.tidings.length);
state.cycleTick += KEEP_TICKS * 2;
tidingsDawn([0]);
assert.equal(tidingsForSave().tidings.length, 0, "old news is forgotten");
endTiding(0, "missing", "x");
console.log("PASS save and forgetting");
console.log("ALL PASS");
