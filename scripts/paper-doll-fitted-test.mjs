import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {readPNG} from './lib/png.mjs';
import {fitChestLayer,composeChest} from './lib/paper-doll-fitted-compose.mjs';
import {torsoPoses,fittedRules} from './lib/paper-doll-fitted-parameters.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const baseDir=root+'client/public/paper-doll/master/animation/';
const gearDir=root+'client/public/paper-doll/fitted/';
const approval=JSON.parse(readFileSync(root+'art-sources/paper-doll/master/approval.json'));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
assert.equal(hash(baseDir+'sword-shield-foot.png'),approval.motionApproval.atlasSha256,'approved reference changed');
const texture=readPNG(gearDir+'leather-jerkin.png');
const atlas=readPNG(gearDir+'armoured-foot.png');
assert.deepEqual([atlas.w,atlas.h],[3072,240]);
let changedTotal=0;
for(let f=0;f<12;f++) {
  const base=readPNG(baseDir+`pose-${f}.png`);
  const layer=readPNG(gearDir+`jerkin-${f}.png`);
  const fitted=readPNG(gearDir+`armoured-${f}.png`);
  assert.deepEqual([layer.w,layer.h],[256,240]);
  assert.deepEqual(fitted,composeChest(base,layer));
  let changed=0;
  for(let y=0;y<240;y++)for(let x=0;x<256;x++) {
    const k=(y*256+x)*4;
    const b=base.data.subarray(k,k+4),c=fitted.data.subarray(k,k+4);
    assert.deepEqual(c,atlas.data.subarray((y*3072+f*256+x)*4,(y*3072+f*256+x)*4+4),'atlas cell differs');
    assert.equal(c[3],b[3],'silhouette alpha changed');
    const different=b.some((v,n)=>v!==c[n]);
    // Independent anatomical bounds: equipment is only allowed in the chest band.
    if(y<100||y>123||x<101||x>134)assert.deepEqual(c,b,`anatomy or held gear changed: ${f} ${x},${y}`);
    if(b[3]>128&&b[0]>b[1]*1.5&&b[0]>b[2]*1.4&&b[1]<120)assert.deepEqual(c,b,'crimson mark changed');
    if(different)changed++;
  }
  assert.ok(changed>=5,`missing visible armour on pose ${f}`);
  changedTotal+=changed;
}
const base=readPNG(baseDir+'pose-0.png');
assert.throws(()=>composeChest(base,{w:1,h:1,data:new Uint8Array(4)}),/body cell/);
assert.throws(()=>fitChestLayer({...base,w:255},texture,torsoPoses[0],fittedRules),/locked cell/);
assert.throws(()=>fitChestLayer(base,{...texture,w:20},torsoPoses[0],fittedRules),/canonical size/);
assert.throws(()=>fitChestLayer(base,texture,{...torsoPoses[0],quad:[[NaN,100],[130,100],[130,120],[110,120]]},fittedRules),/Invalid chest plane/);
const blank={w:256,h:240,data:new Uint8Array(256*240*4)};
assert.deepEqual(composeChest(base,blank),base,'unequipping must restore exact base');

// Validate the exported animation independently, including CRC and decompression.
const animation=readFileSync(root+'docs/paper-doll/sheets/fitted-jerkin-motion.png');
assert.deepEqual([...animation.subarray(0,8)],[137,80,78,71,13,10,26,10]);
let sequence=0,frames=0,streams=[],frameControl=null;
function finishFrame(){if(frameControl){const decoded=inflateSync(Buffer.concat(streams));assert.equal(decoded.length,(960*4+1)*720);for(let y=0;y<720;y++)assert.ok(decoded[y*(960*4+1)]<=4);streams=[];}}
for(let p=8;p<animation.length;) {
  const length=animation.readUInt32BE(p),type=animation.toString('latin1',p+4,p+8),data=animation.subarray(p+8,p+8+length);
  let crc=0xffffffff;for(const byte of animation.subarray(p+4,p+8+length)){crc^=byte;for(let n=0;n<8;n++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
  assert.equal((crc^0xffffffff)>>>0,animation.readUInt32BE(p+8+length),`${type} CRC`);
  if(type==='acTL')assert.equal(data.readUInt32BE(0),48);
  if(type==='fcTL'){finishFrame();frameControl=data;frames++;assert.equal(data.readUInt32BE(0),sequence++);assert.equal(data.readUInt32BE(4),960);assert.equal(data.readUInt32BE(8),720);assert.equal(data.readUInt16BE(20),50);assert.equal(data.readUInt16BE(22),1000);assert.equal(data[25],0);}
  if(type==='IDAT')streams.push(data);
  if(type==='fdAT'){assert.equal(data.readUInt32BE(0),sequence++);streams.push(data.subarray(4));}
  if(type==='IEND')finishFrame();
  p+=length+12;
}
assert.equal(frames,48);
console.log(`Fitted chest checks passed: 12 poses, ${changedTotal} chest pixels, original anatomy/alpha/crimson preserved, four invalid inputs rejected, 48 APNG frames verified.`);
