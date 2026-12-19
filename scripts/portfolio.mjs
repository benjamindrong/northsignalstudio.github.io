import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, lstatSync, realpathSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShowcase, showcaseCover, showcaseGallery } from './portfolio-showcase.mjs';
import { approvals } from './portfolio-approvals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EMAIL = 'northsignalstudio@proton.me';
const CONTACT = `mailto:${EMAIL}?subject=North%20Signal%20Studio%20portfolio%20inquiry`;
const TEST_CONTACT = `mailto:${EMAIL}?subject=North%20Signal%20Studio%20test%20access`;
const PRODUCTS = [
  ['timerline','Timerline','Independent stopwatches and countdown timers.','Timers that work the way you do.','Each Timerline platform is released independently after its release requirements are met.',['macos','ios','android']],
  ['myram','MyRAM','Local-first notes that keep important information visible and synchronized.','Keep important information close.','MyRAM is designed for local-first note capture and direct device synchronization. See the separate platform availability below. Android synchronization is not ready and Android release is planned.',['ios','macos','android']],
  ['lifeline','Lifeline','Private personal health organization.','Private personal health organization.','Development and demonstration use synthetic or approved non-production data.',['ios','macos','android']],
  ['runline','Runline','Event operations and result workflows.','Keep event operations organized.','Event workflow demonstrations use fictional entries and results.',['ios','macos','android']],
  ['farmline','Farmline','Offline agricultural reference workflows.','Agricultural reference workflows.','The fictional offline-reference demonstration uses non-operational data. This is not operating guidance or a claim of field-use readiness.',['ios','macos','android']],
  ['homepage-dashboard','Homepage Dashboard','Project management and development tooling.','Organize project and development work.','The demonstration uses synthetic project and ticket data. The public showcase is separate from live internal workspaces.',['macos']]
];
const PRODUCT_ICONS = Object.freeze({timerline:'timerline',myram:'myram',lifeline:'lifeline','homepage-dashboard':'homepage-dashboard'});
const LABEL = {macos:'macOS',ios:'iOS',android:'Android',showcase:'Showcase'};
const CLAIMS = {
  timerline: {named:'Named independent stopwatches and countdown timers.',display:'Digital and analog timer displays.',restore:'Timer state restoration across app lifecycle changes.',alarm:'Native timer alarm behavior.'},
  myram: {notes:'Note capture and editing.',pins:'Pinned Highlights.',attachments:'Picture attachments.',ocr:'Text extraction from pictures.', 'two-way-sync':'Demonstrated bidirectional synchronization between iOS and macOS.'},
  lifeline: {synthetic:'Medication and action organization demonstrated using synthetic data.'},
  runline: {event:'Fictional event entries and result workflow.',display:'Event display workflow.'},
  farmline: {reference:'Fictional offline reference workflow; not operating guidance.'},
  'homepage-dashboard': {tickets:'Synthetic project and ticket lifecycle.',exchange:'Reviewed native JSON import and export using synthetic tickets.',history:'Activity history demonstrated with synthetic records.'}
};
const STATES = {planned:'Not available yet',public:'Public release',testing:'Restricted testing',demo:'Demonstration'};
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const fail = msg => { throw new Error(msg); };
function fields(x, names, where) {
  if (!isObject(x) || Object.keys(x).sort().join('|') !== [...names].sort().join('|')) fail(`Unexpected or missing fields: ${where}`);
}
function str(x, where, max=1000) {
  if (typeof x !== 'string' || !x.trim() || x.length>max || /[\u0000-\u001f\u007f]/u.test(x)) fail(`Invalid text: ${where}`);
}
function canonical(x) {
  if (Array.isArray(x)) return '['+x.map(canonical).join(',')+']';
  if (isObject(x)) return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
export const digest = x => createHash('sha256').update(canonical(x)).digest('hex');
export function activationDigest(key,record){
  const product=key.split('/')[0];
  const binding=r=>({record:r,claimTexts:r.claims.map(c=>CLAIMS[product][c])});
  return digest({key,content:Array.isArray(record)?record.map(binding):binding(record)});
}
const sha = b => createHash('sha256').update(b).digest('hex');
const validHash = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
function approved(key, record, policy, now) {
  if (!Object.hasOwn(policy,key)) fail(`No reviewed activation: ${key}`);
  const a=policy[key]; fields(a,['sha256','expiresAt'],key+' approval');
  if (!validHash(a.sha256)||a.sha256!==activationDigest(key,record)) fail(`Approval does not bind exact content: ${key}`);
  if (typeof a.expiresAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(a.expiresAt)||!Number.isFinite(Date.parse(a.expiresAt))||new Date(a.expiresAt).toISOString().replace('.000Z','Z')!==a.expiresAt||Date.parse(a.expiresAt)<=now) fail(`Expired or invalid approval: ${key}`);
}
function publicURL(s, platform) {
  str(s,'distribution URL',500);
  let u; try {u=new URL(s);} catch {fail('Invalid distribution URL');}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.href!==s) fail('Noncanonical or unsafe distribution URL');
  if((platform==='ios'||platform==='macos')&&u.hostname==='apps.apple.com'&&/^\/(?:[a-z]{2}\/)?app\/(?:[a-zA-Z0-9-]+\/)?id\d+$/.test(u.pathname)&&!u.search) return 'App Store';
  if(platform==='android'&&u.hostname==='play.google.com'&&u.pathname==='/store/apps/details'&&/^\?id=[a-zA-Z][a-zA-Z0-9_.]+$/.test(u.search)) return 'Google Play';
  // Direct installers need a separate approved distribution repository and an
  // exact URL in the reviewed digest; private product repositories are forbidden.
  if ((platform==='macos'||platform==='android')&&u.hostname==='github.com'&&/^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+-releases\/releases\/download\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.(dmg|pkg|apk)$/.test(u.pathname)&&!u.search&&((platform==='macos'&&/\.(dmg|pkg)$/.test(u.pathname))||(platform==='android'&&u.pathname.endsWith('.apk')))) return 'Download';
  fail('Unapproved distribution URL shape');
}
function asset(root, product, path, hash, ext, limit) {
  if(typeof path!=='string'||!new RegExp(`^portfolio/media/${product}/[a-zA-Z0-9_-]+\\.${ext}$`).test(path)||!validHash(hash)) fail('Invalid media identity');
  const target=join(root,path);
  if(!existsSync(target)||!lstatSync(target).isFile()||realpathSync(target)!==join(realpathSync(root),path)) fail(`Missing or nonregular asset: ${path}`);
  const size=lstatSync(target).size;
  if(size<=0||size>limit) fail(`Invalid asset size: ${path}`);
  const b=readFileSync(target);if(sha(b)!==hash)fail(`Asset digest mismatch: ${path}`);
  if(ext==='png'&&!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) fail('Invalid PNG signature');
  if(ext==='mp4'&&b.toString('ascii',4,8)!=='ftyp') fail('Invalid MP4 signature');
  if(ext==='vtt'&&!/^WEBVTT(?:[\r\n ]|$)/.test(b.toString('utf8'))) fail('Invalid WebVTT');
  return size;
}
function media(root,product,m) {
  if(m===null)return 0;
  if(!isObject(m))fail('Invalid media');
  if(m.kind==='image'){
    fields(m,['kind','path','sha256','alt','width','height'],'image');str(m.alt,'alt text',300);
    for(const n of [m.width,m.height])if(!Number.isSafeInteger(n)||n<1||n>10000)fail('Invalid dimensions');
    const size=asset(root,product,m.path,m.sha256,'png',5_000_000);
    const b=readFileSync(join(root,m.path));if(b.length<24||b.toString('ascii',12,16)!=='IHDR'||b.readUInt32BE(16)!==m.width||b.readUInt32BE(20)!==m.height)fail('PNG dimensions mismatch');return size;
  }
  if(m.kind==='video'){
    fields(m,['kind','path','sha256','captions','captionsSha256','poster','posterSha256','transcript','width','height'],'video');str(m.transcript,'transcript',10000);
    for(const n of [m.width,m.height])if(!Number.isSafeInteger(n)||n<1||n>10000)fail('Invalid dimensions');
    const size=asset(root,product,m.path,m.sha256,'mp4',20_000_000)+asset(root,product,m.captions,m.captionsSha256,'vtt',200_000)+asset(root,product,m.poster,m.posterSha256,'png',5_000_000);
    const b=readFileSync(join(root,m.poster));if(b.length<24||b.toString('ascii',12,16)!=='IHDR'||b.readUInt32BE(16)!==m.width||b.readUInt32BE(20)!==m.height)fail('Poster dimensions mismatch');return size;
  }
  fail('Unknown media kind');
}
export function validate(data,{root=ROOT,policy=approvals,now=Date.now()}={}) {
  fields(data,['schemaVersion','products'],'manifest');if(data.schemaVersion!==1||!Array.isArray(data.products)||data.products.length!==PRODUCTS.length)fail('Unexpected manifest version or product set');
  let size=0;const referenced=new Set();
  for(const [i,p] of data.products.entries()){
    const [id,,,,,platforms]=PRODUCTS[i];fields(p,['id','platforms'],'product');if(p.id!==id||!Array.isArray(p.platforms)||p.platforms.length!==platforms.length)fail('Product order or platform set mismatch');
    for(const [j,r] of p.platforms.entries()){
      if(!isObject(r)||r.id!==platforms[j]||!Object.hasOwn(STATES,r.state))fail('Invalid platform or availability state');
      if(r.state==='planned'){fields(r,['id','state'],'planned');continue;}
      fields(r,['id','state','version','requirements','claims','media','action'],'active');
      if(id==='myram'&&r.id==='android'&&r.state==='public')fail('Android MyRAM public release not approved in initial scope');
      if(id==='myram'&&r.id==='android'&&r.claims?.includes?.('two-way-sync'))fail('Android MyRAM sync claims not eligible');
      str(r.version,'version',100);str(r.requirements,'requirements',500);
      if(!Array.isArray(r.claims)||r.claims.length>3||new Set(r.claims).size!==r.claims.length||r.claims.some(s=>typeof s!=='string'||!Object.hasOwn(CLAIMS[id],s)))fail('Invalid claims');
      approved(id+'/'+r.id,r,policy,now);
      size+=media(root,id,r.media);
      if(r.media){for(const path of [r.media.path,r.media.captions,r.media.poster].filter(Boolean))referenced.add(path);}
      if(r.state==='public'){
        fields(r.action,['url','checksum'],'public action');const type=publicURL(r.action.url,r.id);
        if((id==='timerline'||id==='myram')&&type==='Download')fail('Official store distribution required for this product');
        if(type==='Download'?!validHash(r.action.checksum):r.action.checksum!==null)fail('Invalid public checksum');
      }else if(r.state==='testing'){
        fields(r.action,['audience'],'testing action');str(r.action.audience,'testing audience',500);
        // Never expose beta binaries or unrestricted invite links. Contact only.
      }else if(r.state==='demo'){
        if(r.action!==null||r.media===null||r.claims.length===0)fail('Demo requires verified capability and media, without install action');
      }
    }
  }
  const apple=data.products.find(p=>p.id==='myram').platforms.slice(0,2);
  if(apple.some(r=>r.claims?.includes('two-way-sync'))){
    if(!apple.every(r=>['testing','public'].includes(r.state)&&r.claims.includes('two-way-sync'))||!apple.some(r=>r.media?.kind==='video'))fail('MyRAM sync requires the approved compatible iOS/macOS release or testing pair and demo video');
    approved('myram/sync-pair',apple,policy,now);
  }
  const mediaRoot=join(root,'portfolio/media');
  function scan(dir){if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==join(realpathSync(root),dir.slice(root.length+1)))fail('Invalid media directory');for(const n of readdirSync(dir)){const p=join(dir,n),st=lstatSync(p);if(st.isDirectory())scan(p);else if(!st.isFile()||!referenced.has(p.slice(root.length+1)))fail('Unapproved media file');}}
  try{lstatSync(mediaRoot);scan(mediaRoot);}catch(err){if(err.code!=='ENOENT'||existsSync(mediaRoot))throw err;}
  if(size>150_000_000)fail('Media budget exceeded');return data;
}
const e = x => String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const route=(id,home=false)=>id==='lifeline'?(home?'lifeline.html':'/lifeline.html'):`/${id}/`;
const img=(m)=>`<img src="/${e(m.path)}" alt="${e(m.alt)}" width="${m.width}" height="${m.height}" loading="lazy" style="max-width:100%;height:auto">`;
function showMedia(m,id){if(!m)return '';if(m.kind==='image')return `<figure>${img(m)}</figure>`;
return `<figure id="${id}-demo"><video controls preload="none" width="${m.width}" height="${m.height}" poster="/${e(m.poster)}" style="max-width:100%;height:auto"><source src="/${e(m.path)}" type="video/mp4"><track kind="captions" src="/${e(m.captions)}" srclang="en" label="English" default>Your browser does not support video.</video><figcaption><details><summary>Video transcript</summary><p>${e(m.transcript)}</p></details></figcaption></figure>`;}
function status(id,r,showcase){if(r.state!=='planned')return STATES[r.state];if(showcase){if(id==='timerline')return r.id==='android'?'Google Play release not confirmed':'App Store release pending';if(id==='myram'&&r.id==='ios')return 'Private beta · invitation-only TestFlight';if(showcase[id].assets.some(a=>a.platform===LABEL[r.id]||(a.platform==='iPhone + Mac'&&r.id==='macos')))return 'Demonstration only';if(id!=='myram')return 'Not available';}if(id==='myram'&&r.id==='android')return 'Release planned; synchronization not ready';if(id==='myram')return 'Release and testing availability not confirmed';if(id==='timerline')return 'Release availability not confirmed';return 'Demonstration planned';}
function platform(id,r,showcase){let s=`<section class="platform"><h3>${LABEL[r.id]}</h3><p class="small">${e(status(id,r,showcase))}</p>`;if(r.state!=='planned'){
  s+=`<p>Version: ${e(r.version)}</p><p>${e(r.requirements)}</p>`;
  if(r.claims.length)s+=`<ul>${r.claims.map(c=>`<li>${e(CLAIMS[id][c])}</li>`).join('')}</ul>`;
  if(r.state==='public'){const type=publicURL(r.action.url,r.id);s+=`<p><a href="${e(r.action.url)}">${type==='Download'?'Download '+LABEL[r.id]+' installer':'View on '+type}</a></p>`;if(r.action.checksum)s+=`<p class="small">SHA-256: <code>${e(r.action.checksum)}</code></p>`;}
  if(r.state==='testing')s+=`<p>${e(r.action.audience)}</p><p><a href="${TEST_CONTACT}">Request ${LABEL[r.id]} test access</a></p>`;
  if(r.media?.kind==='video')s+=`<p><a href="#${r.id}-demo">Watch ${LABEL[r.id]} demo</a></p>`;
  s+=showMedia(r.media,r.id);
}return s+'</section>';}
const contact=()=>`<section id="contact" class="contact"><h2>Discuss a project</h2><p><a href="${CONTACT}">${EMAIL}</a></p><p class="small">For product assistance, see <a href="/support.html">support</a>. Please do not send sensitive personal data or credentials.</p></section>`;
function productIcon(id){return Object.hasOwn(PRODUCT_ICONS,id)?`<img src="/assets/apps/${PRODUCT_ICONS[id]}.png" alt="" width="72" height="72">`:'';}
function page(title,desc,body){return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${e(desc)}"><title>${e(title)}</title><link rel="icon" type="image/png" href="/icon.png"><link rel="stylesheet" href="/assets/studio-theme.css"><link rel="stylesheet" href="/portfolio/style.css"><link rel="stylesheet" href="/portfolio/showcase.css"></head><body><a class="skip" href="#main">Skip to content</a><header><div class="wrap"><nav aria-label="Main navigation"><a class="brand" href="/"><img src="/icon.png" width="36" height="36" alt="">North Signal Studio</a><div class="navlinks"><a href="/#projects">Projects</a><a href="/#approach">Engineering</a><a href="/#contact">Contact</a></div></nav></div></header><main id="main" class="wrap">${body}</main><footer><div class="wrap"><a href="/support.html">Support</a><a href="/privacy.html">Privacy Policy</a><a href="/terms.html">Terms &amp; Conditions</a><a href="/dashboard/">Open Flight Control</a></div></footer></body></html>\n`;}
const START='<!-- portfolio-showcase:start -->',END='<!-- portfolio-showcase:end -->';
export function render(data,originalLifeline,options={}){
  validate(data,options);const out={};const showcase=options.showcase;const gallery=id=>showcaseGallery(showcase?.[id],options.root??ROOT);
  function card(p,i){const [id,name,desc]=PRODUCTS[i];const r=p.platforms;const m=r.find(x=>x.media)?.media;const visual=showcase?.[id]?showcaseCover(showcase[id]):m?(m.kind==='image'?img(m):`<img src="/${e(m.poster)}" alt="${e(name)} demo video poster" width="${m.width}" height="${m.height}" loading="lazy">`):'';return `<article class="card">${visual}<div class="content"><div class="product-heading">${productIcon(id)}<h3>${name}</h3></div><p>${e(desc)}</p><div class="status">${r.map(x=>`<div>${LABEL[x.id]} — ${e(status(id,x,showcase))}</div>`).join('')}</div><p><a class="details" href="${route(id,true)}">Explore ${name}</a></p></div></article>`;}
  out['index.html']=page('North Signal Studio','Independent software development and privacy-conscious applications.',`<section class="hero"><div class="eyebrow">Independent software development</div><h1>Focused software.<br>Built around real needs.</h1><p class="lead">A portfolio of native and cross-platform applications, designed to keep important information close, useful, and under your control.</p><a href="#projects">Explore the projects</a></section><section id="projects" aria-labelledby="featured"><h2 id="featured">Featured projects</h2><div class="grid">${data.products.slice(0,2).map(card).join('')}</div><h2>More projects</h2><div class="grid">${data.products.slice(2).map((p,i)=>card(p,i+2)).join('')}</div></section><section id="approach"><h2>Engineering approach</h2><p class="lead">Native platform behavior, privacy-conscious design and evidence-based verification.</p></section>${contact()}`);
  for(const [i,p] of data.products.entries()){
    const [id,name,desc,title,intro]=PRODUCTS[i];const sections=p.platforms.map(r=>platform(id,r,showcase)).join('');
    if(id==='lifeline'){
      const block=`${START}\n<section aria-labelledby="portfolio-availability"><h2 id="portfolio-availability">Portfolio availability</h2><p>${e(intro)}</p>${showcase?'<link rel="stylesheet" href="/portfolio/showcase.css">':''}${gallery(id)}${sections}<p><a href="/">Explore the portfolio</a></p></section>\n${END}\n`;
      const anchor='<p>\n    <a href="index.html">North Signal Studio</a>';
      const starts=originalLifeline.split(START).length-1,ends=originalLifeline.split(END).length-1;
      if(starts!==ends||starts>1)fail('Invalid Lifeline generated block markers');
      let base=originalLifeline;
      if(starts){const a=base.indexOf(START),b=base.indexOf(END,a);if(b<a||base[b+END.length]!=='\n')fail('Malformed Lifeline block');base=base.slice(0,a)+base.slice(b+END.length+1);}
      if(base.split(anchor).length!==2)fail('Lifeline disclosure preservation anchor not unique');
      // No extra newline is inserted outside the bounded generated region.
      out['lifeline.html']=base.replace(anchor,block+anchor);continue;
    }
    out[`${id}/index.html`]=page(`${name} — North Signal Studio`,desc,`<p class="breadcrumbs"><a href="/">Projects</a> / ${name}</p><section class="hero"><div class="eyebrow">${name}</div><h1>${e(title)}</h1><p class="lead">${e(desc)}</p><p>${e(intro)}</p></section>${gallery(id)}<section aria-labelledby="availability"><h2 id="availability">Availability</h2><div class="platforms">${sections}</div>${showcase&&id==='myram'?'<p>Private beta access is invitation-only and subject to eligibility. <a href="mailto:northsignalstudio@proton.me?subject=MyRAM%20beta%20access">Request Beta Access</a></p>':''}</section>${contact()}`);
  }
  return out;
}
function main(){const args=process.argv.slice(2);if(args.length!==1||!['--write','--check'].includes(args[0]))fail('Usage: node scripts/portfolio.mjs --write|--check');const data=JSON.parse(readFileSync(join(ROOT,'scripts/portfolio-content.json'),'utf8'));const output=render(data,readFileSync(join(ROOT,'lifeline.html'),'utf8'),{showcase:loadShowcase(ROOT)});for(const [path,content] of Object.entries(output)){const target=join(ROOT,path);if(args[0]==='--write'){mkdirSync(dirname(target),{recursive:true});writeFileSync(target,content);}else if(readFileSync(target,'utf8')!==content)fail(`Generated page stale: ${path}`);}console.log(`PASS: ${Object.keys(output).length} portfolio pages ${args[0]}`);}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
