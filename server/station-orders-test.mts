import assert from "node:assert/strict";
import {players,colonists,state} from "./src/state.js";
import {TileType as T} from "@colony/shared/protocol";
import {takeItem,addItem,itemCount,updateStationWork,setStationOrder,stationOrdersAt,tradeOrders,progressForSave,restoreProgress} from "./src/progression.js";
import type {Player} from "./src/types.js";
const w=32;Object.assign(state,{WORLD_TILES_X:w,WORLD_TILES_Y:w,tiles:new Uint16Array(w*w),townCenters:[{x:3,y:3,level:1}]});
const key=4*w+4;state.tiles[key]=T.CarpentersShop;
const order={type:"setStationOrder",tx:4,ty:4,mode:"keep",amount:500,recipeId:"woodenMallet"} as const;
setStationOrder({clan:1} as Player,order);assert.equal(state.progress.orders,undefined);
setStationOrder({clan:0} as Player,order);setStationOrder({clan:0} as Player,{...order,mode:"make",amount:4,recipeId:"woodenPlow",first:true});
restoreProgress(state.clan,progressForSave(state.clan));
const list=stationOrdersAt(4,4,T.CarpentersShop);assert.equal(list[0].recipeId,"woodenPlow");assert.equal(list[0].amount,4);assert.equal(list[1].amount,1);
console.log("PASS order ownership, cap, priority and persistence");
state.instantBuild=true;state.seasonsOff=true;Object.assign(state.stock,{wood:400,rock:300});addItem("stoneAxe",1);
// Make 0 cancels an order (the recipe goes back to auto-crafting).
for(const o of list)if(o.mode!=="auto")setStationOrder({clan:0} as Player,{...order,recipeId:o.recipeId,mode:"make",amount:0});
assert.equal(tradeOrders(T.CarpentersShop).length,0);
setStationOrder({clan:0} as Player,{...order,mode:"keep",amount:1});
const worker={id:"maker",clan:0,postX:4,postY:4,person:{xp:{},name:"Tester"}} as unknown as import("./src/types.js").Colonist;
updateStationWork(worker);
assert.equal(itemCount("woodenMallet"),1);assert.equal(worker.person!.xp?.carpenter,1);
for(let i=0;i<5;i++)updateStationWork(worker);
assert.equal(itemCount("woodenMallet"),1);
console.log("PASS staffed carpenter fulfils a keep order first, stops at stock target and grants batch XP");

takeItem("woodenPlow",itemCount("woodenPlow"));
setStationOrder({clan:0} as Player,{...order,recipeId:"woodenPlow",mode:"make",amount:1,first:true});for(let i=0;i<4;i++)updateStationWork(worker);
assert.equal(itemCount("woodenPlow"),1);assert.ok(!tradeOrders(T.CarpentersShop).some(o=>o.recipeId==="woodenPlow"));
console.log("PASS Make one completes and leaves the order list");
