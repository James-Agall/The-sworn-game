import {interiorSolidGrid,interiorLayoutAccessible,type InteriorMap,type InteriorProp} from './interiors.js';
// Palisade forts use the same timber walls, tents, towers and prison as their overworld landmarks.
// Every obstacle is native collision / line-of-sight geometry. No decorative pretend platforms.
const cache=new Map<number,{map:InteriorMap;solid:Uint8Array}>();
export const BANDIT_LAYOUT_NAMES=['Smugglers stockade','Blackthorn war camp','The broken-bell fort','Rusk’s palisade'];
export function buildBanditInterior(variant=0){
 const v=((variant%4)+4)%4,hit=cache.get(v);if(hit)return hit;
 const w=35,h=31,cells=Array<string>(w*h).fill('#'),surfaces=Array<string>(w*h).fill('g');
 const set=(x:number,y:number,ch='.')=>{cells[y*w+x]=ch;};
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)set(x,y);
 if(v>=2)for(let y=1;y<4;y++)for(let x=1;x<4-y;x++){set(x,y,'#');set(w-1-x,y,'#');}
 const props:InteriorMap['props']=[],areas:NonNullable<InteriorMap['camp']>['areas']=[];
 const room=(id:string,x:number,y:number,rw:number,rh:number,door:number)=>{
  areas.push({id,x,y,w:rw,h:rh});
  for(let yy=y;yy<y+rh;yy++)for(let xx=x;xx<x+rw;xx++){const edge=yy===y||yy===y+rh-1||xx===x||xx===x+rw-1;set(xx,yy,edge?'#':'.');surfaces[yy*w+xx]='w';}
  set(door,y+rh-1);set(door+1,y+rh-1);
 };
 room('barracks',3,3,10,8,7);room('prison',23,3,9,8,26);room('chieftains-hall',14,2,7,11,16);
 areas.push({id:'main-court',x:10,y:14,w:15,h:8},{id:'supply-yard',x:2,y:13,w:7,h:9},{id:'entry-court',x:10,y:24,w:15,h:5});
 // A dogleg entry screens the whole camp from a single ranged firing position. Two wider flanks stay available.
 const screenY=v===1?23:22;
 for(let x=7;x<=14;x++)set(x,screenY,'#');for(let x=21;x<=28;x++)set(x,screenY,'#');
 for(let y=15;y<=18;y++)set(v%2?21:13,y,'#');
 for(let y=13;y<h-1;y++)for(let x=16;x<=18;x++)if(cells[y*w+x]==='.')surfaces[y*w+x]='d';
 for(let x=4;x<=30;x++)for(let y=13;y<=14;y++)if(cells[y*w+x]==='.')surfaces[y*w+x]='d';
 const exit={x:17,y:30},spawn={x:17,y:28};set(exit.x,exit.y,'E');
 const map:InteriorMap={templateId:'mine',label:BANDIT_LAYOUT_NAMES[v],level:1,variant:v,storey:0,w,h,floor:'dirt',wall:'wood',cells:'',props,slots:[],exit,spawn,stairs:null,camp:{version:1,surfaces:'',areas,tactics:['A screened gate opens into a forecourt.','Two flanking lanes circle the central cover.','The barracks, prison and chiefs hall are separate rooms.','Archers cover the yards; supply stacks and walls break sight.']}};
 const put=(prop:InteriorProp,x:number,y:number)=>{if(cells[y*w+x]!=='.'||props.some(p=>p.x===x&&p.y===y))return;props.push({prop,x,y,facing:'s'});};
 put('campTent',5,6);put('campTent',10,6);put('weaponRack',4,8);put('armourStand',10,8);put('bed',6,4);put('bed',9,4);
 put('prisonCage',26,6);put('prisonCage',29,6);put('barrel',24,8);put('chest',30,4);
 put('throne',17,4);put('table',17,7);put('chair',18,7);put('banner',15,3);put('chest',19,10);put('bedFine',15,10);
 put('hearth',17,17);put('table',19,18);put('chair',20,18);put('barrel',20,15);put('crates',23,17);
 for(const[x,y]of [[4,14],[5,14],[4,18],[7,19],[28,15],[29,15],[28,19],[9,24],[25,24]])put((x+y)%3?'crates':'barrel',x,y);
 put('workbench',5,16);put('anvil',7,16);put('weaponRack',28,17);put('sacks',30,20);put('hay',3,21);
 for(const[x,y]of [[2,2],[32,2],[3,25],[31,25]])put('banditTower',x,y);
 for(const[x,y]of [[6,12],[22,12],[15,20],[19,24],[17,10],[2,17],[32,17]])put('lamp',x,y);
 for(const[x,y]of [[2,23],[31,22],[2,12],[32,12]])put('overgrowth',x,y);
 // Supply stacks provide separate cover pockets instead of an empty firing field.
 for(const[x,y]of [[4,15],[5,15],[7,18],[8,18],[27,18],[28,18],[27,19],[11,25],[12,25],[23,25],[24,25],[9,5],[10,5],[24,5],[25,5],[18,10]])put('crates',x,y);
 // Two-wide tents occupy the whole painted base; pathfinding cannot cross their canvas.
 for(const p of props.filter(p=>p.prop==='campTent'))if(cells[p.y*w+p.x-1]==='.')set(p.x-1,p.y,'#');
 map.cells=cells.join('');map.camp!.surfaces=surfaces.join('');
 // Preset garrisons cover the two lanes, yards and chief's hall. The southern entry stays safe to enter.
 map.lairs=[[10,21],[24,21],[6,17],[29,17],[9,12],[25,12],[6,8],[29,8],[17,9],[17,5]].map(([x,y])=>({x,y}));
 if(v%2){const flip=(p:{x:number})=>p.x=w-1-p.x;map.props.forEach(flip);map.lairs.forEach(flip);const c=map.cells.split(''),s=map.camp!.surfaces.split('');for(let y=0;y<h;y++){c.splice(y*w,w,...c.slice(y*w,y*w+w).reverse());s.splice(y*w,w,...s.slice(y*w,y*w+w).reverse());}map.cells=c.join('');map.camp!.surfaces=s.join('');for(const a of areas)a.x=w-a.x-a.w;}
 if(!interiorLayoutAccessible(map))throw Error('Bandit fort layout blocks a route: '+v);
 const solid=interiorSolidGrid(map);for(const p of map.lairs)if(solid[p.y*w+p.x])throw Error('Blocked bandit spawn '+v+':'+p.x+','+p.y);
 const result={map,solid};cache.set(v,result);return result;
}
export function campFloorUrl(m:InteriorMap,x:number,y:number){const code=m.camp?.surfaces[y*m.w+x];return code==='w'?'/sprites/structure/floor_wood_1.png':code==='d'?'/sprites/structure/extra/floor_dirt_1.png':'/sprites/grassFloor1.png';}
