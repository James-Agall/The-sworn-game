import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-library/',out=root+'client/public/paper-doll/hero-library/';
mkdirSync(out+'bodies',{recursive:true});
const median=a=>a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)];
const records={cell:[256,240],standingHeight:89,seatedHeight:89,footGround:163,mountedBoot:166,completeBodies:true,families:{}};
function clean(im,mounted=false){for(let k=0;k<im.data.length;k+=4){const[r,g,b,a]=im.data.subarray(k,k+4);if(a<100||(mounted&&((g>r+25&&b>r+25)||(r<100&&g>r*1.4&&b<r*.8)||(r>180&&b>180&&g<100))))im.data.fill(0,k,k+4);else if(a>=250)im.data[k+3]=255;}return im;}
function cell(source,f){const x=Math.round(f%4*source.w/4),y=Math.round(Math.floor(f/4)*source.h/3);return clean(crop(source,x,y,Math.round((f%4+1)*source.w/4)-x,Math.round((Math.floor(f/4)+1)*source.h/3)-y));}
for(const mode of ['foot','mounted'])for(const family of (mode==='foot'?['a','b','c','d','e']:['a','b','c'])){
  let baseSource=readPNG(src+`${mode}-${family}0${mode==='foot'&&family==='d'?'-clean':''}.png`);
  const baseCells=Array.from({length:12},(_,f)=>clean(cell(baseSource,f),mode==='mounted'));
  const refIndices=['a','c'].includes(family)?[0,1,2,3,4]:[0];
  const referenceHeight=median(refIndices.map(f=>bounds(baseCells[f]).h));
  const nativeScale=89/referenceHeight;
  for(let tier=0;tier<4;tier++){
    const id=`${mode}-${family}${tier}`,source=readPNG(src+id+(mode==='foot'&&family==='d'&&tier===0?'-clean':'')+'.png');
    const scale=nativeScale*baseSource.h/source.h,atlas=blank(3072,240),poses=[];
    const contact=grass(1280,720);
    for(let f=0;f<12;f++){
      const im=clean(cell(source,f),mode==='mounted'),b=bounds(im),xs=[];
      const hh=referenceHeight*source.h/baseSource.h;
      // Root is an occupied hip band, not the width of the swinging arms.
      for(let y=Math.round(b.y+b.h-hh*.32);y<Math.round(b.y+b.h-hh*.23);y++)for(let x=b.x;x<b.x+b.w;x++)if(im.data[(y*im.w+x)*4+3]>180)xs.push(x);
      if(!xs.length)throw Error('Missing root '+id+f);
      const hip=median(xs),small=clean(resize(crop(im,b.x,b.y,b.w,b.h),Math.round(b.w*scale),Math.round(b.h*scale))),body=blank(256,240),ground=mode==='foot'?163:166;
      const tx=120-Math.round((hip-b.x)*scale),ty=ground+1-small.h;
      over(body,small,tx,ty);const bb=bounds(body);
      writePNG(out+`bodies/${id}-${f}.png`,body);over(atlas,body,f*256,0);
      poses.push({frame:f,sourceBounds:b,scale,translation:[tx,ty],rootX:120,ground,bounds:bb});
      const view=crop(body,56,40,160,120);
      // Numbered coordinate grid is review-only, never stored in a sprite.
      for(let y=0;y<120;y++)for(let x=0;x<160;x++)if((x+56)%10===0||(y+40)%10===0){const k=(y*160+x)*4;if(!view.data[k+3])view.data.set([75,97,55,120],k);}
      over(contact,resize(view,320,240,false),f%4*320,Math.floor(f/4)*240);
    }
    writePNG(out+`bodies/${id}.png`,atlas);records.families[id]={referenceHeight,uniformScale:scale,poses};
    writePNG(root+`docs/paper-doll/sheets/library-body-${id}.png`,contact);
  }
}
writeFileSync(out+'bodies.json',JSON.stringify(records,null,2)+'\n');
console.log(JSON.stringify(Object.fromEntries(Object.entries(records.families).map(([id,v])=>[id,{scale:v.uniformScale,heights:v.poses.map(p=>p.bounds.h)}]))));
