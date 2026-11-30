import{readFileSync,writeFileSync,mkdirSync,copyFileSync}from'node:fs';
import{fileURLToPath}from'node:url';
import{readPNG,writePNG}from'./lib/png.mjs';
import{blank,crop,resize,over,grass}from'./lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),src=root+'art-sources/paper-doll/hero-library/',out=root+'client/public/paper-doll/hero-library/items/';mkdirSync(out,{recursive:true});
function box(im){let l=im.w,t=im.h,r=-1,b=-1;for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)if(im.data[(y*im.w+x)*4+3]){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}if(r<l)throw Error('Empty item');return{x:l,y:t,w:r-l+1,h:b-t+1};}
const spec={spear:[105,'w',20,.5],club:[40,'w',9,.5],mace:[42,'w',9,.5],staff:[85,'w',25,.5],bow:[60,'h',.78,.5],arrow:[56,'w',2,.5],hoe:[63,'w',16,.19],pick:[62,'w',16,.5],toolAxe:[55,'w',15,.34],scythe:[70,'w',16,.32],wateringCan:[22,'h',.24,.03],seeds:[23,'h',.18,.17],milkPail:[27,'h',.5,.035],manure:[24,'h',.18,.18],shears:[30,'w',6,.5],shieldWood:[41,'h',.5,.5],shieldIron:[41,'h',.5,.5],shieldSteel:[41,'h',.5,.5]};
const meta={};
for(const[id,[size,axis,px,py]]of Object.entries(spec)){
 const source=readPNG(src+`item-${id==='bow'?'bow-edit':id}.png`),count=id==='shears'?2:1;
 for(let f=0;f<count;f++){
  const im=crop(source,Math.round(f*source.w/count),0,Math.round(source.w/count),source.h);
  // Select the solid cutout, dropping the generator's diffuse edge halo.
  for(let k=0;k<im.data.length;k+=4){if(im.data[k+3]<220)im.data.fill(0,k,k+4);else im.data[k+3]=255;}
  const b=box(im),factor=size/(axis==='h'?b.h:b.w),small=resize(crop(im,b.x,b.y,b.w,b.h),Math.round(b.w*factor),(id==='pick'?28:Math.round(b.h*factor))),piece=blank(small.w+4,small.h+4);
  for(let k=0;k<small.data.length;k+=4){if(small.data[k+3]<80)small.data.fill(0,k,k+4);else if(small.data[k+3]>220)small.data[k+3]=255;}
  over(piece,small,2,2);const key=id+(count>1?f:'');
  meta[key]={pivot:[2+(px<1?px*small.w:px),2+py*small.h],size:[piece.w,piece.h],sourceBounds:b,source:`item-${id==='bow'?'bow-edit':id}.png`,axis};writePNG(out+key+'.png',piece);
 }
}
for(const id of ['sword','axe']){copyFileSync(root+`client/public/paper-doll/weapon-swap/${id}-piece.png`,out+id+'.png');const old=JSON.parse(readFileSync(root+'client/public/paper-doll/weapon-swap/template.json')).weapons[id];meta[id]={...old,source:'accepted weapon-swap/'+id+'-piece.png'};}
// Extend only the spear's straight wood; retain its iron head at the same size.
const spear=readPNG(out+'spear.png'),pike=blank(spear.w+30,spear.h);over(pike,crop(spear,0,0,37,spear.h),0,0);over(pike,resize(crop(spear,37,0,20,spear.h),50,spear.h,false),37,0);over(pike,crop(spear,57,0,spear.w-57,spear.h),87,0);writePNG(out+'pike.png',pike);meta.pike={...meta.spear,size:[pike.w,pike.h],source:'spear: middle wood lengthened 30px'};
// String nocks refer to the wooden tip centres, in the native piece.
meta.bow.nocks=[[3,4],[3,60]];
writeFileSync(out+'items.json',JSON.stringify(meta,null,2)+'\n');
const sheet=grass(1024,Math.ceil(Object.keys(meta).length/4)*160);let i=0;for(const id of Object.keys(meta)){const im=readPNG(out+id+'.png');over(sheet,resize(im,im.w*2,im.h*2,false),i%4*256+10,Math.floor(i/4)*160+10);i++;}writePNG(root+'docs/paper-doll/sheets/library-equipment.png',sheet);
console.log(JSON.stringify(meta));
