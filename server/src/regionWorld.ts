import {generateForts} from './sites.js';
import { ABBEY_GROUNDS_RADIUS } from './constants.js';
import { CASTLE_RUIN_GROUNDS_RADIUS } from './poiTemplates.js';
import {overgrownLandmark} from './overgrownLandmarks.js';
import {enteredLandmark} from './regionLandmarks.js';
import {ruralHomestead,banditRegion,expandRuins,marshTile} from './regionDetails.js';
import { Biome, TILE_SIZE, TileType, isBridgeTile, isWaterTile } from '@colony/shared/protocol';
import { planWater, waterTiles, WaterKind } from '@colony/shared/water';
import { planRegions, regionCityTemplate, type RegionPlan } from '@colony/shared/regions';
import { state, sites, gates,mobs } from './state.js';
import { setTile } from './chunks.js';
import { tileIndex, inBounds, ownerAt, setOwner } from './tiles.js';
import { stampSettlement } from './settlementTemplates.js';
import { campPool, stampCamp } from './camps.js';
import { campRadius } from '@colony/shared/camps';
import { placeAbbey, placeCastleRuin, isInAbbeyGrounds, isInCastleRuinGrounds, placePoiSite, spawnGuardian, generateMiniBossSites, randInt } from './worldgen.js';
import { TOWN_HOME_BASES } from '@colony/shared/organicTowns';
import { seedHomeDesign } from './interiors.js';
import { setWorldWater } from './worldWater.js';

export let generatedRegionPlan: RegionPlan | null = null;
export function restoreRegionPlan(plan: RegionPlan | undefined) { generatedRegionPlan=plan?.version===1?plan:null; setWorldWater(generatedRegionPlan?.water); }
export function generateRegionWorld(version = 23) {
 const width=state.WORLD_TILES_X,height=state.WORLD_TILES_Y;
 // Q3.0d (v26): the rivers, lakes and sea come first, so towns, landmarks, forts and roads are placed around them.
 const water=version>=26?planWater(width,height,state.worldNoiseSalt):undefined;
 const plan=planRegions(width,height,state.worldNoiseSalt,version,water);
 generatedRegionPlan=plan;
 setWorldWater(plan.water);
 if(water){
  const kinds=waterTiles(water),tileOf=[0,TileType.Water,TileType.Water,TileType.DeepWater,TileType.LakeWater,TileType.SeaWater];
  for(let i=0;i<kinds.length;i++)if(kinds[i]!==WaterKind.None)setTile(i,tileOf[kinds[i]]);
 }
 const landmarks: {x:number;y:number}[]=[];
 // Landmark rejection sampling must respect the scarce preallocated city footprints.
 const reserved:number[]=[];
 if(version>=14)for(const city of plan.cities){
  for(let y=city.y*32-6;y<(city.y+city.h)*32+6;y++)for(let x=city.x*32-6;x<(city.x+city.w)*32+6;x++){
   if(!inBounds(x,y))continue;
   const i=tileIndex(x,y);
   if(state.tiles[i]===TileType.Empty){setTile(i,TileType.Water);reserved.push(i);}
  }
 }
 placeAbbey(landmarks);placeCastleRuin(landmarks);
 if(version>=21&&state.castleRuinCenter){const c=state.castleRuinCenter;
  if(version<24)for(const [id,m]of mobs)if(m.siteKind==='castleRuin')mobs.delete(id);
  if(inBounds(c.x,c.y+5))setTile(tileIndex(c.x,c.y+5),TileType.RuinEntrance);if(inBounds(c.x,c.y+6))setTile(tileIndex(c.x,c.y+6),TileType.Empty);
  if(version>=22)for(const [dx,dy,t]of [[-3,-2,TileType.Overgrowth],[3,-2,TileType.Overgrowth],[-2,2,TileType.SkullBones],[2,2,TileType.FallenSkeleton],[-2,-2,TileType.Cobweb],[2,-3,TileType.Cobweb]])if(inBounds(c.x+dx,c.y+dy)&&state.tiles[tileIndex(c.x+dx,c.y+dy)]===TileType.Empty)setTile(tileIndex(c.x+dx,c.y+dy),t);
 }

 // Reserve hostile sites before natural terrain and scenery can consume their footprints.
 // City footprints are still blocked by the temporary reservation tiles here.
 if(version>=24){generateForts();generateMiniBossSites(randInt(state.MINI_BOSS_SITE_COUNT_MIN,state.MINI_BOSS_SITE_COUNT_MAX),landmarks);}
 for(const i of reserved)if(state.tiles[i]===TileType.Water)setTile(i,TileType.Empty);
 const landmarkAt=(x:number,y:number)=>isInAbbeyGrounds(x,y)||isInCastleRuinGrounds(x,y);
 const centre=state.townCenters[0];
 // Static exclusion geometry: compute once without consuming any random numbers. The fallback
 // retains the original predicate for callers testing a coordinate outside the map.
 const protectedTiles=new Uint8Array(width*height);
 for(let y=Math.max(0,centre.y-19);y<=Math.min(height-1,centre.y+19);y++)for(let x=Math.max(0,centre.x-19);x<=Math.min(width-1,centre.x+19);x++)if(Math.hypot(x-centre.x,y-centre.y)<20)protectedTiles[y*width+x]=1;
 for(const [point,radius]of [[state.abbeyCenter,ABBEY_GROUNDS_RADIUS],[state.castleRuinCenter,CASTLE_RUIN_GROUNDS_RADIUS]] as const){
  if(!point)continue;
  for(let y=Math.max(0,point.y-radius);y<=Math.min(height-1,point.y+radius);y++)for(let x=Math.max(0,point.x-radius);x<=Math.min(width-1,point.x+radius);x++)protectedTiles[y*width+x]=1;
 }
 if(version>=24){
  for(let i=0;i<protectedTiles.length;i++)if(state.siteGrounds[i])protectedTiles[i]=1;
  for(const m of mobs.values())if(m.siteKind==='miniBoss'){const x=Math.floor(m.x/TILE_SIZE),y=Math.floor(m.y/TILE_SIZE);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(inBounds(x+dx,y+dy))protectedTiles[(y+dy)*width+x+dx]=1;}
 }
 const safe=(x:number,y:number)=>inBounds(x,y)?protectedTiles[y*width+x]===1:Math.hypot(x-centre.x,y-centre.y)<20||landmarkAt(x,y);
 // v26: nothing stamped later cuts a river, lake or sea.
 const write=(x:number,y:number,tile:TileType)=>{if(inBounds(x,y)&&!safe(x,y)&&!(version>=26&&isWaterTile(state.tiles[tileIndex(x,y)])))setTile(tileIndex(x,y),tile);};
 const riverX=width>192?Math.floor(width*.22):Math.floor(width*.12);
 const roads=new Set<number>(),roadTiles=new Uint8Array(width*height);
 // v27: main roads (a link to or from a town, a town's gate road) get stone bridges. Bookkeeping only: no random draws.
 const mainRoad=new Uint8Array(width*height);let main=false;
 const road=(x:number,y:number)=>{if(inBounds(x,y)){const i=tileIndex(x,y);roads.add(i);roadTiles[i]=1;if(main)mainRoad[i]=1;}};
 for(const r of plan.regions){
  const x=r.x*32+16,y=r.y*32+16;
  // v26: a hub out in the sea or a lake has no roads (the plan dropped its links too).
  if(version>=26&&inBounds(x,y)&&(state.tiles[tileIndex(x,y)]===TileType.SeaWater||state.tiles[tileIndex(x,y)]===TileType.LakeWater))continue;
  road(x,y);
  const winding=(horizontal:boolean)=>{
   let last=0;
   for(let step=0;step<=32;step++){
    // Flat at both endpoints so adjacent regions keep their agreed road sockets.
    const offset=version>=20&&version<26&&horizontal&&x<=riverX+10&&x+32>=riverX-10?0:version>=13&&r.city===undefined?Math.round(Math.sin(step*Math.PI/16)*3*Math.sin(step*Math.PI/32)):0;
    for(let cross=Math.min(last,offset);cross<=Math.max(last,offset);cross++)road(x+(horizontal?step:cross),y+(horizontal?cross:step));
    last=offset;
   }
  };
  const town=(rx:number,ry:number)=>plan.regions[ry*plan.columns+rx]?.city!==undefined;
  main=!!r.east&&(r.city!==undefined||town(r.x+1,r.y));if(r.east)winding(true);
  main=!!r.south&&(r.city!==undefined||town(r.x,r.y+1));if(r.south)winding(false);
  main=false;
 }
 // Join the hero's starting square to the regional network.
 for(let y=Math.min(centre.y,Math.floor(centre.y/32)*32+16);y<=Math.max(centre.y,Math.floor(centre.y/32)*32+16);y++)road(centre.x,y);
 for(let x=Math.min(centre.x,Math.floor(centre.x/32)*32+16);x<=Math.max(centre.x,Math.floor(centre.x/32)*32+16);x++)road(x,Math.floor(centre.y/32)*32+16);
 for(const r of plan.regions){
  if(r.city!==undefined)continue;
  const x0=r.x*32,y0=r.y*32;
  for(let y=y0;y<Math.min(y0+32,height);y++)for(let x=x0;x<Math.min(x0+32,width);x++){
   const i=y*width+x;
   if(protectedTiles[i]||roadTiles[i]){
    // v23: a planned road through a marsh pond keeps the pond under it, so the final road pass lays a RiverBridge
    // there instead of a bare dirt causeway. marshTile's wet test ignores the roll: no random number is drawn.
    // Landmark / start grounds stay dry, so the pond (and the bridge) stops short of a protected neighbour.
    if(version>=23&&roadTiles[i]&&!protectedTiles[i]&&r.kind==='marsh'&&marshTile(x%32,y%32,r.variant,0)===TileType.Water&&!(x>0&&protectedTiles[i-1]||x<width-1&&protectedTiles[i+1]||y>0&&protectedTiles[i-width]||y<height-1&&protectedTiles[i+width])){state.biomes[i]=Biome.Swamp;setTile(i,TileType.Water);}
    continue;
   }
   if(version>=26&&isWaterTile(state.tiles[i]))continue;
   const roll=Math.random();
   state.biomes[i]=r.kind==='marsh'?Biome.Swamp:r.kind==='cave'||version>=26&&r.country==='hills'?Biome.Hills:Biome.Plains;
   if(version>=20&&r.kind==='marsh'){setTile(i,marshTile(x%32,y%32,r.variant,roll));continue;}
   if(r.kind==='forest'&&roll<.25+r.variant*.025)setTile(i,TileType.Tree);
   else if(r.kind==='marsh'&& (version<13?roll<.16:Math.hypot(x%32-(9+r.variant),y%32-10)<4||Math.hypot(x%32-22,y%32-(22-r.variant))<3))setTile(i,TileType.Water);
   else if(version<20&&r.kind==='countryside'&&x%32>=5&&x%32<=9&&y%32>=5&&y%32<=9)setTile(i,TileType.FarmPlot);
   else if(roll<.06)setTile(i,TileType.Tree);
   else if(roll<.072)setTile(i,TileType.Rock);
   else if(roll<.077)setTile(i,TileType.IronOre);
  }
 }
 // A continuous river occupies one column, avoiding the initial settlement and city footprints.
 let previousRiverX=riverX;
 for(let y=1;y<(version>=26?0:height-1);y++){
  const centreX=version>=13?riverX+Math.round(Math.sin(y/23)*5):riverX;
  const radius=version>=20?1+Math.round((1+Math.sin(y/31))*1.5):0;
  for(let x=Math.min(previousRiverX,centreX)-radius;x<=Math.max(previousRiverX,centreX)+radius;x++){
   const r=plan.regions[Math.floor(y/32)*plan.columns+Math.floor(x/32)];
   if(r?.city===undefined)write(x,y,TileType.Water);
  }
  previousRiverX=centreX;
 }

 for(const city of plan.cities){
  const id=`region-city-${city.w}-${city.h}-${city.variant}${version>=19?"-organic5":version>=18?"-organic4":version>=17?"-organic3":version>=16?"-organic2":version>=15?"-organic":version>=14?"-district":version>=13?"-dense":""}`;
  const template=regionCityTemplate(id)!;
  const x0=city.x*32+1,y0=city.y*32+1;
  let reserved=false;
  for(let yy=y0-4;yy<y0+city.h*32+4;yy++)for(let xx=x0-4;xx<x0+city.w*32+4;xx++)if(landmarkAt(xx,yy))reserved=true;
  if(reserved)continue;
  if(x0+template.rows[0].length>=width-2||y0+template.rows.length>=height-2)continue;
  stampSettlement(template,x0,y0);
  const styles=['cottage','townhouse','farmhouse','longhouse','hunting-lodge','hill-burrow','manor'];
  for(const b of template.buildings)if(b.ref.startsWith('house-')||version>=15&&b.ref==='longhouse'){
   const x=x0+b.x+1,y=y0+b.y+1;
   const base=version>=15?TOWN_HOME_BASES[Math.floor(city.variant/10)][Math.abs(x*7+y*11)%4]:styles[(b.x+b.y+city.variant)%styles.length];
   seedHomeDesign(x,y,base);
  }
  // All exterior gates reach the centre of their neighbouring region.
  main=true;
  for(let dx=0;dx<city.w;dx++){
   const x=city.x*32+16+dx*32;
   for(let y=city.y*32-16;y<=city.y*32;y++)road(x,y);
   for(let y=(city.y+city.h)*32-1;y<=(city.y+city.h)*32+16;y++)road(x,y);
  }
  for(let dy=0;dy<city.h;dy++){
   const y=city.y*32+16+dy*32;
   for(let x=city.x*32-16;x<=city.x*32;x++)road(x,y);
   for(let x=(city.x+city.w)*32-1;x<=(city.x+city.w)*32+16;x++)road(x,y);
  }
  main=false;
 }
 const camps=campPool().filter(t=>campRadius(t)<=10&&t.entrance==='S');
 const fallbackCamps=campPool().filter(t=>campRadius(t)<=10);
 for(const r of plan.regions){
  const x=r.x*32+16,y=r.y*32+16;
  if(landmarks.some(p=>Math.abs(p.x-x)<40&&Math.abs(p.y-y)<40))continue;
  if(r.city!==undefined)continue;
  if(version>=26&&r.country==='sea')continue;
  if(x<14||y<14||x>=width-14||y>=height-14||safe(x,y)||r.kind==='city')continue;
  // Keep all encounters away from the shared road hub. Their approach is a short branch.
  const at={x:x-7,y:y-7};
  const detail={r,roads,road,safe};
  if(version>=20&&r.kind==='countryside'){ruralHomestead(detail,version>=21);continue;}
  if(version>=22&&['camp','cave','ruin'].includes(r.kind)){overgrownLandmark(r,r.kind as 'camp'|'cave'|'ruin',roads,road,safe);continue;}
  if(version>=21&&['camp','cave','ruin'].includes(r.kind)){enteredLandmark(r,r.kind as 'camp'|'cave'|'ruin',roads,road,safe);continue;}
  if(version>=20&&r.kind==='camp'){banditRegion(detail);continue;}
  if(r.kind==='fort'){
   if(r.city!==undefined)continue;
   if(r.x===0||r.y===0||r.x>=plan.columns-1||r.y>=plan.rows-1||Math.hypot(x-centre.x,y-centre.y)<64)continue;
   const template=regionCityTemplate(`region-city-1-1-${r.variant}`)!;
   stampSettlement({...template,name:'Border fort'},r.x*32+1,r.y*32+1);
  }else if(r.kind==='camp'){
   const pool=camps.length?camps:fallbackCamps;
   if(pool.length){const tpl=pool[r.variant%pool.length],radius=campRadius(tpl);
    const campAt={x:x,y:y};
    for(let yy=y-radius-1;yy<=y+radius+1;yy++)for(let xx=x-radius-1;xx<=x+radius+1;xx++)write(xx,yy,TileType.Empty);
    stampCamp(tpl,campAt,0);
    // Route the network around the camp. The template's own entrance is retained.
    for(let yy=y-radius-1;yy<=y+radius+1;yy++){road(x-radius-1,yy);road(x+radius+1,yy);}
    for(let xx=x-radius-1;xx<=x+radius+1;xx++){road(xx,y-radius-1);road(xx,y+radius+1);}
    for(let offset=-radius;offset<=radius;offset++){roads.delete(tileIndex(x+offset,y));roads.delete(tileIndex(x,y+offset));}
   }
  }else if(r.kind==='ruin'){
   for(let yy=at.y-4;yy<=at.y+4;yy++)for(let xx=at.x-4;xx<=at.x+4;xx++)write(xx,yy,TileType.Empty);
   placePoiSite('ruin',at);if(version>=20)expandRuins(detail,at);
  }else if(r.kind==='cave'){
   // An outdoor rocky cave encounter uses existing rock and cave-creature entities.
   for(let dx=-4;dx<=4;dx++)for(let dy=-4;dy<=0;dy++)write(at.x+dx,at.y+dy,TileType.Rock);
   write(at.x,at.y,TileType.Empty);write(at.x,at.y-1,TileType.Empty);
   spawnGuardian('caveSpider',{x:at.x,y:at.y},`region-cave-${r.x}-${r.y}`,'ruin');
   spawnGuardian('caveBat',{x:at.x+1,y:at.y+1},`region-cave-${r.x}-${r.y}`,'ruin');
  }
 }
 // Roads are stamped last and never overwrite settlement buildings, gates or encounter props.
 const laid:number[]=[],under=new Map<number,number>();
 for(const i of roads){
  const x=i%width,y=Math.floor(i/width);
  if(version>=18){const region=plan.regions[Math.floor(y/32)*plan.columns+Math.floor(x/32)],city=region?.city===undefined?undefined:plan.cities[region.city];if(city&&x>=city.x*32+1&&x<(city.x+city.w)*32-1&&y>=city.y*32+1&&y<(city.y+city.h)*32-1)continue;}
  if(landmarkAt(x,y)||ownerAt(i)!==0||state.tiles[i]===TileType.TownCenter)continue;
  if(version>=23)laid.push(i);
  const tile=state.tiles[i];
  // v26: a road over a stream, a big river (a long bridge) or, rarely, a lake or sea edge is a bridge: the crossing.
  if([TileType.Empty,TileType.Tree,TileType.Rock,TileType.IronOre,TileType.Water].includes(tile)||version>=26&&isWaterTile(tile)){
   if(isWaterTile(tile))under.set(i,tile);
   setTile(i,isWaterTile(tile)?(version>=20?TileType.RiverBridge:TileType.Drawbridge):TileType.Road);
   if(tile===TileType.Water&&version<20)gates.set(i,{open:true,lock:'auto',clearTicks:0,overrun:false});
  }
 }
 // v23: a dry speck of road left between two ponds (water on opposite sides, or on 3-4 sides) joins the bridge
 // either side of it instead of showing as a dirt causeway. Only open-country road tiles laid above are touched.
 for(const i of laid){
  if(state.tiles[i]!==TileType.Road)continue;
  const x=i%width,y=Math.floor(i/width),wet=(xx:number,yy:number)=>inBounds(xx,yy)&&(version>=26?isWaterTile(state.tiles[tileIndex(xx,yy)]):state.tiles[tileIndex(xx,yy)]===TileType.Water);
  const n=wet(x,y-1),s=wet(x,y+1),w=wet(x-1,y),e=wet(x+1,y);
  if(n&&s||w&&e||+n+ +s+ +w+ +e>=3)setTile(i,TileType.RiverBridge);
 }
 // v27 (Q3.0g): each crossing (4-connected bridge tiles) is one kind: stone over or beside a big river, lake or sea or on a
 // main road (a long stone span is drawn on piers), wood over a stream on a lesser road.
 if(version>=27){
  const seen=new Uint8Array(width*height);
  for(const start of laid){
   if(seen[start]||state.tiles[start]!==TileType.RiverBridge)continue;
   const part=[start];seen[start]=1;let stone=false;
   for(let k=0;k<part.length;k++){const i=part[k],x=i%width,y=(i-x)/width;
    const w=under.get(i);if(mainRoad[i]||w!==undefined&&w!==TileType.Water)stone=true;
    for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){if(!inBounds(x+dx,y+dy))continue;const j=tileIndex(x+dx,y+dy);const n=state.tiles[j];if(n===TileType.DeepWater||n===TileType.LakeWater||n===TileType.SeaWater)stone=true;if(!seen[j]&&isBridgeTile(n)){seen[j]=1;part.push(j);}}}
   if(stone)for(const i of part)setTile(i,TileType.StoneBridge);
  }
 }
 // Ensure the centre of every external city connector is open all the way to its street.
 console.log(`[regions] ${plan.regions.length} regions, ${sites.size} settlements, 32-cell chunks`);
 return plan;
}

// Populate older neutral region towns using only vacant plots. Player-owned sites are excluded.
export function populateExistingRegionTowns() {
 const styles=['cottage','townhouse','farmhouse','longhouse','hunting-lodge','hill-burrow'];
 for(const site of sites.values()){
  if(!site.layout?.startsWith('region-city-')||(site.layout.endsWith('-dense')||site.layout.endsWith('-district')||/\-organic[2345]?$/.test(site.layout))||site.captured||site.cleared)continue;
  let count=0;
  for(let y=site.y0;y<=site.y1;y++)for(let x=site.x0;x<=site.x1;x++)if([TileType.House,TileType.BigHouse,TileType.HouseLevel2].includes(state.tiles[tileIndex(x,y)]))count++;
  const target=Math.min(40,Math.floor((site.x1-site.x0)*(site.y1-site.y0)/45));
  for(let y=site.y0+3;y<site.y1-3&&count<target;y+=4)for(let x=site.x0+3;x<site.x1-3&&count<target;x+=4){
   if(Math.hypot(x-site.keepX,y-site.keepY)<7)continue;
   let free=true;
   for(let yy=y-1;yy<=y+1;yy++)for(let xx=x-1;xx<=x+1;xx++)if(state.tiles[tileIndex(xx,yy)]!==TileType.Empty||ownerAt(tileIndex(xx,yy))!==0)free=false;
   if(!free)continue;
   setTile(tileIndex(x,y),TileType.House);setOwner(tileIndex(x,y),site.num);
   seedHomeDesign(x,y,styles[count%styles.length]);
   if(site.homes)site.homes.villagers.push(tileIndex(x,y+1));
   count++;
  }
 }
}
