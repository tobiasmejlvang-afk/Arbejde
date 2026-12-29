// Run node cache-integrity.mjs --write after changing any offline asset.
// Without --write this is a read-only release gate, also run by npm run check.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const file=new URL('sw.js',import.meta.url);
const source=readFileSync(file,'utf8');
const assets=runInNewContext(source.slice(source.indexOf('const ASSETS ='),source.indexOf('const scope ='))+'\nASSETS');
if (assets.length<80 || new Set(assets).size!==assets.length) throw Error('Ugyldig liste over offlinefiler.');
const digest=content=>'sha256-'+createHash('sha256').update(content).digest('base64');
const entries=assets.map(path=>{
  const data=readFileSync(new URL(path,import.meta.url));
  const hashes=new Set([digest(data)]);
  if (/\.(css|js|mjs|html|webmanifest)$/.test(path)) {
    const lf=data.toString('utf8').replaceAll('\r\n','\n');
    hashes.add(digest(lf));
    hashes.add(digest(lf.replaceAll('\n','\r\n')));
  }
  return [path,[...hashes].sort().join(' ')];
});
const updated=source.replace(/const INTEGRITY = \{[^;]*\};/,()=>('const INTEGRITY = '+JSON.stringify(Object.fromEntries(entries),null,2)+';'));
if (!source.includes('const INTEGRITY = {')) throw Error('Filkontrol mangler i sw.js');
if (source.replaceAll('\r\n','\n')!==updated.replaceAll('\r\n','\n')) {
  if (!process.argv.includes('--write')) throw Error('Filkontrol er forældet. Kør node cache-integrity.mjs --write.');
  writeFileSync(file,updated);
}
console.log('Kontrollerede '+assets.length+' offlinefiler.');
