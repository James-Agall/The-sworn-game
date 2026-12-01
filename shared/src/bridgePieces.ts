import {TileType,isRoadTile} from './protocol.js';
// Choose the span's long axis, then its open bank end. Parallel bridge lanes keep the same axis at their ends.
export function bridgePieceAt(tile:(x:number,y:number)=>number,x:number,y:number){
 const run=(dx:number,dy:number)=>{let n=0;while(n<32&&tile(x+dx*(n+1),y+dy*(n+1))===TileType.RiverBridge)n++;return{n,end:tile(x+dx*(n+1),y+dy*(n+1))};};
 const l=run(-1,0),r=run(1,0),u=run(0,-1),d=run(0,1),hs=l.n+r.n,vs=u.n+d.n;
 const road=(t:number)=>t!==TileType.RiverBridge&&isRoadTile(t),hr=+road(l.end)+ +road(r.end),vr=+road(u.end)+ +road(d.end);
 const horizontal=hs===vs?hr>=vr:hs>vs,negative=horizontal?l.n:u.n,positive=horizontal?r.n:d.n;
 return{axis:horizontal?'h' as const:'v' as const,bank:(negative===0)!==(positive===0),flipX:horizontal&&positive===0&&negative>0,flipY:!horizontal&&positive===0&&negative>0};
}
