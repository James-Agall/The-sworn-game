import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['--import','tsx','client/role-ring-test.ts'],{cwd:new URL('..',import.meta.url),stdio:'inherit'});process.exit(r.status??1);
