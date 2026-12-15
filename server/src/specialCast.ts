import {SPECIAL_CAST,SPECIAL_BY_ID,type SpecialCharacter} from '@colony/shared/specialCast';
import {INTERIOR_TEMPLATE_BY_TILE} from '@colony/shared/interiors';
import {encounterKind,encounterAnchor} from '@colony/shared/encounters';
import {TileType} from '@colony/shared/protocol';
import {state,sites} from './state.js';
import {ownerAt,tileIndex} from './tiles.js';
import type {SiteState} from './types.js';
export interface SpecialResidence {id:string;tx:number;ty:number;venue:string;place:string;hostile:boolean}
import {companionResidences} from "./companions.js";
import {expeditionResidences} from './expeditions.js';
let tileBuffer:Uint8Array|undefined,salt=-1,homes:SpecialResidence[]=[];
const normalize=(v:string)=>({tailor:'shop',market:'shop',workshop:'smithy',mill:'bakery',farmhouse:'house',stables:'barn'}[v]??v);
// Scan once per loaded world. Residents have no overworld bodies or off-screen AI.
export function specialResidences():SpecialResidence[]{
 if(tileBuffer===state.tiles&&salt===state.worldNoiseSalt)return companionResidences(expeditionResidences(homes));
 tileBuffer=state.tiles;salt=state.worldNoiseSalt;homes=[];
 const venues:{tx:number;ty:number;venue:string;place:string;load:number}[]=[],keys=new Set<string>();
 const siteOf=new Map<number,SiteState>();for(const s of sites.values())if(!siteOf.has(s.num))siteOf.set(s.num,s);
 for(let ty=0;ty<state.WORLD_TILES_Y;ty++)for(let tx=0;tx<state.WORLD_TILES_X;tx++){
  const tile=state.tiles[tileIndex(tx,ty)],hostile=encounterKind(tile);
  if(hostile){const a=encounterAnchor(tx,ty,tile),key=`${a.x},${a.y}`;if(!keys.has(key)){keys.add(key);venues.push({tx:a.x,ty:a.y,venue:hostile,place:`${hostile==='camp'?'Bandit fort':hostile==='cave'?'Cavern':'Ancient ruin'} (${a.x}, ${a.y})`,load:0});}continue;}
  const venue=INTERIOR_TEMPLATE_BY_TILE[tile as TileType];if(!venue||venue==='mine')continue;
  const owner=ownerAt(tileIndex(tx,ty)),site=siteOf.get(owner);
  if(tile!==TileType.AbbeyHall&&(!site||site.faction!=="human"||site.cleared||site.captured))continue;
  venues.push({tx,ty,venue,place:`${venue==='church'?'Chapel':venue==='hall'?'Hall':venue[0].toUpperCase()+venue.slice(1)} in ${site?.name??'the abbey'} (${tx}, ${ty})`,load:0});
 }
 for(const c of SPECIAL_CAST){
  let pool=venues.filter(v=>c.hostile?['camp','cave','ruin'].includes(v.venue)&&v.load<(v.venue==='camp'?6:12):!['camp','cave','ruin'].includes(v.venue));
  // Companion recovery and Hesta's smithing quests need a real forge, not a charcoal layout.
  if(c.id==='hesta-ironroot'){const forges=pool.filter(v=>state.tiles[tileIndex(v.tx,v.ty)]===TileType.Blacksmith);if(forges.length)pool=forges;}
  const prefs=c.venues.map(normalize);
  // Give scarce specialist venues priority, then share homes evenly.
  let v:typeof pool[number]|undefined,best=Infinity;
  for(const p of pool){
   const pref=prefs.indexOf(p.venue),score=p.load*p.load*3+(pref>=0?pref*2:24)+(c.hostile&&pref<0?200:0);
   if(!v||score<best||score===best&&(p.ty-v.ty||p.tx-v.tx)<0){v=p;best=score;}
  }
  if(!v)continue;v.load++;homes.push({id:c.id,tx:v.tx,ty:v.ty,venue:v.venue,place:v.place,hostile:c.hostile});
 }
  return companionResidences(expeditionResidences(homes));
}
export function specialAt(tx:number,ty:number,hostile=false):SpecialCharacter[]{return specialResidences().filter(h=>h.tx===tx&&h.ty===ty&&h.hostile===hostile).map(h=>SPECIAL_BY_ID.get(h.id)!);}
export function specialAddress(id:string){return specialResidences().find(h=>h.id===id)?.place??'not present in this small world';}
export function resetSpecialResidences(){tileBuffer=undefined;homes=[];}
