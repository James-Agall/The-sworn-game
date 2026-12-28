import {TileType,TILE_SIZE,TICK_RATE} from '@colony/shared/protocol';
import {WATCH_CAPACITY,WATCH_XP_LEVELS,watchLevel,type WatchInfo} from '@colony/shared/watch';
import { isSoldierKind } from "./unitKinds.js";
import {state,colonists,commandedTargets} from './state.js';
import type {Player,Colonist} from './types.js';
import {clanIdAt} from './clans.js';
import {inBounds,ownerAt,tileIndex,tileOfPixel} from './tiles.js';
import {watchZones,watchZoneById} from './zones.js';
import {advanceAlongPath,canStepTile,findPath} from './pathfinding.js';

import {leaveOrderGroup} from './orders.js';
const runtime=new WeakMap<Colonist,{route:number[];index:number;joined:boolean;wait:number;retry:number;lastXp:number}>();
export function stopWatch(c:Colonist){delete c.watch;runtime.delete(c);}
function ownWatch(clan:number,x:number,y:number){return inBounds(x,y)&&state.tiles[tileIndex(x,y)]===TileType.CityWatch&&ownerAt(tileIndex(x,y))===0&&clanIdAt(x,y)===clan;}
export function watchInfoFor(p:Player,x:number,y:number):WatchInfo|undefined{
 if(!ownWatch(p.clan??0,x,y))return;const zones=watchZones(p.clan??0),members=[...colonists.values()].filter(c=>c.watch?.x===x&&c.watch?.y===y&&(c.clan??0)===(p.clan??0));
 return{capacity:WATCH_CAPACITY,zones:zones.map(z=>({id:z.id,name:z.name,steps:z.patrol?.route.length??0,unreachable:z.patrol?.unreachable??0})),members:members.map(c=>({id:c.id,name:c.person?.name??c.kind,level:watchLevel(c.watchXp??0),xp:c.watchXp??0,zone:zones.find(z=>z.id===c.watch!.zoneId)?.name??'Zone removed'})),candidates:[...colonists.values()].filter(c=>(c.clan??0)===(p.clan??0)&&isSoldierKind(c.kind)&&!c.watch&&!c.follow&&!c.training&&!c.callUp&&!c.levyOf&&!c.knockedOut&&c.hp>0).slice(0,100).map(c=>({id:c.id,name:c.person?.name??c.kind,kind:c.kind,level:watchLevel(c.watchXp??0)}))};
}
export function handleWatchAction(p:Player,m:{tileX:number;tileY:number;ids:string[];zoneId?:number;op:'assign'|'release'}){
 if((m.op!=='assign'&&m.op!=='release')||p.dead||!ownWatch(p.clan??0,m.tileX,m.tileY)||!Array.isArray(m.ids))return 'Choose your City Watch house.';
 if(!m.ids.length)return 'Pick the soldiers first: click their names in the list.';
 const ids=[...new Set(m.ids)].slice(0,WATCH_CAPACITY),z=watchZones(p.clan??0).find(z=>z.id===m.zoneId);
 if(m.op==='assign'&&(!z?.patrol||z.patrol.route.length<2))return 'Paint a connected Watch patrol zone with at least two reachable tiles first.';
 let free=WATCH_CAPACITY-[...colonists.values()].filter(c=>c.watch?.x===m.tileX&&c.watch?.y===m.tileY).length,n=0;
 for(const id of ids){const c=colonists.get(id);if(!c||(c.clan??0)!==(p.clan??0)||!isSoldierKind(c.kind))continue;
  if(m.op==='release'){if(c.watch?.x===m.tileX&&c.watch?.y===m.tileY){stopWatch(c);c.path=[];n++;}continue;}
  if(free<=0||c.watch||c.follow||c.training||c.callUp||c.levyOf||c.knockedOut||c.hp<=0)continue;
  // Confirm a real join path before assigning; a disconnected wall top never teleports a guard.
  const route=z!.patrol!.route,W=state.WORLD_TILES_X,points=[...new Set(route)].sort((a,b)=>Math.hypot(a%W-c.x/32,Math.floor(a/W)-c.y/32)-Math.hypot(b%W-c.x/32,Math.floor(b/W)-c.y/32));
  if(!points.slice(0,8).some(i=>findPath(tileOfPixel(c.x,c.y),{x:i%W,y:Math.floor(i/W)})))continue;
  leaveOrderGroup(c.id);commandedTargets.delete(c.id);c.targetMobId=null;c.targetHearthId=null;c.squadId=null;c.path=[];c.watch={x:m.tileX,y:m.tileY,zoneId:z!.id};runtime.delete(c);free--;n++;
 }return n?`${n} soldier${n===1?'':'s'} ${m.op==='assign'?'assigned to the watch':'released from watch duty'}.`:'No eligible soldiers could reach that patrol.';
}
export function updateWatchPatrol(c:Colonist,dt:number,speed:number){
 const duty=c.watch;if(!duty)return false;
 const z=watchZoneById(duty.zoneId,c.clan??0),route=z?.patrol?.route;
 if(!ownWatch(c.clan??0,duty.x,duty.y)||!route?.length){stopWatch(c);c.path=[];return false;}
 let s=runtime.get(c);if(!s||s.route!==route){s={route,index:0,joined:false,wait:0,retry:0,lastXp:state.cycleTick};runtime.set(c,s);c.path=[];}
 const W=state.WORLD_TILES_X,point=(i:number)=>({x:route[i]%W,y:Math.floor(route[i]/W)});
 if(!s.joined){
  if(c.path.length){advanceAlongPath(c,dt,speed);c.state='patrolling';return true;}
  const at=point(s.index);if(Math.hypot(c.x-(at.x+.5)*32,c.y-(at.y+.5)*32)<8){s.joined=true;}
  else{if(state.cycleTick<s.retry){c.state='idle';return true;}s.retry=state.cycleTick+TICK_RATE*3;
   const near=route.map((_,index)=>index).filter((index)=>route.indexOf(route[index])===index).sort((a,b)=>{const p=point(a),q=point(b);return Math.hypot(p.x-c.x/32,p.y-c.y/32)-Math.hypot(q.x-c.x/32,q.y-c.y/32);});
   for(const index of near.slice(0,8)){const path=findPath(tileOfPixel(c.x,c.y),point(index));if(path){s.index=index;c.path=path;break;}}return true;
  }
 }
 const target=point(s.index),distance=Math.hypot(c.x-(target.x+.5)*32,c.y-(target.y+.5)*32);
 // A fight moved the unit off the route. Rejoin through normal pathfinding after combat ends.
 if(distance>2*TILE_SIZE){s.joined=false;c.path=[];s.lastXp=state.cycleTick;return true;}
 const earn=()=>{if(state.cycleTick-s!.lastXp>=TICK_RATE){c.watchXp=Math.min(WATCH_XP_LEVELS[2],(c.watchXp??0)+1);s!.lastXp=state.cycleTick;}};
 if(s.wait>state.cycleTick){earn();c.state='watching';return true;}
 if(distance<5){const i=route[s.index];s.index=(s.index+1)%route.length;if(z!.patrol!.posts.includes(i))s.wait=state.cycleTick+TICK_RATE*4;c.path=[];}
 const next=point(s.index),here=tileOfPixel(c.x,c.y);
 if(!canStepTile(here.x,here.y,next.x,next.y)){
  // A new wall or locked gate changed a cached leg. Try a bounded normal detour, never teleport or search every tick.
  s.joined=false;c.path=[];s.lastXp=state.cycleTick;s.retry=state.cycleTick+TICK_RATE*3;
  for(let n=0;n<Math.min(8,route.length);n++){const index=(s.index+n)%route.length,path=findPath(here,point(index));if(path){s.index=index;c.path=path;break;}}
  return true;
 }
 earn();
 c.rallyTileX=next.x;c.rallyTileY=next.y;c.rallyX=(next.x+.5)*32;c.rallyY=(next.y+.5)*32;
 if(!c.path.length)c.path=[next];advanceAlongPath(c,dt,speed);c.state='patrolling';return true;
}
