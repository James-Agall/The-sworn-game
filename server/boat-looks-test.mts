// The boats' pictures: every look has its sheets, as large as the client cuts them; a boat keeps its look; the decks drawn in
// a boarding fight are the ground it is fought on. `npm test -- boat-looks`.
import assert from "node:assert/strict";
import { openSync, readSync, closeSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BOAT_KINDS } from "@colony/shared/boats";
import { boatFrame, boatLook, FIGHT_DECK, gangplanks, LOOKS, type BoatLook } from "../client/src/game/boatLooks.js";
import { DECK } from "./src/seaFight.js";

const size = (sheet: string): [number, number] => {
  const f = openSync(fileURLToPath(new URL(`../client/public/sprites/boats/raised/${sheet}.png`, import.meta.url)), "r"), b = Buffer.alloc(24);
  readSync(f, b, 0, 24, 0); closeSync(f);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
for (const [look, d] of Object.entries(LOOKS)) {
  const [w, h] = d.cell, want = (part: string, cols: number, rows: number) => { const s = size(`${look}-${part}`); assert.deepEqual(s, [w * cols, h * rows], `${look}-${part}`); assert.ok(Math.max(...s) <= 4096, `${look}-${part} fits a small graphics card`); };
  want("hull", 8, 2);
  if (d.sails) { want("mast", 8, 2); want("rolled", 8, 2); want("sail", 16, 4); }
  if (look === "rowboat") want("row", 16, 6);
  // No sea ship goes into rapids, the only water that sinks a boat.
  if (d.wake !== "seaShip") want("sink", 8, 6);
  assert.deepEqual(size(`${look}-fight`), d.fight.slice(0, 2), `${look}-fight`);
  assert.equal(size(`${d.wake}-wake`)[1] % 4, 0, "four pictures of the wake");
}
assert.ok(size("plank")[0] > 0);
console.log("PASS every look has its sheets, cut as they were drawn");

const looks = new Set<BoatLook>();
for (const kind of BOAT_KINDS) for (const id of ["a0", "a1", "ff", "3e"]) { assert.equal(boatLook(id, kind, 0), boatLook(id, kind, 3)); looks.add(boatLook(id, kind, 0)); assert.equal(boatLook(id, kind, -1), "pirateShip"); }
assert.equal(looks.size, 7, "all looks but the pirates' are in use");
assert.deepEqual(boatFrame([10, 20, 0, 0], 17, 16), [10, 20, 10, 20]);
console.log("PASS a boat keeps the look its id gives it");

assert.deepEqual(FIGHT_DECK, DECK, "drawn as large as fought on");
// As startBoarding lays them: ours, the pirates', ours.
const row = gangplanks([{ of: "a", kind: "rowboat", x: 80, y: 16 }, { of: "p", kind: "seaShip", x: 80, y: 64 }, { of: "b", kind: "riverBarge", x: 80, y: 128 }]);
assert.deepEqual([...row], [["p", [[64, 32], [96, 32]]], ["b", [[48, 96], [112, 96]]]]);
assert.equal(gangplanks([{ of: 1, kind: "seaShip", x: 0, y: 0 }, { of: 2, kind: "seaShip", x: 400, y: 64 }]).size, 0, "no planks to another fight");
console.log("PASS planks lie where two hulls meet");
process.exit(0);
