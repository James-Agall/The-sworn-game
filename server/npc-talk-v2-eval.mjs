// NPC talk v2 real-model evaluation (not part of `npm test`): boots a private server (fresh save dir, private port)
// against a real Ollama (SWORN_LLM_URL, default http://localhost:11434, model qwen3:4b), asks scripted questions of
// three villagers and writes the transcript with per-reply latency to NPC_EVAL_OUT (JSON).
//   node server/npc-talk-v2-eval.mjs            (PORT default 31890)
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import WebSocket from 'ws';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const port=Number(process.env.PORT??31890);assert.ok(![8080,5173,5175].includes(port));
const out=process.env.NPC_EVAL_OUT??path.join(tmpdir(),'npc-talk-v2-eval.json');
const saves=mkdtempSync(path.join(tmpdir(),'sworn-npc-eval-'));let log='';
const proc=spawn(process.execPath,['--import','tsx','src/index.ts'],{cwd:import.meta.dirname,env:{...process.env,PORT:String(port),COLONY_SAVE_DIR:saves,COLONY_TEST_HOOKS:'1',COLONY_WORLD_SEED:process.env.COLONY_WORLD_SEED??'13',SWORN_LLM_MODE:'talk',SWORN_LLM_URL:process.env.SWORN_LLM_URL??'http://localhost:11434',SWORN_LLM_MODEL:process.env.SWORN_LLM_MODEL??'qwen3:4b'},stdio:['pipe','pipe','pipe'],detached:true});
for(const o of [proc.stdout,proc.stderr])o.on('data',x=>log+=x);
const wait=async(pred,ms=20000)=>{const end=Date.now()+ms;while(!pred()){if(Date.now()>end)throw Error('Timed out: '+pred+'\n'+log.slice(-1500));await sleep(15);}return pred();};
let ws;const messages=[];const transcript=[];
try{
 await wait(()=>log.includes('server listening'),120000);
 for(let i=0;i<400;i++){try{if((await fetch('http://127.0.0.1:'+port+'/saves')).ok)break;}catch{}await sleep(50);}
 ws=new WebSocket('ws://127.0.0.1:'+port);ws.on('message',raw=>messages.push(JSON.parse(raw)));await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});
 await wait(()=>messages.some(m=>m.type==='snapshot'));
 const send=m=>ws.send(JSON.stringify(m));const hook=async(op,args={})=>{const n=messages.length;send({type:'testHook',op,...args});return wait(()=>messages.slice(n).find(m=>m.type==='testHookResult'&&m.op===op));};
 await hook('setRaids',{enabled:false});await hook('peopleState',{clear:true,spawn:6});const village=await hook('village',{name:true});
 const people=village.named.filter(v=>!v.child).slice(0,4);assert.ok(people.length>=4,'need four villagers');
 const [A,B,C,D]=people;await hook('village',{bond:{a:A.id,b:B.id,d:40}});await hook('village',{bond:{a:B.id,b:C.id,d:-30}});
 const tc=(await hook('constructionState')).townCenters[0];const hx=(tc.x+4.5)*32,hy=(tc.y+.5)*32;
 const t0=Date.now();const warm=await fetch((process.env.SWORN_LLM_URL??'http://localhost:11434')+'/api/tags').then(r=>r.ok).catch(()=>false);assert.ok(warm,'Ollama not reachable');
 const open=async(npc)=>{
  for(const [i,v] of people.entries())await hook('village',{place:{id:v.id,x:v.id===npc.id?hx:hx+(12+i*3)*32,y:v.id===npc.id?hy:hy+(10+i*2)*32}});
  await hook('teleportPlayer',{x:hx,y:hy+32});const n=messages.length;await hook('heroLife',{interact:true});
  await wait(()=>messages.slice(n).some(m=>m.type==='dialogue'&&m.dialogue&&!m.dialogue.thinking));await sleep(3100);
 };
 const close=async()=>{const d=messages.filter(m=>m.type==='dialogue'&&m.dialogue).at(-1)?.dialogue;const i=d?.choices.findIndex(x=>/Farewell/.test(x.label))??-1;if(i>=0)send({type:'dialogueChoice',choice:i});await sleep(400);};
 const ask=async(npc,text,note='')=>{
  const n=messages.length,start=Date.now();send({type:'dialogueText',text});let firstMs=null;
  const firstWatch=setInterval(()=>{if(firstMs===null&&messages.slice(n).some(m=>m.dialogue?.text&&(m.dialogue.streaming||!m.dialogue.thinking)))firstMs=Date.now()-start;},5);
  let reply;try{reply=await wait(()=>messages.slice(n).find(m=>m.type==='dialogue'&&(m.close||m.dialogue&&!m.dialogue.thinking&&m.dialogue.text)),30000);}catch{reply=undefined;}
  clearInterval(firstWatch);const ms=Date.now()-start,line=reply?.close?'(conversation closed)':reply?.dialogue?.text??'(no reply)';if(firstMs===null)firstMs=ms;
  const partials=messages.slice(n).filter(m=>m.dialogue?.streaming).length;
  transcript.push({npc:npc.name,job:npc.kind,hero:text,reply:line,ms,firstMs,partials,note});console.log(`[first ${firstMs} ms, full ${ms} ms, ${partials} partials] ${npc.name}: ${text}\n   -> ${line}`);
  await sleep(Math.max(0,3100-(Date.now()-start)));
  // The NPC asked something: answer it (the next message is treated as the answer).
  if(/\?\s*$/.test(line)&&!note.startsWith('answer')){const q=line.toLowerCase();await ask(npc,/favou?rite/.test(q)?'Autumn, for the harvest feasts, and roast apples.':/where|from|home|grow/.test(q)?"I'm from the Saltway Coast; my mother still mends nets there.":/family|kin|mother|father|wife|children/.test(q)?'My mother and two sisters live by the sea.':/fight|battle|bandit|sword|scar/.test(q)?'I fought off three bandits on the north road last week.':'Mostly I wander the roads and help where I can.','answer to the NPC question');}
  return line;
 };
 const ollamaWarm=Date.now()-t0;
 // NPC A: tastes, consistency, directory, danger, lore, follow-up, news.
 await open(A);
 await ask(A,'Hello there!','greeting');
 await ask(A,"What's your favourite animal?",'persona');
 await ask(A,`Do you know ${B.name}?`,'directory (friend)');
 await ask(A,'Are you afraid of bandits here?','danger');
 await ask(A,'What do you know about the gods?','lore');
 await ask(A,'Which of them do you pray to most?','follow-up');
 await ask(A,"What's been happening lately?",'news');
 await ask(A,`And what about ${D.name}?`,'directory (follow-up)');
 await ask(A,'Remind me, what was your favourite animal?','consistency');
 await close();
 // NPC B: work, church, demons, askBack -> heroFacts -> recall, effect intent.
 await open(B);
 await ask(B,'Good evening. What work do you do?','job');
 await ask(B,'What do you think of the Church?','persona/lore');
 await ask(B,'Tell me about demons. Have you ever seen one?','lore');
 await ask(B,'What is Half-Latch?','lore (game name)');
 await ask(B,'Tell me about yourself.','persona');
 await ask(B,`Do you know ${C.name}?`,'directory (rival)');
 await ask(B,'Can you give me a sword?','effect: ask_item');
 await ask(B,'Do you remember anything I told you about myself?','heroFacts recall');
 await close();
 // NPC C: history, danger with direction, unknown names, fear.
 await open(C);
 await ask(C,"What's the history of this land?",'lore/history');
 await ask(C,'Is there anything dangerous near the village?','danger');
 await ask(C,'Which way is it from here?','follow-up');
 await ask(C,'Tell me about the Crusade.','lore');
 await ask(C,'Who is the king?','lore');
 await ask(C,'Do you know someone called Bartholomew Fizzwick?','unknown name');
 await ask(C,'What do you fear most?','persona');
 await ask(C,'Who was Saint Wren?','lore');
 await close();
 // Back to A: same answer later, after talking to others.
 await open(A);
 await ask(A,'Good to see you again. What was your favourite animal, did you say?','consistency after break');
 await ask(A,'What do you remember about me?','heroFacts recall after break');
 await close();
 writeFileSync(out,JSON.stringify({model:process.env.SWORN_LLM_MODEL??'qwen3:4b',ollamaWarmMs:ollamaWarm,transcript},null,1));console.log('wrote '+out);
}finally{ws?.close();try{process.kill(-proc.pid,'SIGTERM');}catch{}await sleep(200);try{process.kill(-proc.pid,'SIGKILL');}catch{}rmSync(saves,{recursive:true,force:true});}
