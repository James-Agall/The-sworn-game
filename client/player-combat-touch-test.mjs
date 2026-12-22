import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['--import','tsx','client/player-combat-touch-test.ts'],{cwd:new URL('..',import.meta.url),stdio:'inherit'});process.exit(r.status??1);
