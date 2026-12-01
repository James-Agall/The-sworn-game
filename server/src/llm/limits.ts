// Real-time limits are independent of the simulation clock and survive switching speakers.
export class ConversationLimit {
 private people=new WeakMap<object,{last:number;target:string;count:number;away:Map<string,number>}>();
 take(player:object,target:string,now=performance.now()):'ready'|'rate'|'walked'|'leave'{
  let s=this.people.get(player);if(!s){s={last:-Infinity,target:'',count:0,away:new Map()};this.people.set(player,s);}
  if(now-s.last<3000)return 'rate';
  const idle=now-s.last>=60000;s.last=now;
  for(const [id,until]of s.away)if(until<=now)s.away.delete(id);
  if((s.away.get(target)??0)>now)return 'walked';
  if(s.target!==target||idle){s.target=target;s.count=0;}
  if(++s.count>=8){s.count=0;s.away.set(target,now+60000);return 'leave';}
  return 'ready';
 }
}
