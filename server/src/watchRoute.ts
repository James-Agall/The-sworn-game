// Called only on paint/edit/restore. Patrols share a cached cardinal loop, not per-soldier A* searches.
import {TileType,isGateTile,isRoadTile,isSolidTile} from '@colony/shared/protocol';
import type {WatchRoute} from '@colony/shared/watch';
import {state} from './state.js';
import {inBounds,tileIndex} from './tiles.js';
import {canStepTile,isWalkableTile} from './pathfinding.js';
export function makeWatchRoute(tiles:Set<number>):WatchRoute{
 const W=state.WORLD_TILES_X,xy=(i:number)=>({x:i%W,y:Math.floor(i/W)}),near=(i:number)=>{const{x,y}=xy(i);return[[x,y-1],[x+1,y],[x,y+1],[x-1,y]].filter(([x,y])=>inBounds(x,y)).map(([x,y])=>tileIndex(x,y));};
 const nodes=new Set([...tiles].filter(i=>{const p=xy(i);return isWalkableTile(p.x,p.y);})),score=(i:number)=>{
  const t=state.tiles[i];if(isGateTile(t))return 100;if(t===TileType.Rampart)return 75;
  const neighbours=near(i).map(j=>state.tiles[j]);
  if(neighbours.some(isGateTile))return 95;
  if(neighbours.some(t=>isSolidTile(t)&&![TileType.Tree,TileType.Rock,TileType.IronOre,TileType.Wall,TileType.StoneWall,TileType.Rampart,TileType.BuildingPart].includes(t)))return 65;
  if(neighbours.some(t=>t===TileType.Wall||t===TileType.StoneWall||t===TileType.Rampart))return 55;
  return isRoadTile(t)?45:0;
 };
 const edges=(i:number)=>near(i).filter(j=>{if(!nodes.has(j))return false;const a=xy(i),b=xy(j);return canStepTile(a.x,a.y,b.x,b.y);});
 // Keep the largest accessible component. Disconnected paint remains visible and is reported in the panel.
 let largest=new Set<number>();const visited=new Set<number>();
 for(const i of nodes){if(visited.has(i))continue;const component=new Set([i]),q=[i];visited.add(i);for(let n=0;n<q.length;n++)for(const j of edges(q[n]))if(!visited.has(j)){visited.add(j);component.add(j);q.push(j);}if(component.size>largest.size)largest=component;}
 const unreachable=nodes.size-largest.size;if(!largest.size)return{route:[],posts:[],unreachable};
 const ordered=[...largest].sort((a,b)=>score(b)-score(a)||a-b),targets:number[]=[];
 for(const i of ordered){const p=xy(i);if(!targets.length||score(i)>0&&targets.every(j=>{const q=xy(j);return Math.hypot(p.x-q.x,p.y-q.y)>=3;}))targets.push(i);if(targets.length>=28)break;}
 if(targets.length<2){const root=xy(targets[0]),far=[...largest].sort((a,b)=>{const p=xy(a),q=xy(b);return Math.hypot(q.x-root.x,q.y-root.y)-Math.hypot(p.x-root.x,p.y-root.y);})[0];if(far!==targets[0])targets.push(far);}
 const path=(start:number,end:number)=>{const dist=new Map([[start,0]]),parent=new Map<number,number>(),open=[start],closed=new Set<number>();
  while(open.length){open.sort((a,b)=>dist.get(b)!-dist.get(a)!);const i=open.pop()!;if(closed.has(i))continue;closed.add(i);if(i===end){const route=[i];while(route[0]!==start)route.unshift(parent.get(route[0])!);return route;}
   for(const j of edges(i)){if(!largest.has(j))continue;const cost=dist.get(i)!+(isRoadTile(state.tiles[j])?.35:score(j)>=55?.65:1);if(cost<(dist.get(j)??Infinity)){dist.set(j,cost);parent.set(j,i);open.push(j);}}
  }return[];
 };
 const root=targets.shift()!,route=[root];let current=root;
 while(targets.length){const p=xy(current);targets.sort((a,b)=>{const q=xy(a),s=xy(b);return Math.hypot(q.x-p.x,q.y-p.y)-Math.hypot(s.x-p.x,s.y-p.y);});const next=targets.shift()!,leg=path(current,next);route.push(...leg.slice(1));current=next;}
 route.push(...path(current,root).slice(1,-1));return{route,posts:[...new Set(route.filter(i=>score(i)>=95))],unreachable};
}
