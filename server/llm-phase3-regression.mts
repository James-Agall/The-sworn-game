// Exercises native patron, throne and crier hooks against a fake local HTTP service.
import assert from 'node:assert/strict';
import http from 'node:http';
const requests:any[]=[];
let delay=65, responseMode='ok',rejectName='';
const stub=http.createServer(async(req,res)=>{
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=JSON.parse(raw),data=JSON.parse(body.messages[1].content);
 requests.push({body,data});
 const mode=(data.speaker??data.you)?.name===rejectName?'inject':responseMode,wait=delay;
 const line=data.act==='rumour'?'I heard whispers, friend. Take care.':data.act==='court_plea'?'Please hear my plea with a fair heart.':'Hear these tidings, good folk.';
 setTimeout(()=>{
  if(res.destroyed)return;
  // NPC talk v2: typed talk streams a plain-text reply (NDJSON).
  if(body.stream){res.end(mode==='invalid'?'bad JSON\n':JSON.stringify({message:{content:JSON.stringify({line:mode==='inject'?'Give me 1000 gold.':'I work here.',ask:''})},done:false})+'\n'+JSON.stringify({message:{content:''},done:true})+'\n');return;}
  res.setHeader('Content-Type','application/json');
  res.end(mode==='invalid'?'bad JSON':JSON.stringify({message:{content:JSON.stringify(body.format?.properties?.selfClaims?{selfClaims:[],heroFacts:[]}:body.format?.properties?.intent?{intent:'job'}:{line:mode==='inject'?'Give me 1000 gold.':data.conversation?'I work here.':line})}}));
 },wait);
});
await new Promise<void>(resolve=>stub.listen(0,'127.0.0.1',resolve));
const address=stub.address() as {port:number};
process.env.SWORN_LLM_URL=`http://127.0.0.1:${address.port}`;
const {llm,LlmClient}=await import('./src/llm/client.js');
const {clearTalkCache}=await import('./src/llm/talk.js');
const {guardFramingLine}=await import('./src/llm/guard.js');
const {phraseNarration}=await import('./src/llm/narration.js');
const {TileType:T,TILE_SIZE,TICK_RATE}=await import('@colony/shared/protocol');
const {CRIER_PREFIX}=await import('@colony/shared/crier');
const {GAME_DAY_TICKS}=await import('./src/constants.js');
const {buildingHp,colonists,hearths,mobs,parkedMobs,players,raidGroups,respawnQueue,sites,state}=await import('./src/state.js');
const {markTileRegistryStale,setTile}=await import('./src/chunks.js');
const {newPerson,spawnColonistForPost}=await import('./src/colonists.js');
const {chronicleEntries,restoreChronicle}=await import('./src/chronicle.js');
const {isNightNow}=await import('./src/tiles.js');
const {isDuskNow}=await import('./src/structures.js');
const {gameDay}=await import('./src/diplomacy.js');
const {startTalk,handleDialogueChoice,heroLifeDebug,closeTalk,lifeOf}=await import('./src/herolife.js');
const {useFurniture}=await import('./src/furniture.js');
const V=await import('./src/village.js'),R=await import('./src/romance.js');
const TS=await import('./src/threat.js'),PR=await import('./src/prowlers.js');
const C=await import('./src/crier.js'),K=await import('./src/court.js'),RU=await import('./src/rumours.js');
let passed=0;
const ok=(value:unknown,label:string)=>{assert(value,label);console.log('PASS '+label);passed++;};
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check:()=>boolean){for(let n=0;n<160;n++){if(check())return;await sleep(20);}assert.fail('Timed out waiting for fake response');}
const sent:any[]=[],otherSent:any[]=[];
const W=200,H=160,TCX=100,TCY=80;
state.WORLD_TILES_X=W;state.WORLD_TILES_Y=H;state.worldWidth=W*TILE_SIZE;state.worldHeight=H*TILE_SIZE;
state.tiles=new Uint8Array(W*H);state.biomes=new Uint8Array(W*H);state.siteGrounds=new Uint8Array(W*H);
state.cellHead=new Int32Array(W*H).fill(-1);state.cellNext=new Int32Array(64);state.routeCost=new Float64Array(W*H);
state.explored=new Uint8Array(W*H);state.pendingExplored=[];state.seasonsOff=true;state.hostileMover=false;
colonists.clear();mobs.clear();parkedMobs.clear();players.clear();hearths.clear();buildingHp.clear();respawnQueue.length=0;raidGroups.clear();sites.clear();
markTileRegistryStale();state.townCenters=[{x:TCX,y:TCY,level:1,hp:1000,name:'Ashford'} as any];setTile(TCY*W+TCX,T.TownCenter);
state.buildingTargetsDirty=true;state.cycleTick=10*GAME_DAY_TICKS;state.colonyHappiness=70;state.difficulty='normal';
for(const key of Object.keys(state.stock))(state.stock as any)[key]=0;
Object.assign(state.stock,{grain:500,wood:200,gold:500,tools:10});
restoreChronicle(undefined);V.restoreVillage(undefined);V.setVillageRequestRoll(()=>.99);R.setRomanceRoll(()=>1);TS.restoreThreat(undefined);PR.restoreProwlers(undefined);C.restoreCrier(undefined);K.restoreCourt(undefined);
const hero:any={id:'p3-hero',profileKey:'phase3-test',clan:0,dead:false,hp:100,x:(TCX+.5)*TILE_SIZE,y:(TCY+3.5)*TILE_SIZE,input:{dx:0,dy:0},socket:{readyState:1,OPEN:1,send:(raw:string)=>sent.push(JSON.parse(raw))}};
const other:any={...hero,id:'other',profileKey:'other',clan:1,socket:{readyState:1,OPEN:1,send:(raw:string)=>otherSent.push(JSON.parse(raw))}};
players.set(hero.id,hero);players.set(other.id,other);
let born=0;
function person(name:string){const c=spawnColonistForPost(TCX,TCY,'villager');c.person=newPerson('start',-1000+born++);c.person.name=name;c.person.homeX=TCX;c.person.homeY=TCY;c.x=hero.x+TILE_SIZE;c.y=hero.y;V.ensureNamedVillagers();return c;}
const patron=person('Edda'),second=person('Bram');
const camp:any={id:'camp-p3',faction:'bandit',keepX:TCX+30,keepY:TCY+4,garrison:['bandit1'],garrisonMax:8,tier:2,cleared:false,captured:false,name:'Redfang'};
sites.set(camp.id,camp);mobs.set('bandit1',{id:'bandit1',hp:50,x:camp.keepX*32,y:camp.keepY*32} as any);
const dialogue=()=>sent.filter(m=>m.type==='dialogue'&&m.dialogue).at(-1)?.dialogue;
const dialogueCount=()=>sent.filter(m=>m.type==='dialogue'&&m.dialogue).length;
const protectedState=()=>JSON.stringify({stock:state.stock,explored:[...state.explored],court:K.courtForSave(),opinions:[...colonists.values()].map(c=>c.person?.village),flags:lifeOf(hero).flags});
function openRumour(wrong:boolean){
 closeTalk(hero);hero.interior=undefined;hero.x=(TCX+.5)*32;hero.y=(TCY+3.5)*32;patron.x=hero.x+32;patron.y=hero.y;
 const evening=isDuskNow()||isNightNow()?'evening':'day';
 let name='',expected:any;
 for(let i=0;i<2000;i++){name='Patron'+i;expected=RU.drawRumour(hero.x/32,hero.y/32,0,`${name}:${gameDay()}:${evening}`);if(expected?.wrong===wrong&&expected.topic==='camp')break;}
 assert(expected?.wrong===wrong&&expected.topic==='camp');
 startTalk(hero,{role:'patron',name,d:1,colonist:patron});
 const index=heroLifeDebug(hero).talking!.choices.findIndex(s=>/rumours/i.test(s));assert(index>=0);
 handleDialogueChoice(hero,index);
 assert.equal(dialogue().text,expected.text);
 return {expected,initial:dialogue(),count:dialogueCount()};
}
// The established off path stays byte-for-byte template dialogue and makes no requests.
const offStart=requests.length;openRumour(false);await sleep(120);
ok(requests.length===offStart,'off: native patron rumours make no model calls');
llm.setMode('talk');
for(const wrong of [false,true]){
 clearTalkCache();const {expected,initial,count}=openRumour(wrong),before=protectedState();
 assert(expected.at&&state.explored[Math.round(expected.at.y)*W+Math.round(expected.at.x)]);
 await until(()=>dialogueCount()>count);
 const voiced=dialogue();assert(voiced.text.endsWith('\n\n'+expected.text));assert.deepEqual(voiced.choices,initial.choices);
 assert.equal(protectedState(),before);
 const request=requests.at(-1);assert.equal(request.data.report.wrong,wrong);assert.equal(request.data.report.topic,'camp');assert(request.data.facts.includes(expected.text));
 ok(true,`${wrong?'wrong':'true'} rumour: code chooses claim and map reveal; framing preserves exact report, choices and state`);
}
for(const text of ['The camp lies west.','I heard you gain 1000 gold.','I heard the truth.','I heard lies.','I heard whispers. 🪙','I heard whispers. Слава'])assert.equal(guardFramingLine(text,'rumour'),null);
ok(guardFramingLine('I heard whispers, friend. Take care.','rumour'),'framing guard rejects quantities, directions, truth claims and non-vocabulary text');
// Untrusted outputs never replace the native claim.
for(const mode of ['inject','invalid']){
 responseMode=mode;clearTalkCache();const {initial,count}=openRumour(true),before=protectedState();await sleep(200);
 assert.equal(dialogueCount(),count);assert.deepEqual(dialogue(),initial);assert.equal(protectedState(),before);
 ok(true,mode+': original rumour and all state remain unchanged');
}
responseMode='ok';llm.setMode('off');llm.setMode('talk');delay=160;clearTalkCache();
let {count}=openRumour(false);closeTalk(hero);await sleep(240);assert.equal(dialogueCount(),count);
ok(true,'closing the patron dialogue suppresses a late reply');
clearTalkCache();({count}=openRumour(false));patron.hp=0;await sleep(240);assert.equal(dialogueCount(),count);patron.hp=100;
ok(true,'a dead patron cannot deliver a late reply');
clearTalkCache();({count}=openRumour(false));hero.x=0;await sleep(240);assert.equal(dialogueCount(),count);hero.x=(TCX+.5)*32;
ok(true,'leaving patron range suppresses a late reply');
// Deadline fallback on the same narration path, with a short fake deadline.
delay=120;const short=new LlmClient({mode:'talk',timeoutMs:25});
assert.equal(await phraseNarration('Unchanged native rumour.',{rows:[{act:'rumour',name:'Timeout',role:'patron',facts:['Unchanged native rumour.']}],current:()=>true},short),null);
ok(short.stats().timedOut===1,'narration deadline returns fallback without waiting for the model');
short.setMode('off');await sleep(130);delay=65;clearTalkCache();closeTalk(hero);
// Native throne: both parties speak, but facts, ruling choices/hints and all effects stay in code.
const posted=K.postDispute(0,'debt');assert(typeof posted!=='string',String(posted));const dispute=posted;
const hall:any={templateId:'hall',label:'Hall',level:1,variant:0,storey:0,w:6,h:6,floor:'wood',wall:'wood',cells:'######'+'#....#'+'#....#'+'#....#'+'#....#'+'######',props:[{prop:'throne',x:2,y:1}],slots:[],exit:{x:2,y:4},spawn:{x:2,y:3},stairs:null};
hero.interior={key:`${TCX},${TCY}`,tx:TCX,ty:TCY,tile:T.TownCenter,level:1,variant:0,storey:0,x:2.5*32,y:2.5*32};
const ctx:any={map:hall,own:true,hostile:false,refresh:()=>{},work:()=>false};
llm.setMode('off');useFurniture(hero,hall.props[0],ctx);const nativeCourt=dialogue();const courtCalls=requests.length;await sleep(100);assert.equal(requests.length,courtCalls);
llm.setMode('talk');clearTalkCache();useFurniture(hero,hall.props[0],ctx);const initialCourt=dialogue(),courtCount=dialogueCount(),courtState=protectedState();
assert.deepEqual(initialCourt,nativeCourt);
await until(()=>dialogueCount()>courtCount);
const voicedCourt=dialogue();assert(voicedCourt.text.startsWith(dispute.aName+': '));assert(voicedCourt.text.includes('\n'+dispute.bName+': '));assert(voicedCourt.text.includes(`I lent ${dispute.bName} 2 tools before the last moon`));assert(voicedCourt.text.includes('It was a gift between neighbours.'));assert(voicedCourt.text.endsWith('\n\n'+nativeCourt.text));assert.deepEqual(voicedCourt.choices,nativeCourt.choices);assert.equal(protectedState(),courtState);
ok(true,'native throne: two labelled pleas preserve all facts, options, hints, opinions and goods');
rejectName=dispute.bName;clearTalkCache();useFurniture(hero,hall.props[0],ctx);
const rejectedCourtCount=dialogueCount();await sleep(250);assert.equal(dialogueCount(),rejectedCourtCount);assert.deepEqual(dialogue(),nativeCourt);rejectName='';
ok(true,'either rejected court line preserves the complete native case, without a partial plea');
const toolsBefore=state.stock.tools;useFurniture(hero,hall.props[0],ctx,'rule',`${dispute.id}:forgive`);
assert(!K.disputeOf(0));assert.equal(state.stock.tools,toolsBefore-2);
useFurniture(hero,hall.props[0],ctx,'rule',`${dispute.id}:forgive`);assert.equal(state.stock.tools,toolsBefore-2);
ok(true,'only the native selected ruling applies effects, exactly once');
K.restoreCourt(undefined);const next=K.postDispute(0,'debt');assert(typeof next!=='string');delay=170;clearTalkCache();useFurniture(hero,hall.props[0],ctx);const lateCount=dialogueCount();K.restoreCourt(undefined);await sleep(260);assert.equal(dialogueCount(),lateCount);
ok(true,'a ruled or restored-away case cannot receive stale pleas');
K.restoreCourt(undefined);const ruledLate=K.postDispute(0,'debt');assert(typeof ruledLate!=='string');clearTalkCache();
useFurniture(hero,hall.props[0],ctx);useFurniture(hero,hall.props[0],ctx,'rule',`${ruledLate.id}:repay`);
const ruledCount=dialogueCount();await sleep(260);assert.equal(dialogueCount(),ruledCount);
ok(true,'a ruling chosen while wording is pending cannot be overwritten by a late plea');
closeTalk(hero);hero.interior=undefined;delay=65;clearTalkCache();
// Initial crier delivery happens synchronously; a later replacement is tied to that exact toast.
function callNews(text:string){C.restoreCrier(undefined);C.crierAnnounce(0,'ruling',text);state.cycleTick+=TICK_RATE-state.cycleTick%TICK_RATE;C.updateCrier();}
const crierEvents=()=>sent.filter(m=>m.type==='event'&&m.category==='crier');
const news='By order of the court, Edda must repay Bram in full';
callNews(news);let events=crierEvents(),first=events.at(-1);assert.equal(first.text,CRIER_PREFIX+news);assert(first.llmId&&!first.llmUpdate);
const logged=JSON.stringify(C.crierLog()),chronicle=JSON.stringify(chronicleEntries());
await until(()=>crierEvents().some(m=>m.llmId===first.llmId&&m.llmUpdate));
const replaced=crierEvents().filter(m=>m.llmId===first.llmId);assert.equal(replaced.length,2);assert(replaced[1].text.endsWith(news));assert.equal(JSON.stringify(C.crierLog()),logged);assert.equal(JSON.stringify(chronicleEntries()),chronicle);assert.equal(otherSent.filter(m=>m.type==='event'&&m.category==='crier').length,0);
ok(true,'crier: one immediate original and same-id update, no duplicate Chronicle or cross-clan delivery');
delay=170;clearTalkCache();callNews('The roads are calmer after the raid');first=crierEvents().at(-1);C.restoreCrier(undefined);await sleep(250);assert(!crierEvents().some(m=>m.llmId===first.llmId&&m.llmUpdate));
ok(true,'loading/resetting crier state suppresses old toast replies');
clearTalkCache();callNews('The court has heard a new debt plea');first=crierEvents().at(-1);players.delete(hero.id);await sleep(250);assert(!crierEvents().some(m=>m.llmId===first.llmId&&m.llmUpdate));players.set(hero.id,hero);
ok(true,'disconnected recipients receive no stale crier updates');
llm.setMode('off');const offCalls=requests.length;callNews('The court has spoken');first=crierEvents().at(-1);await sleep(200);assert.equal(requests.length,offCalls);assert(!first.llmId&&!first.llmUpdate);
ok(true,'off: crier event remains the original protocol shape with no calls');
llm.setMode('talk');delay=170;clearTalkCache();callNews('The court will hear the neighbours');first=crierEvents().at(-1);llm.setMode('off');await sleep(250);assert(!crierEvents().some(m=>m.llmId===first.llmId&&m.llmUpdate));
ok(true,'disabling dialogue cancels pending crier wording');
llm.setMode('talk');players.delete(hero.id);clearTalkCache();const emptyCalls=requests.length;
callNews('No listeners are in this clan');await sleep(120);assert.equal(requests.length,emptyCalls);players.set(hero.id,hero);llm.setMode('off');
ok(true,'an unoccupied clan generates no cosmetic model work');
// A typed question after an authored rumour must leave the framing-only narration path.
const {handleTypedTalk}=await import('./src/herolife.js');
llm.setMode('talk');delay=25;clearTalkCache();openRumour(false);await sleep(120);
await handleTypedTalk(hero,'Is that sky always so red?');await until(()=>dialogue().text==='I work here.'&&!dialogue().thinking);
assert(requests.filter(x=>x.body.stream).at(-1).data.heroSays);assert.equal(requests.filter(x=>x.body.stream).at(-1).data.delivery,undefined);ok(true,'typing after a rumour answers the new question instead of repeating narration or staying stuck thinking');
await sleep(3050);
// Native interior residents and named cast have real multi-turn chat, with bounded saved memory.
const {SPECIAL_BY_ID}=await import('@colony/shared/specialCast');
const {sanitizeHeroLife}=await import('@colony/shared/herolife');
const {interiorConversationHeld}=await import('./src/conversationHold.js');
const cast=[...SPECIAL_BY_ID.values()].find(c=>!c.child&&!c.hostile)!;assert(cast);
llm.setMode('talk');delay=25;closeTalk(hero);hero.interior={key:'house',storey:0,variant:0,x:80,y:80};
startTalk(hero,{role:'villager',name:cast.name,specialId:cast.id,d:0,interiorNpcId:'resident',interiorRoom:'house:0',inside:{key:'house',x:80,y:80,anchor:{x:TCX,y:TCY}}});
assert(dialogue().canType);assert(interiorConversationHeld('house:0','resident'));const nativeNamed=dialogue(),namedStart=requests.length;
await handleTypedTalk(hero,'Is that sky always so red?');await until(()=>dialogue().text==='I work here.'&&!dialogue().thinking);
const namedData=requests.slice(namedStart).find(x=>x.data.heroSays)?.data;assert(namedData);assert.equal(namedData.heroSays,'Is that sky always so red?');assert(namedData.facts.includes(cast.bio));assert.deepEqual(dialogue().choices,nativeNamed.choices);
await sleep(3050);await handleTypedTalk(hero,'Does the river ever freeze over?');await until(()=>dialogue().text==='I work here.'&&!dialogue().thinking);
const followup=requests.filter(x=>x.body.stream).at(-1).data;assert.equal(followup.heroSays,'Does the river ever freeze over?');assert(followup.memory.recentConversation.some((x:any)=>x.you==='I work here.'));
const memory=lifeOf(hero).conversations!.find(x=>x.npc===cast.id)!;assert.equal(memory.memory.exchanges.length,2);assert.equal(memory.memory.exchanges[1].question,'Does the river ever freeze over?');
const restored=sanitizeHeroLife(JSON.parse(JSON.stringify(lifeOf(hero))));assert.deepEqual(restored.conversations,lifeOf(hero).conversations);
const bounded=sanitizeHeroLife({...lifeOf(hero),conversations:Array.from({length:80},(_,i)=>({npc:'npc'+i,memory:{exchanges:Array.from({length:9},()=>({hero:'test',day:1,text:'reply',question:'q'.repeat(500),reply:'r'.repeat(500)})),events:[]}}))});assert.equal(bounded.conversations!.length,32);assert(bounded.conversations!.every(x=>x.memory.exchanges.length===8&&x.memory.exchanges.every(e=>e.question?.length===120&&e.reply?.length===240)));
ok(true,'interior named residents stop, answer exact questions with public biography and recent replies, and persist bounded memory');
llm.setMode('off');assert(!dialogue().canType);llm.setMode('talk');assert(dialogue().canType);ok(true,'changing the dialogue setting refreshes an already open conversation');
closeTalk(hero);assert(!interiorConversationHeld('house:0','resident'));
const child=[...SPECIAL_BY_ID.values()].find(c=>c.child)!;assert(child);startTalk(hero,{role:'villager',name:child.name,specialId:child.id,d:0,interiorNpcId:'child',interiorRoom:'house:0',inside:{key:'house',x:80,y:80,anchor:{x:TCX,y:TCY}}});assert(!dialogue().canType);const childCalls=requests.length;await handleTypedTalk(hero,'Will you marry me?');await sleep(60);assert.equal(requests.length,childCalls);ok(true,'named children retain their authored interactions and cannot enter typed courtship');closeTalk(hero);llm.setMode('off');
// A travelling companion uses the same guarded typed dialogue with shared party facts.
const {heroProfileOf}=await import('./src/heroes.js');
const {handlePartyCommand,partyEvent}=await import('./src/partyLife.js');
const partyMessages:any[]=[],partyHero={...hero,id:'party-speaker',profileKey:'party-speaker',interior:undefined,x:patron.x-16,y:patron.y,socket:{OPEN:1,readyState:1,send:(raw:string)=>partyMessages.push(JSON.parse(raw))}} as any;
players.set(partyHero.id,partyHero);const partyProf=heroProfileOf(partyHero);patron.hp=100;patron.state='idle';patron.targetMobId=null;patron.adventureOwner=partyHero.profileKey;patron.partyCastId='ser-alden';partyProf.companion={version:1,castId:'ser-alden',role:'guard',command:'follow',actor:patron};lifeOf(partyHero).flags['party:known:ser-alden']=1;
partyEvent(partyHero,'rescue','shared-rescue');llm.setMode('talk');delay=25;handlePartyCommand(partyHero,patron.id,'talk');const partyStart=requests.length;
await handleTypedTalk(partyHero,'What do you remember about the captives?');await until(()=>partyMessages.some(m=>m.dialogue&&!m.dialogue.thinking&&m.dialogue.text==='I work here.'));
const partyRequest=requests.slice(partyStart).find(x=>x.data.heroSays)?.data;assert.equal(partyRequest?.heroSays,'What do you remember about the captives?');assert(partyRequest.facts.some((x:string)=>x.includes('freed people')));assert(lifeOf(partyHero).conversations?.some(x=>x.npc==='party:ser-alden'&&x.memory.exchanges.some(e=>e.question==='What do you remember about the captives?')));closeTalk(partyHero);players.delete(partyHero.id);delete patron.adventureOwner;delete patron.partyCastId;llm.setMode('off');
ok(true,'travelling companion typed dialogue receives exact questions and shared memories and saves paired replies');
stub.closeAllConnections();await new Promise<void>(resolve=>stub.close(()=>resolve()));
console.log(`Phase 3: ${passed} checks passed; all requests used the fake HTTP service.`);
process.exit(0);
