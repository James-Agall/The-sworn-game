import assert from "node:assert/strict";
import {combatStanceActive as stance} from "@colony/shared/combatRules";
for(const armed of [false,true])for(const enabled of [false,true])assert.equal(stance(armed,enabled),armed && enabled);
console.log("PASS stance gives combat input only to an armed hero with controls enabled");
