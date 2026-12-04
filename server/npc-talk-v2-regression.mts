// NPC talk v2 (fake model only): the single converse call, its guards, memory bounds, persona stability and the lore pack.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {LlmClient} from './src/llm/client.js';
import {converse,guardSpeech,conversePayload} from './src/llm/converse.js';
import {makePersona,personaOf} from './src/llm/persona.js';
import type {Knowledge} from './src/llm/knowledge.js';
import {cleanTalkMemory,cleanPersona,TALK_MEMORY_LIMITS} from '@colony/shared/llmTalk';
import {LORE} from '@colony/shared/lore';
let calls=0,delay=0,reply:unknown={},bodies:any[]=[];
const server=createServer(async(req,res)=>{calls++;let raw='';for await(const d of req)raw+=d;bodies.push(raw?JSON.parse(raw):{});await new Promise(r=>setTimeout(r,delay));res.end(JSON.stringify({message:{content:JSON.stringify(reply)},done:true}));});
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(server.address() as any).port;
const persona=makePersona('villager-1');
const k:Knowledge={name:'Edda',role:'farmer',persona,facts:['Your name is Edda. You work as farmer at Farm Plot.','Hesta lives in this village and works as builder; a good friend of yours.','Rusk Hold is a bandit camp to the north, a short walk away.'],selfClaims:['I keep bees behind the cottage.'],heroFacts:[],recent:[],memory:undefined};
const ok={intent:'small_talk',line:'The barn owl, I think. It keeps the mice from the grain.',askBack:'Do you keep any animals yourself?',selfClaims:['I like barn owls best.'],heroFacts:[]};
try{
 // Off mode: no request at all.
 const off=new LlmClient({url,mode:'off'});reply=ok;assert.equal(await converse(k,'What is your favourite animal?',off),null);assert.equal(calls,0,'Off mode must not call the model');
 // One call, longer deadline and reply budget, same context size as the preload.
 const c=new LlmClient({url,mode:'talk',timeoutMs:50});delay=150;
 const r=await converse(k,'What is your favourite animal?',c);delay=0;
 assert.equal(calls,1,'one model call per typed message');assert.ok(r&&r.line,'converse must outlast the short default deadline');
 assert.equal(r!.line,ok.line);assert.equal(r!.askBack,ok.askBack);assert.deepEqual(r!.selfClaims,ok.selfClaims);assert.equal(r!.intent,'small_talk');
 const body=bodies.at(-1);assert.equal(body.options.num_ctx,4096);assert.equal(body.options.num_predict,220);assert.equal(body.think,false);assert.deepEqual(body.format.properties.intent.enum.includes('ask_item'),true);
 const data=JSON.parse(body.messages[1].content);assert.equal(data.heroSays,'What is your favourite animal?');assert.equal(data.you.persona.favouriteAnimal,persona.animal);assert.deepEqual(data.memory.thingsYouSaidAboutYourself,['I keep bees behind the cottage.']);
 await c.preload();assert.equal(bodies.at(-1).options.num_ctx,4096,'preload must use the same num_ctx');
 // Guards: invented names, numbers and promises are rejected; supplied names pass.
 reply={...ok,line:'Bertram the tanner told me so.'};assert.equal((await converse(k,'Who told you?',c))!.line,null,'invented sentence-initial name');
 reply={...ok,line:'I heard it from old Bertram at the mill.'};assert.equal((await converse(k,'Who told you?',c))!.line,null,'invented mid-sentence name');
 reply={...ok,line:'There are 40 bandits at the camp.'};assert.equal((await converse(k,'How many bandits?',c))!.line,null,'invented number');
 reply={...ok,line:'I will give you my sword for that.'};assert.equal((await converse(k,'Give me your sword',c))!.line,null,'promise');
 assert.ok(c.stats().guardRejected>=4);
 reply={...ok,line:'Honestly, Hesta is my dearest friend. Rusk Hold frightens us both.'};assert.equal((await converse(k,'Do you know Hesta?',c))!.line,'Honestly, Hesta is my dearest friend. Rusk Hold frightens us both.');
 reply={...ok,line:'Aye.',selfClaims:['My cousin Wulfric taught me.','I hum while I work.'],askBack:'Where are you from'};const g=await converse(k,'Hi',c);
 assert.deepEqual(g!.selfClaims,['I hum while I work.'],'self claims are guarded like lines');assert.equal(g!.askBack,undefined,'askBack must be a question');
 // The hero's own words may be repeated back (heroFacts), never invented ones.
 const asked={...k,askedHero:'Where did you grow up?'};reply={...ok,intent:'small_talk',line:'The Saltway Coast! You must have seen the convoys.',askBack:'',selfClaims:[],heroFacts:['The hero grew up on the Saltway Coast.','The hero is a knight of Vessern.']};
 const h=await converse(asked,'I grew up on the Saltway Coast.',c);assert.deepEqual(h!.heroFacts,['The hero grew up on the Saltway Coast.']);assert.ok(h!.line);
 assert.equal(conversePayload(asked,'x').memory.youAskedTheHero,'Where did you grow up?');
 reply={...ok,line:'Owls are lovely. Do you like owls?',askBack:''};const moved=await converse(k,'Hi',c);assert.equal(moved!.line,'Owls are lovely.');assert.equal(moved!.askBack,'Do you like owls?','a trailing question becomes the askBack');
 reply={...ok,askBack:'And your family?'};assert.equal((await converse(asked,'By the sea.',c))!.askBack,undefined,'the answering turn never asks again');
 // Invalid shapes never reach the game.
 reply={intent:'give_gold',line:'Here.',askBack:'',selfClaims:[],heroFacts:[]};assert.equal(await converse(k,'Hi',c),null);
 reply={...ok,gold:100};assert.equal(await converse(k,'Hi',c),null);
 assert.equal(guardSpeech('Line one. Line two. Line three. Line four. Line five.','',{maxWords:60,maxChars:360,maxSentences:4}),null,'too many sentences');
 // Memory bounds.
 const big=cleanTalkMemory({exchanges:[...Array.from({length:20},(_,i)=>({hero:'a',day:1,text:'t'+i,question:'q'.repeat(500),reply:'r'.repeat(900)})),...Array.from({length:20},(_,i)=>({hero:'b',day:1,text:'u'+i}))],events:[],
  selfClaims:Array.from({length:30},(_,i)=>'claim '+i),heroFacts:Array.from({length:30},(_,i)=>({hero:'a',text:'fact '+i})),askBack:[{hero:'a',text:'old?'},{hero:'a',text:'new?'},{hero:'b',text:'b?'}]})!;
 assert.equal(big.exchanges.filter(x=>x.hero==='a').length,TALK_MEMORY_LIMITS.exchangesPerHero);assert.equal(big.exchanges.filter(x=>x.hero==='b').length,8);assert.equal(big.exchanges.filter(x=>x.hero==='a').at(-1)!.text,'t19');
 assert.ok(big.exchanges.every(x=>(x.question?.length??0)<=120&&(x.reply?.length??0)<=240));
 assert.equal(big.selfClaims!.length,16);assert.equal(big.selfClaims!.at(-1),'claim 29');assert.equal(big.heroFacts!.length,12);assert.deepEqual(big.askBack,[{hero:'a',text:'new?'},{hero:'b',text:'b?'}]);
 assert.deepEqual(cleanTalkMemory(JSON.parse(JSON.stringify(big))),big,'memory is stable through a save round trip');
 // Persona: seeded from the id, stable, saved on the holder and clean through JSON.
 assert.deepEqual(makePersona('villager-1'),persona);assert.notDeepEqual(makePersona('villager-2'),persona);
 const holder:{persona?:any}={};const first=personaOf('villager-7',holder);assert.deepEqual(holder.persona,first);assert.deepEqual(cleanPersona(JSON.parse(JSON.stringify(holder.persona))),first);
 holder.persona={...first,animal:'a cat'};assert.equal(personaOf('villager-7',holder).animal,'a cat','a saved persona wins');
 assert.equal(cleanPersona({...first,fear:42}),undefined);assert.equal(makePersona('x',true).faith,'devout, prays morning and night');
 // Lore pack: size, word limit, ids, audiences and no Book One secrets.
 assert.ok(LORE.length>=50&&LORE.length<=90,'lore pack size '+LORE.length);assert.equal(new Set(LORE.map(l=>l.id)).size,LORE.length);
 for(const l of LORE){assert.ok(l.text.split(/\s+/).length<=60,l.id+' over 60 words');assert.ok(['all','devout','soldier','learned'].includes(l.knownBy));for(const n of l.names)assert.ok(l.text.includes(n.split(' ')[0].replace(/'s$/,'')),l.id+' name '+n+' not in text');}
 const secret=/Wystan|Edmund|Isolde|Haelred|Agnes|Cora\b|Deepmere|Wound That Answered|Aldemar|Black Ledger|Masked Taint|Long Fade|wedding|Grieve|Seed\b/;for(const l of LORE)assert.ok(!secret.test(l.text),l.id+' leaks Book One plot');
 console.log('PASS NPC talk v2: single converse call, 10s/220-token budget, num_ctx parity, guards (names, numbers, promises, claims, askBack), Off mode, memory bounds, persona stability, lore pack');
}finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
