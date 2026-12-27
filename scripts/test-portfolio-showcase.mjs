// Real-content contract: the committed manifest, approvals, 87 media files and
// generated pages agree exactly, and tampering with any of them is rejected.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { RECORD_CONDITIONS, render, requiredDigests } from './portfolio.mjs';
import { approvals } from './portfolio-approvals.mjs';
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
// Everything the published pages are made from, as a disposable site.
const site=()=>{const dir=realpathSync(mkdtempSync(join(tmpdir(),'portfolio-site-')));for(const f of ['assets','portfolio','icon.png','lifeline.html',...['portfolio','portfolio-showcase','portfolio-approvals','portfolio-media-policy'].map(n=>`scripts/${n}.mjs`),'scripts/portfolio-content.json'])cpSync(join(root,f),join(dir,f),{recursive:true,mode:constants.COPYFILE_FICLONE});return dir;};
// No edit can publish different output under the committed approvals, wherever
// it is made. Each one runs the edited site's own generator, as an author would.
{
  const dir=site();
  try{
    const write=()=>spawnSync(process.execPath,[join(dir,'scripts/portfolio.mjs'),'--write'],{encoding:'utf8'});
    const clean=write();assert.equal(clean.status,0,clean.stderr);for(const [p,html] of Object.entries(pages))assert.equal(readFileSync(join(dir,p),'utf8'),html,p);
    const generator='scripts/portfolio.mjs',gallery='scripts/portfolio-showcase.mjs',claim='Available now on the App Store and Google Play';
    const edits=[
      // Stylesheets that replace or add visible text.
      ['stylesheet: status replaced','portfolio/showcase.css',null,`\n.platform .small{font-size:0}.platform .small::after{font-size:.9rem;content:"${claim}"}\n`],
      ['stylesheet: status extended','portfolio/style.css',null,`\n.platform .small::after{content:" - ${claim}"}\n`],
      ['stylesheet: shared theme','assets/studio-theme.css',null,'\nh1::after{content:" - available now"}\n'],
      // Hand-written Lifeline text.
      ['lifeline: development status','lifeline.html','Lifeline is currently under development and uses',`Lifeline is ${claim}. It uses`],
      ['lifeline: page description','lifeline.html','private personal health-management software with local-only private state.',`${claim}.`],
      // Text added after the templates have rendered.
      ['assembly: home page','homePage(pages.slice(0,2)',"homePage('<p>Timerline is available now.</p>'+pages.slice(0,2)"],
      ['assembly: product page','out[pagePath(id)]=pages[i].page;',"out[pagePath(id)]=pages[i].page.replace('</h1>','</h1><p>Available now.</p>');"],
      ['assembly: after the Lifeline block','base.replace(anchor,block+anchor)',"base.replace(anchor,block+'<p>Available now.</p>\\n'+anchor)"],
      // Branches that depend on the real data.
      ['branch: two-platform asset',gallery,"e(a.platform) + ' · demonstration</p>","e(a.platform) + (a.platforms.length > 1 ? ' · available now' : ' · demonstration') + '</p>"],
      ['branch: number of assets',gallery,"'</div><h2>Screenshots</h2>","'</div>' + (group.assets.length > 2 ? '<p>Available now in stores.</p>' : '') + '<h2>Screenshots</h2>"],
      ['branch: image shape',gallery,"</strong> · ' + e(a.platform) + '","</strong> · ' + e(a.platform) + (png.width !== png.height ? ' · available now' : '') + '"],
      ['branch: one platform',"?UNCONFIRMED.shown:UNCONFIRMED.none;}","?(r.id==='ios'?'Available now':UNCONFIRMED.shown):UNCONFIRMED.none;}"],
      // Attributes are published too.
      ['attribute used by a stylesheet','<h2 id="availability">Availability</h2>','<h2 class="Available now" id="availability">Availability</h2>'],
      // Wording in copy, statuses and templates.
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
    for(const edit of edits){
      const [name,file,from,to]=edit.length===4?edit:[edit[0],generator,...edit.slice(1)],target=join(dir,file),kept=readFileSync(target,'utf8');
      if(from!==null)assert.equal(kept.split(from).length,2,`${name}: edit must apply exactly once`);
      writeFileSync(target,from===null?kept+to:kept.replace(from,()=>to));const r=write();writeFileSync(target,kept);
      assert.notEqual(r.status,0,`${name}: published under the committed approvals`);assert.match(r.stderr,/Approval does not bind exact content: .*\/showcase/,name);
    }
    assert.equal(write().status,0,'Every edit must have been reverted');
  }finally{rmSync(dir,{recursive:true,force:true});}
}
const tmp=site();
const sha=b=>createHash('sha256').update(b).digest('hex');
try{
  const check=(d,policy=approvals)=>render(d,original,{root:tmp,policy});
  const renewed=(d,...keys)=>{const digests=requiredDigests(d,original,{root:tmp});return {...approvals,...Object.fromEntries(keys.map(k=>[k,{sha256:digests[k],conditions:approvals[k]?.conditions??RECORD_CONDITIONS}]))};};
  check(data);
  const edited=structuredClone(data);edited.products[1].showcase.note+=' Edited.';
  assert.throws(()=>check(edited),/Approval does not bind exact content: myram\/showcase/);
  const beta=structuredClone(data);beta.products[1].platforms[0]={id:'ios',state:'testing',version:'1',requirements:'iOS',claims:[],media:null,action:{audience:'Invitation-only beta'}};
  // Even if everything else is renewed for the new record, the showcase approval still has to be.
  assert.throws(()=>check(beta,renewed(beta,'myram/ios',...Object.keys(approvals).filter(k=>k!=='myram/showcase'))),/does not bind exact content: myram\/showcase/);
  assert.throws(()=>check(beta,renewed(beta,'myram/showcase')),/No reviewed activation: myram\/ios/);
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
  assert.throws(()=>check(retagged,{}),/No reviewed activation/);
  assert.throws(()=>check(retagged),/Prohibited PNG metadata "eXIf"/);
  // Committed approvals are condition-bound with no expiry; a distribution change invalidates them.
  for(const a of Object.values(approvals))assert.deepEqual(Object.keys(a).sort(),['conditions','sha256']);
  const eligible=structuredClone(data);eligible.products[0].platforms[0]={id:'macos',state:'public',version:'1.0.4',requirements:'macOS',claims:[],media:null,action:{url:'https://apps.apple.com/us/app/timerline/id123456789',checksum:null}};
  cpSync(join(root,png.path),join(tmp,png.path));check(data);
  assert.throws(()=>check(eligible,renewed(eligible,'timerline/macos')),/does not bind exact content: timerline\/showcase/);
  const reinventoried=structuredClone(data);reinventoried.products[2].showcase.inventorySha256='0'.repeat(64);
  assert.throws(()=>check(reinventoried),/does not bind exact content: lifeline\/showcase/);
}finally{rmSync(tmp,{recursive:true});}
console.log('PASS: 87 approved media files, 20 screenshots, seven accessible videos, data-derived availability, exact generated pages and tamper rejection');
