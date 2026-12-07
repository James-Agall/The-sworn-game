import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { buildCostText } from "@colony/shared/buildings";
import { state } from "./src/state.js";
import { placementCost, canAfford, spend } from "./src/construction.js";
import { addZoneTiles, createZone, zonesForSave, restoreZones, frostCrops } from "./src/zones.js";
import { DAY_TICKS, NIGHT_TICKS } from "./src/constants.js";
import { draftDawn, draftEntries, chooseEdict, draftForSave, restoreDraft } from "./src/draft.js";
import type { Player } from "./src/types.js";
const w=32;
Object.assign(state,{WORLD_TILES_X:w,WORLD_TILES_Y:w,worldWidth:w*32,worldHeight:w*32,tiles:new Uint8Array(w*w),biomes:new Uint8Array(w*w),siteGrounds:new Uint8Array(w*w)});
const cost=placementCost(TileType.ChurchPost,TileType.Empty,8,8);
assert.deepEqual(cost,{wood:60,rock:40,gold:25});
assert.equal(buildCostText(TileType.ChurchPost),"60 wood + 40 rock + 25 gold");
for(const k of ["wood","gold","rock"] as const){
  Object.assign(state.stock,cost); state.stock[k]--; assert.equal(canAfford(cost),false);
}
Object.assign(state.stock,cost);assert.ok(canAfford(cost));spend(cost);
assert.deepEqual([state.stock.wood,state.stock.rock,state.stock.gold],[0,0,0]);
console.log("PASS church price, exact affordability and debit");
restoreZones(undefined);
const z=createZone(0,"orchard"),tiles=[66,67,68,98,99,100];
assert.equal(addZoneTiles(z,tiles),6);
assert.deepEqual(zonesForSave().orchardTrees.map(([i])=>i),[66,68,99]);
const rng=Math.random;try{Math.random=()=>0;frostCrops();}finally{Math.random=rng;}
const before=JSON.parse(JSON.stringify(zonesForSave()));assert.ok(before.orchardTrees.every(([,t]:[number,{frostLoss:boolean}])=>t.frostLoss));
restoreZones(undefined);restoreZones(before);assert.deepEqual(zonesForSave().orchardTrees,before.orchardTrees);
console.log("PASS orchard paint, checkerboard, frost and save round trip");
process.env.SWORN_DAWN_DRAFT="1";restoreDraft([]); state.townCenters.push({x:8,y:8} as typeof state.townCenters[number]); state.cycleTick=4*(DAY_TICKS+NIGHT_TICKS); draftDawn();
const hero={clan:0,dead:false} as Player, choices=draftEntries(hero)[0].choices!;
assert.equal(new Set(choices.map(q=>q.id)).size,3);
assert.deepEqual(draftEntries({clan:1} as Player),[]);
state.stock.grain=0;chooseEdict(hero,choices[0].id);assert.equal(draftForSave().length,1);
state.stock.grain=5;state.stock.wood=0;chooseEdict(hero,"edict:8:1");assert.equal(state.stock.grain,5);
chooseEdict(hero,choices[0].id);chooseEdict(hero,choices[0].id);
assert.deepEqual([state.stock.grain,state.stock.wood],[0,14]); restoreDraft(draftForSave()); draftDawn(); assert.equal(draftEntries(hero).length,0); state.cycleTick*=2; draftDawn(); assert.equal(draftEntries(hero).length,1);
console.log("PASS edict cost, stale choice, clan isolation and replay prevention");
import { spawnVillager, newPerson } from "./src/colonists.js";
import { addBond, ensureNamedVillagers, postVillageRequest, requestAskText } from "./src/village.js";
import { rumourTopics } from "./src/rumours.js";
const folk=["Ada","Bren","Cyra","Dale"].map(name=>spawnVillager({x:8,y:8},{...newPerson("start"),name}));
ensureNamedVillagers();
addBond(folk[0],folk[1],-100);
folk[2].person!.village!.sweetheart=folk[3].id;
for(const [index,kind,target] of [[0,"truce",1],[2,"protection",3]] as const){
 const r=postVillageRequest(0,folk[index].id);
 assert.ok(typeof r!=="string",String(r)); assert.equal(r.story?.kind,kind); assert.equal(r.story?.id,folk[target].id);
 assert.ok(requestAskText(r).includes(folk[target].person!.name));
}
state.castleRuinCenter={x:24,y:16};state.castleCleared=false;
assert.deepEqual(rumourTopics(8,8,0).find(t=>t.topic==="ruin")?.at,{x:24,y:16,r:3});
state.castleCleared=true;assert.ok(!rumourTopics(8,8,0).some(t=>t.topic==="ruin"));
console.log("PASS named truce, protection and uncleared castle rumour");
