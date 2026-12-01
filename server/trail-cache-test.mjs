import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';
const save=mkdtempSync(path.join(tmpdir(),'sworn-trail-cache-'));
try {const r=spawnSync(process.execPath,['--import','tsx','trail-cache-regression.mts'],{cwd:import.meta.dirname,env:{...process.env,COLONY_SAVE_DIR:save,COLONY_TEST_HOOKS:'1'},stdio:'inherit'});process.exitCode=r.status??1;}finally{rmSync(save,{recursive:true,force:true});}
