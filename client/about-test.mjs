// npm test -- about: runs client/about-test.ts (Q5.5: version and credits) under tsx.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const p=spawn(process.execPath,[path.join(root,'node_modules/tsx/dist/cli.mjs'),path.join(root,'client/about-test.ts')],{cwd:root,stdio:'inherit'});
process.exit(await new Promise(resolve=>p.on('close',resolve))??1);
