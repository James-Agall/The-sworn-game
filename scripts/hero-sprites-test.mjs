import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readPNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over} from './lib/paper-doll-master-image.mjs';
import {composeHero} from './lib/paper-doll-library-compose.mjs';
import {clipFor,equipment} from './lib/paper-doll-library-catalog.mjs';

const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-selected/',old=root+'client/public/paper-doll/hero-library/',out=root+'client/public/hero-sprites/',m=JSON.parse(readFileSync(out+'manifest.json')),audit=JSON.parse(readFileSync(src+'bake-audit.json')),reg=JSON.parse(readFileSync(src+'registration.json')),selection=JSON.parse(readFileSync(src+'selection.json')),legacy=JSON.parse(readFileSync(old+'manifest.json'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),cache=new Map(),png=file=>{if(!cache.has(file))cache.set(file,readPNG(file));return cache.get(file);};
assert.equal(m.rigAllowed,false);assert.equal(m.counts.equipmentKinds,18);assert.equal(m.counts.outfits,4);assert.equal(m.counts.horseCoats,5);assert.equal(Object.keys(m.sets).length,600);assert.equal(m.mountedToolWork,false);
assert.equal(sha(readFileSync(src+'selected-reference.png')),selection.selectedReferenceSha256);
const tools=readFileSync(root+'shared/src/herolife.ts','utf8').match(/export const HERO_TOOLS[^=]*=\s*\[([^\]]+)/)[1].match(/"([^"]+)"/g).map(v=>v.slice(1,-1));
assert.deepEqual(Object.entries(equipment).filter(([,e])=>e.type==='tool').map(([id,e])=>e.gameTool??id).sort(),tools.sort());
const itemMeta=legacy.items,items=Object.fromEntries(Object.keys(itemMeta).map(id=>[id,png(old+'items/'+id+'.png')]));
let handContacts=0;
for(const[id,family]of Object.entries(reg.families))for(const p of family.poses){const im=png(src+`registered/${id}-${p.frame}.png`);assert.equal(bounds(im).y+bounds(im).h-1,id.startsWith('foot')?163:166);for(const name of ['near','far']){const[x,y]=p[name];assert.ok(im.data[(Math.floor(y)*im.w+Math.floor(x))*4+3]>=150,`${id}/${p.frame}/${name}: no hand contact`);handContacts++;}}
const rawFx=png(root+'client/public/sprites/autumn/frames/shared-hit-effects/crimson-hit-03.png'),padded=blank(rawFx.w+4,rawFx.h+4);over(padded,rawFx,2,2);const fb=bounds(padded),effect=crop(padded,fb.x,fb.y,fb.w,fb.h),fx=resize(effect,Math.round(effect.w*25/Math.max(effect.w,effect.h)),Math.round(effect.h*25/Math.max(effect.w,effect.h)));
let checked=0,currentBase='',expectedFrames=[];
for(const[key,set]of Object.entries(m.sets)){
 const base=`${set.mode}/${set.tier}/${set.item}/${set.shield}`;
 if(base!==currentBase){currentBase=base;expectedFrames=[];}
 const atlas=readPNG(out+set.atlas);assert.equal(atlas.w,1280);assert.equal(atlas.h,Math.ceil(set.frames/4)*256);
 for(const[clip,spec]of Object.entries(set.clips)){
  assert.equal(spec.frames.length,spec.ms.length);assert.ok(spec.ms.every(v=>Number.isFinite(v)&&v>0));
  if(set.mode==='mounted'&&equipment[set.item].type==='tool')assert.notEqual(clip,'action');
  if(!set.exactSelectedSource)assert.deepEqual(spec.ms,clipFor(set.item,clip,set.mode,set.shield).ms);
  for(const index of spec.frames){
   const record=audit.sets[key][index],actual=crop(atlas,index%4*320,Math.floor(index/4)*256,320,256);
   assert.equal(sha(actual.data),record.sha256,`${key}/${index}: corrupt saved pixels`);
   let expected=expectedFrames[index];
   if(!expected){
    if(record.selected!==undefined){expected=blank(320,256);over(expected,png(src+'registered/selected-'+record.selected+'.png'),32,0);if(clip==='hurt')over(expected,fx,140,112);}
    else{const body=png(set.tier===1?src+`registered/${record.body}-${record.pose}.png`:old+`bodies/${record.body}-${record.pose}.png`);expected=composeHero({body,items,itemMeta,item:set.item,definition:equipment[set.item],clip,frame:record.pose,...record.fit,tier:set.tier,shield:set.shield});}
    expectedFrames[index]=expected;
   }
   const final=blank(320,256);if(set.coat)over(final,png(old+`horse-${set.coat}-${record.horseFrame}.png`),32,0);over(final,expected,0,0);
   assert.deepEqual(actual.data,final.data,`${key}/${index}: baked frame diverged from complete source composition`);
   const b=bounds(actual);assert.ok(b.x>0&&b.y>0&&b.x+b.w<320&&b.y+b.h<256,`${key}/${index}: clipped`);
   for(let k=0;k<actual.data.length;k+=4)if(actual.data[k+3]===0)assert.equal(actual.data[k]+actual.data[k+1]+actual.data[k+2],0,'Hidden background RGB');
   checked++;
  }
 }
}
assert.equal(checked,m.counts.bakedFrames);
const starting=m.sets['foot-t0-unarmed'];assert.equal(starting.exactSelectedSource,true);assert.equal(audit.sets['foot-t0-unarmed'][starting.clips.idle.frames[0]].selected,0);
for(let tier=0;tier<4;tier++)for(const mode of ['foot','mounted'])for(const item of Object.keys(equipment))for(const coat of mode==='mounted'?m.coats:[null])assert.ok(m.sets[`${mode}-t${tier}-${item}${coat?'-'+coat:''}`]);
for(const item of ['sword','axe','spear','pike','club','mace','bow','staff'])assert.deepEqual(readFileSync(out+'icons/'+item+'.png'),readFileSync(old+'items/'+item+'.png'));
assert.throws(()=>clipFor('pick','action','mounted'),/Dismount/);assert.throws(()=>clipFor('bow','action','foot',true),/off-hand/);
const facade=readFileSync(root+'client/src/heroRig.ts','utf8');assert.ok(!/new URLSearchParams|fetch\(|function heroFrame|parts\.get|\bik\(/.test(facade));
assert.match(readFileSync(root+'client/src/heroSpriteSelection.ts','utf8'),/HERO_RIG_ALLOWED\s*=\s*false/);
for(const name of ['main.ts','interior.ts','characterCreator.ts','heroAppearance.ts','heroSprites.ts','heroRenderer.ts'])assert.ok(!/from\s*["']\.\/heroRig["']|\/rig\//.test(readFileSync(root+'client/src/'+name,'utf8')),name+' still calls or loads a rig');
console.log(JSON.stringify({pass:true,bakedSets:600,bakedFrames:checked,matchedOutfits:4,equipment:18,horseCoats:5,newMailPoses:96,handContacts,selectedOriginalSource:true,completeFrameCompositionsMatch:true,mountedToolWork:false,retiredRigImplementation:true,negativeFixtures:2}));
