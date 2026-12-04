// Local language only: no model response is executable or allowed to mutate game state.
export type LlmMode = 'off' | 'talk';
export type JobKind = 'talk' | 'classify' | 'converse' | 'preload' | 'ping';
// One context size for every request (and the preload): a different num_ctx makes Ollama reload the model.
export const NUM_CTX=4096;
interface Job { kind:JobKind; body:unknown; validate:(v:unknown)=>boolean; resolve:(v:any)=>void; deadline:number; timer:ReturnType<typeof setTimeout>; controller:AbortController; settled:boolean }
export interface LlmOptions { url?:string; model?:string; mode?:LlmMode; timeoutMs?:number; preloadMs?:number; maxQueue?:number; breakMs?:number; failures?:number }
export class LlmClient {
  readonly url:string; readonly model:string;
  private listeners=new Set<(mode:LlmMode)=>void>();
  onModeChange(fn:(mode:LlmMode)=>void){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
  private mode:LlmMode; private queue:Job[]=[]; private active?:Job; private strikes=0; private until=0;
  private opts:Required<Omit<LlmOptions,'url'|'model'|'mode'>>;
  private counters={requested:0,started:0,succeeded:0,failed:0,timedOut:0,invalid:0,overflow:0,disabled:0,breaker:0,cancelled:0,guardRejected:0,cacheHit:0,totalMs:0,lastMs:0};
  constructor(o:LlmOptions={}) {
    this.url=(o.url??process.env.SWORN_LLM_URL??'http://localhost:11434').replace(/\/$/,'');
    this.model=o.model??process.env.SWORN_LLM_MODEL??'qwen3:4b';this.mode=o.mode??(process.env.SWORN_LLM_MODE==='talk'?'talk':'off');
    this.opts={timeoutMs:o.timeoutMs??2500,preloadMs:o.preloadMs??45000,maxQueue:o.maxQueue??6,breakMs:o.breakMs??60000,failures:o.failures??3};
  }
  getMode(){return this.mode;}
  setMode(mode:LlmMode){
    if(mode!==this.mode){this.mode=mode;if(mode==='off'){for(const j of [...this.queue,...(this.active?[this.active]:[])]){this.counters.cancelled++;this.finish(j,null);j.controller.abort();}this.queue=[];}else{this.strikes=0;this.until=0;}for(const fn of this.listeners)fn(mode);}
  }
  stats(){return {...this.counters,mode:this.mode,model:this.model,active:this.active?.kind??null,queued:this.queue.length,breakerRemainingMs:Math.max(0,this.until-Date.now())};}
  rejectGuard(){this.counters.guardRejected++;}
  cacheHit(){this.counters.cacheHit++;}
  async ping(){return this.enqueue('ping',undefined,v=>!!v&&typeof v==='object');}
  async preload(){return this.enqueue('preload',{model:this.model,prompt:'',stream:false,keep_alive:'30m',options:{num_ctx:NUM_CTX}},v=>!!v&&typeof v==='object');}
  // converse (NPC talk v2, one call per typed message): longer reply budget and deadline; the client shows "thinking".
  async json<T>(kind:'talk'|'classify'|'converse',system:string,data:unknown,schema:unknown,validate:(v:unknown)=>v is T,o:{timeoutMs?:number;numPredict?:number;temperature?:number}={}):Promise<T|null>{
    return this.enqueue(kind,{model:this.model,stream:false,think:false,keep_alive:'30m',format:schema,options:{num_ctx:NUM_CTX,num_predict:o.numPredict??120,temperature:o.temperature??(kind==='classify'?0:.55)},messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}]},validate,o.timeoutMs);
  }
  private finish(j:Job,value:unknown){if(j.settled)return;j.settled=true;clearTimeout(j.timer);this.queue=this.queue.filter(x=>x!==j);j.resolve(value);}
  private enqueue(kind:JobKind,body:unknown,validate:(v:unknown)=>boolean,timeoutMs?:number):Promise<any|null>{
    this.counters.requested++;
    if(this.mode==='off'){this.counters.disabled++;return Promise.resolve(null);}
    if(Date.now()<this.until){this.counters.breaker++;return Promise.resolve(null);}
    if(this.active&&this.queue.length>=this.opts.maxQueue){
      const oldest=this.queue.find(j=>j.kind==='talk');this.counters.overflow++;
      if(!oldest)return Promise.resolve(null);this.finish(oldest,null);
    }
    return new Promise(resolve=>{
      const ms=kind==='preload'?this.opts.preloadMs:timeoutMs??this.opts.timeoutMs;
      const j={} as Job;Object.assign(j,{kind,body,validate,resolve,deadline:Date.now()+ms,controller:new AbortController(),settled:false});
      j.timer=setTimeout(()=>{this.counters.timedOut++;this.finish(j,null);j.controller.abort();},ms);
      if(kind==='classify'||kind==='converse')this.queue.unshift(j);else this.queue.push(j);void this.pump();
    });
  }
  private async pump(){
    if(this.active)return;const j=this.queue.shift();if(!j)return;
    if(j.settled||this.getMode()==='off'||Date.now()<this.until){this.finish(j,null);void this.pump();return;}
    this.active=j;this.counters.started++;const start=performance.now();let invalid=false;
    try{
      const res=await fetch(this.url+(j.kind==='ping'?'/api/tags':j.kind==='preload'?'/api/generate':'/api/chat'),{method:j.kind==='ping'?'GET':'POST',headers:{'Content-Type':'application/json'},...(j.body?{body:JSON.stringify(j.body)}:{}),signal:j.controller.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      const reader=res.body?.getReader(),decoder=new TextDecoder();let raw='',bytes=0;if(!reader)throw Error('Missing body');
      try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();throw Error('Response too large');}raw+=decoder.decode(value,{stream:true});}}finally{reader.releaseLock();}raw+=decoder.decode();
      let v:unknown;try{const envelope=JSON.parse(raw);v=j.kind==='talk'||j.kind==='classify'||j.kind==='converse'?JSON.parse(envelope.message.content):envelope;}catch{invalid=true;throw Error('Invalid JSON');}
      if(!j.validate(v)){invalid=true;throw Error('Invalid response schema');}
      if(j.settled||this.getMode()==='off'||Date.now()>j.deadline)return;
      this.strikes=0;this.counters.succeeded++;this.finish(j,v);
    }catch{
      if(this.getMode()!=='off'){
        this.counters.failed++;if(invalid)this.counters.invalid++;
        if(++this.strikes>=this.opts.failures){this.until=Date.now()+this.opts.breakMs;for(const waiting of [...this.queue]){this.counters.breaker++;this.finish(waiting,null);}}
      }
      this.finish(j,null);
    }finally{
      this.counters.lastMs=Math.round(performance.now()-start);this.counters.totalMs+=this.counters.lastMs;
      this.active=undefined;void this.pump();
    }
  }
}
export const llm=new LlmClient();
