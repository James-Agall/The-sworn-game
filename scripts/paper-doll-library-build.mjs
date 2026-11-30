import{readFileSync,writeFileSync,mkdirSync}from'node:fs';import{fileURLToPath}from'node:url';
import{readPNG,writePNG}from'./lib/png.mjs';import{blank,crop,resize,over,grass}from'./lib/paper-doll-master-image.mjs';
import{equipment,outfits,coats,clipFor}from'./lib/paper-doll-library-catalog.mjs';import{poseHands,swingAngles}from'./lib/paper-doll-library-parameters.mjs';import{composeHero}from'./lib/paper-doll-library-compose.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),out=root+'client/public/paper-doll/hero-library/';mkdirSync(out+'atlases',{recursive:true});
const cache=new Map(),png=p=>{if(!cache.has(p))cache.set(p,readPNG(out+p+'.png'));return cache.get(p);},itemMeta=JSON.parse(readFileSync(out+'items/items.json')),items=Object.fromEntries(Object.keys(itemMeta).map(id=>[id,png('items/'+id)]));
const manifest={version:1,status:'draft-review',cell:[320,256],columns:4,outfits,coats,equipment,clips:['idle','walk','action','hurt'],mountedToolWork:false,bodyCell:[256,240],bodyOffset:[32,0],horseGround:211,footGround:163,items:itemMeta,sets:{},bodyFits:{},counts:{}};
for(const mode of ['foot','mounted'])for(let tier=0;tier<4;tier++)for(const family of (mode==='foot'?['a','b','c','d','e']:['a','b','c'])){
 const id=`${mode}-${family}${tier}`;manifest.bodyFits[id]=Array.from({length:12},(_,f)=>({...poseHands(mode,family,tier,f),angle:swingAngles[f]}));
}
let total=0;
for(const mode of ['foot','mounted'])for(let tier=0;tier<4;tier++)for(const[item,definition]of Object.entries(equipment))for(const shield of (definition.shield?[false,true]:[false])){
 const key=`${mode}-t${tier}-${item}${shield?'-shield':''}`,all=[],clips={};
 for(const clip of manifest.clips){if(mode==='mounted'&&definition.type==='tool'&&clip==='action')continue;const spec=clipFor(item,clip,mode,shield);clips[clip]={frames:[],ms:spec.ms};
  for(const[f,pose]of spec.frames.entries()){
   const id=`${mode}-${spec.family}${tier}`,body=png(`bodies/${id}-${pose}`),fit=manifest.bodyFits[id][pose],horseFrame=clip==='walk'?1+f%4:clip==='hurt'&&pose===11?6:clip==='action'?5:0;
   const figure=composeHero({body,items,itemMeta,item,definition,clip,frame:pose,...fit,tier,shield});
   const index=all.length;clips[clip].frames.push(index);all.push({image:figure,index,clip,pose,family:spec.family,horseFrame,placements:figure.placements});
  }
 }
 const atlas=blank(1280,Math.ceil(all.length/4)*256);for(const f of all)over(atlas,f.image,f.index%4*320,Math.floor(f.index/4)*256);writePNG(out+'atlases/'+key+'.png',atlas);
 manifest.sets[key]={mode,tier,item,shield,atlas:'atlases/'+key+'.png',riderOnly:mode==='mounted',clips,frames:all.map(({image,...f})=>f)};total+=all.length;
}
manifest.counts={completeBodyPoses:384,equipmentKinds:Object.keys(equipment).length,outfits:4,horseCoats:5,sets:Object.keys(manifest.sets).length,compositedFrames:total};
writeFileSync(out+'manifest.json',JSON.stringify(manifest,null,2)+'\n');
// Compact action contact sheets, one family of equipment per sheet, all tiers.
const groups={weapons:['sword','axe','spear','pike','club','mace','bow','staff'],tools:['hoe','pick','toolAxe','scythe','wateringCan','seeds','shears','milkPail','manure']};
for(const[category,ids]of Object.entries(groups))for(const mode of ['foot','mounted']){
 const sheet=grass(ids.length*200,4*260);
 for(let tier=0;tier<4;tier++)for(const[col,item]of ids.entries()){
  const set=manifest.sets[`${mode}-t${tier}-${item}`],clip=mode==='mounted'&&category==='tools'?'walk':'action',f=set.frames[set.clips[clip].frames[Math.min(3,set.clips[clip].frames.length-1)]],im=png(set.atlas.slice(0,-4)),figure=crop(im,f.index%4*320,Math.floor(f.index/4)*256,320,256),view=blank(320,256);
  if(mode==='mounted')over(view,png('horse-bay-'+f.horseFrame),32,0);over(view,figure,0,0);over(sheet,resize(crop(view,56,40,200,200),200,200,false),col*200,tier*260+30);
 }
 writePNG(root+`docs/paper-doll/sheets/library-${mode}-${category}.png`,sheet);
}
console.log(JSON.stringify(manifest.counts));
