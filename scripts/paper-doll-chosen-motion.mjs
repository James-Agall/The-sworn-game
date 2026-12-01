import{readFileSync,writeFileSync,mkdirSync}from'node:fs';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
import{readPNG,writePNG}from'./lib/png.mjs';import{blank,bounds,crop,resize,over,grass}from'./lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/chosen-motion/',out=root+'client/public/paper-doll/chosen-motion/';mkdirSync(out,{recursive:true});
const labels=['Unarmoured','Mail shirt · no helmet','Reinforced mail','Full plate'];
const clips={idle:{frames:[0,1],ms:[600,600]},walk:{frames:[2,3,4,5,6,7],ms:[110,95,95,110,95,95]},attack:{frames:[8,9,10,11,12,13,0],ms:[140,110,90,60,100,100,200]},hurt:{frames:[0,14,15,0],ms:[300,100,200,200]}};
const names=['idle','breath','walk-contact-near','walk-pass-near','walk-extend-far','walk-contact-far','walk-pass-far','walk-extend-near','attack-ready','attack-drawback','attack-windup','attack-contact','attack-follow-through','attack-recover','hurt-impact','hurt-recover'];
function clean(im){for(let k=0;k<im.data.length;k+=4){if(im.data[k+3]<100)im.data.fill(0,k,k+4);else if(im.data[k+3]>=250)im.data[k+3]=255;}return im;}
function split(source,f){const x=Math.round(f%4*source.w/4),y=Math.round(Math.floor(f/4)*source.h/4);const raw=crop(source,x,y,Math.round((f%4+1)*source.w/4)-x,Math.round((Math.floor(f/4)+1)*source.h/4)-y),padded=blank(raw.w+4,raw.h+4);over(padded,raw,2,2);return clean(padded);}
const sources=Array.from({length:4},(_,t)=>readPNG(src+`tier${t}-motion${t===0?'-fixed':''}.png`)),baseCells=Array.from({length:16},(_,f)=>split(sources[0],f)),baseBoxes=baseCells.map(bounds),heights=baseBoxes.slice(0,8).map(b=>b.h).sort((a,b)=>a-b),referenceHeight=(heights[3]+heights[4])/2,nativeScale=36/referenceHeight;
function median(xs){xs.sort((a,b)=>a-b);return xs[Math.floor(xs.length/2)];}
function baseRoot(im,b){const xs=[];for(let y=Math.round(b.y+b.h-referenceHeight*.30);y<b.y+b.h-referenceHeight*.21;y++)for(let x=Math.round(b.x+b.w*.3);x<b.x+b.w*.65;x++){const k=(y*im.w+x)*4,[r,g,blue,a]=im.data.subarray(k,k+4);if(a>160&&r>g+7&&g>blue+3&&r<190)xs.push(x);}if(xs.length<5)throw Error('No trouser root');return median(xs);}
const roots=baseCells.map((im,f)=>baseRoot(im,baseBoxes[f]));
const manifest={version:1,status:'motion-review-draft',style:'chosen option 1, coarse flat cartoon pixels',scope:'on-foot sword and round shield',cell:[64,64],columns:4,ground:[30,51],referenceHeight,nativeScale,standingPixels:36,completeBodyArtwork:true,labels,clips,poseNames:names,tiers:[],approval:JSON.parse(readFileSync(src+'approval.json'))};
for(let tier=0;tier<4;tier++){
 const source=sources[tier],scale=nativeScale*sources[0].h/source.h,atlas=blank(256,256),poses=[],contact=grass(1024,1024);
 for(let f=0;f<16;f++){
  const im=split(source,f),b=bounds(im),xRatio=source.w/sources[0].w,refRoot=roots[f]*xRatio,ys=(baseBoxes[f].y+baseBoxes[f].h)*source.h/sources[0].h,hh=referenceHeight*source.h/sources[0].h,xs=[];
  // Register the whole drawing at the hip band, constrained to the template's
  // central body. This never searches/reconstructs skin, heads or body parts.
  for(let y=Math.round(ys-hh*.30);y<ys-hh*.21;y++)for(let x=Math.round(refRoot-2.8/scale);x<=refRoot+2.8/scale;x++)if(x>=0&&x<im.w&&y>=0&&y<im.h&&im.data[(y*im.w+x)*4+3]>180)xs.push(x);
  const measured=xs.length?median(xs):refRoot,rootX=tier===0?roots[f]:Math.max(refRoot-1.5/scale,Math.min(refRoot+1.5/scale,measured)),figure=clean(resize(crop(im,b.x,b.y,b.w,b.h),Math.round(b.w*scale),Math.round(b.h*scale),false)),cell=blank(64,64),tx=30-Math.round((rootX-b.x)*scale),ty=52-figure.h;
  over(cell,figure,tx,ty);const bb=bounds(cell);if(bb.y+bb.h-1!==51)throw Error('Ground mismatch '+tier+'/'+f);if(bb.x<1||bb.y<1||bb.x+bb.w>63)throw Error('Clipped art '+tier+'/'+f);
  writePNG(out+`tier${tier}-${f}.png`,cell);over(atlas,cell,f%4*64,Math.floor(f/4)*64);over(contact,resize(cell,256,256,false),f%4*256,Math.floor(f/4)*256);
  let crimson=0;for(let k=0;k<cell.data.length;k+=4){const[r,g,blue,a]=cell.data.subarray(k,k+4);if(a>100&&r>85&&g<60&&blue>30&&blue>g*.8&&r>g*2.1&&r>blue*1.4)crimson++;}
  poses.push({frame:f,name:names[f],sourceBounds:b,scale,translation:[tx,ty],sourceRoot:rootX,groundY:51,bounds:bb,crimsonPixels:crimson});
 }
 writePNG(out+`tier${tier}.png`,atlas);writePNG(root+`docs/paper-doll/sheets/chosen-motion-tier${tier}.png`,contact);
 // Retain the exact source idle separately; animation rows are newly authored
 // complete drawings, not claimed to be byte-identical AI edits.
 const reference=clean(readPNG(src+`tier${tier}-idle-source.png`)),b=bounds(reference),small=resize(crop(reference,b.x,b.y,b.w,b.h),Math.round(b.w*36/b.h),36,false),ref=blank(64,64);over(ref,small,32-Math.round(small.w/2),16);writePNG(out+`reference-tier${tier}.png`,ref);
 manifest.tiers.push({tier,label:labels[tier],atlas:`tier${tier}.png`,frames:16,uniformScale:scale,poses,sourceSha256:createHash('sha256').update(readFileSync(src+`tier${tier}-motion${tier===0?'-fixed':''}.png`)).digest('hex')});
}
writeFileSync(out+'animation.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({outfits:4,poses:64,referenceHeight,nativeScale,groundY:51,heights:manifest.tiers.map(t=>t.poses.map(p=>p.bounds.h)),crimson:manifest.tiers.map(t=>t.poses.map(p=>p.crimsonPixels))}));
