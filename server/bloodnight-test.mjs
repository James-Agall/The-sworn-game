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

const creativeResults=[];ws.on("message",raw=>{const msg=JSON.parse(raw);if(msg.type==="creativeResult")creativeResults.push(msg);});
async function trigger(){const n=creativeResults.length;send({type:"creativeSet",op:"bloodRaid",day:14});await wait(()=>creativeResults.length>n);return creativeResults[n];}
try{
 await wait(()=>welcome);send({type:"pause",paused:true});await hook("holdRaidAggro",{value:true});
 for(const [day,theme] of [[6,"ram siege"],[13,"arson"],[20,"warchief banner"]]){
   await hook("spawnRaidNow",{dayIndex:day});
   let st=await hook("raidState");assert.equal(st.bloodRaid.theme,theme);assert(st.bloodRaid.groups.length);
   const members=st.mobs.filter(m=>m.raidClan===0);assert(members.some(m=>m.captain),"missing captain");assert(members.length>0);
   if(day===6)assert(members.some(m=>m.kind==="batteringRam"));
   if(day===20){assert(members.some(m=>m.id===st.bloodRaid.banner&&m.captain));await hook("damageMob",{mobId:st.bloodRaid.banner,amount:1e8});st=await hook("raidState");assert(!st.bloodRaid.banner);assert(!st.groups.length);assert(st.mobs.some(m=>m.tactic==="leave"));}
   if(day!==20)for(const m of members)await hook("damageMob",{mobId:m.id,amount:1e8});
   if(day===20){
     const before=(await hook("spellState")).inventory.length;
     await hook("setCycleTick",{tick:(st.bloodRaid.day+1)*(st.dayTicks+st.nightTicks)+1});await hook("fastForward",{ticks:40});
     assert.equal((await hook("raidState")).bloodRaid,undefined);
     assert.equal((await hook("spellState")).inventory.length,before+1);
     await hook("fastForward",{ticks:40});assert.equal((await hook("spellState")).inventory.length,before+1);
     for(const m of members)await hook("damageMob",{mobId:m.id,amount:1e8});
     console.log("PASS routed survivors count as victory; dawn grants the relic exactly once");
   }
   console.log("PASS real raid with "+theme);
 }
 await hook("peopleState",{creative:false});assert.equal((await trigger()).ok,false);
 await hook("peopleState",{creative:true});assert.equal((await trigger()).ok,true);
 const first=(await hook("raidState")).bloodRaid;assert.equal(first.theme,"arson");
 assert.equal((await trigger()).ok,false);assert.equal((await hook("raidState")).bloodRaid.id,first.id);
 console.log("PASS creative trigger respects mode and active raid cap");
 const target=(await hook("constructionState")).townCenters[0],tx=target.x+4,ty=target.y+4;
 await hook("raidMarchArena");await hook("setTileRaw",{tx,ty,tile:13});await hook("setOwner",{tx,ty,owner:0});
 const hp=async()=>(await hook("damageBuilding",{tx,ty})).structure;
 const intact=await hp();assert(intact);
 const rs=await hook("raidState");await hook("setCycleTick",{tick:(rs.bloodRaid.day+1)*(rs.dayTicks+rs.nightTicks)+1});await hook("fastForward",{ticks:40});
 const burnt=await hp();assert(burnt.hp>0 && burnt.hp<intact.hp);assert.equal((await hook("raidState")).bloodRaid,undefined);
 console.log("PASS surviving arsonists leave a damaged, repairable cottage at dawn");
}finally{ws.close();}
