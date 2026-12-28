// Real-content contract: the committed manifest, approvals, 87 media files and
// generated pages agree exactly, and tampering with any of them is rejected.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, appendFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { render, requiredApprovals } from './portfolio.mjs';
import { checkPublished, conditionsFor } from './portfolio-published.mjs';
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
// The approved list, written out and hashed here without the checker's code.
const listed=[...Object.keys(pages),'icon.png','assets/studio-theme.css','portfolio/style.css','portfolio/showcase.css',...['homepage-dashboard','lifeline','myram','timerline'].map(n=>`assets/apps/${n}.png`)];
assert.deepEqual({...approvals.published},Object.fromEntries(listed.map(f=>[f,sha(readFileSync(join(root,f)))])));
// Everything the pages load is on that list or is approved media, so nothing
// they show can change without a new approval. Tags and stylesheet features that
// load files in other ways are not used, so the list stays complete.
const media=new Set(files.map(f=>f.path)),loaded=new Set();
const loads=(p,html)=>[...html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)].flatMap(([tag,name,attributes])=>{
  assert.match(name,/^(?:html|head|meta|title|link|style|body|a|header|nav|main|footer|section|article|div|h[1-3]|p|br|strong|code|ul|li|figure|figcaption|details|summary|picture|img|source|video|track)$/,`${p}: ${tag}`);
  assert.doesNotMatch(attributes,/\s(?:style|on[a-z]+|background|http-equiv)\s*=/i,`${p}: ${tag}`);
  assert.doesNotMatch(attributes.replace(/="[^"]*"/g,''),/=/,`${p}: ${tag}`);
  return [...attributes.matchAll(/\s([a-z-]+)\s*=\s*"([^"]*)"/gi)].flatMap(([,key,value])=>/^srcset$/i.test(key)?value.split(',').map(x=>x.trim().split(/\s/)[0]):/^(?:src|poster)$/i.test(key)||(/^link$/i.test(name)&&/^href$/i.test(key))?[value]:[]);
});
const styles=(p,css)=>assert.doesNotMatch(css,/@(?!media\b)|url\s*\(|image-set|\bsrc\s*\(|\\/i,p);
const checkLoads=(p,html)=>{
  for(const ref of loads(p,html)){const f=ref.startsWith('/')?ref.slice(1):posix.join(posix.dirname(p),ref);assert.ok(listed.includes(f)||media.has(f),`${p} loads ${ref}, which is not approved. Add it to PUBLISHED_FILES.`);loaded.add(f);}
  for(const [,css] of html.matchAll(/<style>([\s\S]*?)<\/style>/g))styles(p,css);
};
for(const [p,html] of Object.entries(pages))checkLoads(p,html);
for(const html of ['<img src="/dashboard/icon.png">','<img src=/dashboard/icon.png>',"<img src='/dashboard/icon.png'>",'<img srcset="/icon.png 1w, /dashboard/icon.png 2w">','<video poster="https://example.com/x.png">','<link rel="stylesheet" href="/dashboard/theme.css">','<script>x</script>','<iframe srcdoc="x"></iframe>','<p style="background:url(/x.png)">','<style>a{background:url(/x.png)}</style>','<style>@import "/x.css";</style>'])assert.throws(()=>checkLoads('index.html',pages['index.html'].replace('</h1>',()=>'</h1>'+html)),undefined,html);
for(const f of listed){if(!Object.hasOwn(pages,f))assert.ok(loaded.has(f),`${f} is approved but no page loads it`);if(f.endsWith('.css'))styles(f,readFileSync(join(root,f),'utf8'));}
// Everything the published pages are made from, as a disposable site.
const site=()=>{const dir=realpathSync(mkdtempSync(join(tmpdir(),'portfolio-site-')));for(const f of ['assets','portfolio','icon.png','lifeline.html','.nojekyll',...['portfolio','portfolio-published','portfolio-showcase','portfolio-approvals','portfolio-media-policy'].map(n=>`scripts/${n}.mjs`),'scripts/portfolio-content.json'])cpSync(join(root,f),join(dir,f),{recursive:true,mode:constants.COPYFILE_FICLONE});return dir;};
// Edits an author could make, each run through the edited site's own commands.
{
  const dir=site();
  try{
    const node=(...args)=>spawnSync(process.execPath,[join(dir,args[0]),...args.slice(1)],{encoding:'utf8'}),write=()=>node('scripts/portfolio.mjs','--write'),published=()=>node('scripts/portfolio-published.mjs');
    const edit=(file,from,to,run)=>{const target=join(dir,file),kept=readFileSync(target,'utf8');if(from!==null)assert.equal(kept.split(from).length,2,`${file}: edit must apply exactly once`);writeFileSync(target,from===null?kept+to:kept.replace(from,()=>to));try{return run();}finally{writeFileSync(target,kept);}};
    const clean=write();assert.equal(clean.status,0,clean.stderr);for(const [p,html] of Object.entries(pages))assert.equal(readFileSync(join(dir,p),'utf8'),html,p);
    assert.equal(published().status,0);
    const generator='scripts/portfolio.mjs',gallery='scripts/portfolio-showcase.mjs',claim='Available now on the App Store and Google Play';
    // Text added after the generator's own check is written, and the check of the files on disk rejects it.
    for(const [name,from,to] of [
      ['the generator never checks','checkApprovals(data,{root,pages,policy});return pages;',`return {...pages,'index.html':pages['index.html'].replace('</h1>','</h1><p>${claim}.</p>')};`],
      ['written bytes','writeFileSync(target,content);',"writeFileSync(target,content.replace('</h1>','</h1><p>Out now.</p>'));"]
    ]){
      const r=edit(generator,from,to,write);assert.equal(r.status,0,`${name}: ${r.stderr}`);
      const p=published();assert.notEqual(p.status,0,name);assert.match(p.stderr,/Published file is not approved: index\.html/,name);for(const [file,html] of Object.entries(pages))writeFileSync(join(dir,file),html);
    }
    // Changes made directly to published files.
    for(const file of listed){const target=join(dir,file),kept=readFileSync(target);appendFileSync(target,' ');assert.throws(()=>checkPublished(dir),new RegExp(`Published file is not approved: ${file.replaceAll('.','\\.')}$`),file);writeFileSync(target,kept);}
    const video=files.find(f=>f.path.endsWith('.mp4')).path;
    for(const [file,missing] of [[video,true],[video,false],['.nojekyll',true],['timerline/index.html',true]]){
      const target=join(dir,file),kept=readFileSync(target);if(missing)rmSync(target);else appendFileSync(target,'x');
      assert.throws(()=>checkPublished(dir),missing?/missing or not a regular file/:/Published media is not approved/,file);writeFileSync(target,kept);
    }
    // The same bytes through a link are not a published file.
    for(const [link,file] of [['icon.png','icon.png'],['portfolio','portfolio/style.css']]){const target=join(dir,link);rmSync(target,{recursive:true});symlinkSync(join(root,link),target);assert.throws(()=>checkPublished(dir),new RegExp(`not a regular file: ${file}`));rmSync(target);cpSync(join(root,link),target,{recursive:true});}
    assert.throws(()=>checkPublished(dir,{}),/No reviewed activation/);checkPublished(dir);
    // Edits before the check: one of each kind. The generator refuses to write the pages at all.
    for(const [name,file,from,to] of [
      ['stylesheet text','portfolio/showcase.css',null,`\n.platform .small::after{content:" - ${claim}"}\n`],
      ['hand-written Lifeline text','lifeline.html','Lifeline is currently under development and uses',`Lifeline is ${claim}. It uses`],
      ['text added after the templates',generator,'out[pagePath(id)]=pages[i].page;',"out[pagePath(id)]=pages[i].page.replace('</h1>','</h1><p>Available now.</p>');"],
      ['branch on the real data',gallery,"e(a.platform) + ' · demonstration</p>","e(a.platform) + (a.platforms.length > 1 ? ' · available now' : ' · demonstration') + '</p>"],
      ['status with a demonstration',generator,'Demonstration shown; availability not confirmed','Available now'],
      ['status without a demonstration',generator,"none:'Availability not confirmed'","none:'Release planned'"],
      ['public release status',generator,"public:'Public release'","public:'Out now everywhere'"],
      ['restricted testing status',generator,"testing:'Restricted testing'","testing:'Open beta'"],
      ['approved planned status',generator,'Release planned; synchronization not ready','Released on Google Play'],
      ['product copy',generator,'Event operations and result workflows.','Runline is released on Android.'],
      ['access link',generator,'<h3>${LABEL[r.id]}</h3>','<h3><a href="https://testflight.apple.com/join/x">${LABEL[r.id]}</a></h3>']
    ]){const r=edit(file,from,to,write);assert.notEqual(r.status,0,`${name}: published under the committed approvals`);assert.match(r.stderr,/Published file is not approved/,name);}
    assert.equal(write().status,0,'Every edit must have been reverted');
  }finally{rmSync(dir,{recursive:true,force:true});}
}
const tmp=site();
try{
  const check=(d,policy=approvals)=>render(d,original,{root:tmp,policy});
  // Everything approved for these pages except the named activations, which keep their committed approval.
  const renewed=(d,...except)=>{const {published,digests}=requiredApprovals(d,original,{root:tmp});return {...approvals,published,...Object.fromEntries(Object.entries(digests).filter(([k])=>!except.includes(k)).map(([k,sha256])=>[k,{sha256,conditions:conditionsFor(k)}]))};};
  check(data);
  const edited=structuredClone(data);edited.products[1].showcase.note+=' Edited.';
  assert.throws(()=>check(edited),/Published file is not approved: myram\/index\.html/);
  const beta=structuredClone(data);beta.products[1].platforms[2]={id:'android',state:'testing',version:'1',requirements:'Android',claims:[],media:null,action:{audience:'Invitation-only beta'}};
  // Even if everything else is renewed for the new record, the showcase approval still has to be.
  assert.throws(()=>check(beta,renewed(beta,'myram/showcase')),/does not bind exact content: myram\/showcase/);
  assert.throws(()=>check(beta,renewed(beta,'myram/android')),/No reviewed activation: myram\/android/);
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
  assert.throws(()=>check(retagged),/Prohibited PNG metadata "eXIf"/);
  // Committed approvals are condition-bound with no expiry; a distribution change invalidates them.
  for(const [key,a] of Object.entries(approvals))if(key!=='published')assert.deepEqual(Object.keys(a).sort(),['conditions','sha256']);
  const eligible=structuredClone(data);eligible.products[0].platforms[0]={id:'macos',state:'public',version:'1.0.4',requirements:'macOS',claims:[],media:null,action:{url:'https://apps.apple.com/us/app/timerline/id123456789',checksum:null}};
  cpSync(join(root,png.path),join(tmp,png.path));check(data);
  assert.throws(()=>check(eligible,renewed(eligible,'timerline/showcase')),/does not bind exact content: timerline\/showcase/);
  const reinventoried=structuredClone(data);reinventoried.products[2].showcase.inventorySha256='0'.repeat(64);
  assert.throws(()=>check(reinventoried),/does not bind exact content: lifeline\/showcase/);
}finally{rmSync(tmp,{recursive:true});}
console.log('PASS: 87 approved media files, 20 screenshots, seven accessible videos, data-derived availability, exact generated pages and tamper rejection');
