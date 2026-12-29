import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { render, requiredApprovals } from './portfolio.mjs';
import { CLAIMS, PAGES, PUBLISHED_FILES, SHOWCASE_CONDITIONS, RECORD_CONDITIONS, checkApprovals, checkPublished, conditionsFor, required } from './portfolio-published.mjs';
import { checkMediaMetadata } from './portfolio-media-policy.mjs';
const initial=JSON.parse(readFileSync(new URL('./portfolio-content.json',import.meta.url),'utf8'));
const fixture={schemaVersion:2,products:initial.products.map(p=>({id:p.id,platforms:p.platforms.map(r=>({id:r.id,state:'planned'})),showcase:null}))};
const base='<html><body><h1>Lifeline</h1><p>Original disclosure</p>\n<p>\n    <a href="index.html">North Signal Studio</a></p></body></html>\n';
const root=mkdtempSync(join(tmpdir(),'portfolio-tests-'));
// Approvals are condition-bound (no time expiry). approve() grants the published
// files and every activation of a manifest, or only the named ones.
const policyFor=({published,digests},only=[])=>({published,...Object.fromEntries(Object.entries(digests).filter(([key])=>!only.length||only.includes(key)).map(([key,sha256])=>[key,{sha256,conditions:[...conditionsFor(key)]}]))});
const approve=(d,...only)=>policyFor(requiredApprovals(d,base,{root}),only);
const check=(data,policy={})=>render(data,base,{root,policy});
let tests=0;function test(name,fn){fn();tests++;console.log('PASS: '+name);}
function modify(fn){let d=structuredClone(fixture);fn(d);return d;}
const record=(id,state,extra={})=>({id,state,version:'1.0',requirements:'Synthetic test fixture only',claims:[],media:null,action:null,...extra});
function setRecord(p,i,r){return modify(d=>{d.products[p].platforms[i]=r});}
const sha=b=>createHash('sha256').update(b).digest('hex');
function write(path,b){mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),b);return b;}
// Minimal synthetic media in each permitted format.
const chunk=(type,data)=>{const n=Buffer.alloc(4);n.writeUInt32BE(data.length);return Buffer.concat([n,Buffer.from(type,'latin1'),data,Buffer.alloc(4)]);};
const ihdr=Buffer.from([0,0,0,1,0,0,0,1,8,0,0,0,0]);
const pngWith=(...extra)=>Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),...extra,chunk('IDAT',Buffer.from([120,156,99,96,0,0,0,2,0,1])),chunk('IEND',Buffer.alloc(0))]);
const riff=(...chunks)=>{const body=Buffer.concat([Buffer.from('WEBP'),...chunks]);const h=Buffer.alloc(8);h.write('RIFF');h.writeUInt32LE(body.length,4);return Buffer.concat([h,body]);};
const wchunk=(type,data)=>{const h=Buffer.alloc(8);h.write(type,'latin1');h.writeUInt32LE(data.length,4);return Buffer.concat([h,data,Buffer.alloc(data.length&1)]);};
const box=(type,...kids)=>{const body=Buffer.concat(kids);const h=Buffer.alloc(8);h.writeUInt32BE(body.length+8);h.write(type,4,'latin1');return Buffer.concat([h,body]);};
const hdlr=t=>box('hdlr',Buffer.alloc(8),Buffer.from(t,'latin1'),Buffer.alloc(13));
const mp4With=({track='vide',udta=box('udta',box('meta',Buffer.alloc(4),hdlr('mdir'),box('ilst'))),top=[]}={})=>Buffer.concat([box('ftyp',Buffer.from('isom\0\0\x02\0isom','latin1')),box('moov',box('mvhd',Buffer.alloc(100)),box('trak',box('tkhd',Buffer.alloc(84)),box('mdia',box('mdhd',Buffer.alloc(24)),hdlr(track))),udta),...top,box('mdat',Buffer.alloc(16))]);
const files={png:pngWith(chunk('sRGB',Buffer.from([0]))),webp:riff(wchunk('VP8 ',Buffer.alloc(10))),mp4:mp4With(),vtt:Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nSynthetic caption\n'),txt:Buffer.from('Synthetic transcript.\n')};
function fileRecord(path,b,dims){return {path,sha256:sha(b),size_bytes:b.length,...(dims?{width:1,height:1}:{})};}
// A synthetic Timerline showcase with one image and one video for macOS.
function showcase(){
  const dir='assets/portfolio-media/timerline/';
  const f=(name,ext,dims)=>fileRecord(dir+name+'.'+ext,write(dir+name+'.'+ext,files[ext]),dims);
  return {cover:'timerline-shot',note:'Synthetic fixture showcase.',inventorySha256:'1'.repeat(64),assets:[
    {id:'timerline-shot',type:'image',platform:'macOS',platforms:['macos'],title:'Synthetic shot',alt:'Synthetic fixture',files:[f('timerline-shot','png',true),f('timerline-shot-1w','webp',true)]},
    {id:'timerline-demo',type:'video',platform:'macOS',platforms:['macos'],title:'Synthetic demo',alt:'Synthetic demo video',files:[f('timerline-demo','mp4',true),f('timerline-demo','webp',true),f('timerline-demo','vtt'),f('timerline-demo','txt')]}]};
}
const withShowcase=(g,fn=()=>{})=>modify(d=>{d.products[0].showcase=g;fn(d);});
// Files every published page loads.
for(const f of ['icon.png','assets/studio-theme.css','portfolio/style.css','portfolio/showcase.css',...['timerline','myram','lifeline','homepage-dashboard'].map(id=>`assets/apps/${id}.png`)])write(f,Buffer.from('/* fixture */'));
try{
 test('planned manifest and all six pages',()=>{const policy=approve(fixture);assert.throws(()=>check(fixture),/Published file is not approved: index\.html/);const out=render(fixture,base,{root,policy});assert.equal(Object.keys(out).length,7);assert.equal([...out['index.html'].matchAll(/<div>(?:iOS|macOS|Android) — ([^<]+)<\/div>/g)].map(m=>m[1]).every(s=>s==='Availability not confirmed'),true);for(const v of Object.values(out))assert.doesNotMatch(v,/Local-first notes|Timers that work|Release planned|not ready/);assert.match(out['myram/index.html'],/<h1>MyRAM<\/h1>/);assert.match(out['index.html'],/href="lifeline.html"/);assert.match(out['index.html'],/href="\/dashboard\/"/);for(const v of Object.values(out)){assert.doesNotMatch(v,/Request .* test access|Request Beta Access|TestFlight|release pending|Download .* installer|Watch .* demo|<video|Pending qualified capture/);}assert.equal(render(fixture,out['lifeline.html'],{root,policy})['lifeline.html'],out['lifeline.html']);assert.equal(out['lifeline.html'].replace(/<!-- portfolio-showcase:start -->[\s\S]*?<!-- portfolio-showcase:end -->\n/,''),base);});
 test('duplicate or missing products and platforms rejected',()=>{assert.throws(()=>check(modify(d=>d.products[1].id='timerline')));assert.throws(()=>check(modify(d=>d.products[0].platforms.pop())));assert.throws(()=>check(modify(d=>d.products[0].platforms[1].id='macos')));assert.throws(()=>check(modify(d=>delete d.products[0].showcase)),/Unexpected or missing fields/);assert.throws(()=>check(modify(d=>d.schemaVersion=1)),/manifest version/);});
 test('unknown state, extra keys, and planned action rejected',()=>{for(const x of [{state:'ready'},{action:{url:'https://example.com'}},{evidencePath:'/private/foo'},{claims:['named']},{status:'App Store release pending'}])assert.throws(()=>check(modify(d=>Object.assign(d.products[0].platforms[0],x))));});
 const release=record('macos','public',{claims:['event'],action:{url:'https://github.com/example/studio-releases/releases/download/v1/Timerline.dmg',checksum:'a'.repeat(64)}});
 const rel=setRecord(3,1,release),relPolicy=approve(rel);
 test('public direct installer requires exact approval and checksum',()=>{assert.throws(()=>check(rel));check(rel,relPolicy);const out=render(rel,base,{root,policy:relPolicy});assert.match(out['runline/index.html'],/Download macOS installer/);assert.match(out['runline/index.html'],/SHA-256/);const altered=structuredClone(rel);altered.products[3].platforms[1].version='2.0';assert.throws(()=>check(altered,relPolicy));});
 // The showcase approval binds these too, so each is checked on the record's own digest.
 test('an availability record approval binds its claim texts and the published pages by itself',()=>{
  const pages=render(rel,base,{root,policy:relPolicy}),own=pages=>required(rel,{root,pages}).digests['runline/macos'],approved=relPolicy['runline/macos'].sha256;
  assert.equal(own(pages),approved);
  const kept=CLAIMS.runline.event;try{CLAIMS.runline.event='Edited claim.';assert.notEqual(own(pages),approved);}finally{CLAIMS.runline.event=kept;}
  for(const page of ['index.html','runline/index.html'])assert.notEqual(own({...pages,[page]:pages[page].replace('</h1>','</h1><p>Edited.</p>')}),approved,page);
  assert.equal(own(pages),approved);
 });
 test('the published files need the sync pair approval whenever either Apple record claims sync',()=>{
  const pages=render(fixture,base,{root,policy:approve(fixture)});
  for(const claiming of [[0],[1],[0,1]]){
   const d=modify(d=>{for(const i of [0,1])d.products[1].platforms[i]=record(['ios','macos'][i],'testing',{claims:claiming.includes(i)?['two-way-sync']:[],action:{audience:'Named reviewers'}});});
   const {'myram/sync-pair':pair,...rest}=policyFor(required(d,{root,pages}));
   checkApprovals(d,{root,pages,policy:{'myram/sync-pair':pair,...rest}});
   assert.throws(()=>checkApprovals(d,{root,pages,policy:rest}),/No reviewed activation: myram\/sync-pair/);
  }
 });
 test('weakened, missing or time-limited approval conditions rejected',()=>{const {sha256}=relPolicy['runline/macos'];for(const conditions of [[],RECORD_CONDITIONS.slice(1),[...RECORD_CONDITIONS].reverse(),[...RECORD_CONDITIONS,'operator-whim'],SHOWCASE_CONDITIONS,'all'])assert.throws(()=>check(rel,{'runline/macos':{sha256,conditions}}),/conditions missing or weakened/);assert.throws(()=>check(rel,{'runline/macos':{sha256,expiresAt:'2027-01-01T00:00:00Z'}}),/Unexpected or missing fields/);assert.throws(()=>check(rel,{'runline/macos':{sha256,conditions:[...RECORD_CONDITIONS],expiresAt:'2027-01-01T00:00:00Z'}}),/Unexpected or missing fields/);});
 test('private repo, credential-bearing, malicious and wrong-platform links rejected even with matching approval',()=>{for(const url of ['https://github.com/example/Timerline/releases/download/v1/Timerline.dmg','https://user:pass@github.com/example/studio-releases/releases/download/v1/Timerline.dmg','https://evil.example/Timerline.dmg','javascript:alert(1)','https://github.com/example/studio-releases/releases/download/v1/Timerline.dmg?token=abc','https://play.google.com/store/apps/details?id=example.app']){const r={...release,action:{...release.action,url}};assert.throws(()=>check(setRecord(3,1,r),approve(setRecord(3,1,r))));}});
 test('Timerline and MyRAM reject direct installers even with exact approval',()=>{for(const [p,i,product,claim] of [[0,0,'timerline','named'],[1,1,'myram','notes']]){const r={...release,claims:[claim]};assert.throws(()=>check(setRecord(p,i,r),approve(setRecord(p,i,r))),/Official store distribution/);}});
 test('official store links are per platform',()=>{for(const [i,id,url] of [[1,'ios','https://apps.apple.com/us/app/timerline/id123456789'],[2,'android','https://play.google.com/store/apps/details?id=example.timerline']]){let r=record(id,'public',{action:{url,checksum:null}});check(setRecord(0,i,r),approve(setRecord(0,i,r)));}});
 test('restricted testing offers only invitation request, never direct links',()=>{const r=record('ios','testing',{action:{audience:'Invitation-only beta for eligible named reviewers'}}),d=setRecord(1,0,r);assert.throws(()=>check(d),/No reviewed activation: myram\/ios/);check(d,approve(d));let html=render(d,base,{root,policy:approve(d)})['myram/index.html'];assert.match(html,/Restricted testing/);assert.match(html,/Invitation-only beta for eligible named reviewers/);assert.match(html,/Request iOS test access/);assert.doesNotMatch(html,/Download .* installer/);let bad={...r,action:{audience:'Eligible named reviewers only',url:'https://example.com/beta.dmg'}};assert.throws(()=>check(setRecord(1,0,bad),approve(setRecord(1,0,bad))));});
 test('testing audience cannot carry invitation links or contact details even with exact approval',()=>{for(const audience of ['Join at https://testflight.apple.com/join/abc','Use testflight code ABC','www.example.com/beta','Email beta@example.com','See /Users/me/invite.txt']){const r=record('ios','testing',{action:{audience}});assert.throws(()=>check(setRecord(1,0,r),approve(setRecord(1,0,r))),/must not contain/);}});
 test('MyRAM access action and beta status cannot appear without an approved testing record',()=>{const g=showcase();const d=withShowcase(g);const out=render(d,base,{root,policy:approve(d)});for(const v of Object.values(out))assert.doesNotMatch(v,/Request .* (?:test|beta) access|Request Beta Access|TestFlight|Restricted testing|Private beta/i);assert.match(out['myram/index.html'],/iOS<\/h3><p class="small">Availability not confirmed/);const forged=record('ios','testing',{action:{audience:'Invitation-only beta'}});assert.throws(()=>check(withShowcase(g,d=>{d.products[1].platforms[0]=forged;}),{...approve(d),'myram/macos':{sha256:'0'.repeat(64),conditions:[...RECORD_CONDITIONS]}}),/No reviewed activation: myram\/ios/);});
 test('unsupported claim and Android synchronization rejected even with exact approval',()=>{for(const claims of [['two-way-sync'],['unverified feature']]){const r=record('android','testing',{claims,action:{audience:'Named reviewers'}});assert.throws(()=>check(setRecord(1,2,r),approve(setRecord(1,2,r))));}});
 test('single Apple sync claim cannot activate',()=>{const r=record('ios','testing',{claims:['two-way-sync'],action:{audience:'Named reviewers'}});assert.throws(()=>check(setRecord(1,0,r),approve(setRecord(1,0,r))),/sync requires/);});
 test('public Apple sync pair still requires approved demo video',()=>{const a=record('ios','public',{claims:['two-way-sync'],action:{url:'https://apps.apple.com/us/app/myram/id123456789',checksum:null}}),b=record('macos','public',{claims:['two-way-sync'],action:{url:'https://apps.apple.com/us/app/myram/id123456789',checksum:null}}),d=modify(d=>{d.products[1].platforms[0]=a;d.products[1].platforms[1]=b;});assert.throws(()=>check(d,approve(d)),/demo video/);});
 test('demo requires media, capability and no install action',()=>{let r=record('macos','demo',{claims:['named']});assert.throws(()=>check(setRecord(0,0,r),approve(setRecord(0,0,r))));});
 // Migrated from the PR #65 per-record media path test: record media is now an
 // asset id inside the single approved showcase instead of a separate file path.
 test('missing, modified, and path-traversal media rejected; approved image renders',()=>{const g=showcase();const r=record('macos','demo',{claims:['named'],media:'timerline-shot'});const d=withShowcase(g,d=>{d.products[0].platforms[0]=r;});const p=approve(d);assert.throws(()=>check(d,approve(d,'timerline/showcase')),/No reviewed activation: timerline\/macos/);check(d,p);const html=render(d,base,{root,policy:p})['timerline/index.html'];assert.match(html,/alt="Synthetic fixture"/);assert.match(html,/macOS<\/h3><p class="small">Demonstration</);assert.throws(()=>check(fixture),/Unapproved media file/);for(const change of [f=>f.path='assets/portfolio-media/timerline/../timerline-shot.png',f=>f.sha256='0'.repeat(64),f=>f.width=2]){const gg=structuredClone(g);change(gg.assets[0].files[0]);const dd=withShowcase(gg,d=>{d.products[0].platforms[0]=r;});assert.throws(()=>check(dd,approve(dd)));}for(const media of ['timerline-missing','lifeline-android-dashboard',{kind:'image',path:'portfolio/media/timerline/timerline-shot.png'}]){const rr={...r,media};const dd=withShowcase(g,d=>{d.products[0].platforms[0]=rr;});assert.throws(()=>check(dd,approve(dd)),/approved showcase asset/);}const ios=record('ios','demo',{claims:['named'],media:'timerline-shot'});const di=withShowcase(g,d=>{d.products[0].platforms[1]=ios;});assert.throws(()=>check(di,approve(di)),/approved showcase asset for this platform/);rmSync(join(root,'assets/portfolio-media/timerline/timerline-shot.png'));const d0=withShowcase(g);assert.throws(()=>check(d0,approve(d0)),/Missing media file/);});
 test('video without matching poster and captions cannot activate',()=>{const g=showcase();g.assets[1].files=g.assets[1].files.filter(f=>!f.path.endsWith('.vtt'));assert.throws(()=>check(withShowcase(g),approve(withShowcase(g))),/Invalid media derivatives/);});
 test('showcase renders only with an exact condition-bound approval',()=>{const g=showcase(),d=withShowcase(g);assert.throws(()=>check(d),/No reviewed activation: timerline\/showcase/);const out=render(d,base,{root,policy:approve(d)});assert.match(out['timerline/index.html'],/Synthetic fixture showcase\./);assert.equal([...out['timerline/index.html'].matchAll(/<video /g)].length,1);assert.match(out['index.html'],/macOS — Demonstration shown; availability not confirmed/);const edited=structuredClone(g);edited.assets[0].alt='Edited without review';assert.throws(()=>check(withShowcase(edited),approve(d)),/Published file is not approved: index\.html/);assert.throws(()=>check(d,{'timerline/macos':approve(d)['timerline/showcase']}),/No reviewed activation: timerline\/showcase/);for(const conditions of [SHOWCASE_CONDITIONS.slice(0,4),RECORD_CONDITIONS])assert.throws(()=>check(d,{'timerline/showcase':{...approve(d)['timerline/showcase'],conditions}}),/conditions missing or weakened/);assert.throws(()=>check(d,{'timerline/showcase':{sha256:approve(d)['timerline/showcase'].sha256,expiresAt:'2027-01-01T00:00:00Z'}}),/Unexpected or missing fields/);write('assets/portfolio-media/timerline/private.txt',Buffer.from('fixture'));assert.throws(()=>check(d,approve(d)),/Unapproved media file/);rmSync(join(root,'assets/portfolio-media/timerline/private.txt'));});
 test('renewal conditions: provenance, privacy or distribution-eligibility changes invalidate the showcase approval',()=>{const g=showcase(),d=withShowcase(g),policy=approve(d);check(d,policy);const reinventoried=withShowcase({...g,inventorySha256:'2'.repeat(64)});assert.throws(()=>check(reinventoried,policy),/does not bind exact content: timerline\/showcase/);const r=record('ios','public',{action:{url:'https://apps.apple.com/us/app/timerline/id123456789',checksum:null}});const eligible=withShowcase(g,d=>{d.products[0].platforms[1]=r;});assert.throws(()=>check(eligible,{...approve(eligible),'timerline/showcase':policy['timerline/showcase']}),/does not bind exact content: timerline\/showcase/);check(eligible,approve(eligible));const bad=withShowcase({...g,inventorySha256:'not-a-hash'});assert.throws(()=>check(bad,approve(bad)),/Invalid inventory commitment/);});
 test('demonstration-only status derives from approved showcase platforms',()=>{const g=structuredClone(showcase());const lifeline=structuredClone(g);const dir='assets/portfolio-media/lifeline/';for(const a of lifeline.assets){a.id=a.id.replace('timerline','lifeline');a.platform='Android';a.platforms=['android'];for(const f of a.files){const to=f.path.replace('assets/portfolio-media/timerline/timerline-',dir+'lifeline-');write(to,readFileSync(join(root,f.path)));f.path=to;}}lifeline.cover='lifeline-shot';rmSync(join(root,'assets/portfolio-media/timerline'),{recursive:true});const d=modify(d=>{d.products[2].showcase=lifeline;});const out=render(d,base,{root,policy:approve(d)});assert.match(out['lifeline.html'],/Android<\/h3><p class="small">Demonstration shown; availability not confirmed</);assert.match(out['lifeline.html'],/iOS<\/h3><p class="small">Availability not confirmed</);rmSync(join(root,dir),{recursive:true});});
 test('cross-platform assets, labels and files rejected even with matching approval',()=>{const g=showcase();check(withShowcase(g),approve(withShowcase(g)));for(const change of [a=>{a[0].platform='Android';},a=>{a[0].platforms=['android'];},a=>{a[0].platform='Windows';},a=>{a[0].id='timerline-iphone-shot';}]){const gg=structuredClone(g);change(gg.assets);gg.cover=gg.assets[0].id;const d=withShowcase(gg);assert.throws(()=>check(d,approve(d)),/Showcase platform mismatch/);}const swapped=structuredClone(g);[swapped.assets[0].files[1],swapped.assets[1].files[1]]=[swapped.assets[1].files[1],swapped.assets[0].files[1]];const d=withShowcase(swapped);assert.throws(()=>check(d,approve(d)),/belongs to another asset/);});
 test('MP4 creation and modification timestamps rejected for every header and version',()=>{
  for(const version of [0,1]) for(const type of ['mvhd','tkhd','mdhd']) {
   const width=version?8:4;
   const header=(name,size)=>{const b=Buffer.alloc(size+(version?8:0));b[0]=version;return b;};
   const build=(field)=>{const m=header('mvhd',100),t=header('tkhd',84),d=header('mdhd',24);if(field!==null)({mvhd:m,tkhd:t,mdhd:d}[type])[4+field*width+width-1]=1;return Buffer.concat([box('ftyp',Buffer.from('isom')),box('moov',box('mvhd',m),box('trak',box('tkhd',t),box('mdia',box('mdhd',d),hdlr('vide')))),box('mdat',Buffer.alloc(16))]);};
   checkMediaMetadata(build(null),'mp4','clean');
   for(const field of [0,1])assert.throws(()=>checkMediaMetadata(build(field),'mp4','tainted'),/Prohibited MP4 timestamp/);
  }
 });
 test('prohibited media metadata rejected in every supported format',()=>{for(const ext of Object.keys(files))checkMediaMetadata(files[ext],ext,'clean.'+ext);
  const bad=[['png',pngWith(chunk('eXIf',Buffer.from('II*\0Screenshot')))],['png',pngWith(chunk('iCCP',Buffer.from('Display\0\0x')))],['png',pngWith(chunk('tEXt',Buffer.from('Author\0me')))],['png',pngWith(chunk('iTXt',Buffer.from('XML:com.adobe.xmp\0')))],['png',pngWith(chunk('tIME',Buffer.alloc(7)))],['png',pngWith(chunk('caBX',Buffer.alloc(4)))],['png',Buffer.concat([pngWith(),Buffer.from('trailing')])],
   ['webp',riff(wchunk('VP8 ',Buffer.alloc(10)),wchunk('EXIF',Buffer.from('Exif')))],['webp',riff(wchunk('VP8X',Buffer.from([0x08,0,0,0,0,0,0,0,0,0])),wchunk('VP8 ',Buffer.alloc(10)))],['webp',riff(wchunk('VP8 ',Buffer.alloc(10)),wchunk('XMP ',Buffer.from('<x/>')))],['webp',riff(wchunk('VP8 ',Buffer.alloc(10)),wchunk('ICCP',Buffer.alloc(4)))],
   ['mp4',mp4With({udta:box('udta',box('meta',Buffer.alloc(4),hdlr('mdir'),box('ilst',box('\xa9nam',Buffer.from('Title')))))})],['mp4',mp4With({udta:box('udta',box('\xa9xyz',Buffer.from('+40.0-074.0/')))})],['mp4',mp4With({top:[box('uuid',Buffer.alloc(16))]})],['mp4',mp4With({track:'soun'})],['mp4',mp4With({top:[box('meta',Buffer.alloc(4))]})],
   ['vtt',Buffer.from('WEBVTT\n\nNOTE recorded on my phone\n\n00:00.000 --> 00:01.000\nHi\n')],['vtt',Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nSaved to /Users/someone/Desktop\n')],['vtt',Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nContact me@example.com\n')],['vtt',Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nhttps://testflight.apple.com/join/x\n')],
   ['txt',Buffer.from('Device 1F2E3D4C-5B6A-4798-8A7B-6C5D4E3F2A1B paired.')],['txt',Buffer.from('Exported from /Volumes/Private/raw')],['txt',Buffer.from([0xff,0xfe,0x00])],['txt',Buffer.from('   ')]];
  for(const [ext,b] of bad)assert.throws(()=>checkMediaMetadata(b,ext,'fixture.'+ext),undefined,ext);
  const g=showcase();const tainted=pngWith(chunk('eXIf',Buffer.from('II*\0Screenshot')));write(g.assets[0].files[0].path,tainted);Object.assign(g.assets[0].files[0],{sha256:sha(tainted),size_bytes:tainted.length});assert.throws(()=>render(withShowcase(g),base,{root,policy:approve(withShowcase(g))}),/Prohibited PNG metadata "eXIf"/);write(g.assets[0].files[0].path,files.png);});
 test('every published file is approved, and every approval binds all of them',()=>{
  const d=withShowcase(showcase(),d=>{d.products[3].platforms[1]=release;}),policy=approve(d),pages=render(d,base,{root,policy});
  assert.deepEqual(Object.keys(policy).sort(),['published','runline/macos','timerline/showcase']);
  for(const file of PUBLISHED_FILES){
   const page=PAGES.includes(file),changed=page?{...pages,[file]:'changed'}:pages,kept=page?null:readFileSync(join(root,file));if(!page)write(file,'changed');
   assert.throws(()=>checkApprovals(d,{root,pages:changed,policy}),new RegExp(`Published file is not approved: ${file.replaceAll('.','\\.')}$`),file);
   // Approving the file alone is not enough: each activation has to be approved again.
   const {published,digests}=required(d,{root,pages:changed});
   assert.throws(()=>checkApprovals(d,{root,pages:changed,policy:{...policy,published}}),/does not bind exact content/,file);
   for(const key of Object.keys(digests))assert.notEqual(digests[key],policy[key].sha256,`${file} ${key}`);
   if(!page)write(file,kept);
  }
  const kept=readFileSync(join(root,'icon.png'));rmSync(join(root,'icon.png'));assert.throws(()=>check(d,policy),/missing or not a regular file: icon\.png/);write('icon.png',kept);check(d,policy);
 });
 // Approved copies of every page are on disk here, so a missing page cannot pass by being read from there.
 test('generated pages must be exactly the published pages',()=>{
  const d=withShowcase(showcase()),policy=approve(d),pages=render(d,base,{root,policy}),run=pages=>[()=>checkApprovals(d,{root,pages,policy}),()=>required(d,{root,pages})];
  for(const [path,html] of Object.entries(pages))write(path,html);
  for(const f of [...run(pages),...run(undefined)])f();
  for(const f of run({}))assert.throws(f,/Unexpected or missing published page/);
  for(const extra of ['unreviewed/index.html','dashboard/index.html','icon.png','timerline-ios-privacy.html'])for(const f of run({...pages,[extra]:pages['index.html']}))assert.throws(f,/Unexpected or missing published page/,extra);
  for(const path of PAGES){
   const {[path]:gone,...rest}=pages;
   for(const f of [...run(rest),...run({...rest,[`renamed/${path}`]:gone})])assert.throws(f,/Unexpected or missing published page/,path);
   for(const f of run({...pages,[path]:undefined}))assert.throws(f,undefined,path);
  }
  // Media is hashed whichever check is called.
  const media=d.products[0].showcase.assets[0].files[0].path;write(media,'changed');
  for(const f of run(pages))assert.throws(f,/Published media is not approved/);write(media,files.png);
 });
 test('published pages that no activation covers are rejected',()=>{
  rmSync(join(root,'assets/portfolio-media'),{recursive:true});
  const policy=approve(fixture);for(const [path,html] of Object.entries(render(fixture,base,{root,policy})))write(path,html);
  write('.nojekyll','');write('scripts/portfolio-content.json',JSON.stringify(fixture));
  assert.throws(()=>checkPublished(root,policy),/No approval covers the published pages/);
  write('scripts/portfolio-content.json',JSON.stringify(rel));for(const [path,html] of Object.entries(render(rel,base,{root,policy:relPolicy})))write(path,html);checkPublished(root,relPolicy);
 });
 // Chrome loads a file, runs code or leaves the page for nearly all of these.
 test('page and stylesheet features outside the allowed list are rejected',()=>{
  const d=withShowcase(showcase());for(const f of ['x.css','x.png'])write(f,Buffer.from('x'));
  const page=html=>()=>requiredApprovals(d,base.replace('<h1>',()=>html+'<h1>'),{root});
  page('<img src="icon.png" alt="a &gt; b">')();
  for(const html of ['<link rel="stylesheet"href="/x.css">','<link/rel="stylesheet"/href="/x.css">','<img/src="/x.png">','<img alt="a > b" src="/x.png">','<!--><link rel="stylesheet" href="/x.css"><!-- -->','<!-- a --!><link rel="stylesheet" href="/x.css"><!-- -->','<!-- note -->',
   '<svg><use href="/x.svg#t"></use></svg>','<svg><image href="/x.png"/></svg>','<svg><image xlink:href="/x.png"/></svg>','<table background="/x.png"></table>','<body background="/x.png">','<meta http-equiv="refresh" content="0;URL=/x.html">','<img src="/x.png" onload="fetch(\'/x.txt\')">','<img src="/x.png?&sol;..&sol;y.png">',
   '<script>x</script>','<SCRIPT src=x.js></SCRIPT>','<base href="https://example.com/">','<iframe src="x.html"></iframe>','<object data="x"></object>','<embed src="x">','<template><img src="x.png"></template>','<noscript></noscript>','<x-y></x-y>','<?x?>','<![CDATA[x]]>',
   '<img src=/x.png>',"<img src='/x.png'>",'<IMG src="/x.png">','<img SRC="/x.png">','<img src="/x.png" src="/y.png">','<img srcset="/x.png 1x">','<p style="background:url(x.png)">x</p>','</p class="x">','a < b','a > b','<link rel="preload" href="/x.css">','<link rel="stylesheet" href="/x.png">','<link rel="stylesheet" href="/x.CSS">','<link rel="stylesheet">','<link rel="STYLESHEET" href="/x.css">','<meta charset="utf-16">','<meta name="referrer" content="x">','<a href="javascript:alert(1)">x</a>','<a href="data:text/html,x">x</a>','<p>&nbsp;</p>','<p>&#104;</p>',
   '<style><!-- --></style>','<style>p{}'])assert.throws(page(html),/Page content is not allowed: .* in lifeline\.html/,html);
  for(const ref of ['https://example.com/x.png','//example.com/x.png','data:image/png;base64,AAAA','../x.png','/a/../x.png','x.png?v=1','x.png#a','x%2epng','x.png ','','/','\\x.png'])assert.throws(page(`<img src="${ref}">`),/Page content is not allowed: file address/,ref);
  assert.throws(page('<source srcset="https://example.com/y.png 2w">'),/file address/);
  // Well-formed, and the files exist, but nobody approved them.
  for(const html of ['<link rel="icon" href="/x.png">','<link rel="stylesheet" href="/x.css">','<img src="x.png" alt="x">','<picture><source srcset="icon.png 1w, /x.png 2w"></picture>','<video controls poster="x.png"></video>','<video><source src="x.png"></video>','<video><track src="x.png"></video>','<img src="missing.png">'])assert.throws(page(html),/Page loads a file that is not approved: \S+ in lifeline\.html/,html);
  // Allowed names on the wrong element, or used twice, even when the file is approved.
  for(const html of ['<meta name="refresh" content="0;url=/x">','<meta name="viewport" href="/icon.png">','<link rel="preload" href="icon.png">','<link rel="icon" href="icon.png" src="icon.png">','<link rel="icon" rel="stylesheet" href="icon.png">','<img src="icon.png" src="icon.png">','<img src="icon.png" poster="icon.png">','<p src="icon.png">x</p>','<a href="/" rel="stylesheet">x</a>','<a href="/" href="/x">x</a>','<source href="icon.png">','<body class="x">'])assert.throws(page(html),/Page content is not allowed: .* in lifeline\.html/,html);
  const css=['@import "/x.css";','@IMPORT "/x.css";','@\\69mport "/x.css";','@/**/import "/x.css";','@font-face{font-family:x}','@charset "utf-16";','@namespace "x";','a{background:url("/x.png")}','a{background:URL (/x.png)}','a{background:u\\72l("/x.png")}','a{background:ur\\6c ("/x.png")}','a{background:image-set("/x.png" 1x)}','a{background:-webkit-image-set("/x.png" 1x)}','html{cursor:image-set("/x.png" 1x),auto}','a{background:image("/x.png")}','a{background:src("/x.png")}','a{background:cross-fade("/x.png")}','a::after{content:attr(class)}','a{b:element(#x)}'];
  const kept=readFileSync(join(root,'portfolio/style.css')),styled=bytes=>()=>{write('portfolio/style.css',bytes);try{requiredApprovals(d,base,{root});}finally{write('portfolio/style.css',kept);}};
  styled(Buffer.from('@media (min-width:1px){a:not(.b){width:min(1px,var(--c))}}@media(max-width:1px){}'))();
  // "URL (" is not a function call in CSS and loads nothing.
  for(const text of css.filter(x=>!x.includes('URL ('))){assert.throws(styled(Buffer.from(text)),/Stylesheet feature is not allowed: .* in portfolio\/style\.css/,text);assert.throws(page(`<style>${text}</style>`),/Stylesheet feature is not allowed: .* in lifeline\.html/,text);}
  for(const bytes of [Buffer.from('\ufeffa{}'),Buffer.from('a{}','utf16le'),Buffer.from([0xff,0xfe,0x61,0]),Buffer.from([0x61,0x80]),Buffer.from('a{}\x1b$B')])assert.throws(styled(bytes),/not plain UTF-8 text: portfolio\/style\.css/);
 });
 test('Lifeline missing or duplicate preservation marker fails',()=>{assert.throws(()=>render(fixture,'<p>wrong base</p>',{root,policy:{}}));assert.throws(()=>render(fixture,base+'<!-- portfolio-showcase:start -->',{root,policy:{}}));});
 console.log(`PASS: ${tests} portfolio test groups`);
}finally{rmSync(root,{recursive:true,force:true});}
