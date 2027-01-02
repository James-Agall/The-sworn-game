import {TileType,TILE_SIZE,TICK_RATE} from '@colony/shared/protocol';
import {WATCH_CAPACITY,WATCH_XP_LEVELS,watchLevel,type WatchInfo} from '@colony/shared/watch';
import { isSoldierKind } from "./unitKinds.js";
import {state,colonists,commandedTargets,mobs} from './state.js';
import type {Player,Colonist} from './types.js';
import {clanIdAt} from './clans.js';
import {inBounds,ownerAt,tileIndex,tileOfPixel} from './tiles.js';
import {watchZones,watchZoneById} from './zones.js';
import {advanceAlongPath,canStepTile,findPath} from './pathfinding.js';

import {leaveOrderGroup} from './orders.js';
const runtime=new WeakMap<Colonist,{route:number[];index:number;joined:boolean;wait:number;retry:number;lastXp:number;beat:string;dir:1|-1}>();
// A patrol strolls: this share of a soldier's marching speed. Called to a mate's fight, it runs at full speed.
const PATROL_PACE=.45;
// The guards of one zone share out its loop: each walks a stretch of his own, up and down, so they look in different
// places. The first to meet an enemy raises the alarm and the others of that zone come.
const MIN_BEAT=4,ALARM_TICKS=TICK_RATE*3,ROSTER_TICKS=TICK_RATE,zoneKey=(c:Colonist)=>`${c.clan??0}:${c.watch!.zoneId}`;
const rosters=new Map<string,{tick:number;ids:string[]}>(),alarms=new Map<string,{mobId:string;tick:number}>();
const since=(tick:number)=>state.cycleTick-tick;
function roster(c:Colonist){
 const key=zoneKey(c);let r=rosters.get(key);
 if(!r||since(r.tick)>=ROSTER_TICKS||since(r.tick)<0||!r.ids.includes(c.id)){
  r={tick:state.cycleTick,ids:[...colonists.values()].filter(o=>o.watch&&zoneKey(o)===key).map(o=>o.id).sort()};rosters.set(key,r);}
 return r.ids;
}
// The stretch [lo, hi] of the loop that is this guard's.
export function watchBeat(c:Colonist,length:number){
 const ids=roster(c),parts=Math.max(1,Math.min(ids.length,Math.floor(length/MIN_BEAT))),k=ids.indexOf(c.id)%parts;
 return{lo:Math.floor(k*length/parts),hi:Math.floor((k+1)*length/parts)-1,parts};
}
// A guard on duty has an enemy before him.
export function raiseWatchAlarm(c:Colonist,mobId:string){if(c.watch)alarms.set(zoneKey(c),{mobId,tick:state.cycleTick});}
function answerAlarm(c:Colonist,dt:number,speed:number){
 const a=alarms.get(zoneKey(c));if(!a)return false;
 const mob=mobs.get(a.mobId);
 if(!mob||since(a.tick)>ALARM_TICKS||since(a.tick)<0){alarms.delete(zoneKey(c));c.path=[];return false;}
 if(!c.path.length||state.cycleTick%TICK_RATE===0){const path=findPath(tileOfPixel(c.x,c.y),tileOfPixel(mob.x,mob.y));if(!path?.length)return false;c.path=path;}
 advanceAlongPath(c,dt,speed);
 // His post moves with him, so he takes up the enemy where he meets it.
 const at=tileOfPixel(c.x,c.y);c.rallyTileX=at.x;c.rallyTileY=at.y;c.rallyX=c.x;c.rallyY=c.y;
 c.state='engaging';return true;
}
export function stopWatch(c:Colonist){delete c.watch;runtime.delete(c);}
function ownWatch(clan:number,x:number,y:number){return inBounds(x,y)&&state.tiles[tileIndex(x,y)]===TileType.CityWatch&&ownerAt(tileIndex(x,y))===0&&clanIdAt(x,y)===clan;}
export function watchInfoFor(p:Player,x:number,y:number):WatchInfo|undefined{
 if(!ownWatch(p.clan??0,x,y))return;const zones=watchZones(p.clan??0),members=[...colonists.values()].filter(c=>c.watch?.x===x&&c.watch?.y===y&&(c.clan??0)===(p.clan??0));
 return{capacity:WATCH_CAPACITY,zones:zones.map(z=>({id:z.id,name:z.name,steps:z.patrol?.route.length??0,unreachable:z.patrol?.unreachable??0})),members:members.map(c=>({id:c.id,name:c.person?.name??c.kind,level:watchLevel(c.watchXp??0),xp:c.watchXp??0,zone:zones.find(z=>z.id===c.watch!.zoneId)?.name??'Zone removed'})),candidates:[...colonists.values()].filter(c=>(c.clan??0)===(p.clan??0)&&isSoldierKind(c.kind)&&!c.watch&&!c.follow&&!c.training&&!c.callUp&&!c.levyOf&&!c.knockedOut&&c.hp>0).slice(0,100).map(c=>({id:c.id,name:c.person?.name??c.kind,kind:c.kind,level:watchLevel(c.watchXp??0)}))};
}
export function handleWatchAction(p:Player,m:{tileX:number;tileY:number;ids:string[];zoneId?:number;op:'assign'|'release'}){
 if((m.op!=='assign'&&m.op!=='release')||p.dead||!ownWatch(p.clan??0,m.tileX,m.tileY)||!Array.isArray(m.ids))return 'Choose your City Watch house.';
 if(!m.ids.length)return 'Pick the soldiers first: click their names in the list.';
 const ids=[...new Set(m.ids)].slice(0,1000),zones=watchZones(p.clan??0);
 // No zone named (a right-click on the house): the one nearest to it that can be walked.
 const far=(z:(typeof zones)[number])=>Math.min(...(z.patrol?.route??[]).map(i=>Math.hypot(i%state.WORLD_TILES_X-m.tileX,Math.floor(i/state.WORLD_TILES_X)-m.tileY)));
 const z=m.zoneId===undefined?zones.filter(z=>(z.patrol?.route.length??0)>=2).sort((a,b)=>far(a)-far(b))[0]:zones.find(z=>z.id===m.zoneId);
 if(m.op==='assign'&&(!z?.patrol||z.patrol.route.length<2))return 'The watch has nowhere to walk yet: open Build, Zones, and paint a Watch patrol zone (two or more joined tiles).';
 let free=WATCH_CAPACITY-[...colonists.values()].filter(c=>c.watch?.x===m.tileX&&c.watch?.y===m.tileY).length,n=0,full=0,lost=0,unfit=0;
 for(const id of ids){const c=colonists.get(id);if(!c||(c.clan??0)!==(p.clan??0)||!isSoldierKind(c.kind)){unfit++;continue;}
  if(m.op==='release'){if(c.watch?.x===m.tileX&&c.watch?.y===m.tileY){stopWatch(c);c.path=[];n++;}continue;}
  const here=c.watch?.x===m.tileX&&c.watch?.y===m.tileY;
  if(here&&c.watch!.zoneId===z!.id){n++;continue;}
  if(c.training||c.callUp||c.levyOf||c.knockedOut||c.hp<=0||c.follow&&c.follow!==p.profileKey){unfit++;continue;}
  if(!here&&free<=0){full++;continue;}
  // Confirm a real join path before assigning; a disconnected wall top never teleports a guard.
  const route=z!.patrol!.route,W=state.WORLD_TILES_X,points=[...new Set(route)].sort((a,b)=>Math.hypot(a%W-c.x/32,Math.floor(a/W)-c.y/32)-Math.hypot(b%W-c.x/32,Math.floor(b/W)-c.y/32));
  if(!points.slice(0,8).some(i=>findPath(tileOfPixel(c.x,c.y),{x:i%W,y:Math.floor(i/W)}))){lost++;continue;}
  // As with any order, a follower leaves the hero's side for it.
  delete c.follow;delete c.followRest;delete c.marchWith;
  leaveOrderGroup(c.id);commandedTargets.delete(c.id);c.targetMobId=null;c.targetHearthId=null;c.squadId=null;c.path=[];c.watch={x:m.tileX,y:m.tileY,zoneId:z!.id};runtime.delete(c);if(!here)free--;n++;
 }
 const rest=[full&&`${full} did not fit (a house takes ${WATCH_CAPACITY})`,lost&&`${lost} could not reach it`,unfit&&`${unfit} cannot serve`].filter(Boolean).join(', ');
 return n?`${n} soldier${n===1?'':'s'} ${m.op==='assign'?'on patrol, each with a stretch of the route':'released from watch duty'}.${rest?` ${rest}.`:''}`:`Nobody joined the patrol${rest?`: ${rest}`:''}.`;
}
export function updateWatchPatrol(c:Colonist,dt:number,speed:number){
 const duty=c.watch;if(!duty)return false;
 const z=watchZoneById(duty.zoneId,c.clan??0),route=z?.patrol?.route;
 if(!ownWatch(c.clan??0,duty.x,duty.y)||!route?.length){stopWatch(c);c.path=[];return false;}
 let s=runtime.get(c);if(!s||s.route!==route){s={route,index:0,joined:false,wait:0,retry:0,lastXp:state.cycleTick,beat:'',dir:1};runtime.set(c,s);c.path=[];}
 if(answerAlarm(c,dt,speed)){s.joined=false;s.lastXp=state.cycleTick;return true;}
 // Mates joined or left: the loop is shared out again.
 const{lo,hi,parts}=watchBeat(c,route.length),beat=`${lo}-${hi}`;
 if(s.beat!==beat){s.beat=beat;s.index=lo;s.joined=false;c.path=[];s.retry=0;}
 const W=state.WORLD_TILES_X,point=(i:number)=>({x:route[i]%W,y:Math.floor(route[i]/W)});
 if(!s.joined){
  if(c.path.length){advanceAlongPath(c,dt,speed);c.state='patrolling';return true;}
  const at=point(s.index);if(Math.hypot(c.x-(at.x+.5)*32,c.y-(at.y+.5)*32)<8){s.joined=true;}
  else{if(state.cycleTick<s.retry){c.state='idle';return true;}s.retry=state.cycleTick+TICK_RATE*3;
   const near=route.map((_,index)=>index).filter((index)=>route.indexOf(route[index])===index).sort((a,b)=>{const p=point(a),q=point(b);return Math.hypot(p.x-c.x/32,p.y-c.y/32)-Math.hypot(q.x-c.x/32,q.y-c.y/32);});
   // His own stretch first; cut off from it, any part of the loop.
   const mine=near.filter(i=>i>=lo&&i<=hi);if(!mine.length)mine.push(lo);
   for(const index of [...mine.slice(0,6),...near.slice(0,4)]){const path=findPath(tileOfPixel(c.x,c.y),point(index));if(path){s.index=index;c.path=path;break;}}return true;
  }
 }
 const target=point(s.index),distance=Math.hypot(c.x-(target.x+.5)*32,c.y-(target.y+.5)*32);
 // A fight moved the unit off the route. Rejoin through normal pathfinding after combat ends.
 if(distance>2*TILE_SIZE){s.joined=false;c.path=[];s.lastXp=state.cycleTick;return true;}
 const earn=()=>{if(state.cycleTick-s!.lastXp>=TICK_RATE){c.watchXp=Math.min(WATCH_XP_LEVELS[2],(c.watchXp??0)+1);s!.lastXp=state.cycleTick;}};
 if(s.wait>state.cycleTick){earn();c.state='watching';return true;}
 if(distance<5){const i=route[s.index];const inside=s.index>=lo&&s.index<=hi;
  if(parts===1||!inside)s.index=(s.index+1)%route.length;
  else{if(s.index+s.dir>hi||s.index+s.dir<lo){s.dir=s.dir===1?-1:1;s.wait=state.cycleTick+TICK_RATE*2;}s.index=Math.min(hi,Math.max(lo,s.index+s.dir));}
  if(z!.patrol!.posts.includes(i))s.wait=state.cycleTick+TICK_RATE*4;c.path=[];}
 const next=point(s.index),here=tileOfPixel(c.x,c.y);
 if(!canStepTile(here.x,here.y,next.x,next.y)){
  // A new wall or locked gate changed a cached leg. Try a bounded normal detour, never teleport or search every tick.
  s.joined=false;c.path=[];s.lastXp=state.cycleTick;s.retry=state.cycleTick+TICK_RATE*3;
  for(let n=0;n<Math.min(8,route.length);n++){const index=(s.index+n)%route.length,path=findPath(here,point(index));if(path){s.index=index;c.path=path;break;}}
  return true;
 }
 earn();
 c.rallyTileX=next.x;c.rallyTileY=next.y;c.rallyX=(next.x+.5)*32;c.rallyY=(next.y+.5)*32;
 if(!c.path.length)c.path=[next];advanceAlongPath(c,dt,speed*PATROL_PACE);c.state='patrolling';return true;
}
