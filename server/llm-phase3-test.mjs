// Own process, fake Ollama only; never opens a game server or live saves.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const save=mkdtempSync(path.join(tmpdir(),'sworn-llm-phase3-'));
try {
 const result=spawnSync(process.execPath,['--import','tsx','llm-phase3-regression.mts'],{
  cwd:import.meta.dirname,env:{...process.env,COLONY_SAVE_DIR:save,COLONY_TEST_HOOKS:'1',SWORN_LLM_MODE:'off'},stdio:'inherit'
 });
 process.exitCode=result.status??1;
} finally {rmSync(save,{recursive:true,force:true});}
