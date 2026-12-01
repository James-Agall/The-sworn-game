// Keep requests cheap without an arbitrary cutoff during an active conversation.
export class ConversationLimit {
 private last=new WeakMap<object,number>();
 take(player:object,_target:string,now=performance.now()):'ready'|'rate'{
  if(now-(this.last.get(player)??-Infinity)<3000)return 'rate';this.last.set(player,now);return 'ready';
 }
}
