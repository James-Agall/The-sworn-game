import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
import {poseHands} from './lib/paper-doll-library-parameters.mjs';

const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-selected/',out=src+'registered/';
const handAdjustments=JSON.parse(readFileSync(src+'hand-adjustments.json'));
mkdirSync(out,{recursive:true});
const median=a=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)];
function clean(im){for(let k=0;k<im.data.length;k+=4){if(im.data[k+3]<100)im.data.fill(0,k,k+4);else if(im.data[k+3]>=250)im.data[k+3]=255;}return im;}
function split(source,f,cols,rows){const x=Math.round(f%cols*source.w/cols),y=Math.round(Math.floor(f/cols)*source.h/rows),raw=crop(source,x,y,Math.round((f%cols+1)*source.w/cols)-x,Math.round((Math.floor(f/cols)+1)*source.h/rows)-y),p=blank(raw.w+4,raw.h+4);over(p,raw,2,2);return clean(p);}
function register(cells,referenceFrames,ground){
 const boxes=cells.map(bounds),referenceHeight=median(referenceFrames.map(f=>boxes[f].h)),scale=89/referenceHeight;
 return {referenceHeight,scale,poses:cells.map((im,f)=>{const b=boxes[f],xs=[];
  for(let y=Math.round(b.y+b.h-referenceHeight*.32);y<b.y+b.h-referenceHeight*.23;y++)for(let x=b.x;x<b.x+b.w;x++)if(im.data[(y*im.w+x)*4+3]>180)xs.push(x);
  if(!xs.length)throw Error('No occupied hip band '+f);
  const hip=median(xs),small=clean(resize(crop(im,b.x,b.y,b.w,b.h),Math.round(b.w*scale),Math.round(b.h*scale))),image=blank(256,240),translation=[120-Math.round((hip-b.x)*scale),ground+1-small.h];
  over(image,small,...translation);const bb=bounds(image);if(bb.y+bb.h-1!==ground)throw Error('Ground '+f);
  return {image,sourceBounds:b,sourceHip:hip,translation,bounds:bb};
 })};
}
const result={version:1,standingHeight:89,cell:[256,240],families:{},selected:{}};
for(const mode of ['foot','mounted'])for(const family of mode==='foot'?['a','b','c','d','e']:['a','b','c']){
 const id=mode+'-'+family+'1',source=readPNG(src+id+'.png'),r=register(Array.from({length:12},(_,f)=>split(source,f,4,3)),['a','c'].includes(family)?[0,1,2,3,4]:[0],mode==='foot'?163:166),contact=grass(1024,720);
 const poses=r.poses.map((p,f)=>{writePNG(out+id+'-'+f+'.png',p.image);over(contact,crop(p.image,32,0,192,240),f%4*256+32,Math.floor(f/4)*240);const {image,...metadata}=p;return {...metadata,...poseHands(mode,family,0,f),...handAdjustments[id]?.[f],frame:f};});
 result.families[id]={uniformScale:r.scale,referenceHeight:r.referenceHeight,poses};writePNG(root+'docs/paper-doll/sheets/selected-'+id+'.png',contact);
}
// The supplied original is consumed directly as complete figures. Nothing is
// detached, erased or replaced; a single shared scale registers all ten poses.
const source=readPNG(src+'selected-reference.png'),selected=register(Array.from({length:10},(_,f)=>split(source,f,5,2)),[0,1,2,3,4,5],163),atlas=blank(2560,240);
result.selected={uniformScale:selected.scale,referenceHeight:selected.referenceHeight,poses:selected.poses.map((p,f)=>{writePNG(out+'selected-'+f+'.png',p.image);over(atlas,p.image,f*256,0);const {image,...metadata}=p;return {...metadata,frame:f};})};
writePNG(out+'selected.png',atlas);writeFileSync(src+'registration.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({mailPoses:96,selectedOriginalPoses:10,families:Object.fromEntries(Object.entries(result.families).map(([id,v])=>[id,{scale:v.uniformScale,heights:v.poses.map(p=>p.bounds.h)}])),selectedHeight:selected.referenceHeight,selectedScale:selected.scale}));
