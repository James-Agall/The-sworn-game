import assert from "node:assert/strict";
import WebSocket from "ws";
const port=Number(process.env.PORT);
assert(port>=31000 && port<65536 && process.env.COLONY_SAVE_DIR);
const ws=new WebSocket("ws://127.0.0.1:"+port);
let welcome,reply,view;const events=[];
ws.on("message",raw=>{const m=JSON.parse(raw);if(m.type==="welcome")welcome=m;if(m.type==="testHookResult")reply=m;if(m.type==="event")events.push(m.text);if(m.type==="interiorView")view=m;});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)), send=m=>ws.send(JSON.stringify(m));
async function wait(f){const until=Date.now()+30000;while(!f()){if(Date.now()>until)throw Error("Timed out: "+events.slice(-3));await sleep(5);}}
async function hook(op,args={}){reply=null;send({type:"testHook",op,...args});await wait(()=>reply?.op===op);return reply;}
const px=x=>x*32+16, stand=(x,y)=>hook("teleportPlayer",{x:px(x),y:px(y)}), raw=(tx,ty,tile=0)=>hook("setTileRaw",{tx,ty,tile}), ff=ticks=>hook("fastForward",{ticks}),life=args=>hook("heroLife",args),hp=async()=>(await hook("spellState")).player;
try{
 await wait(()=>welcome);send({type:"pause",paused:true});await hook("setRaids",{enabled:false});
 const tc=(await hook("constructionState")).townCenters[0], x=tc.x+6,y=tc.y+6;
 for(let dy=-3;dy<=3;dy++) for(let dx=-3;dx<=8;dx++)await raw(x+dx,y+dy);
 await stand(x-1,y);await hook("setStock",{stock:{wood:200,rock:200,gold:100}});
 send({type:"setTile",tileX:x,tileY:y,tile:22});
 let f=await hook("farmState");assert(f.farmhands.some(c=>c.postX===x&&c.postY===y),events.join(" | "));
 console.log("PASS placed and staffed an Orchard Lodge");
 const cx=x+3;await stand(cx-1,y);await ff(2);
 await hook("setStock",{stock:{wood:60,rock:40,gold:24}});
 send({type:"setTile",tileX:cx,tileY:y,tile:20});
 const short=(await hook("setStock",{stock:{}})).stock;
 assert.deepEqual([short.wood,short.rock,short.gold],[60,40,24]);
 await hook("setStock",{stock:{gold:25}});send({type:"setTile",tileX:cx,tileY:y,tile:20});
 const paid=(await hook("setStock",{stock:{}})).stock;
 assert.deepEqual([paid.wood,paid.rock,paid.gold],[0,0,0],events.join(" | "));
 assert((await hook("interior",{find:20})).found.some(q=>q.tx===cx&&q.ty===y));
 console.log("PASS Church placed only when affordable; debited exactly 60 wood, 40 rock, 25 gold");
 const hx=tc.x-8,hy=tc.y+7;await raw(hx,hy,13);await raw(hx,hy+1);await stand(hx,hy+1);
 await life({needs:true,food:100,rest:100,action:"rest"});const max=(await hp()).maxHp;
 await hook("damagePlayer",{amount:max*0.4});await ff(45*20);
 assert.equal((await hp()).hp,max*.7);
 await ff(8*20);assert.equal((await hp()).hp,max*.7);
 await hook("interior",{variant:0});const entered=await hook("interior",{enter:{tx:hx,ty:hy}});assert(entered.inside);
 const bed=entered.view.map.props.find(q=>q.prop==="bed"||q.prop==="bedFine");assert(bed);
 await hook("interior",{at:{x:px(bed.x+1),y:px(bed.y)}});await life({interact:true});
 const talk=(await life({})).talking;const nap=talk?.choices.findIndex(s=>/lie down/i.test(s));assert(nap>=0,JSON.stringify(talk));await life({choice:nap});
 await ff(45*20);assert.equal((await hp()).hp,max);
 console.log("PASS outside rest capped at 70%; using a real house bed restored full HP");
} finally {ws.close();}
