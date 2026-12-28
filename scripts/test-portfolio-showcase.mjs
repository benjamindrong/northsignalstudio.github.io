// Real-content contract: the committed manifest, approvals, 87 media files and
// generated pages agree exactly, and tampering with any of them is rejected.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { render, requiredDigests } from './portfolio.mjs';
import { CLAIMS, RECORD_CONDITIONS, checkPublished } from './portfolio-published.mjs';
import { approvals } from './portfolio-approvals.mjs';
const root=resolve(import.meta.dirname,'..');
const sha=b=>createHash('sha256').update(b).digest('hex');
const data=JSON.parse(readFileSync(join(root,'scripts/portfolio-content.json'),'utf8'));
const original=readFileSync(join(root,'lifeline.html'),'utf8');
const pages=render(data,original,{root});
for(const [p,html] of Object.entries(pages)){
  assert.equal(html,readFileSync(join(root,p),'utf8'),p+' generated identity');
  assert.doesNotMatch(html,/Private portfolio preview|post-recording|review-media\/|Download .* installer|View on Google Play/);
  assert.doesNotMatch(html,/Request Beta Access|TestFlight|Private beta|release pending|release not confirmed/i,p);
}
// Exactly these pages carry an availability claim or access action, each from an approved record.
const access=html=>[...html.matchAll(/<a\s([^>]*)>([\s\S]*?)<\/a>/g)].map(m=>[m[2].replace(/<[^>]*>/g,'').trim(),/(?:^|\s)href="([^"]*)"/.exec(m[1])?.[1]]).filter(([label])=>/^(?:View on|Request|Watch|Download)\b/i.test(label)).map(([label,href])=>`${label} -> ${href}`);
for(const link of ['<a class="details" href="/x">View on App Store</a>','<a href="/x" class="details">View on App Store</a>','<a href="/x"><strong>View on App Store</strong></a>'])assert.deepEqual(access(link),['View on App Store -> /x'],link);
const TEST_ACCESS='mailto:northsignalstudio@proton.me?subject=North%20Signal%20Studio%20test%20access';
const ACCESS={'timerline/index.html':['View on App Store -> https://apps.apple.com/us/app/timerline/id6823256867','Watch iOS demo -> #timerline-iphone-timers-demo'],
  'myram/index.html':[`Request iOS test access -> ${TEST_ACCESS}`,'Watch iOS demo -> #myram-iphone-notes-demo',`Request macOS test access -> ${TEST_ACCESS}`,'Watch macOS demo -> #myram-iphone-mac-sync-demo']};
for(const [p,html] of Object.entries(pages)){
  assert.deepEqual(access(html),ACCESS[p]??[],p);
  // Counted anywhere in the page, so an image label or reworded link cannot carry one unnoticed.
  assert.equal([...html.matchAll(/View on App Store/gi)].length,p==='timerline/index.html'?1:0,p);
  assert.equal([...html.matchAll(/test access/gi)].length,p==='myram/index.html'?2:0,p);
  assert.equal([...html.matchAll(/Public release/g)].length,['index.html','timerline/index.html'].includes(p)?1:0,p);
  assert.equal([...html.matchAll(/Restricted testing/g)].length,['index.html','myram/index.html'].includes(p)?2:0,p);
}
const files=data.products.flatMap(p=>p.showcase.assets.flatMap(a=>a.files));
assert.equal(files.length,87);
assert.equal(data.products.flatMap(p=>p.showcase.assets).filter(a=>a.type==='image').length,20);
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<video controls playsinline/g)].length).reduce((x,y)=>x+y,0),7);
assert.equal(Object.values(pages).map(s=>[...s.matchAll(/<figure class="showcase-shot/g)].length).reduce((x,y)=>x+y,0),20);
const statuses=html=>[...html.matchAll(/<h3>(iOS|macOS|Android)<\/h3><p class="small">([^<]+)</g)].map(m=>m[1]+': '+m[2]).join(' | ');
const SHOWN='Demonstration shown; availability not confirmed',NONE='Availability not confirmed';
assert.equal(statuses(pages['timerline/index.html']),`macOS: ${SHOWN} | iOS: Public release | Android: ${SHOWN}`);
assert.equal(statuses(pages['myram/index.html']),`iOS: Restricted testing | macOS: Restricted testing | Android: Release planned; synchronization not ready`);
for(const p of ['lifeline.html','runline/index.html','farmline/index.html'])assert.equal(statuses(pages[p]),`iOS: ${NONE} | macOS: ${NONE} | Android: ${SHOWN}`,p);
assert.equal(statuses(pages['homepage-dashboard/index.html']),`macOS: ${SHOWN}`);
for(const [p,html] of Object.entries(pages)){
  for(const match of html.matchAll(/(?:src|poster|href)="\/(assets\/portfolio-media\/[^"]+)"/g))assert.ok(readFileSync(join(root,match[1])).length,p);
  for(const match of html.matchAll(/srcset="([^"]+)"/g))for(const entry of match[1].split(', '))assert.ok(readFileSync(join(root,entry.split(' ')[0])).length,p);
}
// Everything the published pages are made from, as a disposable site.
const site=()=>{const dir=realpathSync(mkdtempSync(join(tmpdir(),'portfolio-site-')));for(const f of ['assets','portfolio','icon.png','lifeline.html','.nojekyll',...['portfolio','portfolio-published','portfolio-showcase','portfolio-approvals','portfolio-media-policy'].map(n=>`scripts/${n}.mjs`),'scripts/portfolio-content.json'])cpSync(join(root,f),join(dir,f),{recursive:true,mode:constants.COPYFILE_FICLONE});return dir;};
// A second, separate statement of what the committed approvals mean, sharing no
// code with the checker: which files each one binds is written out here, and
// their bytes are hashed directly. Whoever changes the checker so that it stops
// comparing the real files makes the two disagree.
const independentlyApproved=dir=>{
  const bytes=p=>sha(readFileSync(join(dir,p))),sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
  const manifest=JSON.parse(readFileSync(join(dir,'scripts/portfolio-content.json'),'utf8')),home=['index.html','icon.png','assets/studio-theme.css','portfolio/style.css','portfolio/showcase.css',...['homepage-dashboard','lifeline','myram','timerline'].map(n=>`assets/apps/${n}.png`)];
  assert.equal(manifest.products.flatMap(p=>p.platforms).filter(r=>r.claims?.includes('two-way-sync')).length,0,'Extend this check when the sync pair is approved');
  return manifest.products.every(p=>p.showcase.assets.every(a=>a.files.every(f=>bytes(f.path)===f.sha256)))&&manifest.products.every(p=>{
    const published=Object.fromEntries([...home,p.id==='lifeline'?'lifeline.html':`${p.id}/index.html`].map(f=>[f,bytes(f)]));
    const matches=(key,conditions,content)=>sha(JSON.stringify(sorted({key,conditions,...content,published})))===approvals[key]?.sha256;
    return p.platforms.filter(r=>r.state!=='planned').every(r=>matches(`${p.id}/${r.id}`,['record-content','associated-claims','build-provenance','distribution-eligibility'],{content:{record:r,claimTexts:r.claims.map(c=>CLAIMS[p.id][c])}}))&&matches(`${p.id}/showcase`,['media-content','associated-claims','build-provenance','privacy-classification','distribution-eligibility'],{content:{showcase:p.showcase,platforms:p.platforms},claimTexts:CLAIMS[p.id]});
  });
};
assert.ok(independentlyApproved(root),'The published files are not exactly what the committed approvals bind');
// Edits an author could make, each run through the edited site's own commands.
{
  const dir=site();
  try{
    const node=(...args)=>spawnSync(process.execPath,[join(dir,args[0]),...args.slice(1)],{encoding:'utf8'}),write=()=>node('scripts/portfolio.mjs','--write'),published=()=>node('scripts/portfolio-published.mjs');
    const restore=()=>{for(const [p,html] of Object.entries(pages)){mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),html);}};
    const clean=write();assert.equal(clean.status,0,clean.stderr);for(const [p,html] of Object.entries(pages))assert.equal(readFileSync(join(dir,p),'utf8'),html,p);
    assert.equal(published().status,0);assert.ok(independentlyApproved(dir));
    const generator='scripts/portfolio.mjs',gallery='scripts/portfolio-showcase.mjs',claim='Available now on the App Store and Google Play';
    // Text added after the generator's own approval check, up to the write itself.
    const checked="checkApprovals(data,pages,{root,policy});return pages;",late=(page,from,to)=>`checkApprovals(data,pages,{root,policy});return {...pages,'${page}':pages['${page}'].replace(${JSON.stringify(from)},${JSON.stringify(to)})};`;
    const after=[
      ['after the check: home page',checked,late('index.html','<div class="grid">','<p>Timerline is now available on the App Store.</p><div class="grid">')],
      ['after the check: product page',checked,late('timerline/index.html','</h1>',`</h1><p>${claim}.</p>`)],
      ['after the check: Lifeline',checked,late('lifeline.html','<!-- portfolio-showcase:end -->','<p>Lifeline is now available on Google Play.</p><!-- portfolio-showcase:end -->')],
      ['after the check: every status',checked,`checkApprovals(data,pages,{root,policy});return Object.fromEntries(Object.entries(pages).map(([p,h])=>[p,h.replaceAll('Demonstration shown; availability not confirmed','${claim}')]));`],
      ['command output','const output=render(data,lifeline);',"const output={...render(data,lifeline)};output['index.html']=output['index.html'].replace('<div class=\"grid\">','<p>Out now.</p><div class=\"grid\">');"],
      ['written bytes','writeFileSync(target,content);',"writeFileSync(target,content.replace('</h1>','</h1><p>Out now.</p>'));"],
      ['the generator never checks',checked,`return {...pages,'index.html':pages['index.html'].replace('</h1>','</h1><p>${claim}.</p>')};`]
    ];
    for(const [name,from,to] of after){
      const target=join(dir,generator),kept=readFileSync(target,'utf8');assert.equal(kept.split(from).length,2,`${name}: edit must apply exactly once`);
      // With and without the generator's own check of the finished files.
      for(const [selfCheck,text] of [[true,kept.replace(from,()=>to)],[false,kept.replace(from,()=>to).replace('  checkPublished(ROOT);\n','')]]){
        writeFileSync(target,text);const r=write();writeFileSync(target,kept);
        assert.equal(r.status===0,!selfCheck,`${name}: ${r.stderr}`);
        const p=published();assert.notEqual(p.status,0,`${name}: published`);assert.match(p.stderr,/Approval does not bind exact content/,name);assert.equal(independentlyApproved(dir),false,name);restore();
      }
    }
    // A checker that no longer compares the real files disagrees with the statement above.
    const checker=join(dir,'scripts/portfolio-published.mjs'),honest=readFileSync(checker,'utf8');
    for(const [name,from,to,page,add] of [
      ['checker ignores one sentence','{ [path]: sha256(html) }',"{ [path]: sha256(html.replaceAll('<p>Out now in stores.</p>','')) }",'timerline/index.html','<p>Out now in stores.</p>'],
      ['checker compares nothing',"if (policy[key].sha256 !== sha) fail(",'if (false) fail(','index.html',`<p>${claim}.</p>`],
      ['checker accepts any media','if (media.get(file) !== sha256(bytes)) fail(','if (false) fail(',null]
    ]){
      assert.equal(honest.split(from).length,2,name);writeFileSync(checker,honest.replace(from,()=>to));
      const media='assets/portfolio-media/timerline/timerline-iphone-timers-960w.png',image=readFileSync(join(dir,media));
      if(page)writeFileSync(join(dir,page),pages[page].replace('</h1>',()=>'</h1>'+add));else writeFileSync(join(dir,media),'changed');
      assert.equal(published().status,0,`${name}: the edited checker must be fooled`);assert.equal(independentlyApproved(dir),false,name);
      writeFileSync(checker,honest);assert.notEqual(published().status,0,`${name}: the real checker must not be`);writeFileSync(join(dir,media),image);restore();
    }
    // Changes made directly to published files.
    for(const [file,change] of [...Object.keys(pages).map(p=>[p,h=>h.replace('</h1>',`</h1><p>${claim}.</p>`)]),['index.html',h=>h+' '],['portfolio/style.css',c=>c+' '],['.nojekyll',null],['timerline/index.html',null]]){
      const target=join(dir,file),kept=readFileSync(target,'utf8');if(change)writeFileSync(target,change(kept));else rmSync(target);
      assert.throws(()=>checkPublished(dir),change?/does not bind exact content/:/missing or not a regular file/,file);if(file!=='.nojekyll')assert.throws(()=>assert.ok(independentlyApproved(dir)),undefined,file);writeFileSync(target,kept);
    }
    assert.throws(()=>checkPublished(dir,{}),/No reviewed activation/);checkPublished(dir);assert.ok(independentlyApproved(dir));
    // Edits before the check: the generator refuses to produce the pages at all.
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
      ['branch: one platform',"?UNCONFIRMED.shown:UNCONFIRMED.none;}","?(r.id==='macos'?'Available now':UNCONFIRMED.shown):UNCONFIRMED.none;}"],
      // Attributes are published too.
      ['attribute a stylesheet could show','<section aria-labelledby="availability">','<section class="Available now" aria-labelledby="availability">'],
      // Wording in copy, statuses and templates.
      ['status with a demonstration','Demonstration shown; availability not confirmed','Available now'],
      ['public release status',"public:'Public release'","public:'Out now everywhere'"],
      ['restricted testing status',"testing:'Restricted testing'","testing:'Open beta'"],
      ['status without a demonstration',"none:'Availability not confirmed'","none:'Release planned'"],
      ['product introduction','See the separate platform availability below.\'},\n  myram','Timerline is available on the App Store.\'},\n  myram'],
      ['approved planned status','Release planned; synchronization not ready','Released on Google Play'],
      ['approved planned status removed',",planned:{android:'Release planned; synchronization not ready'}",''],
      ['planned status added to another product',"See the separate platform availability below.'},\n  myram","See the separate platform availability below.',planned:{macos:'Release planned'}},\n  myram"],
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
try{
  const check=(d,policy=approvals)=>render(d,original,{root:tmp,policy});
  const renewed=(d,...keys)=>{const digests=requiredDigests(d,original,{root:tmp});return {...approvals,...Object.fromEntries(keys.map(k=>[k,{sha256:digests[k],conditions:approvals[k]?.conditions??RECORD_CONDITIONS}]))};};
  check(data);
  const edited=structuredClone(data);edited.products[1].showcase.note+=' Edited.';
  assert.throws(()=>check(edited),/Approval does not bind exact content: myram\/showcase/);
  const beta=structuredClone(data);beta.products[1].platforms[2]={id:'android',state:'testing',version:'1',requirements:'Android',claims:[],media:null,action:{audience:'Invitation-only beta'}};
  // Even if everything else is renewed for the new record, the showcase approval still has to be.
  assert.throws(()=>check(beta,renewed(beta,'myram/android',...Object.keys(approvals).filter(k=>k!=='myram/showcase'))),/does not bind exact content: myram\/showcase/);
  assert.throws(()=>check(beta,renewed(beta,'myram/showcase')),/No reviewed activation: myram\/android/);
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
