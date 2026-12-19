import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadShowcase } from './portfolio-showcase.mjs';
import { render } from './portfolio.mjs';
const root=resolve(import.meta.dirname,'..');
const showcase=loadShowcase(root);
const data=JSON.parse(readFileSync(join(root,'scripts/portfolio-content.json'),'utf8'));
const original=readFileSync(join(root,'lifeline.html'),'utf8');
const pages=render(data,original,{root,showcase});
for(const [p,html] of Object.entries(pages)){
  assert.equal(html,readFileSync(join(root,p),'utf8'),p+' generated identity');
  assert.doesNotMatch(html,/Private portfolio preview|post-recording|review-media\/|Download .* installer|View on App Store|View on Google Play/);
}
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<video controls playsinline/g)].length).reduce((x,y)=>x+y,0),7);
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<figure class="showcase-shot/g)].length).reduce((x,y)=>x+y,0),20);
assert.match(pages['myram/index.html'],/Request Beta Access/);
assert.match(pages['myram/index.html'],/invitation-only TestFlight/);
assert.match(pages['myram/index.html'],/iOS|iPhone/);
assert.match(pages['myram/index.html'],/Release planned; synchronization not ready/);
assert.match(pages['timerline/index.html'],/App Store release pending/);
for(const [p,html] of Object.entries(pages))if(p!=='myram/index.html')assert.doesNotMatch(html,/Request Beta Access/);
for(const [p,html] of Object.entries(pages)){
  for(const match of html.matchAll(/(?:src|poster|href)="\/(assets\/portfolio-media\/[^"]+)"/g))assert.ok(readFileSync(join(root,match[1])).length,p);
  for(const match of html.matchAll(/srcset="([^"]+)"/g))for(const entry of match[1].split(', '))assert.ok(readFileSync(join(root,entry.split(' ')[0])).length,p);
}
const tmp=mkdtempSync(join(tmpdir(),'portfolio-showcase-contract-'));
try{
  mkdirSync(join(tmp,'scripts'));mkdirSync(join(tmp,'assets'));
  cpSync(join(root,'scripts/portfolio-showcase.json'),join(tmp,'scripts/portfolio-showcase.json'));
  cpSync(join(root,'assets/portfolio-media'),join(tmp,'assets/portfolio-media'),{recursive:true});
  loadShowcase(tmp);
  const catalog=join(tmp,'scripts/portfolio-showcase.json');
  appendFileSync(catalog,' ');
  assert.throws(()=>loadShowcase(tmp),/Unapproved showcase catalog/);
  cpSync(join(root,'scripts/portfolio-showcase.json'),catalog);
  const unexpected=join(tmp,'assets/portfolio-media/timerline/private.txt');
  writeFileSync(unexpected,'fixture');
  assert.throws(()=>loadShowcase(tmp),/Unapproved showcase file/);
  rmSync(unexpected);
  const target=showcase.timerline.assets[0].files[0].path;
  appendFileSync(join(tmp,target),'fixture');
  assert.throws(()=>loadShowcase(tmp),/media integrity/);
  cpSync(join(root,target),join(tmp,target));
  rmSync(join(tmp,target));
  assert.throws(()=>loadShowcase(tmp),/ENOENT/);
}finally{rmSync(tmp,{recursive:true});}
console.log('PASS: 20 screenshots, seven accessible videos, approved-only availability, exact generated pages and catalog/media mutation rejection');
