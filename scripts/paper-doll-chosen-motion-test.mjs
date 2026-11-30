import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';import{inflateSync}from'node:zlib';import{readPNG}from'./lib/png.mjs';import{bounds,crop}from'./lib/paper-doll-master-image.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/chosen-motion/',m=JSON.parse(readFileSync(dir+'animation.json')),approval=JSON.parse(readFileSync(root+'art-sources/paper-doll/chosen-motion/approval.json'));
assert.equal(approval.baseSha256,'3a9492b9abc87bc0cef4dcb1de6f05ddbabb379b49b1c8918f73a0b8eec584f7');assert.equal(createHash('sha256').update(readFileSync(root+'art-sources/paper-doll/chosen-motion/tier0-idle-source.png')).digest('hex'),approval.baseSha256);
assert.deepEqual(m.cell,[64,64]);assert.equal(m.tiers.length,4);assert.match(m.labels[1],/no helmet/);assert.equal(m.scope,'on-foot sword and round shield');assert.equal(m.clips.walk.frames.length,6);assert.equal(m.clips.attack.frames.filter(f=>f!==0).length,6);
function check(im){const b=bounds(im);assert.equal(im.w,64);assert.equal(im.h,64);assert.equal(b.y+b.h-1,51);assert.ok(b.x>=1&&b.y>=1&&b.x+b.w<=63&&b.y+b.h<=63);for(let k=0;k<im.data.length;k+=4)if(!im.data[k+3])assert.equal(im.data[k]+im.data[k+1]+im.data[k+2],0);return b;}
const skin=[];let count=0;
for(let tier=0;tier<4;tier++){
 const atlas=readPNG(dir+`tier${tier}.png`);assert.equal(atlas.w,256);assert.equal(atlas.h,256);const row=[];
 for(let f=0;f<16;f++){
  const im=readPNG(dir+`tier${tier}-${f}.png`),b=check(im),p=m.tiers[tier].poses[f];assert.deepEqual(crop(atlas,f%4*64,Math.floor(f/4)*64,64,64),im);assert.equal(p.scale,m.tiers[tier].uniformScale);assert.equal(p.bounds.h,b.h);
  assert.ok(f<14?p.crimsonPixels===0:p.crimsonPixels>0,'Crimson must only mark both hurt poses');
  let peach=0;for(let y=0;y<35;y++)for(let x=0;x<64;x++){const k=(y*64+x)*4,[r,g,blue,a]=im.data.subarray(k,k+4);if(a>100&&r>205&&g>120&&g<220&&blue>60&&blue<180&&r>g+25&&g>blue+20)peach++;}row.push(peach);
  if(tier===1)assert.ok(peach>=12,'Level1 must retain its exposed face/hair, never a closed helmet');
  if(tier>=2)assert.equal(peach,0,'Closed-helmet/gloved outfits must not expose bare peach hands');
  count++;
 }
 skin.push(row);
}
for(const clip of Object.values(m.clips)){assert.equal(clip.frames.length,clip.ms.length);assert.ok(clip.frames.every(f=>f>=0&&f<16));assert.ok(clip.ms.every(ms=>ms>0));assert.equal(2400%clip.ms.reduce((a,b)=>a+b,0),0,'Preview loop should close exactly');}
const invalid=readPNG(dir+'tier0-0.png');invalid.data.set([255,255,255,255],0);assert.throws(()=>check(invalid));
const png=readFileSync(root+'docs/paper-doll/sheets/chosen-motion-preview.png');let frames=0,sequence=0,compressed=[],active=false;
function finish(){if(active){const raw=inflateSync(Buffer.concat(compressed));assert.equal(raw.length,(1024*4+1)*512);for(let y=0;y<512;y++)assert.ok(raw[y*(1024*4+1)]<=4);compressed=[];}}
for(let p=8;p<png.length;){const n=png.readUInt32BE(p),type=png.toString('latin1',p+4,p+8),body=png.subarray(p+8,p+8+n);let crc=0xffffffff;for(const byte of png.subarray(p+4,p+8+n)){crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}assert.equal((crc^0xffffffff)>>>0,png.readUInt32BE(p+8+n));if(type==='acTL')assert.equal(body.readUInt32BE(),96);if(type==='fcTL'){finish();active=true;frames++;assert.equal(body.readUInt32BE(),sequence++);assert.equal(body.readUInt32BE(4),1024);assert.equal(body.readUInt32BE(8),512);assert.equal(body.readUInt16BE(20),25);assert.equal(body.readUInt16BE(22),1000);assert.equal(body[25],0);}if(type==='IDAT')compressed.push(body);if(type==='fdAT'){assert.equal(body.readUInt32BE(),sequence++);compressed.push(body.subarray(4));}if(type==='IEND')finish();p+=n+12;}
assert.equal(frames,96);console.log(JSON.stringify({pass:true,poses:count,atlasRoundTrips:count,baseline:51,transparent:true,sourceChoiceUnchanged:true,noCrimsonInNonHurtPoses:true,level1ExposedFaceEveryPose:true,noBarePeachHandsInHigherOutfits:true,skin,apngFrames:frames,clippedFixtureRejected:true}));
