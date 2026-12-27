// Local language only: no model response is executable or allowed to mutate game state.
export type LlmMode = 'off' | 'talk';
// reply: NPC talk v2's streamed typed-talk line (first priority; it cancels a running talk / extract job).
// extract: the low-priority bookkeeping after a reply (skipped once `current` turns false).
export type JobKind = 'talk' | 'classify' | 'reply' | 'extract' | 'preload' | 'ping';
// Streamed replies: at most this much text, and this many bytes of NDJSON envelopes.
export const STREAM_MAX_CHARS=1200,STREAM_MAX_BYTES=262144;
// One context size for every request (and the preload): a different num_ctx makes Ollama reload the model.
export const NUM_CTX=4096;
// CPU threads for the part of the model that does not fit the graphics card. Left to itself Ollama takes every core and
// the game drops from 60 to about 50 fps while a villager thinks (measured 2026-12-15, 6 cores); 3 keeps the game smooth.
export const NUM_THREAD=Math.max(1,Math.floor(Number(process.env.SWORN_LLM_THREADS)||3));
const RUNNER={num_ctx:NUM_CTX,num_thread:NUM_THREAD};   // the same in every request, for the same reason
// A typed reply's first words: over the budget is logged; over the cut-off the player gets the template instead.
// (Measured on the 4 GB laptop: median 1.4 s, so cutting at the budget itself would drop many good lines.)
export const FIRST_TOKEN_BUDGET_MS=Number(process.env.SWORN_LLM_FIRST_TOKEN_BUDGET_MS)||1500;
export const FIRST_TOKEN_CUTOFF_MS=Number(process.env.SWORN_LLM_FIRST_TOKEN_CUTOFF_MS)||3000;
// Past this long without an answer the model may have unloaded (keep_alive 30m): wait for it to load instead.
const WARM_FOR_MS=25*60_000;
interface Job { begin?:()=>void; enough?:(text:string)=>boolean; timedOut?:boolean; text?:boolean; firstTokenMs?:number; onDelta?:(text:string)=>void; current?:()=>boolean; cancelled?:boolean; kind:JobKind; body:unknown; validate:(v:unknown)=>boolean; resolve:(v:any)=>void; deadline:number; timer:ReturnType<typeof setTimeout>; controller:AbortController; settled:boolean }
export interface LlmOptions { url?:string; model?:string; mode?:LlmMode; timeoutMs?:number; preloadMs?:number; maxQueue?:number; breakMs?:number; failures?:number }
export class LlmClient {
  readonly url:string; readonly model:string;
  private listeners=new Set<(mode:LlmMode)=>void>();
  onModeChange(fn:(mode:LlmMode)=>void){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
  private lastOkAt=0;
  private mode:LlmMode; private queue:Job[]=[]; private active?:Job; private strikes=0; private until=0;
  private opts:Required<Omit<LlmOptions,'url'|'model'|'mode'>>;
  private counters={requested:0,started:0,succeeded:0,failed:0,timedOut:0,invalid:0,overflow:0,disabled:0,breaker:0,cancelled:0,guardRejected:0,cacheHit:0,totalMs:0,lastMs:0,overBudget:0,slowStart:0,lastFirstTokenMs:0};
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
  async preload(){return this.enqueue('preload',{model:this.model,prompt:'',stream:false,keep_alive:'30m',options:{...RUNNER}},v=>!!v&&typeof v==='object');}
  async json<T>(kind:'talk'|'classify'|'extract',system:string,data:unknown,schema:unknown,validate:(v:unknown)=>v is T,o:{timeoutMs?:number;numPredict?:number;temperature?:number;current?:()=>boolean}={}):Promise<T|null>{
    return this.enqueue(kind,{model:this.model,stream:false,think:false,keep_alive:'30m',format:schema,options:{...RUNNER,num_predict:o.numPredict??120,temperature:o.temperature??(kind==='classify'?0:.55)},messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}]},validate,o.timeoutMs,{current:o.current});
  }
  // Low-priority wording with a written conversation (system, example turns, the real one): resolves with the reply's
  // text. With `format` that text is JSON for the caller to parse; without, plain words up to the first `stop`.
  async chat(messages:{role:'system'|'user'|'assistant';content:string}[],o:{format?:unknown;stop?:string[];timeoutMs?:number;numPredict?:number;temperature?:number}={}):Promise<string|null>{
    return this.enqueue('talk',{model:this.model,stream:false,think:false,keep_alive:'30m',...(o.format?{format:o.format}:{}),options:{...RUNNER,num_predict:o.numPredict??120,temperature:o.temperature??.55,...(o.stop?{stop:o.stop}:{})},messages},v=>typeof v==='string'&&v.trim().length>0,o.timeoutMs,{text:true});
  }
  // The same, streamed (Q7.6): `enough` sees the whole text so far, and by returning true ends the reply there: the model
  // stops writing at once. Resolves with the text up to that point.
  async chatStream(messages:{role:'system'|'user'|'assistant';content:string}[],enough:(text:string)=>boolean,o:{format?:unknown;stop?:string[];timeoutMs?:number;numPredict?:number;temperature?:number}={}):Promise<string|null>{
    return this.enqueue('talk',{model:this.model,stream:true,think:false,keep_alive:'30m',...(o.format?{format:o.format}:{}),options:{...RUNNER,num_predict:o.numPredict??120,temperature:o.temperature??.65,...(o.stop?{stop:o.stop}:{})},messages},v=>typeof v==='string',o.timeoutMs,{text:true,enough});
  }
  // A reply streamed as it generates: onDelta gets the whole raw text so far; resolves with the full raw text. With a
  // JSON schema (`format`) qwen3 answers directly; as free text it writes its reasoning out loud even with think:false.
  async streamText(system:string,data:unknown,onDelta:(text:string)=>void,o:{timeoutMs?:number;numPredict?:number;temperature?:number;format?:unknown;firstTokenMs?:number}={}):Promise<string|null>{
    return this.enqueue('reply',{model:this.model,stream:true,think:false,keep_alive:'30m',...(o.format?{format:o.format}:{}),options:{...RUNNER,num_predict:o.numPredict??120,temperature:o.temperature??.6},messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}]},v=>typeof v==='string'&&v.trim().length>0,o.timeoutMs,{onDelta,firstTokenMs:o.firstTokenMs??FIRST_TOKEN_CUTOFF_MS});
  }
  private cancel(j:Job){if(j.settled)return;j.cancelled=true;this.counters.cancelled++;this.finish(j,null);j.controller.abort();}
  private finish(j:Job,value:unknown){if(j.settled)return;j.settled=true;clearTimeout(j.timer);this.queue=this.queue.filter(x=>x!==j);j.resolve(value);}
  private enqueue(kind:JobKind,body:unknown,validate:(v:unknown)=>boolean,timeoutMs?:number,extra:{enough?:(text:string)=>boolean;onDelta?:(text:string)=>void;current?:()=>boolean;firstTokenMs?:number;text?:boolean}={}):Promise<any|null>{
    this.counters.requested++;
    if(this.mode==='off'){this.counters.disabled++;return Promise.resolve(null);}
    if(Date.now()<this.until){this.counters.breaker++;return Promise.resolve(null);}
    // A typed reply never waits behind cosmetic wording or bookkeeping.
    if(kind==='reply'&&this.active&&(this.active.kind==='talk'||this.active.kind==='extract'))this.cancel(this.active);
    if(this.active&&this.queue.length>=this.opts.maxQueue){
      const oldest=this.queue.find(j=>j.kind==='talk'&&!j.enough)??this.queue.find(j=>j.kind==='talk');this.counters.overflow++;
      if(!oldest)return Promise.resolve(null);this.finish(oldest,null);
    }
    return new Promise(resolve=>{
      const ms=kind==='preload'?this.opts.preloadMs:timeoutMs??this.opts.timeoutMs;
      const j={} as Job;Object.assign(j,{...extra,kind,body,validate,resolve,deadline:Date.now()+ms,controller:new AbortController(),settled:false});
      const wait=()=>{clearTimeout(j.timer);j.deadline=Date.now()+ms;j.timer=setTimeout(()=>{this.counters.timedOut++;j.timedOut=true;this.finish(j,null);j.controller.abort();},ms);};
      wait();
      // Q7.9: two players talk to two villagers. An answer someone waits for comes after the ones asked for before it and
      // ahead of all other talk, and its time starts anew when its turn comes.
      if(j.enough){j.begin=wait;let at=this.queue.length;while(at>0&&this.queue[at-1].kind==='talk'&&!this.queue[at-1].enough||at>0&&this.queue[at-1].kind==='extract')at--;this.queue.splice(at,0,j);}
      else if(kind==='classify'||kind==='reply')this.queue.unshift(j);else this.queue.push(j);void this.pump();
    });
  }
  private async pump(){
    if(this.active)return;const j=this.queue.shift();if(!j)return;
    if(j.settled||this.getMode()==='off'||Date.now()<this.until||(j.current&&!j.current())){if(j.current&&!j.current()&&!j.settled)this.counters.cancelled++;this.finish(j,null);void this.pump();return;}
    this.active=j;j.begin?.();this.counters.started++;const start=performance.now();let invalid=false;
    let first=false;const slow=j.firstTokenMs&&Date.now()-this.lastOkAt<WARM_FOR_MS?setTimeout(()=>{if(first||j.settled)return;this.counters.slowStart++;console.log(`[llm] no first words after ${j.firstTokenMs} ms: using the template`);this.cancel(j);},j.firstTokenMs):undefined;
    const arrived=(t:string)=>{if(first||!t||j.kind!=='reply')return;first=true;clearTimeout(slow);const ms=Math.round(performance.now()-start);this.counters.lastFirstTokenMs=ms;if(ms>FIRST_TOKEN_BUDGET_MS){this.counters.overBudget++;console.log(`[llm] first words took ${ms} ms (budget ${FIRST_TOKEN_BUDGET_MS} ms)`);}};
    try{
      const res=await fetch(this.url+(j.kind==='ping'?'/api/tags':j.kind==='preload'?'/api/generate':'/api/chat'),{method:j.kind==='ping'?'GET':'POST',headers:{'Content-Type':'application/json'},...(j.body?{body:JSON.stringify(j.body)}:{}),signal:j.controller.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      const reader=res.body?.getReader(),decoder=new TextDecoder();let raw='',bytes=0;if(!reader)throw Error('Missing body');
      const streaming=j.kind==='reply'||!!j.enough;let text='',pending='';
      try{read:while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>(streaming?STREAM_MAX_BYTES:8192)){await reader.cancel();throw Error('Response too large');}
        const chunk=decoder.decode(value,{stream:true});if(!streaming){raw+=chunk;continue;}
        // NDJSON: one {message:{content},done} object per line.
        pending+=chunk;const lines=pending.split('\n');pending=lines.pop()!;
        for(const line of lines){if(!line.trim())continue;let part:any;try{part=JSON.parse(line);}catch{invalid=true;throw Error('Invalid stream line');}
          if(typeof part?.message?.content==='string')text+=part.message.content;
          if(text.length>STREAM_MAX_CHARS){invalid=true;await reader.cancel();throw Error('Reply too long');}
          arrived(text);if(!j.settled&&this.getMode()==='talk')j.onDelta?.(text);
          if(j.enough?.(text)){pending='';await reader.cancel();break read;}}
      }}finally{reader.releaseLock();}raw+=decoder.decode();
      if(streaming&&pending.trim()){try{const part=JSON.parse(pending);if(typeof part?.message?.content==='string')text+=part.message.content;}catch{invalid=true;throw Error('Invalid stream line');}}
      let v:unknown;try{const envelope=streaming?null:JSON.parse(raw);v=streaming?text:j.text?envelope.message.content:j.kind==='talk'||j.kind==='classify'||j.kind==='extract'?JSON.parse(envelope.message.content):envelope;}catch{invalid=true;throw Error('Invalid JSON');}
      if(!j.validate(v)){invalid=true;throw Error('Invalid response schema');}
      if(j.settled||this.getMode()==='off'||Date.now()>j.deadline)return;
      this.strikes=0;this.counters.succeeded++;if(j.kind!=='ping')this.lastOkAt=Date.now();this.finish(j,v);
    }catch{
      // A talk job that ran out of time (the speaking step, 12 s) is a slow model, not a broken one: no strike.
      if(this.getMode()!=='off'&&!j.cancelled&&!(j.timedOut&&j.kind==='talk')){
        this.counters.failed++;if(invalid)this.counters.invalid++;
        if(++this.strikes>=this.opts.failures){this.until=Date.now()+this.opts.breakMs;for(const waiting of [...this.queue]){this.counters.breaker++;this.finish(waiting,null);}}
      }
      this.finish(j,null);
    }finally{
      clearTimeout(slow);
      this.counters.lastMs=Math.round(performance.now()-start);this.counters.totalMs+=this.counters.lastMs;
      this.active=undefined;void this.pump();
    }
  }
}
export const llm=new LlmClient();
