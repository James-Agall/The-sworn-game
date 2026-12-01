import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {spawn} from 'node:child_process';import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import WebSocket from 'ws';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const port=Number(process.env.PORT??31981);assert.notEqual(port,8080);
let calls=0,delay=180,valid=true;
const stub=createServer(async(req,res)=>{calls++;let raw='';for await(const x of req)raw+=x;await sleep(req.url==='/api/chat'?delay:0);res.end(JSON.stringify(req.url==='/api/chat'?{message:{content:valid?'{"line":"Good day."}':'bad JSON'}}:{done:true}));});
await new Promise(r=>stub.listen(0,'127.0.0.1',r));const stubPort=stub.address().port;
const saves=mkdtempSync(path.join(tmpdir(),'sworn-llm-test-'));let log='';
const proc=spawn(process.execPath,['--import','tsx','src/index.ts'],{cwd:import.meta.dirname,env:{...process.env,PORT:String(port),COLONY_SAVE_DIR:saves,COLONY_TEST_HOOKS:'1',COLONY_WORLD_SIZE:'80',COLONY_WORLD_SEED:'13',SWORN_LLM_MODE:'off',SWORN_LLM_URL:'http://127.0.0.1:'+stubPort},stdio:['pipe','pipe','pipe'],detached:true});for(const out of[proc.stdout,proc.stderr])out.on('data',x=>log+=x);
let ws;const messages=[];let welcome,snap;let benchmark;
const wait=async(pred,ms=10000)=>{const end=Date.now()+ms;while(!pred()){if(Date.now()>end)throw Error('Timed out: '+pred+'\n'+log.slice(-2000));await sleep(10);}return pred();};
try{
 await wait(()=>log.includes('server listening'));ws=new WebSocket('ws://127.0.0.1:'+port);ws.on('message',raw=>{const m=JSON.parse(raw);messages.push(m);if(m.type==='welcome')welcome=m;if(m.type==='snapshot')snap=m;});await new Promise(r=>ws.on('open',r));await wait(()=>welcome&&snap);
 const send=m=>ws.send(JSON.stringify(m));const hook=async(op,args={})=>{const n=messages.length;send({type:'testHook',op,...args});return wait(()=>messages.slice(n).find(m=>m.type==='testHookResult'&&m.op===op));};
 await hook('setRaids',{enabled:false});await hook('homestead',{clearThreats:true});await hook('peopleState',{clear:true,spawn:1});const village=await hook('village',{name:true});const c=village.named[0];assert.ok(c);const tc=(await hook('constructionState')).townCenters[0];
 const x=(tc.x+4.5)*32,y=(tc.y+.5)*32;await hook('village',{place:{id:c.id,x,y}});await hook('teleportPlayer',{x,y:y+32});await hook('tickStats',{reset:true});await sleep(1200);const before=await hook('tickStats',{reset:true});assert.equal(calls,0,'OFF must never call Ollama');
 send({type:'llmSetting',mode:'talk'});await wait(()=>messages.some(m=>m.type==='llmSetting'&&m.mode==='talk'));const n=messages.length;await hook('heroLife',{interact:true});await wait(()=>messages.slice(n).some(m=>m.type==='dialogue'&&m.dialogue));
 const lines=()=>messages.slice(n).filter(m=>m.type==='dialogue'&&m.dialogue);assert.notEqual(lines()[0].dialogue.text,'Good day.','template must be first');await wait(()=>lines().some(m=>m.dialogue.text==='Good day.'));
 await sleep(1200);const after=await hook('tickStats');assert.ok(after.samples>=20);assert.ok(after.avgMs<before.avgMs+5,JSON.stringify({before,after}));assert.ok(after.maxMs<100,'model delay must not be in tick');benchmark={before:{avgMs:before.avgMs,p95Ms:before.p95Ms,maxMs:before.maxMs},after:{avgMs:after.avgMs,p95Ms:after.p95Ms,maxMs:after.maxMs},stubDelayMs:delay};
 // A closed dialogue must never be reopened by a delayed wording result.
 delay=650;await hook('village',{opinion:{id:c.id,d:1,text:'test'}});let d=lines().at(-1).dialogue;send({type:'dialogueChoice',choice:d.choices.findIndex(x=>/Farewell/.test(x.label))});await sleep(20);const closedStart=messages.length;await hook('heroLife',{interact:true});
 await wait(()=>messages.slice(closedStart).some(m=>m.dialogue));d=messages.slice(closedStart).filter(m=>m.dialogue).at(-1).dialogue;send({type:'dialogueChoice',choice:d.choices.findIndex(x=>/Farewell/.test(x.label))});await wait(()=>messages.slice(closedStart).some(m=>m.type==='dialogue'&&m.close));const ended=messages.length;await sleep(900);assert.ok(!messages.slice(ended).some(m=>m.type==='dialogue'&&m.dialogue),'late model result reopened conversation');
 send({type:'llmSetting',mode:'off'});await sleep(50);const noMore=calls;await hook('heroLife',{interact:true});await sleep(100);assert.equal(calls,noMore);
 writeFileSync(path.join(saves,'tick-benchmark.json'),JSON.stringify(benchmark,null,2));console.log('PASS template-first swap, closed-session cancellation, off/no calls and nonblocking sim ticks '+JSON.stringify(benchmark));
}finally{ws?.close();try{process.kill(-proc.pid,'SIGTERM');}catch{}await sleep(100);try{process.kill(-proc.pid,'SIGKILL');}catch{}stub.closeAllConnections();await new Promise(r=>stub.close(r));}
