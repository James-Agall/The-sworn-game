import assert from 'node:assert/strict';
import {startupMessages,matchAddress,matchHttpUrl,latestSave,isMatchInfo,type StartupPrefs} from './src/startup.ts';
import {DEFAULT_HERO_APPEARANCE,type SaveInfo} from '@colony/shared/protocol';
const prefs=(patch:Partial<StartupPrefs>={}):StartupPrefs=>({entry:'join',joinClan:'0',preferredDifficulty:'hard',preferredWorldSize:160,pendingLoadSlot:null,preferredCreative:false,preferredSolo:false,preferredRules:{raids:'fewer'},enforceGameMode:false,pendingCreatorAppearance:null,...patch});
for(const joinClan of ['0','1','new']){
 const p=prefs({joinClan});for(let i=0;i<3;i++)assert.deepEqual(startupMessages(p),[],'joining or a later welcome must not reset, claim settings, load saves or change appearance');
}
for(const mode of ['colony','solo','creative']){
 const p=prefs({entry:'new',enforceGameMode:true,preferredCreative:mode==='creative',preferredSolo:mode==='solo',pendingCreatorAppearance:{...DEFAULT_HERO_APPEARANCE}});
 assert.deepEqual(startupMessages(p),[{type:'restart',difficulty:'hard',worldSize:160,creative:mode==='creative',solo:mode==='solo',rules:{raids:'fewer'}}],'every New Game must create a world even when the server is already in the same mode');
 assert.deepEqual(startupMessages(p),[{type:'setHeroAppearance',appearance:DEFAULT_HERO_APPEARANCE}],'appearance applies after the restart welcome, never to the old world');
 assert.deepEqual(startupMessages(p),[],'later welcomes must not trigger another restart');
}
const resume=prefs({entry:'continue',pendingLoadSlot:'slot2'});assert.deepEqual(startupMessages(resume),[{type:'loadGame',slot:'slot2'}]);assert.deepEqual(startupMessages(resume),[]);
const saves=[{slot:'autosave-10',savedAt:'2026-12-01T10:00:00Z'},{slot:'slot1',savedAt:'2026-12-01T11:00:00Z'},{slot:'creative',savedAt:'2026-12-01T09:00:00Z'}] as SaveInfo[];
assert.equal(latestSave(saves)?.slot,'slot1');assert.equal(latestSave([]),undefined);
for(const [raw,wanted] of [['localhost:8080','ws://localhost:8080'],['host','ws://host:8080'],['https://match.example/','wss://match.example'],['ws://[::1]:31980','ws://[::1]:31980']])assert.equal(matchAddress(raw),wanted);
for(const raw of ['', 'file:///tmp/game','javascript:alert(1)','https://user:pass@host','ws://host/game','ws://host?clan=new','ws://host/#x'])assert.throws(()=>matchAddress(raw),raw);
assert.equal(matchHttpUrl('wss://match.example','/match'),'https://match.example/match');
const info={worldSize:{width:160,height:160},players:2,difficulty:'normal',creative:false,clans:[{id:0,name:'The Colony',players:2}]};assert(isMatchInfo(info));for(const patch of [{players:-1},{clans:[]},{clans:[{id:'0',name:'Bad',players:1}]},{difficulty:'impossible'}, {worldSize:{width:0,height:160}}])assert(!isMatchInfo({...info,...patch}));
console.log('PASS start menu: join has no world/hero side effects; all new modes restart once; Continue loads once; latest save and host validation');
