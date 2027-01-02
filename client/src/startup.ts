import type {ClientMessage, Difficulty, HeroAppearance, MatchInfo, SaveInfo, SaveSlot, StartId, WorldRules} from '@colony/shared/protocol';

export interface StartupPrefs {
 entry:'new'|'continue'|'join';
 connectionServerUrl?:string;
 matchPassword?:string;
 joinClan:string;
 preferredDifficulty:Difficulty;
 preferredWorldSize:number|undefined;
 pendingLoadSlot:SaveSlot|null;
 preferredCreative:boolean;
 preferredSolo:boolean;
 preferredRules:WorldRules;
 noCoach?:boolean; // New Game's "Show me how to play" is not ticked
 preferredStart?:StartId; // Q6.5: this session's restarts begin the same way
 enforceGameMode:boolean;
 pendingCreatorAppearance:HeroAppearance|null;
}
export const newWorldRules=(p:Pick<StartupPrefs,'preferredRules'|'preferredStart'|'noCoach'>):WorldRules=>({...p.preferredRules,...(p.preferredStart?{start:p.preferredStart}:{}),...(p.noCoach?{coach:false as const}:{})});
// Consume startup effects once. Merely joining must never reset a world, claim settings or change a hero.
export function startupMessages(p:StartupPrefs):ClientMessage[]{
 if(p.entry==='join')return [];
 if(p.pendingLoadSlot){const slot=p.pendingLoadSlot;p.pendingLoadSlot=null;return [{type:'loadGame',slot}];}
 if(p.enforceGameMode){p.enforceGameMode=false;return [{type:'restart',difficulty:p.preferredDifficulty,worldSize:p.preferredWorldSize,creative:p.preferredCreative,solo:p.preferredSolo&&!p.preferredCreative,rules:newWorldRules(p)}];}
 if(p.pendingCreatorAppearance){const appearance=p.pendingCreatorAppearance;p.pendingCreatorAppearance=null;return [{type:'setHeroAppearance',appearance}];}
 return [];
}
export function matchAddress(raw:string):string{
 const value=raw.trim();if(!value)throw Error('Enter a match address.');
 const bare=!/^[a-z][a-z0-9+.-]*:\/\//i.test(value),url=new URL(bare?'ws://'+value:value);
 if(!['ws:','wss:','http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||(url.pathname&&url.pathname!=='/'))throw Error('Use a host and port, such as localhost:8080.');
 if(bare&&!url.port)url.port='8080';
 url.protocol=url.protocol==='https:'||url.protocol==='wss:'?'wss:':'ws:';
 return url.origin;
}
export function matchHttpUrl(address:string,path:string){const u=new URL(address);u.protocol=u.protocol==='wss:'?'https:':'http:';u.pathname=path;return u.toString();}
export function latestSave(saves:SaveInfo[]):SaveInfo|undefined{
 return saves.reduce<SaveInfo|undefined>((best,s)=>!best||(Date.parse(s.savedAt)||0)>(Date.parse(best.savedAt)||0)?s:best,undefined);
}
export function isMatchInfo(raw:unknown):raw is MatchInfo{
 if(!raw||typeof raw!=='object')return false;const m=raw as MatchInfo;
 const count=(x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=0;
 return !!m.worldSize&&count(m.worldSize.width)&&m.worldSize.width>0&&count(m.worldSize.height)&&m.worldSize.height>0&&count(m.players)&&typeof m.creative==='boolean'&&['easy','normal','hard'].includes(m.difficulty)&&Array.isArray(m.clans)&&m.clans.length>0&&m.clans.length<=1000&&m.clans.every(c=>c&&count(c.id)&&c.id<=999&&typeof c.name==='string'&&c.name.length<=120&&count(c.players));
}
