import {TileType} from './protocol.js';
import type {InteriorMap,InteriorProp,InteriorTemplateId} from './interiors.js';
import {PROGRESSION_BUILDING_LABEL} from './progression.js';
export const STATION_PROPS=['grainMill','potteryWheel','brinePan','cheeseRack','smokingRack','oreStamp','glassFurnace','coinPress','coalBench','cellarRack','watchTable','clayTrough'] as const;
export const WORKPLACE_ART=Object.fromEntries(STATION_PROPS.map(p=>[p,`/sprites/workstations/${p}.png`])) as Record<(typeof STATION_PROPS)[number],string>;
interface Workplace {label:string;id:InteriorTemplateId;floor:'wood'|'stone'|'dirt';station:InteriorProp;props:InteriorProp[]}
export const WORKPLACES:Partial<Record<TileType,Workplace>>={
 [TileType.CharcoalBurner]:{label:'Charcoal burner',id:'smithy',floor:'dirt',station:'coalBench',props:['coalBench','hearth','sacks','timberProp','crates']},
 [TileType.Bloomery]:{label:'Bloomery',id:'smithy',floor:'stone',station:'forge',props:['forge','anvil','coalBench','sacks','timberProp']},
 [TileType.Mill]:{label:'Grain mill',id:'barn',floor:'stone',station:'grainMill',props:['grainMill','sacks','sacks','barrel','shelf']},
 [TileType.ClayPit]:{label:'Clay works',id:'shop',floor:'dirt',station:'clayTrough',props:['clayTrough','barrel','sacks','workbench','crates']},
 [TileType.Kiln]:{label:'Pottery',id:'smithy',floor:'stone',station:'potteryWheel',props:['potteryWheel','oven','shelf','clayTrough','shelf']},
 [TileType.SaltWorks]:{label:'Salt house',id:'bakery',floor:'stone',station:'brinePan',props:['brinePan','barrel','sacks','hearth','barrel']},
 [TileType.Smokehouse]:{label:'Smokehouse',id:'bakery',floor:'stone',station:'smokingRack',props:['smokingRack','hearth','barrel','counter','sacks']},
 [TileType.Dairy]:{label:'Dairy',id:'bakery',floor:'stone',station:'cheeseRack',props:['cheeseRack','counter','barrel','shelf','cheeseRack']},
 [TileType.Cellar]:{label:'Stores cellar',id:'barn',floor:'stone',station:'cellarRack',props:['cellarRack','barrel','sacks','cellarRack','barrel']},
 [TileType.CarpentersShop]:{label:'Carpentry shop',id:'shop',floor:'wood',station:'workbench',props:['workbench','timberProp','shelf','crates','barrel']},
 [TileType.MasonsYard]:{label:'Masonry yard',id:'shop',floor:'stone',station:'workbench',props:['workbench','clayTrough','shelf','crates','barrel']},
 [TileType.Dock]:{label:'Boathouse',id:'shop',floor:'wood',station:'workbench',props:['workbench','timberProp','barrel','crates','shelf']},
 [TileType.Shipyard]:{label:'Shipwrights\u2019 loft',id:'shop',floor:'wood',station:'workbench',props:['workbench','timberProp','timberProp','crates','barrel']},
 [TileType.StampMill]:{label:'Ore crushing mill',id:'smithy',floor:'stone',station:'oreStamp',props:['oreStamp','clayTrough','crates','barrel','workbench']},
 [TileType.Glassworks]:{label:'Glassworks',id:'smithy',floor:'stone',station:'glassFurnace',props:['glassFurnace','shelf','sacks','workbench','barrel']},
 [TileType.Mint]:{label:'Mint',id:'shop',floor:'stone',station:'coinPress',props:['coinPress','anvil','shelf','armourStand','counter']},
 [TileType.CityWatch]:{label:'City Watch',id:'barracks',floor:'stone',station:'watchTable',props:['watchTable','weaponRack','armourStand','banner','shelf']},
 [TileType.LumberjackPost]:{label:'Woodcutters lodge',id:'shop',floor:'wood',station:'workbench',props:['workbench','crates','timberProp','shelf','barrel']},
 [TileType.BuildersGuild]:{label:'Carpenters guild',id:'shop',floor:'wood',station:'workbench',props:['workbench','workbench','timberProp','crates','shelf']},
 [TileType.LuxuryWorkshop]:{label:'Jewellers workshop',id:'shop',floor:'stone',station:'workbench',props:['workbench','counter','shelf','shelf','statue']},
 [TileType.Brewery]:{label:'Brew house',id:'bakery',floor:'stone',station:'brinePan',props:['brinePan','barrel','barrel','sacks','counter']},
 [TileType.Stables]:{label:'Stable tack room',id:'barn',floor:'dirt',station:'workbench',props:['workbench','hay','hay','barrel','sacks']},
 [TileType.SiegeWorkshop]:{label:'Siege workshop',id:'smithy',floor:'stone',station:'workbench',props:['workbench','anvil','timberProp','crates','weaponRack']},
 [TileType.ArcherPost]:{label:'Archers lodge',id:'barracks',floor:'wood',station:'workbench',props:['workbench','weaponRack','shelf','armourStand','banner']},
 [TileType.HunterHut]:{label:'Hunters lodge',id:'barn',floor:'wood',station:'counter',props:['counter','weaponRack','barrel','sacks','hearth']},
 [TileType.ForagerHut]:{label:'Foragers cottage',id:'shop',floor:'wood',station:'workbench',props:['workbench','shelf','sacks','counter','barrel']},
 [TileType.ChickenCoop]:{label:'Henhouse',id:'barn',floor:'dirt',station:'workbench',props:['workbench','hay','sacks','barrel','hay']},
 [TileType.LivestockBarn]:{label:'Livestock barn',id:'barn',floor:'dirt',station:'cheeseRack',props:['cheeseRack','hay','hay','barrel','sacks']},
 [TileType.PigSty]:{label:'Pig house',id:'barn',floor:'dirt',station:'clayTrough',props:['clayTrough','hay','sacks','barrel','hay']},
 [TileType.SheepPen]:{label:'Shearing shed',id:'barn',floor:'wood',station:'workbench',props:['workbench','hay','sacks','shelf','barrel']},
};
// Crafting plan step 5: the hero makes a workshop's recipes only inside it, at its crafting block (stone axe by hand).
const OTHER_BLOCKS:Partial<Record<TileType,InteriorProp>>={[TileType.Blacksmith]:'anvil',[TileType.Bakery]:'oven',[TileType.TailorShop]:'counter',[TileType.Tavern]:'counter',[TileType.IronMinePost]:'oreFace'};
const OTHER_NAMES:Partial<Record<TileType,string>>={[TileType.TailorShop]:'Tailor Shop',[TileType.Tavern]:'Tavern'};
export const craftBlockOf=(tile:TileType):InteriorProp|undefined=>WORKPLACES[tile]?.station??OTHER_BLOCKS[tile];
export const craftBlockLabel=(tile:TileType)=>(craftBlockOf(tile)??'workbench').replace(/([A-Z])/g,' $1').toLowerCase();
export const craftWorkshopLabel=(tile:TileType)=>PROGRESSION_BUILDING_LABEL[tile]??OTHER_NAMES[tile]??WORKPLACES[tile]?.label??'workshop';
// "go inside your Blacksmith and use its anvil" (the refusal toast and the crafting window).
export const craftWhere=(tile:TileType)=>`go inside your ${craftWorkshopLabel(tile)} and use its ${craftBlockLabel(tile)}`;
export function buildWorkplaceMap(tile:TileType,level:number,variant=0):InteriorMap|undefined{
 const def=WORKPLACES[tile];if(!def)return;const w=14,h=11,cells=Array<string>(w*h).fill('.'),props:InteriorMap['props']=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||y===0||x===w-1||y===h-1)cells[y*w+x]='#';
 const exit={x:7,y:10},spawn={x:7,y:9};cells[exit.y*w+exit.x]='E';
 // A storage room with a two-tile doorway, plus broad workshop lanes. The main aisle stays clear.
 for(let y=1;y<=6;y++)if(y!==4&&y!==5)cells[y*w+10]='#';
 const put=(prop:InteriorProp,x:number,y:number)=>{if(cells[y*w+x]==='.'&&!props.some(p=>p.x===x&&p.y===y))props.push({prop,x,y,facing:'s'});};
 const slots=[{x:4,y:3,slot:'1' as const},{x:5,y:7,slot:'v' as const}];
 const positions=[[3,3],[7,2],[2,6],[7,6],[11,2]];
 def.props.forEach((p,n)=>{let[x,y]=positions[n];if(variant%3===1&&x<10)x=9-x;if(variant%3===2&&y<7)y=8-y;put(p,x,y);});
 put('chest',11,7);put('shelf',11,5);put('lamp',2,2);put('lamp',9,8);put('crates',11,8);put('table',3,8);put('chair',4,8);put('chair',2,8);put('barrel',1,4);put('rug',7,8);
 if(tile===TileType.CityWatch){put('bed',11,2);put('bed',11,4);put('weaponRack',1,6);put('banner',8,1);}
 // Slots are floor, never a station: posted workers remain reachable beside their work.
 for(const s of slots)if(props.some(p=>p.x===s.x&&p.y===s.y)){s.x=5;s.y=4;}
 return{templateId:def.id,label:def.label,level,variant,storey:0,w,h,floor:def.floor,wall:def.floor==='wood'?'wood':'stone',cells:cells.join(''),props,slots,exit,spawn,stairs:null};
}
