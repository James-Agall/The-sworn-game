import assert from "node:assert/strict";
import { bloodNightMultiplier as size } from "./src/bloodnight.js";
for (let d=0;d<70;d++) {
  assert.equal(size(d,false),1);
  const cycle=(d+1)/7;
  assert.equal(size(d,true),Number.isInteger(cycle)?Math.min(2.5,1.5+(cycle-1)*.25):1);
}
console.log("Blood Night calendar and growth checks passed.");
