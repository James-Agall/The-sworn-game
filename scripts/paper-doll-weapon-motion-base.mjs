import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),idle=root+'client/public/paper-doll/weapon-swap/',out=root+'client/public/paper-doll/weapon-motion/';
mkdirSync(out,{recursive:true});
const approval=JSON.parse(readFileSync(root+'art-sources/paper-doll/weapon-swap/approval.json'));
for(const[name,sha]of Object.entries(approval.files))if(createHash('sha256').update(readFileSync(idle+name)).digest('hex')!==sha)throw Error('Approved idle fitting changed: '+name);
const source=readPNG(root+'art-sources/paper-doll/weapon-motion/body-motion-source.png'),cells=[];
for(let f=0;f<12;f++) {
  const x0=Math.round((f%4)*source.w/4),x1=Math.round((f%4+1)*source.w/4),y0=Math.round(Math.floor(f/4)*source.h/3),y1=Math.round((Math.floor(f/4)+1)*source.h/3);
  const im=crop(source,x0,y0,x1-x0,y1-y0);
  for(let k=3;k<im.data.length;k+=4){if(im.data[k]<16)im.data[k]=0;else if(im.data[k]>=250)im.data[k]=255;}
  cells.push({image:im,box:bounds(im)});
}
const heights=cells.slice(1,5).map(c=>c.box.h).sort((a,b)=>a-b),referenceHeight=(heights[1]+heights[2])/2,scale=89/referenceHeight,records=[];
const contact=grass(4*384,3*480);
for(let f=0;f<12;f++) {
  let body;
  if(f===0){copyFileSync(idle+'body.png',out+'body-0.png');body=readPNG(idle+'body.png');records.push({frame:0,approvedIdle:true,groundY:163});}
  else {
    const{image:im,box:b}=cells[f],xs=[];
    for(let y=Math.floor(b.y+b.h-referenceHeight*.32);y<=b.y+b.h-referenceHeight*.22;y++)for(let x=b.x;x<b.x+b.w;x++){
      const k=(y*im.w+x)*4,[r,g,blue,a]=im.data.subarray(k,k+4);
      if(a>180&&r<170&&g<140&&blue<115&&r>g+5&&g>blue+3)xs.push(x);
    }
    if(xs.length<20)throw Error('Trouser registration absent for '+f);
    xs.sort((a,b)=>a-b);const hip=xs[Math.floor(xs.length/2)],figure=resize(crop(im,b.x,b.y,b.w,b.h),Math.round(b.w*scale),Math.round(b.h*scale));
    for(let k=3;k<figure.data.length;k+=4)if(figure.data[k]>=250)figure.data[k]=255;
    const x=120-Math.round((hip-b.x)*scale),y=164-figure.h;
    body=blank(256,240);over(body,figure,x,y);const registered=bounds(body);
    if(registered.y+registered.h-1!==163)throw Error('Ground mismatch '+f);
    writePNG(out+`body-${f}.png`,body);records.push({frame:f,sourceBounds:b,scale,translation:[x,y],groundY:163});
  }
  over(contact,resize(crop(body,72,44,96,120),384,480,false),f%4*384,Math.floor(f/4)*480);
}
writePNG(root+'docs/paper-doll/sheets/weapon-motion-bodies.png',contact);
writeFileSync(out+'registration.json',JSON.stringify({version:1,draft:true,cell:[256,240],referenceHeight,uniformScale:scale,records},null,2)+'\n');
console.log(JSON.stringify({poses:12,referenceHeight,uniformScale:scale,groundY:163,approvedIdleUnchanged:true}));
