// Explicit, one-shot manual latency sample. Never imported by tests or game startup.
import {writeFileSync,existsSync} from 'node:fs';
import {LlmClient} from './src/llm/client.js';import {TALK_PROMPT,templateIntent} from './src/llm/talk.js';import {guardLine,exactObject} from './src/llm/guard.js';
if(process.env.SWORN_LLM_SAMPLE!=='1')throw Error('Real model sampling requires SWORN_LLM_SAMPLE=1');
const out=process.env.SWORN_LLM_SAMPLE_OUT??'/tmp/sworn-llm-real-20261201.json';if(existsSync(out))throw Error('Sample already exists; refusing to repeat it');
writeFileSync(out,JSON.stringify({status:'started'}));
const client=new LlmClient({mode:'talk'}),rows:any[]=[];const begin=performance.now();const loaded=await client.preload();const preloadMs=Math.round(performance.now()-begin);console.log(JSON.stringify({preloaded:!!loaded,preloadMs}));
const templates=['The wheat is growing in our fields.','The mill is closed for repairs.','Rain has soaked the garden.','My daughter Mara works at the bakery.','Our sheep need fresh hay.','The market is open today.','Winter is cold in our village.','The blacksmith is repairing tools.','The orchard is ready for harvest.','The town crier announced a wedding.'];
const schema={type:'object',properties:{line:{type:'string'}},required:['line'],additionalProperties:false};const valid=(v:unknown):v is {line:string}=>exactObject(v,['line'])&&typeof v.line==='string';
for(let i=0;i<10;i++){
 const intent=templateIntent('Edda','farmer',templates[i],20,['gossip']);intent.facts=[templates[i],'Your name is Edda. You live in this village.'];
 const t=performance.now(),answer=await client.json('talk',TALK_PROMPT,intent,schema,valid),ms=Math.round(performance.now()-t);
 const accepted=answer?guardLine(answer.line,{speaker:'Edda',listener:'hero',facts:intent.facts,maxWords:25}):null;
 const row={index:i+1,ms,template:templates[i],rawLine:answer?.line??null,guardAccepted:!!accepted,stats:client.stats()};rows.push(row);console.log(JSON.stringify(row));
}
const times=rows.map(r=>r.ms).sort((a,b)=>a-b);const report={date:'2026-12-01',model:client.model,url:client.url,preloaded:!!loaded,preloadMs,attempts:rows.length,accepted:rows.filter(r=>r.guardAccepted).length,meanMs:Math.round(times.reduce((a,b)=>a+b,0)/times.length),medianMs:(times[4]+times[5])/2,p95Ms:times[9],rows};writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log('SAMPLE_REPORT='+out);
