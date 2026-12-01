import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';
const save=mkdtempSync(path.join(tmpdir(),'sworn-conversation-hold-'));
try{const r=spawnSync(process.execPath,['--import','tsx','conversation-hold-regression.mts'],{cwd:import.meta.dirname,env:{...process.env,COLONY_SAVE_DIR:save,COLONY_TEST_HOOKS:'1',SWORN_LLM_MODE:'off'},stdio:'inherit'});process.exitCode=r.status??1;}finally{rmSync(save,{recursive:true,force:true});}
