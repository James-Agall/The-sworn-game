// Pure RGBA compositor shared by the saved atlases and the standalone reviewer.
// Complete humans are never disassembled. Only equipment and original fingers
// are layered, at observed closed-hand points supplied by the fit metadata.
export function composeHero({body,horse,items,itemMeta,item,definition,clip,frame,near,far,tier,shield=false,angle,adjust={}}){
 const w=320,h=256,data=new Uint8Array(w*h*4),placements=[];
 function blend(x,y,src,k){if(x<0||x>=w||y<0||y>=h)return;const j=(y*w+x)*4,a=src[k+3]/255,b=data[j+3]/255,t=a+b*(1-a);if(!a)return;for(let c=0;c<3;c++)data[j+c]=Math.round((src[k+c]*a+data[j+c]*b*(1-a))/t);data[j+3]=Math.round(t*255);}
 function over(im,dx,dy){if(!im)return;for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++){const k=(y*im.w+x)*4;if(im.data[k+3])blend(x+dx,y+dy,im.data,k);}}
 function held(key,point,degrees=0,scale=1){const im=items[key],meta=itemMeta[key];if(!im||!meta)throw Error('Missing item '+key);const x=point[0]+32,y=point[1],rad=degrees*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad),pivot=meta.pivot;
  const corners=[[0,0],[im.w,0],[0,im.h],[im.w,im.h]].map(([u,v])=>[x+((u-pivot[0])*c-(v-pivot[1])*s)*scale,y+((u-pivot[0])*s+(v-pivot[1])*c)*scale]);
  const l=Math.max(0,Math.floor(Math.min(...corners.map(p=>p[0])))),r=Math.min(w,Math.ceil(Math.max(...corners.map(p=>p[0])))),t=Math.max(0,Math.floor(Math.min(...corners.map(p=>p[1])))),b=Math.min(h,Math.ceil(Math.max(...corners.map(p=>p[1]))));
  for(let py=t;py<b;py++)for(let px=l;px<r;px++){const dx=px+.5-x,dy=py+.5-y,u=Math.floor((dx*c+dy*s)/scale+pivot[0]),v=Math.floor((-dx*s+dy*c)/scale+pivot[1]);if(u>=0&&u<im.w&&v>=0&&v<im.h)blend(px,py,im.data,(v*im.w+u)*4);}
  placements.push({key,grip:[x,y],angle:degrees,scale,pivot});
  return([u,v])=>[x+((u-pivot[0])*c-(v-pivot[1])*s)*scale,y+((u-pivot[0])*s+(v-pivot[1])*c)*scale];
 }
 function dot(x,y,color,size=1){for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)blend(Math.round(x)+dx,Math.round(y)+dy,color,0);}
 function line(a,b,color){const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1]));for(let i=0;i<=n;i++)dot(a[0]+(b[0]-a[0])*i/(n||1),a[1]+(b[1]-a[1])*i/(n||1),color);}
 function fingers(point){const[x,y]=point,poly=[[x-3.5,y-4],[x+.5,y-4.5],[x+4,y-1.5],[x+3.5,y+2.5],[x+.5,y+4],[x-3.5,y+2],[x-4.5,y-.5]];
  for(let yy=Math.floor(y-5);yy<=y+4;yy++)for(let xx=Math.floor(x-5);xx<=x+4;xx++){let inside=false;for(let a=0,b=poly.length-1;a<poly.length;b=a++){const p=poly[a],q=poly[b];if((p[1]>yy+.5)!==(q[1]>yy+.5)&&xx+.5<(q[0]-p[0])*(yy+.5-p[1])/(q[1]-p[1])+p[0])inside=!inside;}if(inside&&xx>=0&&xx<body.w&&yy>=0&&yy<body.h)blend(xx+32,yy,body.data,(yy*body.w+xx)*4);}
 }
 over(horse,32,0);over(body,32,0);
 const action=clip==='action',a=definition.action,axis=Math.atan2(far[1]-near[1],far[0]-near[0])*180/Math.PI;
 if(shield){if(!definition.shield)throw Error('Invalid shield');held(tier<2?'shieldWood':tier===2?'shieldIron':'shieldSteel',[far[0]+3,far[1]-1],-5);}
 let restoreNear=false,restoreFar=false;
 const n=[near[0]+(adjust.x||0),near[1]+(adjust.y||0)],extra=adjust.angle||0,scl=adjust.scale??1;
 if(item==='unarmed'){}
 else if(item==='bow'){
  const tilt=(action?({0:4,5:-8,6:-3,7:0,8:1,9:5,10:6}[frame]??0):5)+extra,point=[far[0]+(adjust.x||0),far[1]+(adjust.y||0)];
  const transform=held('bow',point,tilt,scl),tips=itemMeta.bow.nocks.map(transform),draw=action&&[5,6,7].includes(frame)?[near[0]+32,near[1]]:[(tips[0][0]+tips[1][0])/2,(tips[0][1]+tips[1][1])/2];
  line(tips[0],draw,[205,186,145,255]);line(draw,tips[1],[205,186,145,255]);
  if(action&&[5,6,7].includes(frame))held('arrow',[near[0],near[1]],Math.atan2(far[1]-near[1],far[0]-near[0])*180/Math.PI);
  restoreNear=true;restoreFar=true;
 }
 else if(definition.type==='weapon'){
  let degrees=angle;
  if(['spear','pike','staff'].includes(item))degrees=action?(definition.twoHanded&&!shield?axis:[-50,-32,-5,-3,4,20][frame]??0):-62;
  held(item,n,degrees+extra,scl);restoreNear=true;restoreFar=action&&definition.twoHanded&&!shield;
 }
 else if(['strike','sweep'].includes(a)){
  held(item,n,(action?axis:-62)+extra,scl);restoreNear=true;restoreFar=action;
 }
 else if(item==='shears'){
  const open=action&&[7,9].includes(frame),point=action?far:n;held(open?'shears0':'shears1',point,(action?12:15)+extra,scl);restoreFar=action;restoreNear=!action;
 }
 else if(item==='wateringCan'){
  const point=action?far:n,tilt=(action&&[2,3].includes(frame)?28:0)+extra;held(item,point,tilt,scl);restoreFar=action;restoreNear=!action;
  if(action&&[2,3].includes(frame))for(let k=0;k<7;k++)dot(far[0]+32+14+k*.7,far[1]+15+k*2,[114,178,192,230],1);
 }
 else if(item==='milkPail'){
  if(action){const point=[151,141];held(item,point,0,scl);restoreFar=true;}else{held(item,n,extra,scl);restoreNear=true;}
 }
 else {
  held(item,n,extra,scl);restoreNear=true;
  if(action&&[1,2,3,4].includes(frame))for(let k=0;k<4;k++)dot(far[0]+32+3+k*3,far[1]+3+k*k,[item==='seeds'?193:91,item==='seeds'?151:65,item==='seeds'?69:42,255],1);
 }
 if(restoreNear)fingers(near);if(restoreFar)fingers(far);
 return{w,h,data,placements,near:[near[0]+32,near[1]],far:[far[0]+32,far[1]]};
}
