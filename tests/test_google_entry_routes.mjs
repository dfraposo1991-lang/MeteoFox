import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');

function redirect(page, search='', embedded=false) {
  const script=read(page).match(/<script id="mf-entry-redirect">([\s\S]*?)<\/script>/)[1];
  const self={}, top=embedded?{}:self;
  const calls=[];
  vm.runInNewContext(script,{window:{top,self},location:{search,replace:path=>calls.push(path)},URLSearchParams});
  return calls;
}

test('Public Space Weather result opens the integrated portal tab',()=>{
  assert.deepEqual(redirect('space-weather.html'),['./index.html?tab=spaceWeather#visual-dados']);
  assert.deepEqual(redirect('space-weather.html','?utm_source=google'),['./index.html?tab=spaceWeather#visual-dados']);
  assert.match(read('index.html'),/id="spaceWeatherFrame"[^>]+src="\.\/space-weather\.html\?embedded=1"/);
  assert.match(read('index.html'),/requestedTab/);
});
test('Space Weather iframe and explicit embedded URL stay intact',()=>{
  assert.deepEqual(redirect('space-weather.html','?embedded=1'),[]);
  assert.deepEqual(redirect('space-weather.html','?embedded=1',true),[]);
  assert.deepEqual(redirect('space-weather.html','',true),[]);
});
test('Public Avisos result opens the existing AUTO detail view',()=>{
  assert.deepEqual(redirect('avisos.html'),['./index.html?avisos=auto']);
  assert.deepEqual(redirect('avisos.html','?utm_source=google'),['./index.html?avisos=auto']);
  const warnings=read('meteofox_warning_preview.js');
  assert.match(warnings,/searchParams\.get\('avisos'\)==='auto'/);
  assert.match(warnings,/if\(home&&onPage\(\)\)openMap\(\)/);
});
test('Explicit CIMFA and embedded warning view still work',()=>{
  assert.deepEqual(redirect('avisos.html','?tipo=cimfa'),[]);
  assert.deepEqual(redirect('avisos.html','?embedded=1'),[]);
  assert.deepEqual(redirect('avisos.html','',true),[]);
  assert.match(read('avisos.html'),/Gravoso/);
});
test('Skew-T standalone result requests noindex without blocking crawling or iframe',()=>{
  assert.match(read('laboratorio.html'),/<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(read('sitemap.xml'),/laboratorio\.html/);
  assert.match(read('robots.txt'),/Allow: \//);
  assert.match(read('index.html'),/laboratorio\.html\?embedded=1/);
  assert.match(read('laboratorio.html'),/meteofox_analysis\.js/);
  assert.match(read('sitemap.xml'),/https:\/\/meteofox\.pt\/app\//);
});
