import {buildBanditInterior} from './banditInteriors.js';
import {scatterHostileInterior} from './hostileScatter.js';
import {buildRuin} from './ruins.js';
import {TileType,type MobKind} from './protocol.js';
import {interiorSolidGrid,type InteriorMap,type InteriorProp} from './interiors.js';
export type EncounterKind='camp'|'cave'|'ruin';
export const ENCOUNTER_TILES=[TileType.CampEntrance,TileType.CaveEntrance,TileType.RuinEntrance] as const;
export const encounterKind=(tile:number):EncounterKind|undefined=>(tile===TileType.CampEntrance||tile===TileType.CampSideEntrance)?'camp':tile===TileType.CaveEntrance?'cave':(tile===TileType.RuinEntrance||tile===TileType.RuinSideEntrance)?'ruin':undefined;
export const encounterAnchor=(x:number,y:number,tile:number)=>tile===TileType.CampSideEntrance?{x:Math.floor(x/32)*32+16,y:Math.floor(y/32)*32+26}:tile===TileType.RuinSideEntrance?{x:Math.floor(x/32)*32+16,y:Math.floor(y/32)*32+27}:{x,y};
export const encounterVariant=(x:number,y:number)=>Math.abs(x*7+y*11)%4;
export const ENCOUNTER_LABEL:Record<EncounterKind,string>={camp:'Bandit camp',cave:'Cavern',ruin:'Ancient ruins'};
// Role mix (COMBAT-DEPTH-2026-11-27.md): camp = grunts + archers + two elites; cave = flankers + two shielded skeletons;
// ruin = shielded skeletons + flankers + a shielded armoured orc and a troll brute. First 5 entries are the original early spawns.
export const encounterEnemies=(kind:EncounterKind):MobKind[]=>kind==='camp'?['banditClubman','banditArcher','banditClubman','banditArcher','banditClubman','banditArcher','banditClubman','banditArcher','banditElite','banditElite']:kind==='cave'?['caveSpider','caveBat','giantSpider','caveSpider','caveBat','caveSpider','skeleton','caveSpider','caveBat','caveSpider','skeleton','caveSpider']:['skeleton','skeleton','giantSpider','skeleton','armoredOrc','caveSpider','skeleton','skeleton','caveSpider','skeleton','troll','skeleton'];
const cache=new Map<string,{map:InteriorMap;solid:Uint8Array}>();
// Separate maps use the proven mine interior wire format and combat, without creating overworld mobs.
export function encounterMap(kind:EncounterKind,variant=0){
 if(kind==='ruin')return buildRuin(variant);
 if(kind==='camp')return buildBanditInterior(variant);
 const key=kind+':'+variant;const hit=cache.get(key);if(hit)return hit;
 const w=29,h=27,cells=Array<string>(w*h).fill('#');
 const set=(x:number,y:number,t='.')=>{cells[y*w+x]=t;};
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)if(Math.hypot((x-9)/8,(y-10)/8)<1||Math.hypot((x-20)/7,(y-10)/8)<1||Math.hypot((x-14)/6,(y-20)/6)<1)set(x,y);
 for(let y=8;y<26;y++)for(let x=12;x<=16;x++)set(x,y);
 const exit={x:14,y:26},spawn={x:14,y:24};set(exit.x,exit.y,'E');set(14,25);set(14,24);
 const props:InteriorMap['props']=[],prop=(p:InteriorProp,x:number,y:number)=>{if(cells[y*w+x]==='.')props.push({prop:p,x,y,facing:'s'});};
 for(const [x,y]of [[5,7],[6,13],[23,7],[22,14],[10,20],[18,21]])prop('rockBlock',x,y);prop('chest',22,4);
 for(const [x,y]of [[4,8],[7,12],[23,12],[8,21],[21,22],[17,6],[13,16],[18,19]])prop((x+y)%3===0?'skullBones':(x+y)%3===1?'fallenSkeleton':'cobweb',x,y);
 for(const [x,y]of [[3,6],[24,6],[6,18],[23,20]])prop('overgrowth',x,y);
 const lairs=[[7,9],[22,10],[14,17],[10,6],[20,6]].map(([x,y])=>({x,y}));
 const map:InteriorMap={templateId:'mine',label:ENCOUNTER_LABEL.cave,level:1,variant,storey:0,w,h,floor:'dirt',wall:'stone',cells:cells.join(''),props,slots:[],exit,spawn,stairs:null,lairs};
 scatterHostileInterior(map,'cave',variant*7919+911);
 const result={map,solid:interiorSolidGrid(map)};cache.set(key,result);return result;
}
