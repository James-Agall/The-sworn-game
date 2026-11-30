// One fixed, complete body. Only the held item changes.
export function placeWeapon(base, weapon, settings, hand) {
  if(base.w!==hand.w||base.h!==hand.h)throw Error('Hand foreground must match body cell');
  const {x,y,angle,scale}=settings;
  if(![x,y,angle,scale].every(Number.isFinite)||scale<=0||scale>2)throw Error('Invalid weapon transform');
  const out={w:base.w,h:base.h,data:base.data.slice()};
  const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
  function blend(k,source,j) {
    const a=source[j+3]/255,b=out.data[k+3]/255,total=a+b*(1-a);
    if(!a)return;
    for(let ch=0;ch<3;ch++)out.data[k+ch]=Math.round((source[j+ch]*a+out.data[k+ch]*b*(1-a))/total);
    out.data[k+3]=Math.round(total*255);
  }
  for(let py=0;py<base.h;py++)for(let px=0;px<base.w;px++) {
    const dx=px+.5-x,dy=py+.5-y;
    const sx=Math.floor((dx*c+dy*s)/scale+weapon.pivot[0]);
    const sy=Math.floor((-dx*s+dy*c)/scale+weapon.pivot[1]);
    if(sx>=0&&sy>=0&&sx<weapon.image.w&&sy<weapon.image.h)blend((py*base.w+px)*4,weapon.image.data,(sy*weapon.image.w+sx)*4);
  }
  // Explicitly authored wrist/fist matte, from this same complete drawing.
  // It restores the thumb and fingers above the handle, without a skin search.
  for(let k=0;k<hand.data.length;k+=4)if(hand.data[k+3])blend(k,hand.data,k);
  return out;
}
