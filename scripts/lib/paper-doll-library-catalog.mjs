export const outfits=['Linen','Leather','Mail and breastplate','Steel plate'];
export const coats=['bay','chestnut','black','grey','palomino'];
export const equipment={
 unarmed:{label:'Unarmed',type:'weapon',action:'punch',shield:true},
 sword:{label:'Sword',type:'weapon',action:'swing',shield:true},
 axe:{label:'Axe',type:'weapon',action:'swing',shield:true},
 spear:{label:'Spear',type:'weapon',action:'thrust',shield:true,twoHanded:true},
 pike:{label:'Pike',type:'weapon',action:'thrust',twoHanded:true},
 club:{label:'Club',type:'weapon',action:'swing',shield:true},
 mace:{label:'Mace',type:'weapon',action:'swing',shield:true},
 bow:{label:'Bow',type:'weapon',action:'bow'},
 staff:{label:'Staff',type:'weapon',action:'thrust',shield:true,twoHanded:true},
 hoe:{label:'Hoe',type:'tool',action:'strike'},
 wateringCan:{label:'Watering can',type:'tool',action:'pour'},
 seeds:{label:'Seed bag',type:'tool',action:'scatter'},
 scythe:{label:'Scythe',type:'tool',action:'sweep'},
 toolAxe:{label:'Woodcutting axe',gameTool:'axe',type:'tool',action:'strike'},
 pick:{label:'Pickaxe',type:'tool',action:'strike'},
 shears:{label:'Shears',type:'tool',action:'shear'},
 milkPail:{label:'Milk pail',type:'tool',action:'milk'},
 manure:{label:'Fertilizer bag',type:'tool',action:'scatter'}
};
// A swing on foot: ready, coil, cocked, swing, contact, follow through, lowest, recover, ready. The blade turns one way
// from cocked to lowest, and the contact drawing starts at .48 of the clip, when the game deals the blow (combatPose).
// Body family + pose, blade angle (0 points forward, - up, + down), share of 800 ms.
const SWING=[['a',0,15,64],['a',5,-32,72],['a',6,-105,160],['a',7,-52,88],['b',3,8,88],['a',8,25,88],['a',9,40,96],['a',5,12,88],['a',0,15,56]];
export function clipFor(item,clip,mode,shield=false){
 const e=equipment[item];if(!e)throw Error('Unknown equipment '+item);
 if(!['idle','walk','action','hurt'].includes(clip))throw Error('Unknown clip '+clip);
 if(mode==='mounted'&&e.type==='tool'&&clip==='action')throw Error('Dismount to work');
 if(shield&&!e.shield)throw Error('This item needs a free off-hand');
 let family=item==='bow'?'c':'a',frames,ms,families,angles;
 if(clip==='idle'){frames=[0];ms=[800];}
 if(clip==='walk'){frames=[1,2,3,4];ms=[155,145,155,145];}
 if(clip==='hurt'){frames=[0,11,0];ms=[250,180,400];}
 if(clip==='action'){
  if(e.action==='swing'&&mode==='foot'){families=SWING.map(s=>s[0]);frames=SWING.map(s=>s[1]);angles=SWING.map(s=>s[2]);ms=SWING.map(s=>s[3]);}
  else if(e.action==='swing'){family='a';frames=[5,6,7,8,9,10,0];ms=[120,180,84,80,90,110,136];}
  else if(e.action==='thrust'||e.action==='punch'){family='b';frames=(!shield&&e.twoHanded)?[6,7,8,9,10,6]:[0,1,2,3,4,5];ms=[170,130,70,90,100,190];}
  else if(e.action==='bow'){family='c';frames=[0,5,6,7,8,9,10,0];ms=[200,180,160,200,65,120,160,200];}
  else if(e.action==='strike'){family='d';frames=[0,1,2,3,4,5,0];ms=[180,150,160,75,110,170,180];}
  else if(e.action==='sweep'){family='d';frames=[6,7,8,9,10,6];ms=[190,140,90,100,150,190];}
  else if(['pour','scatter'].includes(e.action)){family='e';frames=[0,1,2,3,4,5];ms=[220,160,220,220,160,220];}
  else {family='e';frames=[6,7,8,9,8,9,10,11];ms=[190,180,170,170,170,170,180,240];}
 }
 return {family,frames,ms,families,angles,duration:ms.reduce((a,b)=>a+b,0)};
}
