// Neutral domestic herds. Persistent records; bounded, active-chunk-only movement.
import {TileType,TILE_SIZE,TICK_RATE} from '@colony/shared/protocol';
import {SPECIES,SPECIES_LABEL,LF_MOVING,LF_MALE,LF_NEUTRAL,LF_LED,TAME_RANGE_TILES,type Species} from '@colony/shared/animals';
import {players,state} from './state.js';
import type {Player,TileCoord} from './types.js';
import {inBounds,ownerAt,tileIndex,tileOfPixel} from './tiles.js';
import {advanceAlongPath,findPath,isWalkableTile} from './pathfinding.js';
import {ChunkState,chunkStateAtPixel,streamingOn} from './chunks.js';
export interface StrayAnimal {id:number;species:Species;male:boolean;x:number;y:number;homeX:number;homeY:number;leader?:string;clan?:number;following?:boolean}
export interface StraysSave {seeded:boolean;animals:StrayAnimal[]}
const herd=new Map<number,StrayAnimal>(),routes=new Map<number,{path:TileCoord[];goal:string;retry:number}>();let seeded=false,nextId=-1;
const hash=(n:number)=>{n=Math.imul(n^0x9e3779b9,0x85ebca6b);return(n^n>>>13)>>>0;};
function seed(){
 if(seeded)return;seeded=true;
 const spots:{x:number;y:number;salt:number}[]=[],w=state.WORLD_TILES_X,h=state.WORLD_TILES_Y;
 for(let y=16;y<h-5;y+=40)for(let x=16;x<w-5;x+=40)spots.push({x,y,salt:hash(x+y*w+(state.worldNoiseSalt|0))});
 spots.sort((a,b)=>a.salt-b.salt);
 for(const spot of spots.slice(0,40)){
  const species=SPECIES[spot.salt%SPECIES.length];let centre:TileCoord|undefined;
  for(let n=0;n<50;n++){const q=hash(spot.salt+n*17),x=spot.x+(q%25)-12,y=spot.y+((q>>>8)%25)-12;
   if(inBounds(x,y)&&state.tiles[tileIndex(x,y)]===TileType.Empty&&ownerAt(tileIndex(x,y))===0&&!state.siteGrounds[tileIndex(x,y)]&&isWalkableTile(x,y)){centre={x,y};break;}}
  if(!centre)continue;
  for(let n=0;n<3;n++){const x=centre.x+n-1,y=centre.y;if(!isWalkableTile(x,y)||state.tiles[tileIndex(x,y)]!==TileType.Empty)continue;const id=nextId--;herd.set(id,{id,species,male:n===0,x:(x+.5)*32,y:(y+.5)*32,homeX:(x+.5)*32,homeY:(y+.5)*32});}
 }
}
const owner=(p:Player)=>p.profileKey||p.id;
function text(p:Player,message:string){if(p.socket.readyState===1)p.socket.send(JSON.stringify({type:'event',category:'build',text:message}));}
export function interactStray(p:Player,id?:number):boolean{
 if(p.dead||p.interior)return false;let best:StrayAnimal|undefined,d=TAME_RANGE_TILES*TILE_SIZE;
 for(const a of herd.values()){if(id!==undefined&&a.id!==id)continue;const dist=Math.hypot(a.x-p.x,a.y-p.y);if(dist<d){best=a;d=dist;}}
 if(!best)return false;
 if(best.clan!==undefined&&best.clan!==(p.clan??0)){text(p,'That animal is already being led by another clan.');return true;}
 if(best.leader&&best.leader!==owner(p)){text(p,'A companion is already leading this animal.');return true;}
 if(!best.leader&&Array.from(herd.values()).filter(a=>a.leader===owner(p)).length>=8){text(p,'Lead your herd home first (eight animals at a time).');return true;}
 best.following=best.leader?!best.following:true;best.leader=owner(p);best.clan=p.clan??0;routes.delete(best.id);
 text(p,best.following?`${SPECIES_LABEL[best.species]} follows you. Lead it to a compatible animal house with room; E again asks it to wait.`:`The ${SPECIES_LABEL[best.species].toLowerCase()} waits here. E asks it to follow again.`);return true;
}
export function updateStrays(dt:number,adopt:(a:StrayAnimal,p:Player)=>boolean){
 seed();if(state.cycleTick%5!==0)return;
 for(const a of herd.values()){
  if(streamingOn()&&chunkStateAtPixel(a.x,a.y)!==ChunkState.Active)continue;
  const p=a.leader?Array.from(players.values()).find(p=>owner(p)===a.leader&&!p.dead&&!p.interior):undefined;
  if(p&&adopt(a,p)){herd.delete(a.id);routes.delete(a.id);continue;}
  let route=routes.get(a.id);if(!route){route={path:[],goal:'',retry:0};routes.set(a.id,route);}
  if(a.leader&&(!p||!a.following)){route.path=[];continue;}
  let target:TileCoord|undefined;
  if(p&&a.following){if(Math.hypot(a.x-p.x,a.y-p.y)>48)target=tileOfPixel(p.x,p.y);else route.path=[];}
  else if(!a.leader&&state.cycleTick>=route.retry&&!route.path.length){const salt=hash(-a.id+Math.floor(state.cycleTick/(TICK_RATE*5))),x=Math.floor(a.homeX/32)+(salt%7)-3,y=Math.floor(a.homeY/32)+((salt>>>8)%7)-3;if(isWalkableTile(x,y))target={x,y};route.retry=state.cycleTick;}
  if(target){const key=target.x+','+target.y;if(state.cycleTick>=route.retry&&(key!==route.goal||!route.path.length)){route.path=findPath(tileOfPixel(a.x,a.y),target)??[];route.goal=key;route.retry=state.cycleTick+TICK_RATE;}}
  if(route.path.length){const body={x:a.x,y:a.y,path:route.path};advanceAlongPath(body,dt*5,p?92:22);a.x=body.x;a.y=body.y;route.path=body.path;}
 }
}
export function straysSnapshot(){const out:number[]=[];for(const a of herd.values())out.push(a.id,SPECIES.indexOf(a.species),Math.round(a.x),Math.round(a.y),(a.male?LF_MALE:0)|(routes.get(a.id)?.path.length?LF_MOVING:0)|(a.leader?LF_LED:LF_NEUTRAL));return out;}
export const straysForSave=():StraysSave=>({seeded,animals:Array.from(herd.values(),a=>({...a}))});
export function restoreStrays(s?:StraysSave){herd.clear();routes.clear();seeded=s?.seeded??false;nextId=-1;for(const a of s?.animals??[])if(SPECIES.includes(a.species)&&Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.id<0){herd.set(a.id,{...a});nextId=Math.min(nextId,a.id-1);}}
export function straysDebug(set?:Record<string,unknown>){if(set?.clear){herd.clear();routes.clear();seeded=true;}if(typeof set?.species==='string'&&SPECIES.includes(set.species as Species)&&typeof set.x==='number'&&typeof set.y==='number'){const id=nextId--;herd.set(id,{id,species:set.species as Species,male:!!set.male,x:set.x,y:set.y,homeX:set.x,homeY:set.y});}return straysForSave();}
