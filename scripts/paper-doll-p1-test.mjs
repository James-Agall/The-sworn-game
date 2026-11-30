import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const old='client/public/sprites/paper-doll/',archive='client/public/paper-doll/legacy/';
const entries=execFileSync('git',['ls-tree','-r','ebe8f48','--',old],{encoding:'utf8'}).trim().split('\n');
assert(entries.length>1000);
for(const line of entries){const[,sha,path]=line.match(/^\d+ blob ([a-f0-9]+)\t(.+)$/)??[];assert(path);const data=readFileSync(archive+path.slice(old.length)),hash=createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');assert.equal(hash,sha,path);assert(!existsSync(path),'obsolete proof must not remain in runtime atlas');}
const report=JSON.parse(readFileSync('docs/paper-doll/sheets/P1-sword-audit.json','utf8'));
assert.equal(report.frames.length,10);assert(report.frames.every(f=>Number.isFinite(f.outsideMaskIoU)));
assert.equal(report.numericIoUPasses,10);assert(report.frames.some(f=>f.residualBladeCandidates>0));assert.match(report.visualApproval,/NOT APPROVED/);
assert(readFileSync('client/public/paper-doll.html','utf8').includes("const BASE = '/paper-doll/legacy/'"));
assert(readFileSync('scripts/paper-doll-report.mjs','utf8').includes("const PD = repo + 'client/public/paper-doll/legacy/'"));
console.log(`PASS: ${entries.length} archived files byte-identical; no legacy runtime files; preview/report paths agree; ten measured candidates; unsafe art remains unapproved.`);
