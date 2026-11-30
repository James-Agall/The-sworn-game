import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';import{inflateSync}from'node:zlib';
import{readPNG}from'./lib/png.mjs';import{bounds,crop}from'./lib/paper-doll-master-image.mjs';import{clipFor,equipment}from'./lib/paper-doll-library-catalog.mjs';import{composeHero}from'./lib/paper-doll-library-compose.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),out=root+'client/public/paper-doll/hero-library/',m=JSON.parse(readFileSync(out+'manifest.json')),registrations=JSON.parse(readFileSync(out+'bodies.json')),itemMeta=m.items,items=Object.fromEntries(Object.keys(itemMeta).map(id=>[id,readPNG(out+'items/'+id+'.png')]));
assert.equal(m.status,'draft-review');assert.equal(m.counts.sets,200);assert.equal(m.counts.compositedFrames,2692);assert.equal(m.counts.completeBodyPoses,384);
const tools=readFileSync(root+'shared/src/herolife.ts','utf8').match(/export const HERO_TOOLS[^=]*=\s*\[([^\]]+)/)[1].match(/"([^"]+)"/g).map(s=>s.slice(1,-1));
assert.deepEqual(Object.entries(equipment).filter(([,e])=>e.type==='tool').map(([id,e])=>e.gameTool??id).sort(),tools.sort());
for(const name of['sword','axe'])assert.deepEqual(readFileSync(out+'items/'+name+'.png'),readFileSync(root+'client/public/paper-doll/weapon-swap/'+name+'-piece.png'),'accepted item changed');
for(const folder of['weapon-swap','weapon-motion']){
 const approval=JSON.parse(readFileSync(root+`art-sources/paper-doll/${folder==='weapon-motion'?'hero-library/approved-motion':'weapon-swap/approval'}.json`));
 // Scope acceptance files have relative paths; previous approval is protected independently.
 for(const[name,sha]of Object.entries(approval.files))assert.equal(createHash('sha256').update(readFileSync(root+'client/public/paper-doll/'+folder+'/'+name)).digest('hex'),sha);
}
let handContacts=0,poses=0;
for(const[id,fits]of Object.entries(m.bodyFits)){
 const atlas=readPNG(out+'bodies/'+id+'.png'),reg=registrations.families[id];assert.ok(reg.uniformScale>0&&reg.uniformScale<1);
 for(let f=0;f<12;f++){
  const im=readPNG(out+`bodies/${id}-${f}.png`),b=bounds(im);assert.deepEqual(crop(atlas,f*256,0,256,240),im);assert.equal(b.y+b.h-1,id.startsWith('foot')?163:166);assert.equal(reg.poses[f].scale,reg.uniformScale);
  for(const hand of['near','far']){const[x,y]=fits[f][hand];assert.ok(im.data[(Math.floor(y)*256+Math.floor(x))*4+3]>=150,`${id}/${f}/${hand} misses fist at ${x},${y}`);handContacts++;}
  if(id.startsWith('mounted')){let contact=0;for(let y=130;y<=140;y++)for(let x=113;x<=126;x++)if(im.data[(y*256+x)*4+3]>150)contact++;assert.ok(contact>30,'Rider has no saddle contact area');}
  poses++;
 }
}
let frames=0,roundTrips=0,twoHands=0;
for(const[key,set]of Object.entries(m.sets)){
 const atlas=readPNG(out+set.atlas);assert.equal(atlas.w,1280);
 for(const[clip,sp]of Object.entries(set.clips)){
  assert.equal(sp.frames.length,sp.ms.length);assert.ok(sp.ms.every(ms=>ms>0));
  if(set.mode==='mounted'&&equipment[set.item].type==='tool')assert.notEqual(clip,'action');
  const expected=clipFor(set.item,clip,set.mode,set.shield);assert.deepEqual(sp.ms,expected.ms);
  for(const index of sp.frames){const f=set.frames[index],im=crop(atlas,index%4*320,Math.floor(index/4)*256,320,256),b=bounds(im);assert.ok(b.x>=2&&b.y>=2&&b.x+b.w<=318&&b.y+b.h<=254,`${key}/${clip}/${index} clipped`);
   for(let k=0;k<im.data.length;k+=4)if(!im.data[k+3])assert.equal(im.data[k]+im.data[k+1]+im.data[k+2],0,'Hidden background colour');
   const id=`${set.mode}-${f.family}${set.tier}`,body=readPNG(out+`bodies/${id}-${f.pose}.png`),fit=m.bodyFits[id][f.pose];
   // Compare every stored cell with the shared review compositor, not a separate renderer.
   const composed=composeHero({body,items,itemMeta,item:set.item,definition:equipment[set.item],clip,frame:f.pose,...fit,tier:set.tier,shield:set.shield});assert.deepEqual(im.data,composed.data);roundTrips++;
   const action=equipment[set.item].action;
   if(clip==='action'&&((action==='thrust'&&!set.shield&&equipment[set.item].twoHanded)||['strike','sweep'].includes(action))){
    const p=composed.placements.find(p=>p.key===set.item),dx=fit.far[0]+32-p.grip[0],dy=fit.far[1]-p.grip[1],rad=p.angle*Math.PI/180,u=dx*Math.cos(rad)+dy*Math.sin(rad)+p.pivot[0],v=-dx*Math.sin(rad)+dy*Math.cos(rad)+p.pivot[1];let shaft=0;const piece=items[set.item];for(let yy=Math.floor(v)-1;yy<=Math.floor(v)+1;yy++)for(let xx=Math.floor(u)-1;xx<=Math.floor(u)+1;xx++)if(xx>=0&&xx<piece.w&&yy>=0&&yy<piece.h&&piece.data[(yy*piece.w+xx)*4+3]>100)shaft++;assert.ok(shaft>0,`${key}/${index}: second hand misses shaft`);twoHands++;
   }
   for(const placement of composed.placements)assert.equal(placement.scale,1,'Per-pose weapon stretching');frames++;
  }
 }
}
assert.throws(()=>clipFor('pick','action','mounted'),/Dismount/);assert.throws(()=>clipFor('bow','action','foot',true),/off-hand/);assert.throws(()=>clipFor('pike','walk','foot',true),/off-hand/);assert.throws(()=>clipFor('missing','walk','foot'),/Unknown/);
for(const coat of m.coats){const atlas=readPNG(out+'horse-'+coat+'.png');for(let f=0;f<8;f++){const im=readPNG(out+`horse-${coat}-${f}.png`),b=bounds(im);assert.equal(b.y+b.h-1,211);assert.deepEqual(crop(atlas,f*256,0,256,240),im);}}
function verifyAPNG(path){const png=readFileSync(path);let frames=0,sequence=0,compressed=[],active=false;function finish(){if(active){const raw=inflateSync(Buffer.concat(compressed));assert.equal(raw.length,(1280*4+1)*512);compressed=[];}}
 for(let p=8;p<png.length;){const n=png.readUInt32BE(p),type=png.toString('latin1',p+4,p+8),data=png.subarray(p+8,p+8+n);let crc=0xffffffff;for(const byte of png.subarray(p+4,p+8+n)){crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}assert.equal((crc^0xffffffff)>>>0,png.readUInt32BE(p+8+n));if(type==='acTL')assert.equal(data.readUInt32BE(),80);if(type==='fcTL'){finish();active=true;frames++;assert.equal(data.readUInt32BE(),sequence++);assert.equal(data.readUInt32BE(4),1280);assert.equal(data.readUInt32BE(8),512);assert.equal(data.readUInt16BE(20),50);assert.equal(data.readUInt16BE(22),1000);assert.equal(data[25],0);}if(type==='IDAT')compressed.push(data);if(type==='fdAT'){assert.equal(data.readUInt32BE(),sequence++);compressed.push(data.subarray(4));}if(type==='IEND')finish();p+=n+12;}assert.equal(frames,80);return frames;}
const apngFrames=verifyAPNG(root+'docs/paper-doll/sheets/library-combat-motion.png')+verifyAPNG(root+'docs/paper-doll/sheets/library-tools-motion.png');
console.log(JSON.stringify({pass:true,poses,handContacts,frames,roundTrips,twoHandedShaftContacts:twoHands,horseFrames:40,apngFrames,negativeFixtures:4,acceptedSwordAxeUnchanged:true}));
