import {createInterface} from 'node:readline';
import {llm} from './client.js';
import {restoreDialogueMode} from './remembered.js';
export async function llmCommand(text:string):Promise<string>{
  const [,op]=text.trim().split(/\s+/);
  if(op==='off'||op==='talk'){llm.setMode(op);if(op==='talk')void llm.preload();return 'Local NPC talk: '+op;}
  if(op==='stats')return JSON.stringify(llm.stats());
  if(op==='ping')return llm.getMode()==='off'?'Local NPC talk is off (no calls made)':await llm.ping()?'Ollama reachable':'Ollama unavailable; using templates';
  return 'llm off | llm talk | llm ping | llm stats';
}
export function startLlm(){
  restoreDialogueMode();
  if(llm.getMode()==='talk')void llm.preload().then(ok=>{if(!ok)console.warn('[llm] unavailable; using template dialogue');});
  createInterface({input:process.stdin}).on('line',text=>{if(/^llm(?:\s|$)/.test(text.trim()))void llmCommand(text).then(line=>console.log('[llm] '+line));});
}
