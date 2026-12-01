import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {PROGRESSION} from '../shared/src/progression.ts';
import {PACK_GOODS,STATION_SKILL} from '../shared/src/herolife.ts';
import {ITEM_ICON,STRUCTURE_FURNITURE_ART} from '../client/src/spriteRegistry.ts';
(globalThis as any).Image=class{src='';};
const {TILE_SPRITE_FILES,TILE_OPTIONAL_ART}=await import('../client/src/worldVisuals.ts');
import {WORKPLACES,buildWorkplaceMap,WORKPLACE_ART} from '../shared/src/workplaces.ts';
import {buildBanditInterior} from '../shared/src/banditInteriors.ts';
import {interiorLayoutAccessible,interiorSolidGrid,INTERIOR_TEMPLATE_BY_TILE,validateAllInteriorTemplates} from '../shared/src/interiors.ts';
import {explorationPlan} from '../shared/src/adventure.ts';
import {bridgePieceAt} from '../shared/src/bridgePieces.ts';
import {TileType as T} from '../shared/src/protocol.ts';
import {readPNG} from './lib/png.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),publicDir=root+'client/public',intake=JSON.parse(readFileSync(root+'art-sources/world-completion/intake.json','utf8'));
const present=(url:string)=>assert.ok(existsSync(publicDir+url),'Missing active art '+url);
for(const id of Object.keys(PROGRESSION.items)){const url=ITEM_ICON['item:'+id];assert.ok(url,'No icon for '+id);present(url);}
for(const good of PACK_GOODS)present('/sprites/icon-'+(good==='cotton'?'hemp':good)+'.png');
for(const path of Object.values(TILE_SPRITE_FILES))if(path)present('/sprites/'+path+'.png');
for(const path of Object.values(TILE_OPTIONAL_ART))if(path)present('/sprites/'+path+'.png');
for(const url of Object.values(STRUCTURE_FURNITURE_ART))if(url)present(url);
for(const url of Object.values(WORKPLACE_ART))present(url);
for(const asset of intake.assets){present(asset.path);const p=readPNG(publicDir+asset.path);assert.equal(p.w,asset.width);assert.equal(p.h,asset.height);let opaque=0,clear=0;for(let k=0;k<p.data.length;k+=4){if(p.data[k+3]>32)opaque++;else if(!p.data[k+3]){clear++;assert.equal(p.data[k]+p.data[k+1]+p.data[k+2],0,'Hidden background colour');}}assert.ok(opaque>40&&clear>100,asset.path+' needs art and genuine transparency');}
assert.deepEqual(validateAllInteriorTemplates(),[]);
let rooms=0;
for(const key of Object.keys(WORKPLACES))for(let variant=0;variant<3;variant++){
 const tile=Number(key),map=buildWorkplaceMap(tile,3,variant)!;assert.ok(INTERIOR_TEMPLATE_BY_TILE[tile],'Workshop not enterable');assert.ok(interiorLayoutAccessible(map),map.label+' blocked');assert.ok(map.props.length>=14);assert.equal(new Set(map.props.map(p=>p.x+','+p.y)).size,map.props.length,'Furniture overlap');
 assert.ok(map.props.some(p=>p.prop===WORKPLACES[tile]!.station));assert.ok(map.props.some(p=>p.prop==='chest'));if(STATION_SKILL[tile])assert.ok(map.props.some(p=>['workbench','counter','forge','anvil',...Object.keys(WORKPLACE_ART)].includes(p.prop)));rooms++;
}
for(let v=0;v<4;v++){
 const base=buildBanditInterior(v).map;assert.ok(base.camp?.areas.length!>=6);assert.ok(interiorLayoutAccessible(base));assert.ok(base.props.length>=45);assert.equal(base.lairs!.length,10);const solid=interiorSolidGrid(base);for(const p of base.lairs!){assert.equal(solid[p.y*base.w+p.x],0);assert.ok(Math.hypot(p.x-base.spawn.x,p.y-base.spawn.y)>6);}
 for(let seed=0;seed<12;seed++){const plan=explorationPlan(base,'camp',seed);assert.equal(plan.map.lairs!.length,10);assert.ok(plan.objects.some(o=>o.kind==='alarm'));assert.ok(plan.objects.some(o=>o.kind==='cage'));assert.ok(plan.objects.some(o=>o.kind==='chest'));const open={...plan.map,props:plan.map.props.filter(p=>p.prop!=='adventureGate')};assert.ok(interiorLayoutAccessible(open),'Camp strategy placement blocks main route');}
}
const tile=(coords:number[][])=>{const at=new Map(coords.map(([x,y,t])=>[x+','+y,t]));return(x:number,y:number)=>at.get(x+','+y)??T.Water;};
for(const vertical of [false,true]){
 const list:number[][]=[];for(let a=0;a<6;a++)for(let b=0;b<2;b++)list.push(vertical?[b,a,T.RiverBridge]:[a,b,T.RiverBridge]);list.push(vertical?[0,-1,T.Road]:[-1,0,T.Road],vertical?[0,6,T.Road]:[6,0,T.Road]);const at=tile(list);
 for(const[x,y,t]of list)if(t===T.RiverBridge)assert.equal(bridgePieceAt(at,x,y).axis,vertical?'v':'h','Parallel bridge endpoint changed axis');
}
for(const axis of ['h','v']){const p=readPNG(publicDir+'/sprites/bridges-complete/'+axis+'-middle.png');assert.equal(p.w,64);assert.equal(p.h,64);for(let n=0;n<64;n++){const a=axis==='h'?(n*64)*4:n*4,b=axis==='h'?(n*64+63)*4:(63*64+n)*4;assert.deepEqual(p.data.slice(a,a+4),p.data.slice(b,b+4),'Bridge seam');const k=axis==='h'?(32*64+n)*4:(n*64+32)*4;assert.ok(p.data[k+3]>32,'Gap in bridge walking deck');}assert.notDeepEqual(readFileSync(publicDir+'/sprites/bridges-complete/'+axis+'-lowered.png'),readFileSync(publicDir+'/sprites/bridges-complete/'+axis+'-raised.png'));}
const report={pass:true,resourceItems:Object.keys(PROGRESSION.items).length,carriedResources:PACK_GOODS.length,newArt:intake.assets.length,workplaceRooms:rooms,campVariants:4,campStrategySeeds:48,parallelBridgeOrientations:true,seamlessBridgeDecks:true,rigAllowed:false};
writeFileSync(root+'art-sources/world-completion/validation.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
