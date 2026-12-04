import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['--import','tsx','npc-talk-v2-regression.mts'],{cwd:import.meta.dirname,env:{...process.env,SWORN_LLM_MODE:'off'},stdio:'inherit'});process.exit(r.status??1);
