import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over} from './lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/world-completion/',out=root+'client/public/sprites/',audit={version:1,source:'Built-in image generation',sources:{},assets:[]};
const sha=b=>createHash('sha256').update(b).digest('hex');
function source(name){const path=src+name+'.png',bytes=readFileSync(path),im=readPNG(path);audit.sources[name]={sha256:sha(bytes),width:im.w,height:im.h};return im;}
function clean(im){for(let k=0;k<im.data.length;k+=4)if(im.data[k+3]<32)im.data.fill(0,k,k+4);return im;}
function cut(im,x,y,w,h){return clean(crop(im,Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h)));}
function visible(im){const p=blank(im.w+20,im.h+20);over(p,im,10,10);const b=bounds(p);return crop(p,b.x,b.y,b.w,b.h);}
function cell(im,index,cols,rows){const w=im.w/cols,h=im.h/rows;return visible(cut(im,index%cols*w,Math.floor(index/cols)*h,w,h));}
function save(path,im,record){if(path.includes('/'))mkdirSync(out+path.slice(0,path.lastIndexOf('/')),{recursive:true});clean(im);writePNG(out+path+'.png',im);audit.assets.push({path:'/sprites/'+path+'.png',width:im.w,height:im.h,sha256:sha(im.data),...record});}
function fitted(im,w,h,pad=4){const dst=blank(w,h),scale=Math.min((w-2*pad)/im.w,(h-2*pad)/im.h),paint=resize(im,Math.max(1,Math.round(im.w*scale)),Math.max(1,Math.round(im.h*scale)));over(dst,paint,Math.round((w-paint.w)/2),h-pad-paint.h);return dst;}
const buildingNames=['bloomery','clay-pit','kiln','salt-works','smokehouse','dairy','cellar','stamp-mill','glassworks','mint','city-watch','quarry-pit'],buildings=source('buildings');
for(const[index,name]of buildingNames.entries())save('industry-complete/'+name,fitted(cell(buildings,index,3,4),256,256,8),{sheet:'buildings',cell:index});
const itemA=['woodenShovel','clay','clayPot','bricks','roofTiles','tableware','crucible','coal','copperOre','tinOre','bones','gems','mineLamps','mineVent','minePump','tunic','coat','boots','salt','smokedMeat','saltedMeat','rennet','cheese','ironPlow'];
const itemB=['hops','hopSeeds','ale','bronze','bronzeTools','limestone','goldOre','leadOre','washedTin','goldDust','sand','crushedIron','steel','glass','glassPanes','bottles','coins','lead','bronzePick','ironPick','goldenBeetSeeds','saffronBulbs','honeyMelonSeeds','goldenBeet','saffron','honeyMelon','beetStew','saffronBroth','melonTart','city_watch'];
for(const[name,ids,rows]of [['resources-a',itemA,4],['resources-b',itemB,5]]){const im=source(name);ids.forEach((id,i)=>save('resources-complete/'+id,fitted(cell(im,i,6,rows),64,64,4),{sheet:name,cell:i}));}
const stations=['grainMill','potteryWheel','brinePan','cheeseRack','smokingRack','oreStamp','glassFurnace','coinPress','coalBench','cellarRack','watchTable','clayTrough'],station=source('workstations');
stations.forEach((id,i)=>save('workstations/'+id,fitted(cell(station,i,4,3),160,160,6),{sheet:'workstations',cell:i}));
const plants=source('crops'),cols=[0,plants.w*.263,plants.w*.60,plants.w],plantNames=['goldenBeet','saffron','honeyMelon'],stages=['sown','growing','ripe'];
for(let row=0;row<3;row++){
 const pieces=stages.map((_,col)=>visible(cut(plants,cols[col],row*plants.h/3,cols[col+1]-cols[col],plants.h/3))),scale=Math.min(56/pieces[2].w,54/pieces[2].h);
 pieces.forEach((im,col)=>{const dst=blank(64,64),p=resize(im,Math.max(1,Math.round(im.w*scale)),Math.max(1,Math.round(im.h*scale)));over(dst,p,Math.round((64-p.w)/2),60-p.h);save('crops/'+plantNames[row]+'_'+stages[col],dst,{sheet:'crops',row,column:col,sharedScale:scale});});
}
const bridge=source('bridges'),parts=Array.from({length:8},(_,i)=>cell(bridge,i,4,2));
// Middle segments span the entire travel axis. Source-edge extrusion makes adjacent alpha and rail heights identical.
for(const [id,index,horizontal]of [['h-middle',0,true],['v-middle',1,false]]){
 const p=parts[index],trim=horizontal?cut(p,p.w*.12,0,p.w*.76,p.h):cut(p,0,p.h*.12,p.w,p.h*.76),dst=blank(64,64),deck=resize(trim,horizontal?64:40,horizontal?40:64);
 over(dst,deck,horizontal?0:12,horizontal?12:0);
 if(horizontal){const sample=32;for(let y=0;y<64;y++){const k=(y*64+sample)*4;for(const x of [0,63])dst.data.set(dst.data.subarray(k,k+4),(y*64+x)*4);}}
 else{const sample=32;for(let x=0;x<64;x++){const k=(sample*64+x)*4;for(const y of [0,63])dst.data.set(dst.data.subarray(k,k+4),(y*64+x)*4);}}
 save('bridges-complete/'+id,dst,{sheet:'bridges',cell:index,edgeExtruded:true});
}
for(const[id,index]of [['h-bank',2],['v-bank',3]]){const dst=readPNG(out+'bridges-complete/'+id[0]+'-middle.png');over(dst,fitted(parts[index],64,64,2),0,0);save('bridges-complete/'+id,dst,{sheet:'bridges',cell:index,continuousDeck:true});}
for(const[id,index]of [['h-lowered',4],['h-raised',5],['v-lowered',6],['v-raised',7]])save('bridges-complete/'+id,fitted(parts[index],id[0]==='h'?128:64,id[0]==='h'?64:128,3),{sheet:'bridges',cell:index});
save('industry-complete/ruined-keep',fitted(visible(clean(source('ruined-keep'))),320,256,8),{sheet:'ruined-keep'});
const fish=source('fish');save('icon-fish',fitted(visible(clean(fish)),64,64,4),{sheet:'fish'});

// Final queued sheets; source cells are preserved in intake metadata.
const propSheet=source('queued/props'),propNames=['festival/bunting','festival/maypole','festival/feast_table','festival/lantern_post','festival/stall_red','festival/stall_blue','festival/stall_green','festival/market_goods','festival/target_butt','festival/strength_stone','festival/sparring_ring','workstations/mineShaft','festival/bonfire0','festival/bonfire1','festival/bonfire2','festival/bonfire3'];
propNames.forEach((id,i)=>save(id,fitted(cell(propSheet,i,4,4),128,128,6),{sheet:'queued/props',cell:i}));
const extraIcons=['festival/icon_harvestFeast','festival/icon_midwinterFire','festival/icon_marketDay','festival/icon_archery','festival/icon_strength','festival/icon_sparring','festival/icon_called','icons/buff_stamina','icons/buff_warmth','icons/buff_work','icons/downed','icons/recovering','icons/crier','icons/dispute','icons/fair','icons/harsh','icons/generous','icons/ambush','icons/cold','icons/sick','icons/quality_bronze','icons/quality_silver','icons/quality_gold','townCenterMarker'];
const iconSheet=source('queued/icons');extraIcons.forEach((id,i)=>save(id,fitted(cell(iconSheet,i,6,4),64,64,4),{sheet:'queued/icons',cell:i}));
const farmSheet=source('queued/farm'),farmNames=['crops/hops_sown','crops/hops_growing','crops/hops_ripe','crops/garden_dry','crops/garden_watered','pasture','pastureFat','pigPasture','pigPastureReady','sheepPastureWoolly','sheepPastureSheared','crops/garden_seedling'];
farmNames.forEach((id,i)=>save(id,fitted(cell(farmSheet,i,4,3),128,128,5),{sheet:'queued/farm',cell:i}));
for(const[id,index]of [['pastureGrowing',5],['sheepPasture',9],['sheepPastureReady',9]])save(id,fitted(cell(farmSheet,index,4,3),128,128,5),{sheet:'queued/farm',cell:index});
const creatures=source('queued/creatures');
for(const[row,name]of ['caveBat','caveSpider','skeletonMiner'].entries()){
 const pieces=Array.from({length:8},(_,i)=>cell(creatures,row*8+i,8,3)),scale=Math.min(112/Math.max(...pieces.map(p=>p.w)),112/Math.max(...pieces.map(p=>p.h)));
 pieces.forEach((im,i)=>{const dst=blank(128,128),p=resize(im,Math.max(1,Math.round(im.w*scale)),Math.max(1,Math.round(im.h*scale)));over(dst,p,Math.round((128-p.w)/2),120-p.h);save('creatures-complete/'+name+(i<4?'Walk'+i:i<7?'Attack'+(i-4):'Hurt'),dst,{sheet:'queued/creatures',row,cell:i,sharedScale:scale});});
}
writeFileSync(src+'intake.json',JSON.stringify(audit,null,2)+'\n');
const iconIds=[...itemA,...itemB.filter(id=>id!=='city_watch')];
const ts=`// Authored sources and slicing metadata: art-sources/world-completion/.\nimport {TileType} from '@colony/shared/protocol';\nexport const COMPLETED_ITEM_ICONS:Record<string,string>=Object.fromEntries(${JSON.stringify(iconIds)}.map(id=>['item:'+id,'/sprites/resources-complete/'+id+'.png']));\nexport const COMPLETED_BUILDING_ART:Partial<Record<TileType,string>>={${[['Bloomery','bloomery'],['ClayPit','clay-pit'],['Kiln','kiln'],['SaltWorks','salt-works'],['Smokehouse','smokehouse'],['Dairy','dairy'],['Cellar','cellar'],['StampMill','stamp-mill'],['Glassworks','glassworks'],['Mint','mint'],['CityWatch','city-watch'],['RockMinePost','quarry-pit'],['RuinedKeep','ruined-keep']].map(([t,n])=>`[TileType.${t}]:'industry-complete/${n}'`).join(',')},[TileType.Mill]:'mill'};\nexport const COMPLETED_ART_URLS=${JSON.stringify(audit.assets.map(a=>a.path))};\n`;
writeFileSync(root+'client/src/completedArt.ts',ts);console.log(JSON.stringify({assets:audit.assets.length,buildings:13,resourceIcons:54,workstations:12,cropPhases:9,bridgePieces:8}));
