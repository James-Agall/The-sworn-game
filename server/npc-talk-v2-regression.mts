// NPC talk v2 (fake model only): streamed replies, code-decided intents, ask-back rules, low-priority bookkeeping and
// its cancellation, guards, memory bounds, persona stability and the lore pack.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {LlmClient,NUM_CTX} from './src/llm/client.js';
import {streamReply,extractFacts,askPlan,guardSpeech,replyPayload,spokenPart,similarQuestion} from './src/llm/converse.js';
import {effectIntent,topicIntent} from './src/llm/intents.js';
import {makePersona,personaOf} from './src/llm/persona.js';
import type {Knowledge} from './src/llm/knowledge.js';
import {cleanTalkMemory,cleanPersona,TALK_MEMORY_LIMITS} from '@colony/shared/llmTalk';
import {LORE} from '@colony/shared/lore';
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let calls=0,delay=0,gap=30,tokens:string[]=[],reply:unknown={},bodies:any[]=[];
const server=createServer(async(req,res)=>{calls++;let raw='';for await(const d of req)raw+=d;const body=raw?JSON.parse(raw):{};bodies.push(body);await sleep(delay);
 if(body.stream){for(const t of tokens){if(res.destroyed)return;res.write(JSON.stringify({message:{content:t},done:false})+'\n');await sleep(gap);}res.end(JSON.stringify({message:{content:''},done:true})+'\n');return;}
 res.end(JSON.stringify({message:{content:JSON.stringify(reply)},done:true}));});
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(server.address() as any).port;
const persona=makePersona('villager-1');
const k:Knowledge={name:'Edda',role:'farmer',persona,facts:['Your name is Edda. You work as farmer at Farm Plot.','Hesta lives in this village and works as builder; a good friend of yours.','Rusk Hold is a bandit camp to the north, a short walk away.'],selfClaims:['I keep bees behind the cottage.'],heroFacts:[],recent:[],askedBefore:[],memory:undefined};
// A streamed {"line","ask"} reply in small fragments, the way Ollama sends it.
const words=(line:string,ask='')=>JSON.stringify({line,ask}).match(/.{1,5}/gs)!;
try{
 // Off mode: no request at all.
 const off=new LlmClient({url,mode:'off'});tokens=words('The barn owl.');assert.equal(await streamReply(k,'Favourite animal?',askPlan(k),()=>{},off),null);assert.equal(calls,0,'Off mode must not call the model');
 // Streaming: partial spoken text arrives while generating; the ASK line is never shown as speech.
 const c=new LlmClient({url,mode:'talk',timeoutMs:50});
 tokens=words('The barn owl, I think. It keeps mice from the grain.','Where are you from?');const partials:string[]=[];const t0=performance.now();let first=0;
 const r=await streamReply(k,'What is your favourite animal?',{ask:true,asked:[]},s=>{if(!first)first=performance.now()-t0;partials.push(s);},c);
 assert.equal(calls,1);assert.ok(partials.length>=5,'partials streamed: '+partials.length);assert.ok(first<200,'first words before the reply completes ('+Math.round(first)+' ms)');
 assert.ok(partials.every(x=>!/Where|"|ask/.test(x)),'only the decoded line shows as speech');assert.ok(partials.every((x,i)=>i===0||x.length>=partials[i-1].length),'partials grow');
 assert.equal(r!.line,'The barn owl, I think. It keeps mice from the grain.');assert.equal(r!.askBack,'Where are you from?');
 const body=bodies.at(-1);assert.equal(body.stream,true);assert.deepEqual(Object.keys(body.format.properties),['line','ask'],'the line is the first field');assert.equal(body.options.num_ctx,NUM_CTX);assert.equal(body.options.num_ctx,4096);assert.equal(body.think,false);
 const data=JSON.parse(body.messages[1].content);assert.equal(data.heroSays,'What is your favourite animal?');assert.equal(data.you.persona.favouriteAnimal,persona.animal);assert.equal(data.askTheHero,true);
 await c.preload();assert.equal(bodies.at(-1).options.num_ctx,4096,'preload must use the same num_ctx');
 assert.equal(spokenPart('{"line":"Aye, the owl.","as'),'Aye, the owl.');assert.equal(spokenPart('{"line": "Aye \\'),'Aye');assert.equal(spokenPart('{"line":"Say \\"aye\\" t'),'Say "aye" t');assert.equal(spokenPart('{"li'),'');
 // Ask-back rules: only when allowed, never a repeat, never in the line when not allowed.
 tokens=words('Owls are lovely. Do you like owls?');assert.deepEqual(await streamReply(k,'Hi',{ask:false,asked:[]},()=>{},c),{line:'Owls are lovely.'},'a question is dropped when asking is not allowed');
 tokens=words('Owls are lovely.','Where did you grow up, friend?');assert.deepEqual(await streamReply(k,'Hi',{ask:true,asked:['Where did you grow up?']},()=>{},c),{line:'Owls are lovely.'},'a repeated question is dropped');
 tokens=words("Hello, I'm Edda. What's your name? Well met.","What's your name?");assert.equal((await streamReply(k,'Hi',{ask:true,asked:[]},()=>{},c))!.askBack,undefined,'no second question when the line asks one');
 tokens=words('Quiet, mostly.',"What's been happening with you lately?");assert.equal((await streamReply(k,"What's been happening lately?",{ask:true,asked:[]},()=>{},c))!.askBack,undefined,'the hero\'s question is not handed back');
 tokens=words('Aye.','What did you think of the hero?');assert.equal((await streamReply(k,'Hm',{ask:true,asked:[]},()=>{},c))!.askBack,undefined,'no third-person hero question');
 tokens=words('Aye.','Do you have any children?');assert.equal((await streamReply(k,'Hm',{ask:true,asked:['Where did you grow up?']},()=>{},c))!.askBack,'Do you have any children?');
 assert.ok(similarQuestion('Where did you grow up?','Where did you grow up, friend?'));assert.ok(!similarQuestion('Where did you grow up?','Do you have any children?'));
 const answering={...k,askedHero:'Where did you grow up?',askedBefore:['Where did you grow up?']};const ap=askPlan(answering);
 assert.equal(ap.ask,false,'the answering turn never asks');assert.equal(ap.answering,'Where did you grow up?');assert.equal(replyPayload(answering,'By the sea.',ap).heroIsAnswering,'Where did you grow up?');
 assert.equal(askPlan({...k,recent:[{hero:'Hi',you:'Hello. Where are you from?'},{hero:'The coast.',you:'Lovely.'}]}).ask,false,'never twice within three replies');
 assert.equal(askPlan({...k,recent:[{hero:'a',you:'b.'},{hero:'c',you:'d.'}]}).ask,true);
 // Guards on the finished line: the caller replaces the streamed text with the native answer.
 for(const bad of ['Bertram the tanner told me so.','I heard it from old Bertram at the mill.','There are 40 bandits at the camp.','I will give you my sword for that.']){tokens=words(bad);let seen='';const g=await streamReply(k,'Tell me',{ask:false,asked:[]},s=>seen=s,c);assert.equal(g?.line,null,bad);assert.equal(g?.rejected?.said,bad);assert.ok(seen.length>0,'the rejected line had been streamed');}
 assert.ok(c.stats().guardRejected>=4);
 tokens=words('Honestly, Hesta is my dearest friend. Rusk Hold frightens us both.');assert.equal((await streamReply(k,'Do you know Hesta?',{ask:false,asked:[]},()=>{},c))!.line,'Honestly, Hesta is my dearest friend. Rusk Hold frightens us both.');
 tokens=words('word '.repeat(300));assert.equal(await streamReply(k,'Talk',{ask:false,asked:[]},()=>{},c),null,'over-long stream is cut off');
 const stop=new LlmClient({url,mode:'talk',timeoutMs:5000});tokens=words('One two three four five six seven eight nine ten.');gap=40;const stopping=streamReply(k,'x',{ask:false,asked:[]},()=>{},stop);await sleep(120);stop.setMode('off');assert.equal(await stopping,null,'Off mid-stream drops the reply');
 assert.equal(guardSpeech('Line one. Line two. Line three. Line four. Line five.','',{maxWords:60,maxChars:360,maxSentences:4}),null,'too many sentences');
 // Bookkeeping: guarded, low priority, cancelled by a new reply, skipped when superseded.
 gap=30;reply={selfClaims:['My cousin Wulfric taught me.','I hum while I work.'],heroFacts:['The hero grew up on the Saltway Coast.','The hero is a knight of Vessern.','I like the hero.']};
 const ex=await extractFacts(k,'I grew up on the Saltway Coast.','How lovely. I hum while I work.',()=>true,c);
 assert.deepEqual(ex,{selfClaims:['I hum while I work.'],heroFacts:['The hero grew up on the Saltway Coast.']});
 const q=new LlmClient({url,mode:'talk',timeoutMs:5000});delay=200;const before={...q.stats()};
 const slowExtract=extractFacts(k,'Hi','Hello.',()=>true,q);await sleep(40);delay=0;tokens=words('Aye.');
 const quick=streamReply(k,'Again?',{ask:false,asked:[]},()=>{},q);assert.equal(await slowExtract,null,'a new reply cancels running bookkeeping');assert.equal((await quick)!.line,'Aye.');
 const st=q.stats();assert.equal(st.cancelled,before.cancelled+1);assert.equal(st.failed,before.failed,'a cancel is not a failure (no breaker strike)');
 let live=true;gap=60;tokens=words('One moment, let me think on it.');const n0=calls;const replying=streamReply(k,'Hm?',{ask:false,asked:[]},()=>{},q);await sleep(10);
 const stale=extractFacts(k,'Hm?','One moment.',()=>live,q);live=false;await replying;assert.equal(await stale,null);await sleep(30);assert.equal(calls,n0+1,'superseded bookkeeping makes no request');
 // Code-decided intents (no model call): effects only when unambiguous.
 const intents:[string,string|null][]=[['Goodbye!','goodbye'],['Farewell, friend.','goodbye'],['I must go.','goodbye'],['See you later','goodbye'],['bye then','goodbye'],
  ['Later we fought bandits on the road.',null],['I must go to the mill tomorrow and buy flour.',null],['Do you say goodbye to the dead here?',null],
  ['You are a fool.','insult'],['Shut up, you old wretch!','insult'],['Are you afraid of being called a coward?',null],['My brother is a fool.',null],
  ['Give me your sword.','ask_item'],['Can I have some bread?','ask_item'],['Hand over the gold!','ask_item'],['Give me your honest opinion.',null],['Can I have a word about the gods?',null],
  ['Will you marry me?','flirt'],['You are beautiful.','flirt'],['Is the church beautiful?',null],
  ['Help me fight the bandits.','ask_help'],['Will you join me?','ask_help'],['Do you need help with the harvest?',null],
  ["What's your favourite animal?",null],['Do you know Hesta?',null],['Who was Saint Wren?',null],['Hello there!',null]];
 for(const [text,want] of intents)assert.equal(effectIntent(text),want,text);
 assert.equal(topicIntent('Hello there!'),'greet');assert.equal(topicIntent('Tell me about your family.'),'family');assert.equal(topicIntent('What work do you do?'),'job');assert.equal(topicIntent("What's been happening lately?"),'rumour');assert.equal(topicIntent('Who was Saint Wren?'),'small_talk');
 // Memory bounds.
 const big=cleanTalkMemory({exchanges:[...Array.from({length:20},(_,i)=>({hero:'a',day:1,text:'t'+i,question:'q'.repeat(500),reply:'r'.repeat(900)})),...Array.from({length:20},(_,i)=>({hero:'b',day:1,text:'u'+i}))],events:[],
  selfClaims:Array.from({length:30},(_,i)=>'claim '+i),heroFacts:Array.from({length:30},(_,i)=>({hero:'a',text:'fact '+i+'x'.repeat(400)})),askBack:[{hero:'a',text:'old?'},{hero:'a',text:'new?'},{hero:'b',text:'b?'}],
  asked:Array.from({length:30},(_,i)=>({hero:'a',text:'q'+i+'?'}))})!;
 assert.equal(big.exchanges.filter(x=>x.hero==='a').length,TALK_MEMORY_LIMITS.exchangesPerHero);assert.equal(big.exchanges.filter(x=>x.hero==='b').length,8);assert.equal(big.exchanges.filter(x=>x.hero==='a').at(-1)!.text,'t19');
 assert.ok(big.exchanges.every(x=>(x.question?.length??0)<=120&&(x.reply?.length??0)<=240));
 assert.equal(big.selfClaims!.length,16);assert.equal(big.selfClaims!.at(-1),'claim 29');assert.equal(big.heroFacts!.length,12);assert.ok(big.heroFacts!.every(x=>x.text.length<=200));
 assert.deepEqual(big.askBack,[{hero:'a',text:'new?'},{hero:'b',text:'b?'}]);assert.equal(big.asked!.length,12);assert.equal(big.asked!.at(-1)!.text,'q29?');
 assert.deepEqual(cleanTalkMemory(JSON.parse(JSON.stringify(big))),big,'memory is stable through a save round trip');
 // Persona: seeded from the id, stable, saved on the holder and clean through JSON.
 assert.deepEqual(makePersona('villager-1'),persona);assert.notDeepEqual(makePersona('villager-2'),persona);
 const holder:{persona?:any}={};const first1=personaOf('villager-7',holder);assert.deepEqual(holder.persona,first1);assert.deepEqual(cleanPersona(JSON.parse(JSON.stringify(holder.persona))),first1);
 holder.persona={...first1,animal:'a cat'};assert.equal(personaOf('villager-7',holder).animal,'a cat','a saved persona wins');
 assert.equal(cleanPersona({...first1,fear:42}),undefined);assert.equal(makePersona('x',true).faith,'devout, prays morning and night');
 // Lore pack: size, word limit, ids, audiences and no Book One secrets.
 assert.ok(LORE.length>=50&&LORE.length<=90,'lore pack size '+LORE.length);assert.equal(new Set(LORE.map(l=>l.id)).size,LORE.length);
 for(const l of LORE){assert.ok(l.text.split(/\s+/).length<=60,l.id+' over 60 words');assert.ok(['all','devout','soldier','learned'].includes(l.knownBy));for(const n of l.names)assert.ok(l.text.includes(n.split(' ')[0].replace(/'s$/,'')),l.id+' name '+n+' not in text');}
 const secret=/Wystan|Edmund|Isolde|Haelred|Agnes|Cora\b|Deepmere|Wound That Answered|Aldemar|Black Ledger|Masked Taint|Long Fade|wedding|Grieve|Seed\b/;for(const l of LORE)assert.ok(!secret.test(l.text),l.id+' leaks Book One plot');
 console.log('PASS NPC talk v2: streamed partials (decoded line only), line-first JSON reply, num_ctx parity, ask-back rules (allowed / answering / no repeat / 1 in 3), guards replace streamed text, stream size cap, Off mid-stream, bookkeeping guarded + cancelled by a reply + skipped when superseded, code intents, memory bounds, persona, lore pack');
}finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
