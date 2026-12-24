import type {HeroSkill} from './herolife.js';
import type {ArmyDays} from './towns.js';
export type PartyOrder='follow'|'hold'|'retreat';
export type PartyCommand=PartyOrder|'regroup'|'dismiss'|'talk'|'mute';
export interface PartyMemory {key:string;day:number;text:string}
export interface PartyBond {id:string;bond:number;memories:PartyMemory[];milestones:string[];lessonDay?:number}
export interface PartyLife {version:1;muted:boolean;people:PartyBond[]}
export interface PartyMember {id:string;castId?:string;name:string;role:string;hp:number;maxHp:number;order:PartyOrder;status:string;bond:number;stage:string;near:boolean}
// Q3.14 Companion roles: a clan's Keep heroes take a role; each role uses one or two of the hero's skills
// (server/src/companionRoles.ts).
export type PartyRoleId='quartermaster'|'steward'|'captain';
export const PARTY_ROLES:{id:PartyRoleId;label:string;skills:HeroSkill[];text:string}[]=[
 {id:'quartermaster',label:'Quartermaster',skills:['trading','farming'],text:'Less of the army\u2019s food is wasted.'},
 {id:'steward',label:'Steward',skills:['building','speech'],text:'Runs the home town while you are away.'},
 {id:'captain',label:'Captain',skills:['speech'],text:'Leads a task force that is not following you.'},
];
// Q4b.4 What the steward puts first while the host is away: the order as the player says it, and as it is repeated back.
export type StewardObjective='industry'|'army'|'taxes'|'steady';
export const STEWARD_OBJECTIVES:{id:StewardObjective;label:string;order:string;repeat:string}[]=[
 {id:'industry',label:'Industry',order:'Put industry first.',repeat:'You want industry put first: I spend our spare goods on better workplaces, then homes.'},
 {id:'army',label:'Army',order:'Put the army first.',repeat:'You want the army put first: I train soldiers for the garrison and spend on weapons and armour.'},
 {id:'taxes',label:'Taxes',order:'Raise taxes.',repeat:'You want gold in the treasury: I tax the households each day and spend nothing but repairs. The people will not like it.'},
 {id:'steady',label:'Repairs only',order:'Only keep the town in repair.',repeat:'You want no spending: I keep the town in repair and touch nothing else.'},
];
export interface StewardView {objective:StewardObjective;asked?:StewardObjective;problem?:string;away?:boolean;log:{day:number;text:string}[]}
export interface PartyRoleView {id:PartyRoleId;holderId?:string;holderName?:string;level:number;skills:{id:HeroSkill;level:number}[];slot?:number;effect:string}
export interface PartyRolesView {roles:PartyRoleView[];heroes:{id:string;name:string;level:number;role?:PartyRoleId}[];slots:number[]}
export interface PartyView {members:PartyMember[];muted:boolean;remark?:{id:string;text:string};down:{id:string;name:string;church:{x:number;y:number}|null}[];atChurch:boolean;steward?:StewardView;roles?:PartyRolesView;days?:ArmyDays&{soldiers:number}}
export const bondStage=(n:number)=>n>=60?'Trusted':n>=25?'Companion':'Acquainted';
export function cleanPartyLife(raw:unknown):PartyLife{
 const r=raw&&typeof raw==='object'?raw as Partial<PartyLife>:{};
 const text=(x:unknown,n:number)=>typeof x==='string'?x.replace(/[\x00-\x1f<>`{}]/g,' ').slice(0,n):'';
 const number=(x:unknown,max:number)=>typeof x==='number'&&Number.isFinite(x)?Math.max(0,Math.min(max,Math.floor(x))):0;
 const seen=new Set<string>();
 return {version:1,muted:r.muted===true,people:(Array.isArray(r.people)?r.people:[]).slice(-32).flatMap(p=>{
  const id=text(p?.id,100);if(!id||seen.has(id))return [];seen.add(id);
  return [{id,bond:number(p.bond,100),milestones:(Array.isArray(p.milestones)?p.milestones:[]).filter(x=>typeof x==='string').slice(-128).map(x=>text(x,120)),memories:(Array.isArray(p.memories)?p.memories:[]).slice(-8).flatMap(m=>m&&text(m.text,200)?[{key:text(m.key,120),day:number(m.day,1e8),text:text(m.text,200)}]:[]),...(typeof p.lessonDay==='number'?{lessonDay:number(p.lessonDay,1e8)}:{})}];
 })};
}
export function rememberParty(b:PartyBond,event:PartyMemory,gain=0){
 if(b.milestones.includes(event.key)||b.memories.some(m=>m.key===event.key))return false;
 b.memories.push(event);b.memories=b.memories.slice(-8);
 if(gain>0){b.milestones.push(event.key);b.milestones=b.milestones.slice(-128);b.bond=Math.min(100,b.bond+gain);}
 return true;
}
