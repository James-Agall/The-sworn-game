import assert from 'node:assert/strict';
import {rememberTrail,followTrail,type TravelColumn} from './src/travelColumn.js';
import {COLONIST_BODY_RADIUS} from './src/constants.js';
const GAP=COLONIST_BODY_RADIUS*2+3,KEEP=GAP*4;
const column:TravelColumn={ids:['one'],route:[],cursor:0,trails:new Map(),repathAt:0};
const unit:any={id:'one',x:0,y:0};let points:{x:number;y:number}[]=[];
let seed=19;const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
for(let n=0;n<15000;n++){
 if(n%5===0){unit.x+=(roll()-.5)*22;unit.y+=(roll()-.5)*22;}
 if(!points.length)points.push({x:unit.x,y:unit.y});const last=points.at(-1)!;
 if(Math.hypot(unit.x-last.x,unit.y-last.y)>=3)points.push({x:unit.x,y:unit.y});
 let length=0;for(let k=points.length-1;k>0;k--){length+=Math.hypot(points[k].x-points[k-1].x,points[k].y-points[k-1].y);if(length>KEEP){points.splice(0,k-1);break;}}
 rememberTrail(column,unit);assert.deepEqual(column.trails.get(unit.id),points);
 let end={x:unit.x,y:unit.y},left=GAP,expected=end;
 for(let k=points.length-1;k>=0;k--){const p=points[k],d=Math.hypot(end.x-p.x,end.y-p.y);if(d>=left){expected={x:end.x+(p.x-end.x)*left/d,y:end.y+(p.y-end.y)*left/d};break;}left-=d;end=p;expected=end;}
 assert.deepEqual(followTrail(column,unit),expected);
}
console.log('PASS 15,000 moving/stationary trail states and follower targets exactly match original logic');process.exit(0);
