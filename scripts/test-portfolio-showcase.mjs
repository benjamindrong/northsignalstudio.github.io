// Real-content contract: the committed manifest, approvals, 87 media files and
// generated pages agree exactly, and tampering with any of them is rejected.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { render, validate } from './portfolio.mjs';
const root=resolve(import.meta.dirname,'..');
const data=JSON.parse(readFileSync(join(root,'scripts/portfolio-content.json'),'utf8'));
const original=readFileSync(join(root,'lifeline.html'),'utf8');
const pages=render(data,original,{root});
for(const [p,html] of Object.entries(pages)){
  assert.equal(html,readFileSync(join(root,p),'utf8'),p+' generated identity');
  assert.doesNotMatch(html,/Private portfolio preview|post-recording|review-media\/|Download .* installer|View on App Store|View on Google Play/);
  // No access action or availability claim exists without an approved record.
  assert.doesNotMatch(html,/Request Beta Access|Request .* test access|TestFlight|Private beta|Restricted testing|Public release|release pending|release not confirmed/i,p);
}
const files=data.products.flatMap(p=>p.showcase.assets.flatMap(a=>a.files));
assert.equal(files.length,87);
assert.equal(data.products.flatMap(p=>p.showcase.assets).filter(a=>a.type==='image').length,20);
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<video controls playsinline/g)].length).reduce((x,y)=>x+y,0),7);
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<figure class="showcase-shot/g)].length).reduce((x,y)=>x+y,0),20);
const statuses=html=>[...html.matchAll(/<h3>(iOS|macOS|Android)<\/h3><p class="small">([^<]+)</g)].map(m=>m[1]+': '+m[2]).join(' | ');
assert.equal(statuses(pages['timerline/index.html']),'macOS: Release availability not confirmed | iOS: Release availability not confirmed | Android: Release availability not confirmed');
assert.equal(statuses(pages['myram/index.html']),'iOS: Release and testing availability not confirmed | macOS: Release and testing availability not confirmed | Android: Release planned; synchronization not ready');
for(const p of ['lifeline.html','runline/index.html','farmline/index.html'])assert.equal(statuses(pages[p]),'iOS: Not available | macOS: Not available | Android: Demonstration only',p);
assert.equal(statuses(pages['homepage-dashboard/index.html']),'macOS: Demonstration only');
for(const [p,html] of Object.entries(pages)){
  for(const match of html.matchAll(/(?:src|poster|href)="\/(assets\/portfolio-media\/[^"]+)"/g))assert.ok(readFileSync(join(root,match[1])).length,p);
  for(const match of html.matchAll(/srcset="([^"]+)"/g))for(const entry of match[1].split(', '))assert.ok(readFileSync(join(root,entry.split(' ')[0])).length,p);
}
const tmp=mkdtempSync(join(tmpdir(),'portfolio-showcase-contract-'));
const sha=b=>createHash('sha256').update(b).digest('hex');
try{
  mkdirSync(join(tmp,'assets'),{recursive:true});
  cpSync(join(root,'assets/portfolio-media'),join(tmp,'assets/portfolio-media'),{recursive:true});
  const check=d=>validate(d,{root:tmp});
  check(data);
  const edited=structuredClone(data);edited.products[1].showcase.note+=' Edited.';
  assert.throws(()=>check(edited),/Approval does not bind exact content: myram\/showcase/);
  const beta=structuredClone(data);beta.products[1].platforms[0]={id:'ios',state:'testing',version:'1',requirements:'iOS',claims:[],media:null,action:{audience:'Invitation-only beta'}};
  assert.throws(()=>check(beta),/does not bind exact content: myram\/showcase/);
  const {approvals:committed}=await import('./portfolio-approvals.mjs');const {activationDigest:ad}=await import('./portfolio.mjs');
  assert.throws(()=>validate(beta,{root:tmp,policy:{...committed,'myram/showcase':{sha256:ad('myram/showcase',{showcase:beta.products[1].showcase,platforms:beta.products[1].platforms}),conditions:committed['myram/showcase'].conditions}}}),/No reviewed activation: myram\/ios/);
  const unexpected=join(tmp,'assets/portfolio-media/timerline/private.txt');
  writeFileSync(unexpected,'fixture');
  assert.throws(()=>check(data),/Unapproved media file/);
  rmSync(unexpected);
  const target=files[0].path;
  appendFileSync(join(tmp,target),'fixture');
  assert.throws(()=>check(data),/media integrity/);
  cpSync(join(root,target),join(tmp,target));
  rmSync(join(tmp,target));
  assert.throws(()=>check(data),/Missing media file/);
  cpSync(join(root,target),join(tmp,target));
  // Re-adding stripped EXIF metadata is rejected even if the manifest hash is updated.
  const png=files.find(f=>f.path.endsWith('timerline-iphone-timers-960w.png'));
  const b=readFileSync(join(root,png.path));const exif=Buffer.concat([Buffer.from([0,0,0,10]),Buffer.from('eXIf'),Buffer.from('II*\0Screen'),Buffer.alloc(4)]);
  const tainted=Buffer.concat([b.subarray(0,33),exif,b.subarray(33)]);writeFileSync(join(tmp,png.path),tainted);
  const retagged=structuredClone(data);Object.assign(retagged.products[0].showcase.assets.flatMap(a=>a.files).find(f=>f.path===png.path),{sha256:sha(tainted),size_bytes:tainted.length});
  assert.throws(()=>validate(retagged,{root:tmp,policy:{}}),/No reviewed activation/);
  const {approvals}=await import('./portfolio-approvals.mjs');const {activationDigest}=await import('./portfolio.mjs');
  assert.throws(()=>validate(retagged,{root:tmp,policy:{...approvals,'timerline/showcase':{sha256:activationDigest('timerline/showcase',{showcase:retagged.products[0].showcase,platforms:retagged.products[0].platforms}),conditions:approvals['timerline/showcase'].conditions}}}),/Prohibited PNG metadata "eXIf"/);
  // Committed approvals are condition-bound with no expiry; a distribution change invalidates them.
  for(const a of Object.values(approvals))assert.deepEqual(Object.keys(a).sort(),['conditions','sha256']);
  const eligible=structuredClone(data);eligible.products[0].platforms[0]={id:'macos',state:'public',version:'1.0.4',requirements:'macOS',claims:[],media:null,action:{url:'https://apps.apple.com/us/app/timerline/id123456789',checksum:null}};
  assert.throws(()=>validate(eligible,{root:tmp,policy:{...approvals,'timerline/macos':{sha256:activationDigest('timerline/macos',eligible.products[0].platforms[0]),conditions:['record-content','associated-claims','build-provenance','distribution-eligibility']}}}),/does not bind exact content: timerline\/showcase/);
  cpSync(join(root,png.path),join(tmp,png.path));check(data);
  const reinventoried=structuredClone(data);reinventoried.products[2].showcase.inventorySha256='0'.repeat(64);
  assert.throws(()=>check(reinventoried),/does not bind exact content: lifeline\/showcase/);
}finally{rmSync(tmp,{recursive:true});}
console.log('PASS: 87 approved media files, 20 screenshots, seven accessible videos, data-derived availability, exact generated pages and tamper rejection');
