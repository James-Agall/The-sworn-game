import type {Colonist,Mob,Player} from './types.js';
import {colonists,mobs,players,sites,state} from './state.js';
type Speaker=Colonist|Mob;
let partyLookup:(p:Player,s:Speaker)=>boolean=()=>false;
export function setConversationPartyLookup(fn:typeof partyLookup){partyLookup=fn;}
interface Hold {player:Player;speaker?:Speaker;interior?:{key:string;room:string;id:string;storey:number;variant:number};world:Uint8Array;playerHp:number;speakerHp:number;at:number}
const byPlayer=new Map<string,Hold>(),bySpeaker=new WeakMap<Speaker,Set<Hold>>(),byInterior=new Map<string,Set<Hold>>();
const interiorKey=(room:string,id:string)=>room+'\0'+id;
export const TALK_IDLE_MS=180000;
export function releaseConversation(player:Player|string){
 const id=typeof player==='string'?player:player.id,h=byPlayer.get(id);if(!h)return;
 byPlayer.delete(id);
 if(h.speaker){const group=bySpeaker.get(h.speaker);group?.delete(h);if(!group?.size)bySpeaker.delete(h.speaker);}
 if(h.interior){const key=interiorKey(h.interior.room,h.interior.id),group=byInterior.get(key);group?.delete(h);if(!group?.size)byInterior.delete(key);}
}
export function holdConversation(player:Player,speaker?:Speaker,interior?:{key:string;room:string;id:string}){
 releaseConversation(player);
 const hold:Hold={player,speaker,world:state.tiles,playerHp:player.hp,speakerHp:speaker?.hp??1,at:performance.now(),...(interior?{interior:{...interior,storey:player.interior?.storey??0,variant:player.interior?.variant??0}}:{})};byPlayer.set(player.id,hold);
 if(speaker){let group=bySpeaker.get(speaker);if(!group)bySpeaker.set(speaker,group=new Set());group.add(hold);}
 if(interior){const key=interiorKey(interior.room,interior.id);let group=byInterior.get(key);if(!group)byInterior.set(key,group=new Set());group.add(hold);}
}
export function touchConversation(player:Player){const hold=byPlayer.get(player.id);if(hold)hold.at=performance.now();}
function valid(h:Hold,now:number){
 const p=h.player,s=h.speaker,m=s as Mob,c=s as Colonist;
 if(h.world!==state.tiles)return false;
 if(h.interior&&(!p.interior||p.interior.key!==h.interior.key||p.interior.storey!==h.interior.storey||p.interior.variant!==h.interior.variant))return false;
 if(players.get(p.id)!==p||p.dead||p.hp<=0||p.hp<h.playerHp||now-h.at>TALK_IDLE_MS)return false;
 if(!s)return !!h.interior;
 if(s.hp<=0||s.hp<h.speakerHp)return false;
 if(colonists.get(s.id)!==s&&mobs.get(s.id)!==s&&!partyLookup(p,s))return false;
 // Conversation is never crowd control: damage, a real combat target or town hostility ends it.
 if(c.targetMobId||c.targetHearthId||c.creativeTarget||c.state==='attacking'||m.guardianActive||(m.targetType&&m.targetId)||m.tactic==='rout'||m.tactic==='leave')return false;
 if(m.siteId&&sites.get(m.siteId)?.provoked)return false;
 return true;
}
export function conversationActive(player:Player,speaker?:Speaker,now=performance.now()){
 const h=byPlayer.get(player.id);if(!h)return false;
 if(!valid(h,now)){releaseConversation(player);return false;}return !speaker||h.speaker===speaker;
}
// Q7.6: people out walking with a hero (village.ts walkStep) keep walking while they talk.
export const walkingAndTalking=new Set<string>();
export function conversationHeld(speaker:Speaker){
 const group=bySpeaker.get(speaker);if(!group)return false;const now=performance.now();
 for(const h of group)if(!valid(h,now))releaseConversation(h.player);
 return (bySpeaker.get(speaker)?.size??0)>0;
}
export function interiorConversationHeld(room:string,id:string){
 if(!byInterior.size)return false;
 const key=interiorKey(room,id),group=byInterior.get(key);if(!group)return false;const now=performance.now();
 for(const h of group)if(!valid(h,now))releaseConversation(h.player);return (byInterior.get(key)?.size??0)>0;
}
export function pruneConversations(now=performance.now()){
 for(const h of byPlayer.values())if(!valid(h,now))releaseConversation(h.player);
}
