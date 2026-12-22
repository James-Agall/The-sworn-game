import {TileType,isBridgeTile,isRoadTile,isSolidTile,isWaterTile} from './protocol.js';
// Choose the span's long axis, then its open bank end. Parallel bridge lanes keep the same axis at their ends.
// span: bridge tiles along that axis through (x, y); at: how many of them lie before it (left / up).
export function bridgePieceAt(tile:(x:number,y:number)=>number,x:number,y:number){
 const run=(dx:number,dy:number)=>{let n=0;while(n<32&&isBridgeTile(tile(x+dx*(n+1),y+dy*(n+1))))n++;return{n,end:tile(x+dx*(n+1),y+dy*(n+1))};};
 const l=run(-1,0),r=run(1,0),u=run(0,-1),d=run(0,1),hs=l.n+r.n,vs=u.n+d.n;
 const road=(t:number)=>!isBridgeTile(t)&&isRoadTile(t),hr=+road(l.end)+ +road(r.end),vr=+road(u.end)+ +road(d.end);
 const horizontal=hs===vs?hr>=vr:hs>vs,negative=horizontal?l.n:u.n,positive=horizontal?r.n:d.n;
 return{axis:horizontal?'h' as const:'v' as const,bank:(negative===0)!==(positive===0),flipX:horizontal&&positive===0&&negative>0,flipY:!horizontal&&positive===0&&negative>0,span:negative+positive+1,at:negative};
}

// ---- Q3.0g building bridges ----
// A built bridge spans bank to bank in a straight line. On streams and small rivers (Water) it may go anywhere up to
// BRIDGE_MAX_SPAN water tiles; over a big river (any DeepWater in the line) only at a narrow point: at most
// BRIDGE_BIG_RIVER_MAX_SPAN tiles of water bank to bank (a big river is 4-7 tiles wide, so its upper reaches).
// Lakes and the sea take no bridge. A stone bridge of BRIDGE_LONG_SPAN tiles or more is drawn as a long bridge on piers.
export const BRIDGE_MAX_SPAN=12,BRIDGE_BIG_RIVER_MAX_SPAN=5,BRIDGE_LONG_SPAN=6;
export type BridgeAxis='h'|'v';
export type BridgeSpan={ok:true;axis:BridgeAxis;tiles:[number,number][];big:boolean}|{ok:false;reason:string};
// The water run through (x, y) along one axis, or why it is no crossing. tile: -1 off the map.
function spanAlong(tile:(x:number,y:number)=>number,x:number,y:number,axis:BridgeAxis):BridgeSpan{
 const [dx,dy]=axis==='h'?[1,0]:[0,1],cap=Math.max(BRIDGE_MAX_SPAN,BRIDGE_BIG_RIVER_MAX_SPAN)+1;
 let a=0,b=0;
 while(a<=cap&&isWaterTile(tile(x-dx*(a+1),y-dy*(a+1))))a++;
 while(b<=cap&&isWaterTile(tile(x+dx*(b+1),y+dy*(b+1))))b++;
 const tiles:[number,number][]=[];for(let k=-a;k<=b;k++)tiles.push([x+dx*k,y+dy*k]);
 if(tiles.some(([tx,ty])=>{const t=tile(tx,ty);return t===TileType.LakeWater||t===TileType.SeaWater;}))return{ok:false,reason:'Bridges cross rivers and streams, not lakes or the sea'};
 const bank=(t:number)=>t>=0&&!isWaterTile(t)&&!isSolidTile(t as TileType);
 if(a>cap||b>cap||!bank(tile(x-dx*(a+1),y-dy*(a+1)))||!bank(tile(x+dx*(b+1),y+dy*(b+1))))return{ok:false,reason:'A bridge needs open dry ground on both banks, straight across'};
 return{ok:true,axis,tiles,big:tiles.some(([tx,ty])=>tile(tx,ty)===TileType.DeepWater)};
}
// The crossing a bridge built from the water tile (x, y) would make: the shorter straight bank-to-bank line through it
// (across the flow), or only `axis` when given (a site resolving the line it was ordered with).
export function bridgeSpanFrom(tile:(x:number,y:number)=>number,x:number,y:number,axis?:BridgeAxis):BridgeSpan{
 if(!isWaterTile(tile(x,y)))return{ok:false,reason:'A bridge is built on water: click the stream or river where it should cross'};
 const options=(axis?[axis]:['h','v'] as BridgeAxis[]).map(ax=>spanAlong(tile,x,y,ax));
 const good=options.filter(o=>o.ok).sort((p,q)=>p.tiles.length-q.tiles.length);
 const best=good[0];
 if(!best)return options.find(o=>!o.ok&&o.reason.startsWith('Bridges cross'))??options[0];
 const n=best.tiles.length;
 if(best.big&&n>BRIDGE_BIG_RIVER_MAX_SPAN)return{ok:false,reason:`Too wide here: a big river takes a bridge only at a narrow point, at most ${BRIDGE_BIG_RIVER_MAX_SPAN} tiles of water bank to bank (this is ${n}). Look upstream`};
 if(n>BRIDGE_MAX_SPAN)return{ok:false,reason:`Too long: a bridge spans at most ${BRIDGE_MAX_SPAN} tiles of water (this is ${n})`};
 return best;
}
