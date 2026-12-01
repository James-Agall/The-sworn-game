import {writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,bounds,crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
import {placeWeapon} from './lib/paper-doll-weapon-swap.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const source=root+'art-sources/paper-doll/weapon-swap/';
const out=root+'client/public/paper-doll/weapon-swap/';mkdirSync(out,{recursive:true});
// Area filtering preserves the new weapon's broad shading when reducing a large
// source to a few dozen logical pixels; four-point sampling misses thin edges.
function areaResize(im,w,h) {
  const result=blank(w,h),sx=im.w/w,sy=im.h/h;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    let alpha=0;const rgb=[0,0,0];
    for(let yy=Math.floor(y*sy);yy<Math.ceil((y+1)*sy);yy++)for(let xx=Math.floor(x*sx);xx<Math.ceil((x+1)*sx);xx++) {
      const weight=(Math.min(xx+1,(x+1)*sx)-Math.max(xx,x*sx))*(Math.min(yy+1,(y+1)*sy)-Math.max(yy,y*sy));
      if(xx<0||yy<0||xx>=im.w||yy>=im.h)continue;
      const k=(yy*im.w+xx)*4,a=im.data[k+3]*weight;alpha+=a;
      for(let c=0;c<3;c++)rgb[c]+=im.data[k+c]*a;
    }
    const k=(y*w+x)*4;
    if(alpha){for(let c=0;c<3;c++)result.data[k+c]=Math.round(rgb[c]/alpha);result.data[k+3]=Math.round(alpha/(sx*sy));}
  }
  return result;
}
function normalize(name,size,byHeight=false) {
  const image=readPNG(source+name+'-source.png'),box=bounds(image);
  const factor=size/(byHeight?box.h:box.w);
  const resample=byHeight?resize:areaResize;
  const result=resample(crop(image,box.x,box.y,box.w,box.h),Math.round(box.w*factor),Math.round(box.h*factor));
  // The source's solid interiors arrived at alpha 252–254. Make those opaque;
  // retain true transparent padding and the lower-alpha silhouette edge.
  for(let k=3;k<result.data.length;k+=4)if(result.data[k]>=250)result.data[k]=255;
  return{image:result,sourceBounds:box};
}
const body=normalize('base',89,true),base=blank(256,240);
over(base,body.image,120-Math.round(body.image.w/2),164-body.image.h);
writePNG(out+'body.png',base);
const hand=blank(256,240);
const spans={124:[100,105],125:[100,105],126:[100,106],127:[100,107],128:[100,108],129:[100,108],130:[100,108],131:[100,108],132:[101,107],133:[101,106]};
for(const [row,[left,right]]of Object.entries(spans))for(let x=left;x<=right;x++){const k=(+row*256+x)*4;hand.data.set(base.data.subarray(k,k+4),k);}
writePNG(out+'hand-foreground.png',hand);
const settings={sword:{x:104.5,y:130,angle:15,scale:1},axe:{x:104.5,y:130,angle:15,scale:1}};
const sword=normalize('sword',52);
// The generated handle was shorter than the drawn fist. Give the leather grip
// twelve logical pixels; retain the pommel, guard and blade at their own scale.
const fittedSword=blank(58,sword.image.h);
over(fittedSword,crop(sword.image,0,0,4,sword.image.h),0,0);
over(fittedSword,resize(crop(sword.image,4,0,6,sword.image.h),12,sword.image.h,false),4,0);
over(fittedSword,crop(sword.image,10,0,42,sword.image.h),16,0);
sword.image=fittedSword;
const gear={sword:{...sword,pivot:[10.3,5.5]},axe:{...normalize('axe',38),pivot:[9.5,3.8]}};
const preview=grass(1152,480),detail=grass(1152,384);
for(const [col,name]of ['none','sword','axe'].entries()) {
  const im=name==='none'?base:placeWeapon(base,gear[name],settings[name],hand);
  writePNG(out+name+'.png',im);
  over(preview,resize(crop(im,72,44,96,120),384,480,false),col*384,0);
  if(col>0)over(detail,resize(crop(im,92,118,48,32),576,384,false),(col-1)*576,0);
}
for(const[name,piece]of Object.entries(gear))writePNG(out+name+'-piece.png',piece.image);
const meta={version:1,draft:true,scope:'one fixed idle pose, sword and axe only',bodySource:'art-sources/paper-doll/weapon-swap/base-source.png',cell:[256,240],ground:[120,163],grip:[104.5,130],handSpans:spans,settings,weapons:Object.fromEntries(Object.entries(gear).map(([name,p])=>[name,{pivot:p.pivot,size:[p.image.w,p.image.h],sourceBounds:p.sourceBounds}])),limitations:['The weapon-ready body is a new image edit, not byte-identical to the approved complete sword pose.','Only one idle pose has been fitted; no attack, walk or mounted attachment is claimed.','Rotating an item does not animate the wrist or elbow.','Finger perspective and weapon foreshortening require additional pose-specific art.']};
writeFileSync(out+'template.json',JSON.stringify(meta,null,2)+'\n');
writePNG(root+'docs/paper-doll/sheets/weapon-swap-idle.png',preview);
writePNG(root+'docs/paper-doll/sheets/weapon-swap-grip.png',detail);
console.log('Built one intact body, sword and axe, with grip at '+meta.grip.join(', '));
