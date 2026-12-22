// Runs only through the private-port runner: npm test -- homestead-watch.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
const port=Number(process.env.PORT);assert.ok(port&&port!==8080,'Use the private test runner');
const ws=new WebSocket(`ws://127.0.0.1:${port}`),responses=new Map();let welcome,snapshot,saveResult,welcomes=0;const events=[];
ws.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='welcome'){welcome=m;welcomes++;}if(m.type==='snapshot')snapshot=m;if(m.type==='testHookResult')responses.set(m.op,m);if(m.type==='event')events.push(m.text);if(m.type==='saveResult')saveResult=m;});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),send=m=>ws.send(JSON.stringify(m)),wait=async fn=>{for(let i=0;i<1500;i++){if(fn())return;await sleep(10);}throw Error('Timed out');};
const hook=async(op,args={})=>{responses.delete(op);send({type:'testHook',op,...args});await wait(()=>responses.has(op));return responses.get(op);},ff=ticks=>hook('fastForward',{ticks}),raw=(x,y,tile)=>hook('setTileRaw',{tx:x,ty:y,tile}),stand=(x,y)=>hook('teleportPlayer',{x:(x+.5)*32,y:(y+.5)*32}),domain=args=>hook('homestead',args),ls=set=>hook('livestock',set?{set}:{}),lead=async()=>{const all=(await ls()).strays.animals;send({type:'interact',animalId:all.at(-1)?.id});};
try{
 await wait(()=>welcome&&snapshot);await hook('setRaids',{enabled:false});await domain({clearThreats:true});await hook('setCycleTick',{tick:200});await hook('setWildlifeRespawn',{enabled:false});await hook('setStock',{stock:{wood:10000,rock:10000,iron:10000,gold:10000,grain:10000,meat:10000}});
 const tc=(await hook('constructionState')).townCenters[0],x=Math.min(50,Math.max(12,tc.x+7)),y=Math.min(48,Math.max(12,tc.y+7));
 for(let yy=y-4;yy<=y+17;yy++)for(let xx=x-4;xx<=x+22;xx++)send({type:'testHook',op:'setTileRaw',tx:xx,ty:yy,tile:0});await raw(x-4,y-4,0);
 // Real placement and costs / footprint, not a raw watch-only fixture.
 await stand(x+1,y+2);send({type:'setTile',tileX:x,tileY:y,tile:190});await ff(2);
 const d0=await domain({x,y});assert.ok(d0.watch,'City Watch placeable');
 for(let xx=x-2;xx<=x+10;xx++){await raw(xx,y+4,60);await raw(xx,y+10,60);}for(let yy=y+4;yy<=y+10;yy++){await raw(x-2,yy,60);await raw(x+10,yy,60);}
 await raw(x+5,y+4,70); // gate stop on the northern road
 const tiles=[];for(let yy=y+3;yy<=y+11;yy++)for(let xx=x-3;xx<=x+11;xx++)tiles.push(xx,yy);
 send({type:'zoneEdit',op:'paint',kind:'watch',tiles});let d=await domain({x,y}),z=d.zones.zones.find(z=>z.kind==='watch');assert.ok(z?.patrol?.route.length>5,'Preset route generated on paint');
 assert.ok(z.patrol.posts.length,'Gate watch stop planned');assert.equal(z.patrol.unreachable,0);
 const W=welcome.worldTilesX;for(let n=0;n<z.patrol.route.length;n++){const a=z.patrol.route[n],b=z.patrol.route[(n+1)%z.patrol.route.length];assert.equal(Math.abs(a%W-b%W)+Math.abs(Math.floor(a/W)-Math.floor(b/W)),1,'Route closes through cardinal steps');}
 await raw(x+3,y-2,5);d=await domain({spawn:{x:x+3,y:y-2,kind:'knight'}});const soldier=d.units.filter(c=>c.kind==='knight').at(-1);send({type:'watchAction',tileX:x,tileY:y,ids:[soldier.id],zoneId:z.id,op:'assign'});d=await domain({x,y});assert.equal(d.units.find(c=>c.id===soldier.id).watch?.zoneId,z.id,'Soldier assigned');
 const routeBefore=JSON.stringify(z.patrol.route);await ff(500);d=await domain({x,y});let guard=d.units.find(c=>c.id===soldier.id);if(!guard)console.log(JSON.stringify({events,units:d.units,soldier}));assert.ok(guard.watchXp>0,'Real patrol duty grants XP');assert.ok(Math.hypot(guard.x-soldier.x,guard.y-soldier.y)>8,'Guard walks the route');assert.equal(JSON.stringify(d.zones.zones.find(q=>q.id===z.id).patrol.route),routeBefore,'Route is reused while units patrol');
 await domain({id:soldier.id,watchXp:299});await ff(100);d=await domain({x,y});guard=d.units.find(c=>c.id===soldier.id);assert.equal(guard.watchXp,300);assert.equal(guard.watchLevel,3);await ff(200);assert.equal((await domain({})).units.find(c=>c.id===soldier.id).watchXp,300,'Watch never trains above level 3');
 send({type:'commandMove',unitIds:[soldier.id],x:(x+8.5)*32,y:(y+9.5)*32});await sleep(40);assert.equal((await domain({})).units.find(c=>c.id===soldier.id).watch,undefined,'Manual order ends duty');
 console.log('PASS Watch placement, cached cardinal loop, gate stop, movement, XP cap, manual override');
 // Ownership, civilian and invalid-zone checks never silently enrol units.
 d=await domain({spawn:{x:x+3,y:y-2,kind:'farmhand'}});const civilian=d.units.filter(c=>c.kind==='farmhand').at(-1);
 for(const request of [{ids:[civilian.id],zoneId:z.id},{ids:[soldier.id],zoneId:99999}]){send({type:'watchAction',tileX:x,tileY:y,op:'assign',...request});await domain({});}
 assert.equal((await domain({})).units.find(c=>c.id===civilian.id).watch,undefined);
 await domain({id:soldier.id,clan:999});send({type:'watchAction',tileX:x,tileY:y,ids:[soldier.id],zoneId:z.id,op:'assign'});await domain({});assert.equal((await domain({})).units.find(c=>c.id===soldier.id).watch,undefined);await domain({id:soldier.id,clan:d0.clan});
 send({type:'watchAction',tileX:x,tileY:y,ids:[soldier.id],zoneId:z.id,op:'assign'});await domain({});await raw(x,y,0);await ff(100);assert.equal((await domain({})).units.find(c=>c.id===soldier.id).watch,undefined,'Destroyed watch house releases patrol');await raw(x,y,190);
 console.log('PASS Watch rejects civilians, foreign soldiers and missing zones; destroyed house releases duty');

 // A neutral cow is physically led through the map, never teleported on taming.
 const bx=x+15,by=y+10;await raw(bx,by,131);await ls({stray:{clear:true}});await ls({stray:{species:'cow',x:(bx-9+.5)*32,y:(by+.5)*32}});await stand(bx-9,by);await lead();await sleep(40);let herd=(await ls()).strays.animals;assert.ok(herd[0]?.leader&&herd[0].following,'Cow tamed without nearby house requirement');const origin=herd[0].x;
 await stand(bx-5,by);await ff(40);herd=(await ls()).strays.animals;assert.ok(herd[0]&&herd[0].x>origin+10&&herd[0].x<(bx-4)*32,'Cow walks towards hero over time');
 await stand(bx-2,by+1);await ff(100);let livestock=await ls();assert.equal(livestock.strays.animals.length,0,'Cow delivered to compatible barn');assert.ok(livestock.animals.some(a=>a.species==='cow'&&a.house===bx+','+by));

 // A full barn and an incompatible chicken house leave the live animal led outside; E can wait/follow.
 livestock=await ls();const cap=livestock.houses.find(h=>h.key===bx+','+by).capacity;
 for(let n=livestock.animals.filter(a=>a.house===bx+','+by).length;n<cap;n++){await ls({stray:{species:'cow',x:(bx-2+.5)*32,y:(by+1+.5)*32}});await stand(bx-2,by+1);await lead();await ff(5);}
 await ls({stray:{species:'cow',x:(bx-2+.5)*32,y:(by+1+.5)*32}});await lead();await ff(10);livestock=await ls();assert.equal(livestock.animals.filter(a=>a.house===bx+','+by).length,cap);assert.equal(livestock.strays.animals.length,1,'Full barn does not duplicate or consume led cow');
 await lead();await ff(5);assert.equal((await ls()).strays.animals[0].following,false,'E asks led cow to wait');const stopped=(await ls()).strays.animals[0].x;await stand(bx-5,by+1);await ff(40);assert.equal((await ls()).strays.animals[0].x,stopped,'Waiting animal stays in place');
 await ls({stray:{clear:true}});await raw(bx-4,by-4,130);await ls({stray:{species:'cow',x:(bx-6+.5)*32,y:(by-3+.5)*32}});await stand(bx-6,by-3);await lead();await ff(20);assert.equal((await ls()).strays.animals.length,1,'Chicken house cannot adopt cow');await ls({stray:{clear:true}});
 console.log('PASS capacity, compatible species and follow/wait preserve physical animals');
 d=await domain({spawn:{x:bx,y:by,kind:'farmhand'}});const keeper=d.units.filter(c=>c.kind==='farmhand'&&c.postX===bx&&c.postY===by).at(-1);await ff(600);d=await domain({});assert.ok(d.units.find(c=>c.id===keeper.id)?.xp?.herder>=100,'Keeping animals trains even between chores');console.log('PASS physical taming, delivery and faster keeper training');
 // A staffed hunter gets a bounded reachable local prey reserve, then brings real meat and hides home (the meat check
 // adds a deer in easy reach: where the reserve's own animal lands in the work radius is random, and it may wander off).
 await hook('setCycleTick',{tick:200});const hx=x+12,hy=y+1;await raw(hx,hy,50);d=await domain({spawn:{x:hx,y:hy,kind:'hunter'}});await hook('clearWildlife');await domain({huntingFixture:{x:hx,y:hy},replenish:true});let wild=await hook('wildlifeState');
 // The game may have looked a moment before the ground was made fit; it looks again every 200 ticks. It places the animal
 // anywhere in the hunter's work radius (HUNTER_WORK_RADIUS_TILES = 25, 7 or more tiles out), so that is the bound.
 for(let n=0;n<5&&!wild.animals.some(a=>Math.hypot(a.x/32-hx,a.y/32-hy)<=25);n++){await ff(201);await domain({replenish:true});wild=await hook('wildlifeState');}
 assert.ok(wild.animals.some(a=>Math.hypot(a.x/32-hx,a.y/32-hy)<=25),'Prey replenished near a staffed hut');
 const before=(await hook('setStock',{stock:{meat:0}})).stock.meat;await hook('spawnWildlife',{kind:'deer',tx:hx+8,ty:hy});await ff(1800);const after=(await hook('setStock',{stock:{}})).stock.meat;assert.ok(after>before,'Hunter produces real meat');console.log('PASS local hunting ground and hunter production');
 // Save/load preserves herds, duty and XP; restore rebuilds the same route from saved zone tiles.
 send({type:'watchAction',tileX:x,tileY:y,ids:[soldier.id],zoneId:z.id,op:'assign'});await domain({});await ls({stray:{species:'sheep',x:(bx-5+.5)*32,y:(by+3+.5)*32}});
 send({type:'zoneEdit',op:'paint',kind:'watch',tiles});await domain({});
 saveResult=undefined;send({type:'saveGame',slot:'slot1'});await wait(()=>saveResult);assert.ok(saveResult.ok,JSON.stringify(saveResult));const count=welcomes;send({type:'loadGame',slot:'slot1'});await wait(()=>welcomes>count);d=await domain({x,y});assert.ok(d.zones.zones.find(q=>q.id===z.id).patrol.route.length>5,'Saved watch zone rebuilds a route through current buildings');assert.equal(d.units.find(c=>c.id===soldier.id).watchXp,300);assert.equal((await ls()).strays.animals.length,1);console.log('PASS current-format save/load preserves herd, duty, experience and route');
}finally{ws.close();}
