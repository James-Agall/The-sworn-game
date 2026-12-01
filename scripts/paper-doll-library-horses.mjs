import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-library/',out=root+'client/public/paper-doll/hero-library/';mkdirSync(out,{recursive:true});
const base=readPNG(src+'horse-bay-clean.png'),cw=base.w/4,ch=base.h/2;
const first=crop(base,0,0,Math.round(cw),Math.round(ch)),bb=bounds(first),scale=110/bb.h,horseData={};
for(const coat of ['bay','chestnut','black','grey','palomino']){
  const file=src+(coat==='bay'?'horse-bay-clean':'horse-'+coat)+'.png';if(!existsSync(file))continue;
  const image=readPNG(file),atlas=blank(2048,240),cells=[],anchors=[];
  for(let f=0;f<8;f++){
    const x0=Math.round(f%4*image.w/4),x1=Math.round((f%4+1)*image.w/4),y0=Math.round(Math.floor(f/4)*image.h/2),y1=Math.round((Math.floor(f/4)+1)*image.h/2);
    const im=crop(image,x0,y0,x1-x0,y1-y0);
    for(let k=0;k<im.data.length;k+=4){const[r,g,b,a]=im.data.subarray(k,k+4);if(a<64||(r>220&&g<70&&b<70&&a<220))im.data[k+3]=0;else if(a>=250)im.data[k+3]=255;}
    const b=bounds(im),factor=scale*base.h/image.h,seat=[im.w*.5,im.h*.335],ground=b.y+b.h-1,px=120-Math.round(seat[0]*factor),sourcePy=211-Math.round(ground*factor),horse=blank(256,240),small=resize(im,Math.round(im.w*factor),Math.round(im.h*factor));
    const sb=bounds(small),py=211-(sb.y+sb.h-1);over(horse,small,px,py);writePNG(out+`horse-${coat}-${f}.png`,horse);over(atlas,horse,f*256,0);cells.push(horse);anchors.push({seat:[120,py+seat[1]*factor],ground:211});
  }
  writePNG(out+`horse-${coat}.png`,atlas);horseData[coat]={frames:8,anchors};
  if(coat==='bay'){
    const guide=blank(2048,1440),map=[0,1,2,3,4,5,5,5,5,5,0,6];
    for(let f=0;f<12;f++){
      const horse=cells[map[f]],cyan=blank(256,240);
      for(let k=0;k<horse.data.length;k+=4)if(horse.data[k+3]>32)cyan.data.set([0,255,255,255],k);
      // Registration dot marks the saddle; the artist covers it with the pelvis.
      const sy=Math.round(anchors[map[f]].seat[1]);for(let y=sy-2;y<=sy+2;y++)for(let x=118;x<=122;x++)cyan.data.set([255,0,255,255],(y*256+x)*4);
      over(guide,resize(cyan,512,480,false),f%4*512,Math.floor(f/4)*480);
    }
    writePNG(src+'mounted-guide.png',guide);
    const proof=grass(1024,480);for(let f=0;f<4;f++)over(proof,cells[f],f*256,0);writePNG(root+'docs/paper-doll/sheets/library-horse-scale.png',proof);
  }
}
writeFileSync(out+'horses.json',JSON.stringify({version:1,draft:true,cell:[256,240],scale,referenceHeight:bb.h,coats:horseData},null,2)+'\n');
console.log(JSON.stringify({horseScale:scale,height:110,coats:Object.keys(horseData),baySeat:horseData.bay.anchors[0].seat}));
