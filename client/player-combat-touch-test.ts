// Touch: a second finger pressed during a held strike must not hijack tracking; lifting the first finger releases it.
import assert from 'node:assert/strict';
class FakeEl{closest(){return null;}}
const listeners:Record<string,((e:any)=>void)[]>={};
const g=globalThis as any;
g.HTMLElement=FakeEl;g.HTMLCanvasElement=class extends FakeEl{};
const mkEl=()=>({id:'',hidden:false,style:{},classList:{add(){},remove(){}},append(){},textContent:'',set innerHTML(_v:string){}});
g.document={createElement:()=>mkEl(),body:{append(){},classList:{contains:()=>false}},head:{append(){}},addEventListener(){},hidden:false};
g.window={addEventListener(t:string,f:any){(listeners[t]??=[]).push(f);},innerWidth:800,innerHeight:600};
g.localStorage={getItem:()=>null,setItem(){}};
const { setupPlayerCombat } = await import('./src/playerCombat');
const sent:any[]=[];
setupPlayerCombat({send:m=>sent.push(m),context:()=>({enabled:true,me:undefined,inside:false}),swing(){},shield:()=>false,armed:()=>true} as any);
const fire=(t:string,e:any)=>{for(const f of listeners[t]??[])f({preventDefault(){},stopImmediatePropagation(){},defaultPrevented:false,buttons:0,button:0,...e});};
const canvas=new g.HTMLCanvasElement();
const actions=()=>sent.map(m=>m.action);
fire('pointerdown',{pointerId:1,button:0,buttons:1,target:canvas});
fire('pointerdown',{pointerId:2,button:0,buttons:1,target:canvas});
assert.deepEqual(actions(),['press']);
fire('pointerup',{pointerId:1,button:0,target:canvas});
assert.deepEqual(actions(),['press','release'],'first finger lift releases with second still down');
fire('pointerup',{pointerId:2,button:0,target:canvas});
assert.deepEqual(actions(),['press','release'],'second finger lift does nothing');
console.log('player-combat-touch-test: ok');
