import './cache-integrity.mjs';
import {readdirSync} from 'node:fs';
import { spawnSync } from 'node:child_process';

const files = [...readdirSync('.').filter(file=>/\.m?js$/.test(file)), 'assets/ocr/reader.js'];
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (result.status !== 0) failed = true;
}
if (failed) process.exitCode = 1;
else console.log('Syntaks kontrolleret i alle appfiler.');
