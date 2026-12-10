// Own process, fake Ollama only; never opens a game server or live saves.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const save=mkdtempSync(path.join(tmpdir(),'sworn-llm-phase3-'));
try {
 // SWORN_LLM_SPEAK=0: these checks cover the streamed free chat (companions, and the fallback switch); speak-test.mts covers the speaking step.
 const result=spawnSync(process.execPath,['--import','tsx','llm-phase3-regression.mts'],{
  cwd:import.meta.dirname,env:{...process.env,COLONY_SAVE_DIR:save,COLONY_TEST_HOOKS:'1',SWORN_LLM_MODE:'off',SWORN_LLM_SPEAK:'0'},stdio:'inherit'
 });
 process.exitCode=result.status??1;
} finally {rmSync(save,{recursive:true,force:true});}
