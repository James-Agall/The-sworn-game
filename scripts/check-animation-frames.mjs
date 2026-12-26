import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readPNG } from './lib/png.mjs';
const refs='client/public/sprites/';

const out='art-sources/animations-2026-12-25/',table=fs.readFileSync('ANIMATION-LIST-FOR-CHATGPT-2026-12-25.md','utf8');
const spec={};let group;
for (const line of table.split(/\r?\n/)){
 if(line.startsWith('### '))group=line.split(' ')[1].slice(0,2);
 let m=line.match(/^\| .(.+?)\.png. \| (\d+)x(\d+) \| (\d+) /);
 if(!m)continue;
 let [_,f,w,h,n]=m,name=f.replace(/\{0-\d+\}$/,'').replace(/^cavalryCharge0$/,'cavalryCharge');
 spec[name]={folder:name.startsWith('boats/')?out+'for-queue-branch/':group==='D1'?'client/public/hero-sprites/extra/':refs,group,w:+w,h:+h,n:+n,f}
}

const expectations = JSON.parse(fs.readFileSync(out+'measurements.json','utf8'));
const requested = process.argv.slice(2);
for(const g of requested)assert.ok(expectations[g],g+' not in measurements');
let checked=0;
function bounds({w,h,data},x0=0,x1=w){
 let left=w,right=-1,top=h,bottom=-1,transparent=false,ink=false;
 for(let y=0;y<h;y++)for(let x=x0;x<x1;x++){
   const alpha=data[(y*w+x)*4+3];
   if(!alpha){transparent=true;continue}
   if(alpha===255)ink=true;
   left=Math.min(left,x);right=Math.max(right,x);
   top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 assert.ok(transparent && ink,'Expected transparent background and solid pixels');
 return {left,right,top,bottom};
}
for (const [name,{folder,group,w,h,n,f}] of Object.entries(spec)){
 if(!expectations[group] || requested.length&&!requested.includes(group)) continue;
 const rule=expectations[group][name];
 assert.ok(rule,name+' needs measurement data');
 const frames=[];
 for(let i=0;i<n;i++){
   const file=folder+(n===1?f:name+i)+'.png';
   const slash=file.lastIndexOf('/');
   assert.ok(fs.readdirSync(file.slice(0,slash)).includes(file.slice(slash+1)),file+' missing or incorrect case');
   const frame=readPNG(file);
   assert.deepEqual([frame.w,frame.h],[w,h],file);
   const {left,right,top,bottom}=bounds(frame);
   const margin=name.endsWith('skeletonMinerWalk')?6:4;
   assert.ok(left>=4&&right<w-4&&top>=margin,file+' margin');
   if(!rule.free?.includes(i)){
     const feet=rule.feet?.[i]?bounds(frame,...rule.feet[i]).bottom:bottom;
     assert.equal(feet,rule.baseline??h-3,file+' ground');
     if(rule.ref && !rule.bent?.includes(i)){
       const crown=rule.crown?.[i]?bounds(frame,...rule.crown[i]).top:top;
       const height=feet-crown+1;
       assert.ok(Math.abs(height-rule.ref)<=.03*rule.ref,file+' stature '+height+' vs Walk0 '+rule.ref);
     }
   }
   const px=Buffer.from(frame.data);
   if(i)assert.ok(!frames.at(-1).equals(px),file+' identical consecutive frames');
   frames.push(px);checked++;
 }
 if(rule.loop)assert.ok(!frames.at(-1).equals(frames[0]),name+' identical loop endpoints');
}
assert.ok(checked);
console.log(checked+' animation frames checked');
