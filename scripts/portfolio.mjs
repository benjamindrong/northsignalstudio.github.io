import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, lstatSync, realpathSync, readdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEDIA_ROOT, validateShowcase, showcaseCover, showcaseGallery, showcaseImage } from './portfolio-showcase.mjs';
import { approvals } from './portfolio-approvals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EMAIL = 'northsignalstudio@proton.me';
const CONTACT = `mailto:${EMAIL}?subject=North%20Signal%20Studio%20portfolio%20inquiry`;
const TEST_CONTACT = `mailto:${EMAIL}?subject=North%20Signal%20Studio%20test%20access`;
const PRODUCTS = [
  ['timerline',['macos','ios','android']],
  ['myram',['ios','macos','android']],
  ['lifeline',['ios','macos','android']],
  ['runline',['ios','macos','android']],
  ['farmline',['ios','macos','android']],
  ['homepage-dashboard',['macos']]
];
const NAMES={timerline:'Timerline',myram:'MyRAM',lifeline:'Lifeline',runline:'Runline',farmline:'Farmline','homepage-dashboard':'Homepage Dashboard'};
// Product copy renders only with the product's approved showcase. An optional
// `planned` entry is the approved status of a platform that has no availability
// record yet.
const COPY = {
  timerline: {description:'Independent stopwatches and countdown timers.',headline:'Timers that work the way you do.',intro:'See the separate platform availability below.'},
  myram: {description:'Local-first notes that keep important information visible and synchronized.',headline:'Keep important information close.',intro:'MyRAM is designed for local-first note capture and direct device synchronization. See the separate platform availability below. Android synchronization is not ready and Android release is planned.',planned:{android:'Release planned; synchronization not ready'}},
  lifeline: {description:'Private personal health organization.',headline:'Private personal health organization.',intro:'Development and demonstration use synthetic or approved non-production data.'},
  runline: {description:'Event operations and result workflows.',headline:'Keep event operations organized.',intro:'Event workflow demonstrations use fictional entries and results.'},
  farmline: {description:'Offline agricultural reference workflows.',headline:'Agricultural reference workflows.',intro:'The fictional offline-reference demonstration uses non-operational data. This is not operating guidance or a claim of field-use readiness.'},
  'homepage-dashboard': {description:'Project management and development tooling.',headline:'Organize project and development work.',intro:'The demonstration uses synthetic project and ticket data. The public showcase is separate from live internal workspaces.'}
};
// Any other platform without an approved availability record has only these two
// neutral states, chosen from approved showcase coverage. Neither asserts a
// release, a plan or an unavailability.
const UNCONFIRMED={shown:'Demonstration shown; availability not confirmed',none:'Availability not confirmed'};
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
const sha256 = b => createHash('sha256').update(b).digest('hex');
export const digest = x => sha256(canonical(x));
// One condition-bound approval contract for every public activation:
// `<product>/<platform>` availability records, the `myram/sync-pair` record pair
// and `<product>/showcase` media groups. There is no time expiry. An approval
// stays valid only while every listed renewal condition is unchanged, because
// each condition's subject is part of the approved digest:
//   media-content            exact files, hashes, captions, transcripts, alt and public text
//   associated-claims        claim texts, the product's availability records and
//                            the exact published output (publishedFor)
//   build-provenance         private inventory commitment (inventorySha256) or record version
//   privacy-classification   private inventory commitment (privacy and consent review)
//   distribution-eligibility the product's platform states and actions
// Changing any of them changes the digest, so the approval must be renewed.
export const SHOWCASE_CONDITIONS=Object.freeze(['media-content','associated-claims','build-provenance','privacy-classification','distribution-eligibility']);
export const RECORD_CONDITIONS=Object.freeze(['record-content','associated-claims','build-provenance','distribution-eligibility']);
const conditionsFor=key=>key.endsWith('/showcase')?SHOWCASE_CONDITIONS:RECORD_CONDITIONS;
function activationDigest(key,content,published){
  const [product,scope]=key.split('/');const conditions=conditionsFor(key);
  if(scope==='showcase')return digest({key,conditions,content,claimTexts:CLAIMS[product],published});
  const binding=r=>({record:r,claimTexts:r.claims.map(c=>CLAIMS[product][c])});
  return digest({key,conditions,content:Array.isArray(content)?content.map(binding):binding(content),published});
}
const validHash = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
// An activation needs a well-formed policy entry before anything else about it
// is checked. Its digest is compared once the pages it would publish exist.
function granted(key, policy) {
  if (!Object.hasOwn(policy,key)) fail(`No reviewed activation: ${key}`);
  const a=policy[key]; fields(a,['sha256','conditions'],key+' approval');
  if (!Array.isArray(a.conditions)||a.conditions.join('|')!==conditionsFor(key).join('|')) fail(`Approval renewal conditions missing or weakened: ${key}`);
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
// Never expose beta binaries, invite links or contact details in testing text.
const PRIVATE_AUDIENCE=/(?:[a-z][a-z0-9+.-]*:\/\/|www\.|testflight|@|\/Users\/|\/Volumes\/)/i;
// Returns the validated showcases and every activation that needs an approval.
function validate(data,root,grant) {
  fields(data,['schemaVersion','products'],'manifest');if(data.schemaVersion!==2||!Array.isArray(data.products)||data.products.length!==PRODUCTS.length)fail('Unexpected manifest version or product set');
  let size=0;const referenced=new Set(),showcases={},activations=[];
  const activate=(key,content)=>{grant(key);activations.push([key,content]);};
  for(const [i,p] of data.products.entries()){
    const [id,platforms]=PRODUCTS[i];fields(p,['id','platforms','showcase'],'product');if(p.id!==id||!Array.isArray(p.platforms)||p.platforms.length!==platforms.length)fail('Product order or platform set mismatch');
    let assets=new Map();showcases[id]=null;
    if(p.showcase!==null){
      activate(id+'/showcase',{showcase:p.showcase,platforms:p.platforms});
      const v=validateShowcase(root,id,platforms,p.showcase);size+=v.bytes;assets=v.assets;
      for(const path of v.paths){if(referenced.has(path))fail('Duplicate media path');referenced.add(path);}
      showcases[id]=p.showcase;
    }
    for(const [j,r] of p.platforms.entries()){
      if(!isObject(r)||r.id!==platforms[j]||!Object.hasOwn(STATES,r.state))fail('Invalid platform or availability state');
      if(r.state==='planned'){fields(r,['id','state'],'planned');continue;}
      fields(r,['id','state','version','requirements','claims','media','action'],'active');
      if(id==='myram'&&r.id==='android'&&r.state==='public')fail('Android MyRAM public release not approved in initial scope');
      if(id==='myram'&&r.id==='android'&&r.claims?.includes?.('two-way-sync'))fail('Android MyRAM sync claims not eligible');
      str(r.version,'version',100);str(r.requirements,'requirements',500);
      if(!Array.isArray(r.claims)||r.claims.length>3||new Set(r.claims).size!==r.claims.length||r.claims.some(s=>typeof s!=='string'||!Object.hasOwn(CLAIMS[id],s)))fail('Invalid claims');
      activate(id+'/'+r.id,r);
      // Record media can only reference an asset of this product's approved showcase.
      if(r.media!==null&&!(typeof r.media==='string'&&assets.get(r.media)?.platforms.includes(r.id)))fail('Media must reference an approved showcase asset for this platform');
      if(r.state==='public'){
        fields(r.action,['url','checksum'],'public action');const type=publicURL(r.action.url,r.id);
        if((id==='timerline'||id==='myram')&&type==='Download')fail('Official store distribution required for this product');
        if(type==='Download'?!validHash(r.action.checksum):r.action.checksum!==null)fail('Invalid public checksum');
      }else if(r.state==='testing'){
        fields(r.action,['audience'],'testing action');str(r.action.audience,'testing audience',500);
        if(PRIVATE_AUDIENCE.test(r.action.audience))fail('Testing audience must not contain links, invitations or contact details');
      }else if(r.state==='demo'){
        if(r.action!==null||r.media===null||r.claims.length===0)fail('Demo requires verified capability and media, without install action');
      }
    }
  }
  const myram=data.products.find(p=>p.id==='myram'),apple=myram.platforms.slice(0,2);
  if(apple.some(r=>r.claims?.includes('two-way-sync'))){
    const video=r=>typeof r.media==='string'&&showcases.myram?.assets.find(a=>a.id===r.media)?.type==='video';
    if(!apple.every(r=>['testing','public'].includes(r.state)&&r.claims.includes('two-way-sync'))||!apple.some(video))fail('MyRAM sync requires the approved compatible iOS/macOS release or testing pair and demo video');
    activate('myram/sync-pair',apple);
  }
  // Every file under the single media root must belong to an approved showcase.
  const mediaRoot=join(root,MEDIA_ROOT);
  function scan(dir){if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==join(realpathSync(root),dir.slice(root.length+1)))fail('Invalid media directory');for(const n of readdirSync(dir)){const p=join(dir,n),st=lstatSync(p);if(st.isDirectory())scan(p);else if(!st.isFile()||!referenced.has(p.slice(root.length+1)))fail('Unapproved media file: '+p.slice(root.length+1));}}
  let present=true;try{lstatSync(mediaRoot);}catch(err){if(err.code!=='ENOENT')throw err;present=false;}
  if(present)scan(mediaRoot);
  if(size>150_000_000)fail('Media budget exceeded');return {showcases,activations};
}
const e = x => String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const route=(id,home=false)=>id==='lifeline'?(home?'lifeline.html':'/lifeline.html'):`/${id}/`;
function status(r,copy,group){return r.state!=='planned'?STATES[r.state]:copy?.planned?.[r.id]?copy.planned[r.id]:group?.assets.some(a=>a.platforms.includes(r.id))?UNCONFIRMED.shown:UNCONFIRMED.none;}
function platform(r,claims,copy,group){let s=`<section class="platform"><h3>${LABEL[r.id]}</h3><p class="small">${e(status(r,copy,group))}</p>`;if(r.state!=='planned'){
  s+=`<p>Version: ${e(r.version)}</p><p>${e(r.requirements)}</p>`;
  if(r.claims.length)s+=`<ul>${r.claims.map(c=>`<li>${e(claims[c])}</li>`).join('')}</ul>`;
  if(r.state==='public'){const type=publicURL(r.action.url,r.id);s+=`<p><a href="${e(r.action.url)}">${type==='Download'?'Download '+LABEL[r.id]+' installer':'View on '+type}</a></p>`;if(r.action.checksum)s+=`<p class="small">SHA-256: <code>${e(r.action.checksum)}</code></p>`;}
  if(r.state==='testing')s+=`<p>${e(r.action.audience)}</p><p><a href="${TEST_CONTACT}">Request ${LABEL[r.id]} test access</a></p>`;
  const m=r.media&&group.assets.find(a=>a.id===r.media);
  if(m?.type==='video')s+=`<p><a href="#${e(m.id)}">Watch ${LABEL[r.id]} demo</a></p>`;
  if(m?.type==='image')s+=`<figure>${showcaseImage(m)}</figure>`;
}return s+'</section>';}
const contact=()=>`<section id="contact" class="contact"><h2>Discuss a project</h2><p><a href="${CONTACT}">${EMAIL}</a></p><p class="small">For product assistance, see <a href="/support.html">support</a>. Please do not send sensitive personal data or credentials.</p></section>`;
function productIcon(id){return Object.hasOwn(PRODUCT_ICONS,id)?`<img src="/assets/apps/${PRODUCT_ICONS[id]}.png" alt="" width="72" height="72">`:'';}
function page(title,desc,body){return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${e(desc)}"><title>${e(title)}</title><link rel="icon" type="image/png" href="/icon.png"><link rel="stylesheet" href="/assets/studio-theme.css"><link rel="stylesheet" href="/portfolio/style.css"><link rel="stylesheet" href="/portfolio/showcase.css"></head><body><a class="skip" href="#main">Skip to content</a><header><div class="wrap"><nav aria-label="Main navigation"><a class="brand" href="/"><img src="/icon.png" width="36" height="36" alt="">North Signal Studio</a><div class="navlinks"><a href="/#projects">Projects</a><a href="/#approach">Engineering</a><a href="/#contact">Contact</a></div></nav></div></header><main id="main" class="wrap">${body}</main><footer><div class="wrap"><a href="/support.html">Support</a><a href="/privacy.html">Privacy Policy</a><a href="/terms.html">Terms &amp; Conditions</a><a href="/dashboard/">Open Flight Control</a></div></footer></body></html>\n`;}
const card=(p,home,name,copy,group)=>`<article class="card">${showcaseCover(group)}<div class="content"><div class="product-heading">${productIcon(p.id)}<h3>${e(name)}</h3></div>${copy?`<p>${e(copy.description)}</p>`:''}<div class="status">${p.platforms.map(x=>`<div>${LABEL[x.id]} — ${e(status(x,copy,group))}</div>`).join('')}</div><p><a class="details" href="${home}">Explore ${e(name)}</a></p></div></article>`;
const homePage=(featured,more)=>page('North Signal Studio','Independent software development and privacy-conscious applications.',`<section class="hero"><div class="eyebrow">Independent software development</div><h1>Focused software.<br>Built around real needs.</h1><p class="lead">A portfolio of native and cross-platform applications, designed to keep important information close, useful, and under your control.</p><a href="#projects">Explore the projects</a></section><section id="projects" aria-labelledby="featured"><h2 id="featured">Featured projects</h2><div class="grid">${featured}</div><h2>More projects</h2><div class="grid">${more}</div></section><section id="approach"><h2>Engineering approach</h2><p class="lead">Native platform behavior, privacy-conscious design and evidence-based verification.</p></section>${contact()}`);
const productPage=(name,copy,gallery,sections)=>page(`${name} — North Signal Studio`,copy?.description??name,`<p class="breadcrumbs"><a href="/">Projects</a> / ${e(name)}</p><section class="hero"><div class="eyebrow">${e(name)}</div><h1>${e(copy?.headline??name)}</h1>${copy?`<p class="lead">${e(copy.description)}</p><p>${e(copy.intro)}</p>`:''}</section>${gallery}<section aria-labelledby="availability"><h2 id="availability">Availability</h2><div class="platforms">${sections}</div></section>${contact()}`);
const lifelineBlock=(copy,gallery,sections)=>`${START}\n<section aria-labelledby="portfolio-availability"><h2 id="portfolio-availability">Portfolio availability</h2>${copy?`<p>${e(copy.intro)}</p>`:''}${gallery?'<link rel="stylesheet" href="/portfolio/showcase.css">':''}${gallery}${sections}<p><a href="/">Explore the portfolio</a></p></section>\n${END}\n`;
// Everything public about one product: its home card and its page or bounded
// Lifeline block. Without an approved showcase only its name and neutral states
// render.
function productOutput({id,platforms},group,root){
  const copy=group?COPY[id]:null,name=NAMES[id];
  const gallery=showcaseGallery(group,root),sections=platforms.map(r=>platform(r,CLAIMS[id],copy,group)).join('');
  return {card:card({id,platforms},route(id,true),name,copy,group),page:id==='lifeline'?lifelineBlock(copy,gallery,sections):productPage(name,copy,gallery,sections)};
}
const START='<!-- portfolio-showcase:start -->',END='<!-- portfolio-showcase:end -->';
const pagePath=id=>id==='lifeline'?'lifeline.html':`${id}/index.html`;
function assemble(data,showcases,originalLifeline,root){
  const out={},pages=data.products.map(p=>productOutput(p,showcases[p.id],root));
  out['index.html']=homePage(pages.slice(0,2).map(p=>p.card).join(''),pages.slice(2).map(p=>p.card).join(''));
  for(const [i,{id}] of data.products.entries()){
    if(id==='lifeline'){
      const block=pages[i].page;
      const anchor='<p>\n    <a href="index.html">North Signal Studio</a>';
      const starts=originalLifeline.split(START).length-1,ends=originalLifeline.split(END).length-1;
      if(starts!==ends||starts>1)fail('Invalid Lifeline generated block markers');
      let base=originalLifeline;
      if(starts){const a=base.indexOf(START),b=base.indexOf(END,a);if(b<a||base[b+END.length]!=='\n')fail('Malformed Lifeline block');base=base.slice(0,a)+base.slice(b+END.length+1);}
      if(base.split(anchor).length!==2)fail('Lifeline disclosure preservation anchor not unique');
      // No extra newline is inserted outside the bounded generated region.
      out[pagePath(id)]=base.replace(anchor,block+anchor);continue;
    }
    out[pagePath(id)]=pages[i].page;
  }
  return out;
}
// Every local file a published page loads, by path and SHA-256, except approved
// showcase media, which each showcase binds file by file. Whatever could change a
// page without changing bytes bound here fails: scripts, frames, a base URL,
// external files, and files loaded by a stylesheet.
function loadedFiles(path,html,root){
  const files={},refs=[];
  if(/<(?:script|base|i?frame|object|embed)\b/i.test(html))fail(`Published page has an element that cannot be approved: ${path}`);
  for(const [tag] of html.replace(/<!--[\s\S]*?-->/g,'').matchAll(/<[a-z][^>]*>/gi))for(const [,name,a,b,c] of tag.matchAll(/\s([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)){
    const value=a??b??c,attribute=name.toLowerCase();
    if(attribute==='srcset')refs.push(...value.split(',').map(x=>x.trim().split(/\s+/)[0]));
    else if(['src','poster'].includes(attribute)||(attribute==='href'&&/^<link\b/i.test(tag)))refs.push(value);
  }
  const noNested=(where,text)=>{if(/@import|url\s*\(/i.test(text))fail(`Stylesheet loads another file: ${where}`);};
  noNested(path,html);
  for(const ref of refs){
    const url=new URL(ref,'https://site.invalid/'+path);
    if(url.origin!=='https://site.invalid')fail(`Published page loads an external file: ${path}`);
    const file=decodeURIComponent(url.pathname).slice(1);if(file.startsWith(MEDIA_ROOT+'/')||Object.hasOwn(files,file))continue;
    let real;try{real=lstatSync(join(root,file)).isFile()&&realpathSync(join(root,file));}catch{real=null;}
    if(real!==join(realpathSync(root),file))fail(`Published page loads a missing or nonregular file: ${file}`);
    const bytes=readFileSync(real);
    if(file.endsWith('.css'))noNested(file,bytes.toString('utf8'));
    files[file]=sha256(bytes);
  }
  return files;
}
// What one product's approvals bind, as published bytes: its whole page, the
// whole home page, any page whose product has no approval of its own, and every
// file those pages load. Every published page is therefore bound by an approval,
// however its text got there: copy, template, page assembly, stylesheet or the
// hand-written part of lifeline.html.
function publishedFor(product,out,approvedProducts,root){
  const bound={};
  for(const [path,html] of Object.entries(out)){
    const owner=PRODUCTS.map(([id])=>id).find(id=>pagePath(id)===path);
    if(owner&&owner!==product&&approvedProducts.has(owner))continue;
    Object.assign(bound,{[path]:sha256(html)},loadedFiles(path,html,root));
  }
  return bound;
}
function build(data,originalLifeline,root,grant){
  const {showcases,activations}=validate(data,root,grant);
  const out=assemble(data,showcases,originalLifeline,root),approvedProducts=new Set(activations.map(([key])=>key.split('/')[0]));
  return {out,digests:Object.fromEntries(activations.map(([key,content])=>[key,activationDigest(key,content,publishedFor(key.split('/')[0],out,approvedProducts,root))]))};
}
// The only way to get pages: every activation's approval must match them exactly.
export function render(data,originalLifeline,{root=ROOT,policy=approvals}={}){
  const {out,digests}=build(data,originalLifeline,root,key=>granted(key,policy));
  for(const [key,sha] of Object.entries(digests))if(policy[key].sha256!==sha)fail(`Approval does not bind exact content: ${key}`);
  return out;
}
// The digest each activation would need. For review only: it approves nothing.
export const requiredDigests=(data,originalLifeline,{root=ROOT}={})=>build(data,originalLifeline,root,()=>{}).digests;
function main(){
  const args=process.argv.slice(2);if(args.length!==1||!['--write','--check','--digests'].includes(args[0]))fail('Usage: node scripts/portfolio.mjs --write|--check|--digests');
  const data=JSON.parse(readFileSync(join(ROOT,'scripts/portfolio-content.json'),'utf8')),lifeline=readFileSync(join(ROOT,'lifeline.html'),'utf8');
  if(args[0]==='--digests'){for(const [key,sha] of Object.entries(requiredDigests(data,lifeline)))console.log(`${sha}  ${key}${approvals[key]?.sha256===sha?'':'  (not approved)'}`);return;}
  const output=render(data,lifeline);
  for(const [path,content] of Object.entries(output)){const target=join(ROOT,path);if(args[0]==='--write'){mkdirSync(dirname(target),{recursive:true});writeFileSync(target,content);}else if(readFileSync(target,'utf8')!==content)fail(`Generated page stale: ${path}`);}
  console.log(`PASS: ${Object.keys(output).length} portfolio pages ${args[0]}`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
