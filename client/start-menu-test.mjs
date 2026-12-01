import {spawnSync} from 'node:child_process';
const result=spawnSync(process.execPath,['--import','tsx','start-menu-regression.mts'],{cwd:import.meta.dirname,stdio:'inherit'});process.exitCode=result.status??1;
