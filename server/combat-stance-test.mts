import assert from "node:assert/strict";
import {combatStanceActive as stance, rightMouseSelects} from "@colony/shared/combatRules";
for(const armed of [false,true])for(const enabled of [false,true])assert.equal(stance(armed,enabled),armed && enabled);
assert.equal(rightMouseSelects(false,Infinity),true);assert.equal(rightMouseSelects(false,100),false);assert.equal(rightMouseSelects(true,100),true);
console.log("PASS the right button selects with no foe near, or with Ctrl; else it is the shield");
console.log("PASS stance gives combat input only to an armed hero with controls enabled");
