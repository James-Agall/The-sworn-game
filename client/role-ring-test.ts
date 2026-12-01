import assert from 'node:assert/strict';
import { Container, Graphics } from 'pixi.js';
import { RoleRingCache } from './src/game/roleRingCache';
const parent = new Container(), cache = new RoleRingCache(parent);
// GraphicsPath allocates a unique identity; compare all drawing instructions and styles, not that identity.
const geometry=(g:Graphics)=>g.context.instructions.map(i=>({action:i.action,style:i.data.style,path:i.data.path.instructions}));
// Compare the cached vector instructions with the original drawing operations for every combination.
for (const r of [9,10,12]) for (const role of [undefined,0,0x4a90e2]) for (const clan of [undefined,0xff0000]) for (const tier of [undefined,0xcd7f32,0xc0c8d0,0xf2c94c]) for (const hero of [false,true]) {
 cache.begin(); cache.draw('one',12.5,18.25,r,role,clan,tier,hero); cache.end();
 if (role === undefined && clan === undefined && tier === undefined && !hero) { assert.equal(cache.size,0); continue; }
 const ref = new Graphics();
 if (role !== undefined) ref.ellipse(0,r*.8,r,r*.4).stroke({width:1.5,color:role,alpha:.65});
 if (clan !== undefined) ref.ellipse(0,r*.8,r+2,(r+2)*.4).stroke({width:2,color:clan,alpha:.9});
 if (tier !== undefined) ref.ellipse(0,r*.8,r-2.5,(r-2.5)*.4).stroke({width:1.5,color:tier,alpha:.85});
 if (hero) {const hr=r+3;ref.ellipse(0,r*.8,hr,hr*.4).stroke({width:2,color:0xf2c94c,alpha:.95});for(const [x,y]of [[hr,0],[-hr,0],[0,hr*.4],[0,-hr*.4]])ref.circle(x,r*.8+y,1.8).fill(0xffe9a8);}
 const glyph=parent.children[0] as Graphics;assert.deepEqual(geometry(glyph),geometry(ref));assert.equal(glyph.x,12.5);assert.equal(glyph.y,18.25);ref.destroy();
}
cache.begin();for(let n=0;n<600;n++)cache.draw(String(n),n,n,9,0x4a90e2);cache.end();
const context=(parent.children[0] as Graphics).context, first=parent.children[0];
assert(parent.children.every(g=>(g as Graphics).context===context),'identical units share one geometry');
cache.begin();for(let n=599;n>=0;n--)cache.draw(String(n),n+1,n+2,9,0x4a90e2);cache.end();
assert.equal(parent.children[599],first);assert.equal(first.x,1);assert.equal(first.y,2);assert.equal((first as Graphics).context,context);
cache.begin();cache.draw('0',1,2,9,0x4a90e2);cache.end();assert.equal(cache.size,1);assert(!context.destroyed,'removing a unit must not destroy another unit’s shared paths');
for(let i=0;i<160;i++){cache.begin();cache.draw('0',0,0,9,i);cache.end();}assert(cache.shapeCount<=65,'warm pool bounded beyond live styles');
cache.destroy();assert.equal(parent.children.length,0);assert.equal(cache.shapeCount,0);parent.destroy();
const ownedParent=new Graphics(),ownedCache=new RoleRingCache(ownedParent);
ownedCache.begin();ownedCache.draw('live',0,0,9,0x4a90e2);ownedCache.end();const ownedContext=(ownedParent.children[0] as Graphics).context;
ownedParent.destroy({children:true});assert.equal(ownedCache.size,0);assert.equal(ownedCache.shapeCount,0);assert(ownedContext.destroyed);
console.log('PASS role rings: native vector paths, style changes, shared geometry, ordering, pruning and bounded cleanup');
