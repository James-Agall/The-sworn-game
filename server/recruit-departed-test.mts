// A poached resident leaves a gap in their town; a newcomer fills it after four weeks.
import assert from "node:assert/strict";
import { poached, awayFrom, REPLACED_AFTER_DAYS } from "./src/recruit/departed.js";
import { restoreRecruit, recruitForSave } from "./src/recruit/talk.js";

poached.length = 0;
poached.push({ site: "a", day: 3 }, { site: "a", day: 5 }, { site: "b", day: 5 });
assert.equal(awayFrom("a", 6), 2);
assert.equal(awayFrom("b", 6), 1);
assert.equal(awayFrom("a", 3 + REPLACED_AFTER_DAYS), 1, "the first gap has been filled");
const saved = recruitForSave();
poached.length = 0;
restoreRecruit(JSON.parse(JSON.stringify(saved)));
assert.equal(awayFrom("a", 6), 2, "gaps survive a save and load");
console.log("PASS departed residents");
process.exit(0);
