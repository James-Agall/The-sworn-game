// P1 diagnostic, not an approved base-body generator. No runtime files are written.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {cell,blank,harvestSword,cleanSword,CW,CH} from './lib/paper-doll-measure.mjs';
import {writePNG} from './lib/png.mjs';
import {placeTool} from './lib/place-tool.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const source=root+'client/public/paper-doll/legacy/',out=root+'art-sources/paper-doll/p1-audit/',docs=root+'docs/paper-doll/sheets/';
mkdirSync(out,{recursive:true});mkdirSync(docs,{recursive:true});
const template=JSON.parse(readFileSync(source+'template.json','utf8')),sword=harvestSword(0),frames=[];
const bg=[111,141,78];
function canvas(w,h){const data=new Uint8Array(w*h*4);for(let i=0;i<w*h;i++)data.set([...bg,255],i*4);return{w,h,data};}
function draw(dst,img,dx,dy,scale,roi={x:60,y:35,w:140,h:140}){for(let yy=0;yy<Math.round(roi.h*scale);yy++)for(let xx=0;xx<Math.round(roi.w*scale);xx++){const x=roi.x+Math.min(roi.w-1,Math.floor(xx/scale)),y=roi.y+Math.min(roi.h-1,Math.floor(yy/scale)),s=(y*img.w+x)*4,d=((dy+yy)*dst.w+dx+xx)*4,a=img.data[s+3]/255;for(let k=0;k<3;k++)dst.data[d+k]=Math.round(img.data[s+k]*a+dst.data[d+k]*(1-a));}}
const sheet=canvas(1140,10*584),game=canvas(260,10*135);
for(let f=0;f<10;f++){
 const original=cell(0,0,f),candidate={...original,data:original.data.slice()},m=template.frames.sword[f].tiers[0];
 const found={pivot:m.handFront,angle:m.handAngle,flip:m.handFlip,scale:m.handScale};cleanSword([candidate],original,sword,found);
 const footprint=blank();placeTool(footprint,sword.img,sword.pivot,found.pivot,found.angle,found.flip,found.scale);
 const mask=new Uint8Array(CW*CH);
 for(let y=0;y<CH;y++)for(let x=0;x<CW;x++){if(footprint.data[(y*CW+x)*4+3]<40)continue;for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<CW&&yy<CH)mask[yy*CW+xx]=1;}}
 let union=0,intersection=0,changed=0,eligible=0,residual=0;
 for(let i=0;i<CW*CH;i++){
  const k=i*4,a=original.data[k+3]>128,b=candidate.data[k+3]>128,same=original.data.subarray(k,k+4).every((v,j)=>v===candidate.data[k+j]);
  if(!mask[i]){if(a||b){union++;if(a&&b)intersection++;}if(a){eligible++;if(!same)changed++;}}
  else if(a&&b&&same){const p=candidate.data.subarray(k,k+3),sat=Math.max(...p)-Math.min(...p),lum=p[0]*.3+p[1]*.59+p[2]*.11;if(sat<48&&lum>95)residual++;}
 }
 const item={family:'sword',frame:f,weaponHand:found,outsideMaskIoU:union?intersection/union:1,changedOutsideMask:changed,changedOutsideFraction:eligible?changed/eligible:0,residualBladeCandidates:residual};frames.push(item);
 writePNG(out+`sword-${f}-original.png`,original);writePNG(out+`sword-${f}-candidate.png`,candidate);const maskImage=blank();for(let i=0;i<mask.length;i++)if(mask[i])maskImage.data.set([255,255,255,255],i*4);writePNG(out+`sword-${f}-mask.png`,maskImage);
 draw(sheet,original,4,f*584+4,4);draw(sheet,candidate,576,f*584+4,4);
 // 89px body -> 25px, then 3x nearest, matching the handover's in-game comparison convention.
 for(const[im,x]of [[original,4],[candidate,132]]){const tiny=canvas(40,40);draw(tiny,im,0,0,25/89);draw(game,tiny,x,f*135+4,3,{x:0,y:0,w:40,h:40});}
}
const report={phase:'P1',scope:'Ten sword frames only; the remaining sixty frames have not been cleaned.',source:'armour-0-foot.png',mask:'Measured WIP sword footprint expanded by 3px; requires visual confirmation.',minimumOutsideMaskIoU:Math.min(...frames.map(f=>f.outsideMaskIoU)),numericIoUPasses:frames.filter(f=>f.outsideMaskIoU>=.98).length,visualApproval:'NOT APPROVED; diagnostic only',frames};
writeFileSync(out+'report.json',JSON.stringify(report,null,2)+'\n');writeFileSync(docs+'P1-sword-audit.json',JSON.stringify(report,null,2)+'\n');
writePNG(docs+'P1-sword-audit-4x.png',sheet);writePNG(docs+'P1-sword-audit-ingame.png',game);
console.log(JSON.stringify({frames:frames.length,minIoU:report.minimumOutsideMaskIoU,numericPass:report.numericIoUPasses,residual:frames.map(f=>f.residualBladeCandidates)}));
