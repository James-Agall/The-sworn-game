import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readPNG} from './lib/png.mjs';
import {placeWeapon} from './lib/paper-doll-weapon-swap.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const dir=root+'client/public/paper-doll/weapon-swap/';
const meta=JSON.parse(readFileSync(dir+'template.json'));
const body=readPNG(dir+'body.png'),hand=readPNG(dir+'hand-foreground.png');
assert.deepEqual([body.w,body.h],[256,240]);
assert.ok(body.data.some((a,k)=>k%4===3&&a===0),'base needs genuine alpha');
for(const name of ['sword','axe']) {
  const image=readPNG(dir+name+'-piece.png'),weapon={image,pivot:meta.weapons[name].pivot};
  const p=(Math.floor(weapon.pivot[1])*image.w+Math.floor(weapon.pivot[0]))*4;
  assert.ok(image.data[p+3]>220,'pivot lies outside the handle');
  assert.ok(image.data[p]>image.data[p+1],'pivot is not in the brown handle');
  const fitted=placeWeapon(body,weapon,meta.settings[name],hand);
  assert.deepEqual(fitted,readPNG(dir+name+'.png'));
  let changed=0,opaqueFingers=0;
  for(let k=0;k<body.data.length;k+=4) {
    if(k<110*256*4)assert.deepEqual(fitted.data.subarray(k,k+4),body.data.subarray(k,k+4),'head/neck changed');
    if(hand.data[k+3]===255){assert.deepEqual(fitted.data.subarray(k,k+4),body.data.subarray(k,k+4),'opaque fingers changed');opaqueFingers++;}
    if(body.data.subarray(k,k+4).some((v,c)=>v!==fitted.data[k+c]))changed++;
  }
  assert.ok(changed>60,'weapon not visible');assert.ok(opaqueFingers>30,'fist foreground absent');
  assert.throws(()=>placeWeapon(body,weapon,{...meta.settings[name],scale:0},hand),/Invalid weapon transform/);
  assert.throws(()=>placeWeapon(body,weapon,{...meta.settings[name],angle:NaN},hand),/Invalid weapon transform/);
}
console.log('Weapon proof checks passed: both handles contain their pivots, defaults reproduce, opaque fist/head unchanged, invalid transforms reject. Visual quality remains a human check.');
