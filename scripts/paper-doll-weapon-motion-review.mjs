import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG} from './lib/png.mjs';
import {crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';
import {writeAPNG} from './lib/paper-doll-apng.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/weapon-motion/',idle=root+'client/public/paper-doll/weapon-swap/',docs=root+'docs/paper-doll/sheets/';
const template=JSON.parse(readFileSync(dir+'template.json'));
const frames=Object.fromEntries(['sword','axe'].map(name=>[name,Array.from({length:12},(_,f)=>readPNG(dir+name+`-${f}.png`))]));
function at(clip,ms){let t=ms%clip.ms.reduce((a,b)=>a+b,0);for(let i=0;i<clip.frames.length;i++){if(t<clip.ms[i])return clip.frames[i];t-=clip.ms[i];}return clip.frames[0];}
const animation=[];
for(let n=0;n<64;n++){
  const im=grass(768,768);
  for(const[row,clip]of ['walk','attack'].entries())for(const[col,name]of ['sword','axe'].entries())over(im,resize(crop(frames[name][at(template.clips[clip],n*50)],64,40,128,128),384,384,false),col*384,row*384);
  animation.push(im);
}
writeAPNG(docs+'weapon-motion-preview.png',animation,50);
const game=grass(12*216,2*204);
for(let f=0;f<12;f++)for(const[row,name]of ['sword','axe'].entries())over(game,resize(resize(frames[name][f],72,68),216,204,false),f*216,row*204);
writePNG(docs+'weapon-motion-ingame.png',game);
const uri=path=>'data:image/png;base64,'+readFileSync(path).toString('base64');
const data={template,images:{body:uri(dir+'body-foot.png'),hand:uri(dir+'hand-foot.png'),sword:uri(idle+'sword-piece.png'),axe:uri(idle+'axe-piece.png')}};
const compositor=readFileSync(root+'scripts/lib/paper-doll-weapon-swap.mjs','utf8').replace('export function','function');
const html=readFileSync(root+'scripts/templates/paper-doll-weapon-motion.html','utf8').replace('__COMPOSITOR__',compositor).replace('__DATA__',JSON.stringify(data));
writeFileSync(root+'client/public/paper-doll-weapon-motion.html',html);
console.log('Built motion review and seamless 64-frame Walk / Attack APNG; sword left, axe right.');
