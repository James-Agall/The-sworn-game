// Cardinal street segments used by town templates and player-painted home lots.
export function streetLine(a:readonly [number,number],b:readonly [number,number],visit:(x:number,y:number)=>void){
 let [x,y]=a;visit(x,y);
 while(x!==b[0]||y!==b[1]){
   if(x!==b[0]&&(y===b[1]||Math.abs(b[0]-x)>=Math.abs(b[1]-y)))x+=Math.sign(b[0]-x);else y+=Math.sign(b[1]-y);
   visit(x,y);
 }
}
