import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG} from './lib/png.mjs';
import {composeFrame,headlessBody,drawPiece,emptyImage,handPatch} from './lib/paper-doll-review-compose.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/fresh/',T=JSON.parse(readFileSync(dir+'template.json')),M=JSON.parse(readFileSync(root+'docs/paper-doll/sheets/attachment-v2-metrics.json'));
assert.equal(T.attachmentVersion,2);assert.equal(M.frames.length,70);assert.equal(M.problems.length,0);
const pieces=Object.fromEntries(T.pieces.map(id=>[id,{image:readPNG(dir+'pieces/'+id+'.png'),meta:JSON.parse(readFileSync(dir+'pieces/'+id+'.json'))}]));
let hands=0,heads=0,minOverlap=Infinity,minSword=1,maxFistColourError=0;
for(const family of T.families)for(let f=0;f<10;f++){
 const base=readPNG(dir+family+'-'+f+'.png'),p=T.frames[family][f],kit={weapon:pieces[family.startsWith('sword')?'sword-arming':family.startsWith('spear')?'spear-ash':family.startsWith('axe')?'axe-wood':'bow-yew'],shield:family.endsWith('-shield')?pieces['shield-round']:null,head:pieces['head-h0-base']},metric=M.frames.find(m=>m.family===family&&m.frame===f);
 assert.equal(p.weaponHand.behind,false);assert(metric.gripHasSkin,`${family} ${f} grip must land on actual hand pixels`);assert(metric.correction<=T.attachmentLimits.maxGripCorrection);minOverlap=Math.min(minOverlap,metric.neckOverlapPixels);assert(metric.neckOverlapPixels>=4,`${family} ${f} collar overlap`);
 const normal=composeFrame(base,p,kit,{shield:false}),bald=composeFrame(base,p,kit,{head:true}),core=(Math.floor(p.weaponHand.y)*256+Math.floor(p.weaponHand.x))*4;let error=0;for(let c=0;c<3;c++)error=Math.max(error,Math.abs(normal.data[core+c]-base.data[core+c]));maxFistColourError=Math.max(maxFistColourError,error);assert(error<=8,`${family} ${f}: fingers must cover grip, error ${error}`);hands++;
 const headPixels=emptyImage();drawPiece(headPixels,kit.head,p.neck);let retained=0;for(let y=76;y<98;y++)for(let x=105;x<149;x++){const k=(y*256+x)*4;if(headPixels.data[k+3]>127&&bald.data[k+3]>127)retained++;}assert(retained>100,`${family} ${f} head must remain attached and visible`);heads++;
 if(family.startsWith('sword')){minSword=Math.min(minSword,metric.visibleWeaponFraction);assert(metric.visibleWeaponFraction>=T.attachmentLimits.minSwordVisibleFraction,`${family} ${f} blade hidden`);}
 // Against deliberate broken inputs: incorrect neck and grip fail the same geometric checks.
 if(family==='sword'&&f===0){const floating={...p,neck:{...p.neck,y:p.neck.y-12}},head=emptyImage(),body=headlessBody(base,p);drawPiece(head,kit.head,floating.neck);let overlap=0;for(let y=104;y<110;y++)for(let x=114;x<137;x++){const k=(y*256+x)*4;if(head.data[k+3]>127&&body.data[k+3]>127)overlap++;}assert.equal(overlap,0,'floating-head negative fixture');const wrong={x:p.weaponHand.x+65,y:p.weaponHand.y-20};assert.equal(handPatch(base,wrong).data[(Math.floor(wrong.y)*256+Math.floor(wrong.x))*4+3],0,'floating-hand negative fixture');}
}
const sword=pieces['sword-arming'].image;assert.equal(sword.w,44);let thickness=0;for(let y=0;y<sword.h;y++)if(sword.data[(y*sword.w+25)*4+3]>127)thickness++;assert(thickness>=T.attachmentLimits.minSwordBladeThickness,'sword must read as a broad blade');
console.log(JSON.stringify({pass:true,hands,heads,minNeckOverlapPixels:minOverlap,minSwordVisibleFraction:minSword,maxFistColourError,swordBladeThickness:thickness,negativeFixtures:2}));
