import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {updateBlocker} from './pwa-update.js';

const source=await readFile(new URL('./sw.js',import.meta.url),'utf8');
const scope='https://example.test/Arbejde/';
const here={id:'a',url:scope+'?offlineTest=1#job'};
function worker(windows=[here]){
  let skips=0, fetches=0, assets=[];
  const handlers={};
  const self={
    registration:{scope},clients:{matchAll:async()=>windows},
    addEventListener:(name,fn)=>{handlers[name]=fn;},
    skipWaiting:async()=>{skips++;},
  };
  const caches={open:async()=>({match:async()=>undefined,addAll:async requests=>{assets=requests.map(r=>r.url.slice(scope.length));}})};
  runInNewContext(source,{URL,Request,Response,caches,self,fetch:async()=>{fetches++;return new Response('fremtidig version');}});
  return {
    async message(type,source=here){
      let reply,promise;
      handlers.message({source,ports:[{postMessage:value=>{reply=value;}}],data:{type},waitUntil:result=>{promise=result;}});
      await promise;return reply;
    },
    async install(){
      let promise;
      handlers.install({waitUntil:result=>{promise=result;}});
      await promise;
      return assets;
    },
    request(path){
      let result;
      handlers.fetch({request:new Request(scope+path),respondWith:value=>{result=value;}});
      return result;
    },
    get skips(){return skips;},get fetches(){return fetches;}
  };
}

test('update guard accounts for active and stopped timers, unsaved input, modal, storage and sync',()=>{
  assert.equal(updateBlocker({}),'');
  for(const key of ['editor','dirty','busy','unsaved']) assert.ok(updateBlocker({[key]:true}).length>0);
  for(const status of ['running','paused','stopped']) assert.match(updateBlocker({timer:{status}}),/arbejdsdag/);
});

test('the waiting version never takes over a second window or obeys a message outside its app scope',async()=>{
  const two=worker([here,{id:'b',url:scope+'#arbejde'}]);
  assert.equal(await two.message('APPLY_UPDATE'),'other-window');
  assert.equal(two.skips,0);
  const one=worker([here,{id:'b',url:'https://example.test/elsewhere/'}]);
  assert.equal(await one.message('APPLY_UPDATE',{id:'a',url:'https://example.test/other/'}),undefined);
  assert.equal(await one.message('APPLY_UPDATE',{...here,id:'old'}),'other-window');
  assert.equal(await one.message('CACHE_VERSION'),'arbejde-/Arbejde/-v3.5.8-r2');
  assert.equal(one.skips,0);
  assert.equal(await one.message('APPLY_UPDATE'),'activating');
  assert.equal(one.skips,1);
});

test('a missing core asset cannot be substituted with a newer version by the network',async()=>{
  const sw=worker();
  assert.equal((await sw.request('app.js')).status,503);
  assert.equal((await sw.request('payroll.js')).status,503);
  assert.equal(sw.fetches,0);
});

test('offline shell includes all production modules, CSS and Danish OCR assets; executable assets are unique',async()=>{
  const files=await readdir(new URL('./',import.meta.url));
  const shell=await worker().install();
  assert.equal(shell.length,new Set(shell).size);
  for(const file of files.filter(name=>/\.(css|js)$/.test(name)&&!name.endsWith('.test.js')&&name!=='sw.js')){
    assert.ok(shell.includes(file),file+' mangler i offlinepakken');
  }
  for(const file of ['reader.js','tesseract-core-lstm.wasm','tesseract-core-lstm.js','dan.traineddata']){
    assert.ok(shell.includes('assets/ocr/'+file),file+' mangler i offlinepakken');
  }
});

test('the installation manifest declares a stable relative scope, launch identity and 192/512 PNG icons',async()=>{
  const manifest=JSON.parse(await readFile(new URL('./manifest.webmanifest',import.meta.url),'utf8'));
  for(const key of ['id','start_url','scope'])assert.equal(new URL(manifest[key],scope).href,scope);
  assert.equal(manifest.display,'standalone');
  for(const size of [192,512]){
    const icon=manifest.icons.find(item=>item.sizes===size+'x'+size);
    assert.ok(icon.purpose.split(' ').includes('any'));
    const data=await readFile(new URL(icon.src.split('?')[0],import.meta.url));
    assert.equal(data.readUInt32BE(16),size);
    assert.equal(data.readUInt32BE(20),size);
  }
});
