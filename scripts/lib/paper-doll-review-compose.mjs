// Shared reference compositor for offline sheets and review canvases; not live rendering.
import {placeTool} from './place-tool.mjs';
export const emptyImage=(w=256,h=240)=>({w,h,data:new Uint8Array(w*h*4)});
export function keepWaistComponent(out){const seen=new Uint8Array(out.w*out.h),seed=126*out.w+120,queue=[seed];seen[seed]=1;for(let i=0;i<queue.length;i++){const p=queue[i],x=p%out.w,y=Math.floor(p/out.w);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy,n=yy*out.w+xx;if(xx>=0&&xx<out.w&&yy>=0&&yy<out.h&&!seen[n]&&out.data[n*4+3]>16){seen[n]=1;queue.push(n);}}}for(let i=0;i<seen.length;i++)if(!seen[i])out.data[i*4+3]=0;return out;}
export function alphaOver(dst,src,dx=0,dy=0){for(let y=0;y<src.h;y++)for(let x=0;x<src.w;x++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=dst.w||yy>=dst.h)continue;const s=(y*src.w+x)*4,d=(yy*dst.w+xx)*4,sa=src.data[s+3]/255,da=dst.data[d+3]/255,oa=sa+da*(1-sa);if(!oa)continue;for(let c=0;c<3;c++)dst.data[d+c]=Math.round((src.data[s+c]*sa+dst.data[d+c]*da*(1-sa))/oa);dst.data[d+3]=Math.round(oa*255);}}
export function handPatch(base,p,radii=[3.3,3.7]){const patch=emptyImage(base.w,base.h),[rx,ry]=radii;for(let y=Math.floor(p.y-ry);y<=p.y+ry;y++)for(let x=Math.floor(p.x-rx);x<=p.x+rx;x++){if(x<0||y<0||x>=base.w||y>=base.h||((x-p.x)/rx)**2+((y-p.y)/ry)**2>1)continue;const k=(y*base.w+x)*4;patch.data.set(base.data.subarray(k,k+4),k);}return patch;}
export function drawPiece(dst,piece,p){placeTool(dst,piece.image,p.pivot??piece.meta.anchor,[p.x,p.y],p.rot??0,p.flip??false);}
export function headlessBody(base,pose){const out={w:base.w,h:base.h,data:base.data.slice()},[left,top,right,bottom]=pose.headCut,polygon=pose.headPolygon;function inside(x,y){let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const[a,b]=polygon[i],[c,d]=polygon[j];if(((b>y)!==(d>y))&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;}return hit;}for(let y=top;y<bottom+8;y++)for(let x=left;x<=right;x++)if(inside(x+.5,y+.5))out.data[(y*out.w+x)*4+3]=0;
 // Retain the body component containing the waist; removed head fragments cannot float nearby.
 return keepWaistComponent(out);}
export function composeFrame(base,pose,kit,{weapon=true,shield=true,head=false}={}){
 const result=emptyImage(base.w,base.h);
 if(head){drawPiece(result,kit.head,pose.neck);alphaOver(result,headlessBody(base,pose));alphaOver(result,handPatch(base,pose.weaponHand));alphaOver(result,handPatch(base,pose.offHand));}else alphaOver(result,base);
 if(shield&&kit.shield&&pose.shieldBehindWeapon)drawPiece(result,kit.shield,pose.offHand);
 if(weapon){drawPiece(result,kit.weapon,{...pose.weaponHand,pivot:pose.weaponPivot});alphaOver(result,handPatch(base,pose.weaponHand));if(pose.twoHanded)alphaOver(result,handPatch(base,pose.offHand));}
 if(shield&&kit.shield&&!pose.shieldBehindWeapon)drawPiece(result,kit.shield,pose.offHand);
 return head?keepWaistComponent(result):result;
}
