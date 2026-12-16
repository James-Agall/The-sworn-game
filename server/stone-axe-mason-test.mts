// In-process test (crafting plan step 1): the stone axe is still knapped by hand, and a staffed Mason's Yard also
// makes one (so villagers can replace it), stopping at the cap. `npm test -- stone-axe-mason`.
import assert from "node:assert/strict";
import { addItem, itemCount, takeItem } from "./src/items.js";
import {state} from "./src/state.js";
import {TileType as T} from "@colony/shared/protocol";
import {PROGRESSION,stationRecipes} from "@colony/shared/progression";
import {updateStationWork} from "./src/progression.js";
import type {Colonist} from "./src/types.js";

const hand=PROGRESSION.recipes.find(r=>r.id==="stoneAxe");
assert.equal(hand?.station,"hand");
const mason=stationRecipes(T.MasonsYard).find(r=>r.output==="stoneAxe");
assert.ok(mason,"Mason's Yard has a stone axe recipe");
console.log("PASS stone axe: by hand and at the Mason's Yard");

const w=32;Object.assign(state,{WORLD_TILES_X:w,WORLD_TILES_Y:w,tiles:new Uint16Array(w*w),townCenters:[{x:3,y:3,level:1}]});
state.tiles[4*w+4]=T.MasonsYard;state.instantBuild=true;state.seasonsOff=true;
Object.assign(state.stock,{wood:400,rock:300});addItem("woodenMallet",1);takeItem("stoneAxe",itemCount("stoneAxe"));
const worker={id:"mason",clan:0,postX:4,postY:4,person:{xp:{},name:"Tester"}} as unknown as Colonist;
for(let i=0;i<12&&itemCount("stoneAxe")<1;i++)updateStationWork(worker);
assert.equal(itemCount("stoneAxe"),1);
for(let i=0;i<12;i++)updateStationWork(worker);
assert.equal(itemCount("stoneAxe"),1,"stops at the cap");
console.log("PASS a staffed Mason's Yard knaps a stone axe and stops at one");
