// Q1.2 review: the "E: Talk to <name>" prompt (life.talkName) says what E would do. One person near: their name; two
// about equally near: "" (the client shows "E: Talk"); a chest or a noticeboard in reach takes E: no prompt.
const P=await import('@colony/shared/protocol');
const {GAME_DAY_TICKS}=await import('./src/constants.js');
const {buildingHp,colonists,hearths,mobs,parkedMobs,players,raidGroups,sites,state}=await import('./src/state.js');
const {markTileRegistryStale,setTile}=await import('./src/chunks.js');
const {newPerson,spawnColonistForPost}=await import('./src/colonists.js');
const {setMessageTime}=await import('./src/repeatable.js');
const H=await import('./src/herolife.js');
const TS=P.TILE_SIZE,W=120,Hh=120,TCX=60,TCY=60;
Object.assign(state,{WORLD_TILES_X:W,WORLD_TILES_Y:Hh,worldWidth:W*TS,worldHeight:Hh*TS});
state.tiles=new Uint8Array(W*Hh);state.biomes=new Uint8Array(W*Hh);state.siteGrounds=new Uint8Array(W*Hh);
state.cellHead=new Int32Array(W*Hh).fill(-1);state.cellNext=new Int32Array(64);state.routeCost=new Float64Array(W*Hh);
state.explored=new Uint8Array(W*Hh);state.pendingExplored=[];state.seasonsOff=true;
for(const m of [colonists,mobs,parkedMobs,players,hearths,buildingHp,raidGroups,sites])m.clear();
markTileRegistryStale();state.townCenters=[{x:TCX,y:TCY,level:1,hp:1000,name:'Ashford'}];setTile(TCY*W+TCX,P.TileType.TownCenter);
state.cycleTick=10*GAME_DAY_TICKS;
const hero={id:'h',profileKey:'prompt',clan:0,dead:false,hp:100,x:(TCX+.5)*TS,y:(TCY+6.5)*TS,input:{dx:0,dy:0},socket:{readyState:1,OPEN:1,send:()=>{}}};
players.set(hero.id,hero);
let fails=0,life={},clock=Date.now();
const result=(ok,msg)=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${msg}`);};
// The prompt is worked out again after TALK_PROMPT_MS: move the clock on a second before each look.
const prompt=()=>{setMessageTime(clock+=1000);const out=JSON.parse(H.withPlayerLife('{"t":1}',hero));if(out.life)life=out.life;return life.talkName;};
const person=(name,dx)=>{const c=spawnColonistForPost(TCX,TCY,'villager');c.person=newPerson('start');c.person.name=name;c.x=hero.x+dx;c.y=hero.y;return c;};

result(prompt()===undefined,'nobody near: no prompt');
person('Edda Thatcher',TS);
result(prompt()==='Edda Thatcher',`one person near: "E: Talk to ${life.talkName}"`);
person('Bram Miller',-TS);
result(prompt()==='','two about equally near: "E: Talk" with no name');
const hx=Math.floor(hero.x/TS),hy=Math.floor(hero.y/TS);
setTile(hy*W+hx+1,P.TileType.Chest);
result(prompt()===undefined,'a chest of your own in reach takes E: no prompt');
setTile(hy*W+hx+1,P.TileType.Empty);
result(prompt()==='','the chest gone: the prompt is back');
setTile((hy-1)*W+hx,P.TileType.TownQuestBoard);
result(prompt()===undefined,'a noticeboard in reach takes E: no prompt');
setTile((hy-1)*W+hx,P.TileType.Empty);
// Without the clock moved on and on the same tile, the last prompt stands (worked out at most every TALK_PROMPT_MS).
prompt();
for(const c of [...colonists.values()])colonists.delete(c.id);
result(JSON.parse(H.withPlayerLife('{"t":1}',hero)).life===undefined,'same tile, same moment: not worked out again');
result(prompt()===undefined,'a moment later: nobody near, no prompt');
setMessageTime(null);

if(fails){console.log(`${fails} failed`);process.exit(1);}
console.log('Talk prompt checks passed.');
process.exit(0);
