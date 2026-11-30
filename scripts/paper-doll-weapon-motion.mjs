import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readPNG,writePNG} from './lib/png.mjs';
import {blank,crop,resize,over,grass,bounds} from './lib/paper-doll-master-image.mjs';
import {placeWeapon} from './lib/paper-doll-weapon-swap.mjs';
import {motionPoses,motionClips} from './lib/paper-doll-weapon-motion-parameters.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=root+'client/public/paper-doll/weapon-motion/',idle=root+'client/public/paper-doll/weapon-swap/',docs=root+'docs/paper-doll/sheets/';
const template=JSON.parse(readFileSync(idle+'template.json')),approval=JSON.parse(readFileSync(root+'art-sources/paper-doll/weapon-swap/approval.json'));
for(const[name,sha]of Object.entries(approval.files))if(createHash('sha256').update(readFileSync(idle+name)).digest('hex')!==sha)throw Error('Approved idle changed: '+name);
const gear=Object.fromEntries(['sword','axe'].map(name=>[name,{image:readPNG(idle+name+'-piece.png'),pivot:template.weapons[name].pivot}]));
function inside(x,y,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const[a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;}return hit;}
const atlases={body:blank(3072,240),hand:blank(3072,240),sword:blank(3072,240),axe:blank(3072,240)},frames=[],metrics=[];
for(let f=0;f<12;f++){
  const body=readPNG(dir+`body-${f}.png`),p=motionPoses[f];
  const hand=f===0?readPNG(idle+'hand-foreground.png'):blank(256,240);
  if(f!==0)for(let y=0;y<240;y++)for(let x=0;x<256;x++)if(inside(x+.5,y+.5,p.hand)){const k=(y*256+x)*4;hand.data.set(body.data.subarray(k,k+4),k);}
  const centre=(Math.floor(p.grip[1])*256+Math.floor(p.grip[0]))*4;
  if(hand.data[centre+3]<200)throw Error('Grip is not inside authored fist: '+f);
  writePNG(dir+`hand-${f}.png`,hand);over(atlases.body,body,f*256,0);over(atlases.hand,hand,f*256,0);
  const pair={body,hand};let protectedPixels=0;
  for(const name of ['sword','axe']){
    const im=placeWeapon(body,gear[name],p.settings[name],hand);pair[name]=im;
    if(f===0){const approved=readPNG(idle+name+'.png');if(!Buffer.from(im.data).equals(Buffer.from(approved.data)))throw Error('Idle composition drift: '+name);copyFileSync(idle+name+'.png',dir+name+'-0.png');}
    else writePNG(dir+name+`-${f}.png`,im);
    const b=bounds(im);if(b.x<2||b.y<2||b.x+b.w>254||b.y+b.h>238)throw Error('Clipped weapon '+name+' '+f);
    for(let k=0;k<body.data.length;k+=4)if(hand.data[k+3]===255){if(![0,1,2,3].every(c=>im.data[k+c]===body.data[k+c]))throw Error('Fingers changed '+f);if(name==='sword')protectedPixels++;}
    over(atlases[name],im,f*256,0);
  }
  frames.push(pair);metrics.push({frame:f,opaqueFistPixelsPreserved:protectedPixels,grip:p.grip});
}
for(const[name,im]of Object.entries(atlases))writePNG(dir+name+'-foot.png',im);
for(const name of ['sword','axe']){
  const contact=grass(4*512,3*512);
  for(let f=0;f<12;f++)over(contact,resize(crop(frames[f][name],64,40,128,128),512,512,false),f%4*512,Math.floor(f/4)*512);
  writePNG(docs+'weapon-motion-'+name+'.png',contact);
}
const grip=grass(12*320,2*240);
for(let f=0;f<12;f++)for(const[row,name]of ['sword','axe'].entries()){
  const p=motionPoses[f],x=Math.round(p.grip[0]-16),y=Math.round(p.grip[1]-12);
  over(grip,resize(crop(frames[f][name],x,y,32,24),320,240,false),f*320,row*240);
}
writePNG(docs+'weapon-motion-grips.png',grip);
const data={version:1,draft:true,scope:'sword and axe motion fitting proof',cell:[256,240],ground:[120,163],clips:motionClips,poses:motionPoses,weapons:template.weapons,metrics,approvedIdle:approval,notes:'Same complete body and authored fist foreground for both weapons. Approved pieces and idle remain unchanged. Six shared attack body poses test the attachments; no new weapon-specific body choreography or mounted/armour integration is claimed.'};
writeFileSync(dir+'template.json',JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify({poses:12,weapons:2,approvedIdleUnchanged:true,protectedFistPixels:metrics.map(m=>m.opaqueFistPixelsPreserved)}));
