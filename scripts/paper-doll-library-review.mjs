import{readFileSync,writeFileSync,mkdirSync}from'node:fs';import{fileURLToPath}from'node:url';
import{readPNG,writePNG}from'./lib/png.mjs';import{blank,crop,resize,over,grass}from'./lib/paper-doll-master-image.mjs';import{writeAPNG}from'./lib/paper-doll-apng.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),out=root+'client/public/paper-doll/hero-library/',manifest=JSON.parse(readFileSync(out+'manifest.json')),png={};
for(const id of Object.keys(manifest.bodyFits))png['bodies/'+id]='data:image/png;base64,'+readFileSync(out+'bodies/'+id+'.png').toString('base64');
for(const coat of manifest.coats)png['horse-'+coat]='data:image/png;base64,'+readFileSync(out+'horse-'+coat+'.png').toString('base64');
for(const id of Object.keys(manifest.items))png['items/'+id]='data:image/png;base64,'+readFileSync(out+'items/'+id+'.png').toString('base64');
const compositor=readFileSync(root+'scripts/lib/paper-doll-library-compose.mjs','utf8').replace('export function','function');
const template=readFileSync(root+'scripts/templates/paper-doll-library.html','utf8'),html=template.replace('__COMPOSITOR__',()=>compositor).replace('__DATA__',()=>JSON.stringify({manifest,png}));
writeFileSync(root+'client/public/paper-doll-library.html',html);
const cache=new Map(),read=p=>{if(!cache.has(p))cache.set(p,readPNG(out+p+'.png'));return cache.get(p);};
function at(clip,ms){const duration=clip.ms.reduce((a,b)=>a+b,0);let t=ms%duration,j=0;while(j<clip.ms.length-1&&t>=clip.ms[j])t-=clip.ms[j++];return clip.frames[j];}
for(const[name,item]of [['combat','sword'],['tools','pick']]){
 const frames=[];
 for(let f=0;f<80;f++){
  const sheet=grass(1280,512),phase=f<32?'walk':f<68?'action':'hurt',ms=(f<32?f:f<68?f-32:f-68)*50;
  for(let tier=0;tier<4;tier++)for(const mode of ['foot','mounted']){
   const shield=name==='combat',set=manifest.sets[`${mode}-t${tier}-${item}${shield?'-shield':''}`],clip=mode==='mounted'&&name==='tools'&&phase==='action'?'walk':phase,idx=at(set.clips[clip],ms),fr=set.frames[idx],im=blank(320,256);
   if(mode==='mounted')over(im,read('horse-bay-'+fr.horseFrame),32,0);over(im,crop(read(set.atlas.slice(0,-4)),idx%4*320,Math.floor(idx/4)*256,320,256),0,0);over(sheet,im,tier*320,mode==='foot'?0:256);
  }
  frames.push(sheet);
 }
 writeAPNG(root+`docs/paper-doll/sheets/library-${name}-motion.png`,frames,50);
}
console.log('Standalone player and two 80-frame lossless motion previews built.');
