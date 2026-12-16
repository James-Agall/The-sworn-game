import assert from "node:assert/strict";
import { addItem } from "./src/items.js";
import {players,colonists,state} from "./src/state.js";
import {TileType as T} from "@colony/shared/protocol";

import {planHomeDawn,createZone,addZoneTiles,freeHomeLots,homeLane,homeExposed,nextHomeRoad} from "./src/zones.js";
import type {Player} from "./src/types.js";
const w=32;Object.assign(state,{WORLD_TILES_X:w,WORLD_TILES_Y:w,tiles:new Uint16Array(w*w),townCenters:[{x:3,y:3,level:1}]});
const worker={id:"homeless",clan:0,person:{name:"Resident",homeX:-1}} as unknown as import("./src/types.js").Colonist;
state.instantBuild=true;state.seasonsOff=true;Object.assign(state.stock,{wood:400,rock:300});addItem("stoneAxe",1);
process.env.SWORN_HOME_LOTS="1";
const z=createZone(0,"home"),ids=Array.from({length:256},(_,i)=>(4+Math.floor(i/16))*w+4+i%16);
addZoneTiles(z,ids);const anchors=ids.filter(i=>homeLane(z,i));assert(anchors.length>1);
assert.equal(freeHomeLots(0).get("3,3"),anchors.length);z.homePaused=true;assert.equal(freeHomeLots(0).size,0);z.homePaused=false;
const a=anchors[0],lane=homeLane(z,a)!;assert.equal(lane.length,4);for(const i of lane)state.tiles[i]=T.Road;
state.tiles[3*w+6]=T.Road;
const next=nextHomeRoad(z,lane);assert.notEqual(next,undefined);assert.equal(state.tiles[next!],T.Empty);assert(!anchors.includes(next!));assert(homeExposed(a));
state.tiles[lane[0]]=T.StoneWall;assert.equal(homeLane(z,a),undefined);
console.log("PASS painted lots, immigration, pause, preserved wall and road connector");

state.tiles[lane[0]]=T.Empty;for(const j of lane)state.tiles[j]=T.Empty;
const hero={id:"resident-player",clan:0,x:112,y:112,socket:{readyState:0,OPEN:1}} as unknown as Player;
players.set(hero.id,hero);colonists.set(worker.id,worker);worker.person!.homeX=-1;
Object.assign(state,{biomes:new Uint8Array(w*w),siteGrounds:new Uint8Array(w*w),worldWidth:w*32,worldHeight:w*32});
const before={...state.stock};planHomeDawn();assert.equal(state.tiles[a],T.House);
assert.equal(before.wood-state.stock.wood,20);assert.equal(before.rock-state.stock.rock,5);
planHomeDawn();assert.equal(state.tiles[lane[0]],T.Road);assert.equal(state.tiles[a],T.House);
console.log("PASS dawn placed a paid cottage, then road; existing cottage stayed level one");
