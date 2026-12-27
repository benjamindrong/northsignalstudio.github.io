// Real-content contract: the committed manifest, approvals, 87 media files and
// generated pages agree exactly, and tampering with any of them is rejected.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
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
const SHOWN='Demonstration shown; availability not confirmed',NONE='Availability not confirmed';
assert.equal(statuses(pages['timerline/index.html']),`macOS: ${SHOWN} | iOS: ${SHOWN} | Android: ${SHOWN}`);
assert.equal(statuses(pages['myram/index.html']),`iOS: ${SHOWN} | macOS: ${SHOWN} | Android: Release planned; synchronization not ready`);
for(const p of ['lifeline.html','runline/index.html','farmline/index.html'])assert.equal(statuses(pages[p]),`iOS: ${NONE} | macOS: ${NONE} | Android: ${SHOWN}`,p);
assert.equal(statuses(pages['homepage-dashboard/index.html']),`macOS: ${SHOWN}`);
for(const [p,html] of Object.entries(pages)){
  for(const match of html.matchAll(/(?:src|poster|href)="\/(assets\/portfolio-media\/[^"]+)"/g))assert.ok(readFileSync(join(root,match[1])).length,p);
  for(const match of html.matchAll(/srcset="([^"]+)"/g))for(const entry of match[1].split(', '))assert.ok(readFileSync(join(root,entry.split(' ')[0])).length,p);
}
// Rewording a status, product copy or any template breaks the committed
// approvals: each edit below runs the edited generator against them.
{
  const dir=mkdtempSync(join(tmpdir(),'portfolio-wording-'));
  try{
    symlinkSync(join(root,'assets'),join(dir,'assets'));mkdirSync(join(dir,'scripts'));
    for(const f of ['portfolio-showcase.mjs','portfolio-approvals.mjs','portfolio-media-policy.mjs'])cpSync(join(root,'scripts',f),join(dir,'scripts',f));
    const source=readFileSync(join(root,'scripts/portfolio.mjs'),'utf8');
    const attempt=async(n,text)=>{const f=join(dir,'scripts',`portfolio-${n}.mjs`);writeFileSync(f,text);const m=await import(pathToFileURL(f));return m.render(data,original,{root});};
    assert.deepEqual(await attempt('unedited',source),pages,'The unedited copy must render identically');
    const edits=[
      ['status with a demonstration','Demonstration shown; availability not confirmed','Available now'],
      ['status without a demonstration',"none:'Availability not confirmed'","none:'Release planned'"],
      ['product introduction','See the separate platform availability below.\'},\n  myram','Timerline is available on the App Store.\'},\n  myram'],
      ['approved planned status','Release planned; synchronization not ready','Released on Google Play'],
      ['approved planned status removed',",planned:{android:'Release planned; synchronization not ready'}",''],
      ['planned status added to another product',"See the separate platform availability below.'},\n  myram","See the separate platform availability below.',planned:{ios:'Release planned'}},\n  myram"],
      ['planned-release introduction','Android synchronization is not ready and Android release is planned.','Android synchronization is ready.'],
      ['product description','Event operations and result workflows.','Runline is released on Android.'],
      ['product headline','Agricultural reference workflows.\',intro','Now on Google Play.\',intro'],
      ['home page text','A portfolio of native and cross-platform applications','Released native and cross-platform applications'],
      ['page template','aria-labelledby="availability"><h2 id="availability">Availability</h2>','aria-labelledby="availability"><h2 id="availability">Availability</h2><p>Released on every platform.</p>'],
      ['product-specific branch','const copy=group?COPY[id]:null,name=NAMES[id];',"const copy=group?COPY[id]:null,name=NAMES[id]+(id==='myram'?' (beta open)':'');"],
      ['access link',"<h3>${LABEL[r.id]}</h3>",'<h3><a href="https://testflight.apple.com/join/x">${LABEL[r.id]}</a></h3>']
    ];
    for(const [i,[name,from,to]] of edits.entries()){assert.equal(source.split(from).length,2,`${name}: edit must apply exactly once`);await assert.rejects(()=>attempt(i,source.replace(from,()=>to)),/Approval does not bind exact content: .*\/showcase/,name);}
  }finally{rmSync(dir,{recursive:true,force:true});}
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
