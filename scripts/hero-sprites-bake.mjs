import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
import {equipment,coats,clipFor} from './lib/paper-doll-library-catalog.mjs';
import {composeHero} from './lib/paper-doll-library-compose.mjs';

const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-selected/',old=root+'client/public/paper-doll/hero-library/',out=root+'client/public/hero-sprites/';
mkdirSync(out+'atlases',{recursive:true});
mkdirSync(out+'icons',{recursive:true});for(const item of ['sword','axe','spear','pike','club','mace','bow','staff'])writeFileSync(out+'icons/'+item+'.png',readFileSync(old+'items/'+item+'.png'));
const original=JSON.parse(readFileSync(old+'manifest.json')),registration=JSON.parse(readFileSync(src+'registration.json')),selection=JSON.parse(readFileSync(src+'selection.json')),cache=new Map();
const png=file=>{if(!cache.has(file))cache.set(file,readPNG(file));return cache.get(file);};
const itemMeta=original.items,items=Object.fromEntries(Object.keys(itemMeta).map(id=>[id,png(old+'items/'+id+'.png')]));
const manifest={version:1,status:'game-sprites',rigAllowed:false,style:'selected detailed complete-body hero',cell:[320,256],columns:4,rootX:152,footGround:163,horseGround:211,bodyHeight:89,mountedToolWork:false,outfits:['Linen','Mail shirt · no helmet','Reinforced mail','Full steel plate'],coats,equipment,selection,sets:{},counts:{}};
const audit={version:1,mailFits:{},sets:{}};
function bodyAndFit(mode,family,tier,pose){const id=mode+'-'+family+tier,entry=tier===1?registration.families[id].poses[pose]:null,fit=entry?{near:entry.near,far:entry.far,angle:original.bodyFits[mode+'-'+family+'0'][pose].angle}:original.bodyFits[id][pose];return {body:png(tier===1?src+'registered/'+id+'-'+pose+'.png':old+'bodies/'+id+'-'+pose+'.png'),fit,id};}
for(const[id,r]of Object.entries(registration.families))audit.mailFits[id]=r.poses.map(({near,far})=>({near,far}));
const rawFx=png(root+'client/public/sprites/autumn/frames/shared-hit-effects/crimson-hit-03.png'),padded=blank(rawFx.w+4,rawFx.h+4);over(padded,rawFx,2,2);const fb=bounds(padded),effect=crop(padded,fb.x,fb.y,fb.w,fb.h),fx=resize(effect,Math.round(effect.w*25/Math.max(effect.w,effect.h)),Math.round(effect.h*25/Math.max(effect.w,effect.h)));
const selectedClips={idle:{frames:[0,1],ms:[600,600]},walk:{frames:[2,3,4,5],ms:[150,150,150,150]},action:{frames:[6,7,8],ms:[200,100,300]},hurt:{frames:[9],ms:[220]}};
let total=0,totalBase=0;
for(const mode of ['foot','mounted'])for(let tier=0;tier<4;tier++)for(const[item,definition]of Object.entries(equipment))for(const shield of definition.shield?[false,true]:[false]){
 const baseKey=`${mode}-t${tier}-${item}${shield?'-shield':''}`,frames=[],clips={},exact=mode==='foot'&&tier===0&&item==='unarmed'&&!shield;
 for(const clip of ['idle','walk','action','hurt']){
  if(mode==='mounted'&&definition.type==='tool'&&clip==='action')continue;
  const spec=exact?selectedClips[clip]:clipFor(item,clip,mode,shield);clips[clip]={frames:[],ms:spec.ms};
  for(const[i,pose]of spec.frames.entries()){
   let figure,record;
   if(exact){figure=blank(320,256);over(figure,png(src+'registered/selected-'+pose+'.png'),32,0);if(clip==='hurt')over(figure,fx,140,112);record={selected:pose};}
   else {const family=spec.families?.[i]??spec.family,{body,fit:hands,id}=bodyAndFit(mode,family,tier,pose),fit=spec.angles?{...hands,angle:spec.angles[i]}:hands;figure=composeHero({body,items,itemMeta,item,definition,clip,frame:pose,...fit,tier,shield});record={family,pose,body:id,fit};}
   const index=frames.length,horseFrame=clip==='walk'?1+i%4:clip==='hurt'&&pose===11?6:clip==='action'?5:0;
   frames.push({image:figure,clip,horseFrame,...record});clips[clip].frames.push(index);
  }
 }
 totalBase++;
 for(const coat of mode==='mounted'?coats:[null]){
  const key=baseKey+(coat?'-'+coat:''),atlas=blank(1280,Math.ceil(frames.length/4)*256),records=[];
  frames.forEach((frame,index)=>{const image=blank(320,256);if(coat)over(image,png(old+`horse-${coat}-${frame.horseFrame}.png`),32,0);over(image,frame.image,0,0);const b=bounds(image);if(b.x<1||b.y<1||b.x+b.w>319||b.y+b.h>255)throw Error('Clipped final '+key+'/'+index);over(atlas,image,index%4*320,Math.floor(index/4)*256);const {image:unused,...record}=frame;records.push({...record,sha256:createHash('sha256').update(image.data).digest('hex'),bounds:b});});
  writePNG(out+'atlases/'+key+'.png',atlas);manifest.sets[key]={mode,tier,item,shield,coat,atlas:'atlases/'+key+'.png',clips,frames:frames.length,exactSelectedSource:exact};audit.sets[key]=records;total+=frames.length;
 }
}
manifest.counts={equipmentKinds:18,outfits:4,horseCoats:5,equipmentModeSets:totalBase,bakedSets:Object.keys(manifest.sets).length,bakedFrames:total,newMailPoses:96,selectedOriginalPoses:10};
writeFileSync(out+'manifest.json',JSON.stringify(manifest)+'\n');writeFileSync(src+'bake-audit.json',JSON.stringify(audit,null,2)+'\n');
// Four-outfit comparison at the same physical scale. Complete frames only.
for(const mode of ['foot','mounted'])for(const category of ['weapons','tools']){
 const ids=category==='weapons'?['unarmed','sword','axe','spear','pike','club','mace','bow','staff']:['hoe','pick','toolAxe','scythe','wateringCan','seeds','shears','milkPail','manure'],sheet=grass(ids.length*200,4*230);
 for(let tier=0;tier<4;tier++)ids.forEach((item,col)=>{const set=manifest.sets[`${mode}-t${tier}-${item}${mode==='mounted'?'-bay':''}`],clip=category==='tools'&&mode==='mounted'?'walk':'action',spec=set.clips[clip],frame=spec.frames[Math.min(3,spec.frames.length-1)],im=png(out+set.atlas),cell=crop(im,frame%4*320,Math.floor(frame/4)*256,320,256);over(sheet,crop(cell,52,35,200,200),col*200,tier*230+15);});
 writePNG(root+`docs/paper-doll/sheets/hero-sprites-${mode}-${category}.png`,sheet);
}
console.log(JSON.stringify(manifest.counts));
