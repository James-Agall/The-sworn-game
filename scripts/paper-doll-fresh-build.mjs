// Review-only assets. Never writes to the runtime sprite atlas.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {placeTool} from './lib/place-tool.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/fresh/',docs=root+'docs/paper-doll/sheets/';
const blank=(w,h)=>({w,h,data:new Uint8Array(w*h*4)});
function bounds(im,threshold=16){let l=im.w,t=im.h,r=-1,b=-1;for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.data[(y*im.w+x)*4+3]>threshold){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}if(r<l)throw Error('Empty art');return[l,t,r-l+1,b-t+1];}
function crop(im,x,y,w,h){const out=blank(w,h);for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){if(xx+x>=0&&xx+x<im.w&&yy+y>=0&&yy+y<im.h)out.data.set(im.data.subarray(((yy+y)*im.w+xx+x)*4,((yy+y)*im.w+xx+x)*4+4),(yy*w+xx)*4);}return out;}
function resize(im,w,h,smooth=true){const out=blank(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=(x+.5)*im.w/w-.5,sy=(y+.5)*im.h/h-.5;if(!smooth){const xx=Math.max(0,Math.min(im.w-1,Math.round(sx))),yy=Math.max(0,Math.min(im.h-1,Math.round(sy)));out.data.set(im.data.subarray((yy*im.w+xx)*4,(yy*im.w+xx)*4+4),(y*w+x)*4);continue;}const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;let a=0,cs=[0,0,0];for(const[dx,dy,wt]of [[0,0,(1-fx)*(1-fy)],[1,0,fx*(1-fy)],[0,1,(1-fx)*fy],[1,1,fx*fy]]){const xx=Math.max(0,Math.min(im.w-1,ix+dx)),yy=Math.max(0,Math.min(im.h-1,iy+dy)),k=(yy*im.w+xx)*4,al=im.data[k+3]*wt;a+=al;for(let c=0;c<3;c++)cs[c]+=im.data[k+c]*al;}const k=(y*w+x)*4;if(a){for(let c=0;c<3;c++)out.data[k+c]=Math.round(cs[c]/a);out.data[k+3]=Math.round(a);}}return out;}
function over(dst,src,x,y){for(let yy=0;yy<src.h;yy++)for(let xx=0;xx<src.w;xx++){if(xx+x<0||xx+x>=dst.w||yy+y<0||yy+y>=dst.h)continue;const s=(yy*src.w+xx)*4,d=((yy+y)*dst.w+xx+x)*4,sa=src.data[s+3]/255,da=dst.data[d+3]/255,oa=sa+da*(1-sa);if(oa){for(let c=0;c<3;c++)dst.data[d+c]=Math.round((src.data[s+c]*sa+dst.data[d+c]*da*(1-sa))/oa);dst.data[d+3]=Math.round(oa*255);}}}
const grass=(w,h)=>{const im=blank(w,h);for(let k=0;k<im.data.length;k+=4)im.data.set([111,141,78,255],k);return im;};
mkdirSync(dir+'pieces/',{recursive:true});
const specs=[['sword-arming','weapon','sword',42,[.142,.50]],['axe-wood','weapon','axe',44,[.18,.27]],['spear-ash','weapon','spear',92,[.40,.50]],['bow-yew','weapon','bow',60,[.76,.51]],['shield-round','shield','shield',34,[.60,.50]],['head-h0-base','head','head',30,[.45,.98]]],pieces={};
for(const[id,kind,type,length,pivot]of specs){const path='art-sources/paper-doll/generated/'+id+'-v1.png',source=readPNG(root+path);
 // Transparent-image intake: discard low-alpha haze, not painted body/weapon pixels.
 for(let k=3;k<source.data.length;k+=4)if(source.data[k]<128)source.data[k]=0;
 const bb=bounds(source),cut=crop(source,...bb),scale=length/(type==='bow'||type==='shield'||type==='head'?cut.h:cut.w),im=resize(cut,Math.max(1,Math.round(cut.w*scale)),Math.max(1,Math.round(cut.h*scale)));
 const meta={id,kind,type,space:kind==='head'?'skull':'grip',size:[im.w,im.h],anchor:[+(pivot[0]*im.w).toFixed(2),+(pivot[1]*im.h).toFixed(2)],length,flags:[],variants:{},source:path,intake:{draft:true,warnings:['Placement and visual acceptance pending.'],alphaCutoff:128,sourceBounds:bb}};
 writePNG(dir+'pieces/'+id+'.png',im);writeFileSync(dir+'pieces/'+id+'.json',JSON.stringify(meta,null,2)+'\n');pieces[id]={im,...meta};
}
writeFileSync(dir+'pieces/index.json',JSON.stringify({draft:true,pieces:specs.map(([id])=>id)},null,2)+'\n');
const T=JSON.parse(readFileSync(dir+'template.json','utf8')),measures=JSON.parse(readFileSync(docs+'fresh-base-registration.json','utf8'));
const poses={
 sword:[[108,134,35,139,125],[108,133,32,139,124],[104,134,40,137,124],[118,134,30,137,124],[126,129,20,138,123],[118,133,30,136,124],[148,99,-125,108,130],[159,111,-15,110,128],[108,133,35,138,125],[105,135,50,143,126]],
 'sword-shield':[[108,134,35,133,119],[108,134,35,133,119],[105,134,40,133,119],[117,134,30,132,119],[126,127,20,134,120],[116,134,30,133,119],[146,99,-125,109,128],[157,124,0,111,126],[109,134,35,134,119],[107,136,50,141,122]],
 spear:[[105,128,0,140,126],[104,129,0,140,127],[102,130,0,140,127],[119,132,0,137,126],[128,129,0,141,126],[116,131,0,137,127],[103,124,-8,142,124],[158,112,0,106,129],[111,129,0,140,124],[104,134,12,143,130]],
 'spear-shield':[[108,134,0,134,119],[108,134,0,134,119],[105,134,0,134,119],[116,134,0,132,119],[126,129,0,135,119],[116,134,0,134,119],[104,132,0,135,119],[159,112,0,110,128],[109,134,0,135,119],[105,135,12,142,121]],
 axe:[[108,135,35,138,126],[108,134,35,138,126],[104,134,40,137,125],[116,134,30,137,124],[127,129,25,138,125],[116,134,30,136,124],[109,70,-150,145,113],[149,133,10,103,103],[108,134,35,139,126],[104,134,55,144,127]],
 'axe-shield':[[108,134,35,133,118],[108,134,35,133,118],[104,134,40,133,119],[116,134,30,132,120],[126,128,20,134,120],[115,134,30,133,119],[108,86,-145,136,115],[140,134,20,130,119],[109,134,35,133,119],[104,136,55,142,121]],
 bow:[[137,125,0,108,134],[138,124,0,108,134],[137,125,0,105,134],[137,124,0,117,134],[140,125,0,126,127],[136,124,0,116,134],[149,101,0,109,105],[161,111,0,115,111],[163,117,0,116,105],[143,129,12,106,132]]
};
// Snap each first-pass grip to nearby skin. Anchors remain editable in the review page.
function skin(im,x,y){const k=(y*im.w+x)*4,[r,g,b,a]=im.data.subarray(k,k+4);return a>160&&r>160&&r-g>22&&g-b>15;}
function snap(im,x,y){let nearest=null,distance=Infinity;for(let yy=y-14;yy<=y+14;yy++)for(let xx=x-14;xx<=x+14;xx++)if(xx>=0&&xx<256&&yy>=0&&yy<240&&skin(im,xx,yy)){const d=(xx-x)**2+(yy-y)**2;if(d<distance){distance=d;nearest=[xx,yy];}}if(!nearest)throw Error('No nearby skin for draft grip '+x+','+y);const [cx,cy]=nearest;let n=0,sx=0,sy=0;for(let yy=cy-3;yy<=cy+3;yy++)for(let xx=cx-3;xx<=cx+3;xx++)if(skin(im,xx,yy)){n++;sx+=xx;sy+=yy;}return[+(sx/n).toFixed(2),+(sy/n).toFixed(2)];}
const originals=[0,1,2,3,4,5,6],all=[],composed={};
for(let row=0;row<T.families.length;row++){const family=T.families[row],atlas=blank(2560,240),coverAtlas=blank(2560,240);composed[family]=[];
 for(let f=0;f<10;f++){const base=readPNG(dir+family+'-'+f+'.png'),frame=blank(256,240),a=T.frames[family][f],p=poses[family][f],wh=snap(base,p[0],p[1]),oh=snap(base,p[3],p[4]);a.neck={x:127,y:104,rot:f===9?-8:0};a.chest={x:124,y:106,rot:0,lean:f===9?'back':f===7?'forward':'upright'};a.shoulder={x:115,y:111,rot:0};a.weaponHand={x:wh[0],y:wh[1],rot:p[2],flip:false,behind:true};a.offHand={x:oh[0],y:oh[1],rot:0,flip:false,behind:false};
 const weapon=pieces[family.startsWith('sword')?'sword-arming':family.startsWith('spear')?'spear-ash':family.startsWith('axe')?'axe-wood':'bow-yew'];placeTool(frame,weapon.im,weapon.anchor,wh,p[2]);over(frame,base,0,0);
 if(family.endsWith('-shield')){const shield=pieces['shield-round'];placeTool(frame,shield.im,shield.anchor,oh,0);}
 const hand=blank(256,240);for(const pos of [wh,oh])for(let y=Math.floor(pos[1]-4);y<=pos[1]+4;y++)for(let x=Math.floor(pos[0]-4);x<=pos[0]+4;x++)if((x-pos[0])**2+(y-pos[1])**2<18&&skin(base,x,y)){const k=(y*256+x)*4;hand.data.set(base.data.subarray(k,k+4),k);}over(coverAtlas,hand,f*256,0);
 // Front shield is strapped to the arm; the fist stays behind it. Weapon already draws under its fist.
 over(atlas,frame,f*256,0);composed[family].push(frame);all.push({family,f,base,composite:frame,originalsRow:originals[row]});
 }writePNG(dir+family+'-equipped.png',atlas);writePNG(dir+family+'-handcovers.png',coverAtlas);
}
T.notes='Fresh bodies and separately drawn pieces. Baseline/crown measured; grips are skin-snapped first-pass guides. All art and anchors remain draft pending James review. Head is not yet removed from the base. No runtime integration.';T.pieces=specs.map(([id])=>id);T.review={baseApproved:false,skullApproved:false,templateFrozen:false};writeFileSync(dir+'template.json',JSON.stringify(T,null,2)+'\n');
// Original alongside the fresh body: left original, right new; row = family; column = frame.
const originalSheet=readPNG(root+'client/public/sprites/hero-npc/armour-0-foot.png');
for(const mode of ['4x','ingame']){const scale=mode==='4x'?4:25/89,smallW=Math.round(128*scale),smallH=Math.round(144*scale),factor=mode==='4x'?1:3,w=smallW*factor,h=smallH*factor,contact=grass(w*20,h*7);
 for(let row=0;row<7;row++)for(let f=0;f<10;f++){const item=all[row*10+f],orig=crop(originalSheet,f*256+64,item.originalsRow*240+40,128,144),fresh=crop(item.base,64,40,128,144);for(const[side,im]of [[0,orig],[1,fresh]]){let scaled=resize(im,smallW,smallH,mode!=='4x');if(factor===3)scaled=resize(scaled,smallW*3,smallH*3,false);over(contact,scaled,(f*2+side)*w,row*h);}}writePNG(docs+'fresh-base-compare-'+mode+'.png',contact);
}
const equipment=grass(6*200,280);for(let i=0;i<specs.length;i++){const piece=pieces[specs[i][0]],factor=piece.type==='spear'?1.7:3;over(equipment,resize(piece.im,Math.round(piece.im.w*factor),Math.round(piece.im.h*factor),false),i*200+20,40);}writePNG(docs+'fresh-pieces.png',equipment);
writePNG(docs+'spear-attack-review.png',resize(composed.spear[7],1024,960,false));
const headReview=grass(800,560),base=readPNG(dir+'sword-0.png'),head=pieces['head-h0-base'],headBody=crop(base,0,0,256,240);for(let y=0;y<104;y++)for(let x=98;x<153;x++)headBody.data[(y*256+x)*4+3]=0;placeTool(headBody,head.im,head.anchor,[127,104],0);over(headReview,resize(crop(base,80,64,96,112),384,448,false),0,0);over(headReview,resize(crop(headBody,80,64,96,112),384,448,false),400,0);for(const[im,x]of [[base,100],[headBody,500]])over(headReview,resize(resize(crop(im,80,64,96,112),27,31),81,93,false),x,450);writePNG(docs+'fresh-head-review.png',headReview);
// Dependency-free GIF: fixed 3/3/2 palette and bounded LZW runs. Clear before dictionary width grows.
function gif(path,ims,delay=14){const parts=[Buffer.from('GIF89a')],u16=n=>Buffer.from([n&255,n>>8]),w=ims[0].w,h=ims[0].h;parts.push(u16(w),u16(h),Buffer.from([0xf7,0,0]));const palette=Buffer.alloc(768);for(let i=0;i<256;i++){palette[i*3]=Math.round((i>>5)*255/7);palette[i*3+1]=Math.round(((i>>2)&7)*255/7);palette[i*3+2]=(i&3)*85;}parts.push(palette,Buffer.from([0x21,0xff,11]),Buffer.from('NETSCAPE2.0'),Buffer.from([3,1,0,0,0]));for(const im of ims){parts.push(Buffer.from([0x21,0xf9,4,4]),u16(delay),Buffer.from([0,0,0x2c]),u16(0),u16(0),u16(w),u16(h),Buffer.from([0,8]));const bytes=[];let bits=0,acc=0,n=0;const code=c=>{acc|=c<<bits;bits+=9;while(bits>=8){bytes.push(acc&255);acc>>>=8;bits-=8;}};code(256);for(let k=0;k<im.data.length;k+=4){if(n===200){code(256);n=0;}code(((im.data[k]>>5)<<5)|((im.data[k+1]>>5)<<2)|(im.data[k+2]>>6));n++;}code(257);if(bits)bytes.push(acc&255);const data=Buffer.from(bytes);for(let i=0;i<data.length;i+=255){const block=data.subarray(i,i+255);parts.push(Buffer.from([block.length]),block);}parts.push(Buffer.from([0]));}parts.push(Buffer.from([0x3b]));writeFileSync(path,Buffer.concat(parts));}
const animations=[];for(let t=0;t<12;t++){const im=grass(768,7*148);for(let row=0;row<7;row++){const family=T.families[row],sequences=[[0,1],[2,3,4,5],[6,7,7,8],[0,9,9,0]];for(let col=0;col<4;col++){const f=sequences[col][t%sequences[col].length],cell=crop(composed[family][f],32,48,200,136);over(im,resize(cell,192,131,false),col*192,row*148);}}animations.push(im);}gif(docs+'fresh-animation-review.gif',animations);
writePNG(dir+'head-review.png',headReview);
console.log('Built 6 draft pieces, 70 equipped previews, hand covers, comparison sheets and animated GIF.');
