import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['--import','tsx','llm-regression.mts'],{cwd:import.meta.dirname,env:process.env,stdio:'inherit'});process.exit(r.status??1);
