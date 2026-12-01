import {writeFileSync} from 'node:fs';
import {encodePNG} from './png.mjs';
const table=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}
function chunk(type,body){const out=Buffer.alloc(body.length+12);out.writeUInt32BE(body.length);out.write(type,4,'latin1');body.copy(out,8);let c=0xffffffff;for(const v of out.subarray(4,body.length+8))c=table[(c^v)&255]^(c>>>8);out.writeUInt32BE((c^0xffffffff)>>>0,body.length+8);return out;}
function chunks(im){const png=encodePNG(im),parts=[];for(let p=8;p<png.length;){const n=png.readUInt32BE(p);parts.push({type:png.toString('latin1',p+4,p+8),body:png.subarray(p+8,p+8+n)});p+=n+12;}return parts;}
export function writeAPNG(path,images,delayMs){
  if(!images.length||!Number.isInteger(delayMs)||delayMs<1||delayMs>65535)throw Error('Invalid APNG frames or timing');
  const [first]=images;if(images.some(im=>im.w!==first.w||im.h!==first.h))throw Error('APNG frames must use the same size');
  const parts=[Buffer.from([137,80,78,71,13,10,26,10])];let seq=0;
  for(let f=0;f<images.length;f++){
    const im=images[f],png=chunks(im);
    if(f===0){parts.push(chunk('IHDR',png.find(c=>c.type==='IHDR').body));const ac=Buffer.alloc(8);ac.writeUInt32BE(images.length);parts.push(chunk('acTL',ac));}
    const fc=Buffer.alloc(26);fc.writeUInt32BE(seq++);fc.writeUInt32BE(im.w,4);fc.writeUInt32BE(im.h,8);fc.writeUInt16BE(delayMs,20);fc.writeUInt16BE(1000,22);parts.push(chunk('fcTL',fc));
    for(const p of png.filter(c=>c.type==='IDAT'))if(f===0)parts.push(chunk('IDAT',p.body));else{const body=Buffer.alloc(p.body.length+4);body.writeUInt32BE(seq++);p.body.copy(body,4);parts.push(chunk('fdAT',body));}
  }
  parts.push(chunk('IEND',Buffer.alloc(0)));writeFileSync(path,Buffer.concat(parts));
}
