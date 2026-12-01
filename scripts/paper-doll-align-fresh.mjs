// Fresh-art registration only: no weapon removal, masking or inpainting.
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),out=root+'client/public/paper-doll/fresh/',docs=root+'docs/paper-doll/sheets/';
mkdirSync(out,{recursive:true});mkdirSync(docs,{recursive:true});
const families=['sword','sword-shield','spear','spear-shield','axe','axe-shield','bow'],frames={},metrics=[];
const blank=(w,h)=>({w,h,data:new Uint8Array(w*h*4)});
function blit(dst,src,x,y){for(let yy=0;yy<src.h;yy++)for(let xx=0;xx<src.w;xx++){const d=((yy+y)*dst.w+xx+x)*4,s=(yy*src.w+xx)*4;if(xx+x>=0&&xx+x<dst.w&&yy+y>=0&&yy+y<dst.h)dst.data.set(src.data.subarray(s,s+4),d);}}
function resize(src,w,h){const dst=blank(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=(x+.5)*src.w/w-.5,sy=(y+.5)*src.h/h-.5,ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;let a=0,c=[0,0,0];for(const[dx,dy,weight]of [[0,0,(1-fx)*(1-fy)],[1,0,fx*(1-fy)],[0,1,(1-fx)*fy],[1,1,fx*fy]]){const xx=Math.max(0,Math.min(src.w-1,ix+dx)),yy=Math.max(0,Math.min(src.h-1,iy+dy)),k=(yy*src.w+xx)*4,al=src.data[k+3]*weight;a+=al;for(let j=0;j<3;j++)c[j]+=src.data[k+j]*al;}const k=(y*w+x)*4;if(a){for(let j=0;j<3;j++)dst.data[k+j]=Math.round(c[j]/a);dst.data[k+3]=Math.round(a);}}return dst;}
const median=a=>{a.sort((a,b)=>a-b);return a[Math.floor(a.length/2)];};
for(const family of families){const name=family==='sword'?'base-foot-unarmed-v1.png':`base-foot-${family}-v1.png`,file=root+'art-sources/paper-doll/generated/'+name;if(!existsSync(file))continue;const src=readPNG(file),atlas=blank(2560,240);frames[family]=[];
 for(let f=0;f<10;f++){const col=f%5,row=Math.floor(f/5),x0=Math.round(col*src.w/5),x1=Math.round((col+1)*src.w/5),y0=Math.round(row*src.h/2),y1=Math.round((row+1)*src.h/2);let left=x1,right=x0,top=y1,bottom=y0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(src.data[(y*src.w+x)*4+3]>16){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}if(right<left)throw Error(`${family} frame ${f} empty`);
  if(left<=x0||right>=x1-1||top<=y0||bottom>=y1-1)throw Error(`${family} frame ${f} touches grid edge`);
  const crop=blank(right-left+1,bottom-top+1);for(let y=0;y<crop.h;y++)for(let x=0;x<crop.w;x++)crop.data.set(src.data.subarray(((top+y)*src.w+left+x)*4,((top+y)*src.w+left+x)*4+4),(y*crop.w+x)*4);
  // Hair crown, rather than highest limb, keeps overhead attacks at the same body scale.
  const mask=new Uint8Array(crop.w*crop.h);for(let y=0;y<crop.h*.38;y++)for(let x=0;x<crop.w;x++){const k=(y*crop.w+x)*4,[r,g,b,a]=crop.data.subarray(k,k+4);if(a>128&&r>g+8&&g>b+3&&r<180)mask[y*crop.w+x]=1;}
  let crown=0,largest=0;for(let seed=0;seed<mask.length;seed++){if(!mask[seed])continue;const queue=[seed];mask[seed]=0;let firstY=crop.h;for(let q=0;q<queue.length;q++){const k=queue[q],x=k%crop.w,y=Math.floor(k/crop.w);firstY=Math.min(firstY,y);for(const n of [x>0?k-1:-1,x<crop.w-1?k+1:-1,y>0?k-crop.w:-1,y<crop.h-1?k+crop.w:-1])if(n>=0&&mask[n]){mask[n]=0;queue.push(n);}}if(queue.length>largest){largest=queue.length;crown=firstY;}}
  const scale=88/(crop.h-1-crown),body=resize(crop,Math.round(crop.w*scale),Math.round((crop.h-1)*scale)+1),crownY=Math.round(crown*scale),xs=[];for(let y=crownY+45;y<=crownY+57;y++)for(let x=0;x<body.w;x++)if(body.data[(y*body.w+x)*4+3]>128)xs.push(x);const hipX=median(xs),dx=120-hipX,dy=164-body.h,frame=blank(256,240);blit(frame,body,dx,dy);blit(atlas,frame,f*256,0);writePNG(out+`${family}-${f}.png`,frame);
  const anchor=(x,y,rot=0)=>({x,y,rot});frames[family].push({frame:f,neck:anchor(120,103),chest:{...anchor(120,106),lean:'upright'},hip:{x:120,y:126},shoulder:anchor(127,108),weaponHand:{...anchor(f===6?147:f===7?153:108,f===6?97:f===7?114:132,f===6?-70:f===7?0:35),flip:false,behind:false},offHand:{...anchor(136,128),flip:false,behind:true},hide:[]});
  metrics.push({family,frame:f,source:{left,top,right,bottom,crown:top+crown},scaledSize:[body.w,body.h],placement:[dx,dy],crownY:dy+crownY,groundY:163,hipX:120,alphaBoundsWithinCell:dx>0&&dx+body.w<256&&dy>0&&dy+body.h<240});
 }writePNG(out+`${family}.png`,atlas);
}
const names=Object.keys(frames),contact=blank(10*160,names.length*180);for(let i=0;i<contact.w*contact.h;i++)contact.data.set([111,141,78,255],i*4);
for(let r=0;r<names.length;r++)for(let f=0;f<10;f++){const im=readPNG(out+`${names[r]}-${f}.png`);for(let y=0;y<160;y++)for(let x=0;x<160;x++){const sx=40+Math.floor(x/1.1),sy=35+Math.floor(y/1.1),s=(sy*256+sx)*4,d=((r*180+y)*contact.w+f*160+x)*4,a=im.data[s+3]/255;for(let c=0;c<3;c++)contact.data[d+c]=Math.round(im.data[s+c]*a+contact.data[d+c]*(1-a));}}
writePNG(docs+'fresh-base-aligned.png',contact);
const template={version:2,draft:true,cell:[256,240],ground:[120,163],facing:'right',clips:{idle:[0,1],walk:[2,3,4,5],attack:[6,7,8],hurt:[9]},families:names,sizeClass:{skull:26,chest:22,sword:42,axe:44,spear:92,bow:60,shield:34},layerOrder:['cloak','offItemBack','body','chest','belt','pauldron','head','hair','helmet','hairBelowRim','weaponBack','weapon','handCover','offItemFront','fx'],frames,mounted:{},notes:'Fresh artwork. Registration is measured; anatomical anchors are editable first-pass guides, not frozen or approved. No runtime integration.'};
writeFileSync(out+'template.json',JSON.stringify(template,null,2)+'\n');writeFileSync(docs+'fresh-base-registration.json',JSON.stringify({frames:metrics.length,metrics},null,2)+'\n');console.log(`Aligned ${metrics.length} fresh frames in ${names.length} families; ground y=163, height=89px.`);
