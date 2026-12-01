// Watch experience is independent of equipment and the post's tier.
export const WATCH_XP_LEVELS=[0,100,300] as const;
export const WATCH_CAPACITY=12;
export function watchLevel(xp:number){return xp>=300?3:xp>=100?2:1;}
export interface WatchRoute {route:number[];posts:number[];unreachable:number}
export interface WatchInfo {zones:{id:number;name:string;steps:number;unreachable:number}[];members:{id:string;name:string;level:number;xp:number;zone:string}[];candidates:{id:string;name:string;kind:string;level:number}[];capacity:number}
