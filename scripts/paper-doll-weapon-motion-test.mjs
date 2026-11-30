import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {readPNG} from './lib/png.mjs';
import {crop} from './lib/paper-doll-master-image.mjs';
import {placeWeapon} from './lib/paper-doll-weapon-swap.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/weapon-motion/',idle=root+'client/public/paper-doll/weapon-swap/';
const template=JSON.parse(readFileSync(dir+'template.json'));
const approval=JSON.parse(readFileSync(root+'art-sources/paper-doll/weapon-swap/approval.json'));
for(const[name,sha]of Object.entries(approval.files))assert.equal(createHash('sha256').update(readFileSync(idle+name)).digest('hex'),sha,'approved idle file changed: '+name);
for(const name of ['body','sword','axe'])assert.deepEqual(readFileSync(dir+name+'-0.png'),readFileSync(idle+(name==='body'?'body.png':name+'.png')));
assert.equal(template.draft,true,'new motion must remain draft');
assert.equal(template.poses.length,12);assert.equal(template.clips.walk.frames.length,4);assert.equal(template.clips.attack.frames.length,7);
const atlases=Object.fromEntries(['body','hand','sword','axe'].map(n=>[n,readPNG(dir+n+'-foot.png')]));
for(let f=0;f<12;f++){
  const body=readPNG(dir+`body-${f}.png`),hand=readPNG(dir+`hand-${f}.png`),p=template.poses[f];
  for(const[name,atlas]of Object.entries(atlases))assert.deepEqual(crop(atlas,f*256,0,256,240),readPNG(dir+`${name}-${f}.png`));
  let bottom=-1;for(let y=0;y<240;y++)for(let x=0;x<256;x++)if(body.data[(y*256+x)*4+3]>16)bottom=y;
  assert.equal(bottom,163,'body ground shifted');
  const centre=(Math.floor(p.grip[1])*256+Math.floor(p.grip[0]))*4;assert.ok(hand.data[centre+3]>=200,'grip misses the fist');
  for(const name of ['sword','axe']){
    const weapon={image:readPNG(idle+name+'-piece.png'),pivot:template.weapons[name].pivot},fitted=readPNG(dir+`${name}-${f}.png`);
    assert.deepEqual(placeWeapon(body,weapon,p.settings[name],hand),fitted);
    assert.equal(p.settings[name].scale,1,'do not stretch the approved weapon per pose');
    for(let k=0;k<hand.data.length;k+=4)if(hand.data[k+3]===255)assert.deepEqual(fitted.data.subarray(k,k+4),body.data.subarray(k,k+4),'opaque fist changed');
  }
}
const png=readFileSync(root+'docs/paper-doll/sheets/weapon-motion-preview.png');
assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
let frames=0,sequence=0,compressed=[],active=false;
function finish(){if(active){const raw=inflateSync(Buffer.concat(compressed));assert.equal(raw.length,(768*4+1)*768);for(let y=0;y<768;y++)assert.ok(raw[y*(768*4+1)]<=4);compressed=[];}}
for(let p=8;p<png.length;){
  const n=png.readUInt32BE(p),type=png.toString('latin1',p+4,p+8),body=png.subarray(p+8,p+8+n);
  let crc=0xffffffff;for(const byte of png.subarray(p+4,p+8+n)){crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
  assert.equal((crc^0xffffffff)>>>0,png.readUInt32BE(p+8+n),type+' CRC');
  if(type==='acTL')assert.equal(body.readUInt32BE(),64);
  if(type==='fcTL'){finish();active=true;frames++;assert.equal(body.readUInt32BE(),sequence++);assert.equal(body.readUInt32BE(4),768);assert.equal(body.readUInt32BE(8),768);assert.equal(body.readUInt16BE(20),50);assert.equal(body.readUInt16BE(22),1000);assert.equal(body[25],0);}
  if(type==='IDAT')compressed.push(body);
  if(type==='fdAT'){assert.equal(body.readUInt32BE(),sequence++);compressed.push(body.subarray(4));}
  if(type==='IEND')finish();p+=n+12;
}
assert.equal(frames,64);
console.log('Motion checks passed: 12 poses × 2 weapons, exact approved idle, constant weapon scale, fist preservation, atlas round-trips and 64 APNG frames.');
