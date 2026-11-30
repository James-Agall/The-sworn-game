import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG,writePNG,encodePNG} from './lib/png.mjs';
import {crop,resize,over,grass} from './lib/paper-doll-master-image.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const fitted=root+'client/public/paper-doll/fitted/';
const master=root+'client/public/paper-doll/master/animation/';
const docs=root+'docs/paper-doll/sheets/';
const {clips}=JSON.parse(readFileSync(master+'animation.json'));
const originals=Array.from({length:12},(_,f)=>readPNG(master+`pose-${f}.png`));
const armoured=Array.from({length:12},(_,f)=>readPNG(fitted+`armoured-${f}.png`));
const idle=grass(768,480);
for(const [col,im] of [[0,originals[0]],[1,armoured[0]]])over(idle,resize(crop(im,72,44,96,120),384,480,false),col*384,0);
writePNG(docs+'fitted-jerkin-idle.png',idle);
const game=grass(12*216,2*204);
for(let f=0;f<12;f++)for(const [row,im]of [[0,originals[f]],[1,armoured[f]]]) {
  const tiny=resize(im,72,68);
  over(game,resize(tiny,216,204,false),f*216,row*204);
}
writePNG(docs+'fitted-jerkin-ingame.png',game);

// Lossless, full-frame APNG. Existing motion timing is sampled every 50ms.
const table=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}
function chunk(type,body) {
  const out=Buffer.alloc(body.length+12);out.writeUInt32BE(body.length);out.write(type,4,'latin1');body.copy(out,8);
  let crc=0xffffffff;for(const b of out.subarray(4,body.length+8))crc=table[(crc^b)&255]^(crc>>>8);
  out.writeUInt32BE((crc^0xffffffff)>>>0,body.length+8);return out;
}
function chunks(im){const png=encodePNG(im),out=[];for(let p=8;p<png.length;){const n=png.readUInt32BE(p);out.push({type:png.toString('latin1',p+4,p+8),body:png.subarray(p+8,p+8+n)});p+=12+n;}return out;}
function at(clip,time){let t=time%clip.ms.reduce((a,b)=>a+b,0);for(let n=0;n<clip.frames.length;n++){if(t<clip.ms[n])return clip.frames[n];t-=clip.ms[n];}return clip.frames[0];}
let seq=0;
const parts=[Buffer.from([137,80,78,71,13,10,26,10])];
for(let n=0;n<48;n++) {
  const im=grass(960,720);
  for(const [col,name]of ['walk','attack','hurt'].entries())for(const [row,frames]of [[0,originals],[1,armoured]])over(im,resize(crop(frames[at(clips[name],n*50)],72,44,96,120),288,360,false),col*320+16,row*360);
  const png=chunks(im);
  if(n===0){parts.push(chunk('IHDR',png.find(p=>p.type==='IHDR').body));const control=Buffer.alloc(8);control.writeUInt32BE(48);parts.push(chunk('acTL',control));}
  const fc=Buffer.alloc(26);fc.writeUInt32BE(seq++);fc.writeUInt32BE(im.w,4);fc.writeUInt32BE(im.h,8);fc.writeUInt16BE(50,20);fc.writeUInt16BE(1000,22);parts.push(chunk('fcTL',fc));
  for(const p of png.filter(p=>p.type==='IDAT'))if(n===0)parts.push(chunk('IDAT',p.body));else{const b=Buffer.alloc(p.body.length+4);b.writeUInt32BE(seq++);p.body.copy(b,4);parts.push(chunk('fdAT',b));}
}
parts.push(chunk('IEND',Buffer.alloc(0)));writeFileSync(docs+'fitted-jerkin-motion.png',Buffer.concat(parts));
const uri=path=>'data:image/png;base64,'+readFileSync(path).toString('base64');
const data={clips,images:{original:uri(master+'sword-shield-foot.png'),fitted:uri(fitted+'armoured-foot.png'),layer:uri(fitted+'leather-jerkin-foot.png')}};
const html=readFileSync(root+'scripts/templates/paper-doll-fitted.html','utf8').replace('__DATA__',JSON.stringify(data));
writeFileSync(root+'client/public/paper-doll-fitted.html',html);
console.log('Fitted review built: 12 poses, four clips, original / fitted / layer, game scale, 48-frame APNG.');
