// The approval check for the published portfolio pages. It works from finished
// page files and knows nothing about how they were made: it never calls the
// generator, so text added at any point while pages are generated or written is
// in the bytes compared here.
//
// It covers the seven portfolio pages and every file they load. Other pages of
// the site (dashboard, support, legal pages) are not part of this approval.
//
// CLI: node scripts/portfolio-published.mjs   checks the files in this checkout
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvals } from './portfolio-approvals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MEDIA = 'assets/portfolio-media/';
const fail = msg => { throw new Error(msg); };
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const sha256 = b => createHash('sha256').update(b).digest('hex');
export const validHash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);

export const PRODUCTS = [
  ['timerline',['macos','ios','android']],
  ['myram',['ios','macos','android']],
  ['lifeline',['ios','macos','android']],
  ['runline',['ios','macos','android']],
  ['farmline',['ios','macos','android']],
  ['homepage-dashboard',['macos']]
];
export const CLAIMS = {
  timerline: {named:'Named independent stopwatches and countdown timers.',display:'Digital and analog timer displays.',restore:'Timer state restoration across app lifecycle changes.',alarm:'Native timer alarm behavior.'},
  myram: {notes:'Note capture and editing.',pins:'Pinned Highlights.',attachments:'Picture attachments.',ocr:'Text extraction from pictures.', 'two-way-sync':'Demonstrated bidirectional synchronization between iOS and macOS.'},
  lifeline: {synthetic:'Medication and action organization demonstrated using synthetic data.'},
  runline: {event:'Fictional event entries and result workflow.',display:'Event display workflow.'},
  farmline: {reference:'Fictional offline reference workflow; not operating guidance.'},
  'homepage-dashboard': {tickets:'Synthetic project and ticket lifecycle.',exchange:'Reviewed native JSON import and export using synthetic tickets.',history:'Activity history demonstrated with synthetic records.'}
};
export const pagePath = id => id === 'lifeline' ? 'lifeline.html' : `${id}/index.html`;
export const PAGES = Object.freeze(['index.html', ...PRODUCTS.map(([id]) => pagePath(id))]);

function canonical(x) {
  if (Array.isArray(x)) return '['+x.map(canonical).join(',')+']';
  if (isObject(x)) return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
export const digest = x => sha256(canonical(x));
// One condition-bound approval contract for every public activation:
// `<product>/<platform>` availability records, the `myram/sync-pair` record pair
// and `<product>/showcase` media groups. There is no time expiry. An approval
// stays valid only while every listed renewal condition is unchanged, because
// each condition's subject is part of the approved digest:
//   media-content            exact files, hashes, captions, transcripts, alt and public text
//   associated-claims        claim texts, the product's availability records and
//                            the exact published files (boundFiles)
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
// An activation needs a well-formed policy entry before anything else about it
// is checked. Its digest is compared once the pages it would publish exist.
export function granted(key, policy) {
  if (!Object.hasOwn(policy, key)) fail(`No reviewed activation: ${key}`);
  const a = policy[key];
  if (!isObject(a) || Object.keys(a).sort().join('|') !== 'conditions|sha256') fail(`Unexpected or missing fields: ${key} approval`);
  if (!Array.isArray(a.conditions) || a.conditions.join('|') !== conditionsFor(key).join('|')) fail(`Approval renewal conditions missing or weakened: ${key}`);
}

// --- What a page may contain -------------------------------------------------
// Pages and stylesheets are read with a strict grammar that accepts only what
// they use today. Anything else is rejected, not ignored: a browser accepts far
// more ways to load a file than a scanner can list, so an unknown construct must
// never be mistaken for one that loads nothing. Add to these lists only with a
// rule for any file the addition can load.
const TAGS = {
  html: ['lang'], head: [], meta: ['charset', 'name', 'content'], title: [], link: ['rel', 'type', 'href'], style: [], body: [],
  a: ['class', 'href', 'aria-label'], header: [], nav: ['aria-label'], main: ['id', 'class'], footer: [], section: ['id', 'class', 'aria-labelledby'], article: ['class'], div: ['class'],
  h1: [], h2: ['id'], h3: [], p: ['class'], br: [], strong: [], code: [], ul: [], li: [], figure: ['class', 'id'], figcaption: [], details: [], summary: [],
  picture: [], img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'], source: ['type', 'src', 'srcset', 'sizes'],
  video: ['controls', 'playsinline', 'preload', 'width', 'height', 'poster', 'aria-label'], track: ['kind', 'src', 'srclang', 'label', 'default']
};
const VALUES = { 'meta charset': /^utf-8$/i, 'meta name': /^(?:viewport|description)$/, 'link rel': /^(?:stylesheet|icon)$/, 'a href': /^(?:https:\/\/|mailto:|[^:]*$)/ };
const LOADS = ['link href', 'img src', 'source src', 'track src', 'video poster'];
const CSS_FUNCTIONS = ['var', 'clamp', 'min', 'minmax', 'repeat', 'not'];
// One token at the current position: text, a generated-block marker, or a tag.
const TOKEN = /[^<>]+|<!-- portfolio-showcase:(?:start|end) -->|<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z-]+(?:="[^"<>]*")?)*)\s*>/y;

function plainText(bytes, where) {
  const text = bytes.toString('utf8');
  // Nothing may depend on a browser guessing or switching the encoding. Bytes that
  // are not UTF-8 decode to U+FFFD, so rejecting it rejects them.
  if (/[\u0000-\u0008\u000b-\u001f\u007f\ufeff\ufffd]/.test(text)) fail(`Published file is not plain UTF-8 text: ${where}`);
  return text;
}
function checkStyles(css, where) {
  if (css.includes('\\')) fail(`Stylesheet feature is not allowed: escape in ${where}`);
  for (const [at] of css.matchAll(/@[^\s({;]*/g)) if (at !== '@media') fail(`Stylesheet feature is not allowed: ${at} in ${where}`);
  for (const [, at, name] of css.matchAll(/(@?)([\w\u0080-\uffff-]*)\(/g)) if (name && !(at ? name === 'media' : CSS_FUNCTIONS.includes(name))) fail(`Stylesheet feature is not allowed: ${name}() in ${where}`);
}
// The paths of all files a page loads.
function references(path, html) {
  const refs = [], reject = what => fail(`Page content is not allowed: ${what} in ${path}`);
  let at = /^<!doctype html>/i.exec(html)?.[0].length ?? 0;
  while (at < html.length) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(html);
    if (!m) reject(JSON.stringify(html.slice(at, at + 40)));
    at = TOKEN.lastIndex;
    const [token, closing, tag, attributes] = m;
    for (const [entity] of token.matchAll(/&[^\s&;]*;?/g)) if (entity !== '&' && !/^&(?:amp|lt|gt|quot|#39);$/.test(entity)) reject(entity);
    if (!tag) continue;
    if (!Object.hasOwn(TAGS, tag) || (closing && attributes.trim())) reject(token);
    const seen = new Set();
    for (const [, name, value = ''] of attributes.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) {
      const key = `${tag} ${name}`;
      if (!TAGS[tag].includes(name) || seen.has(name) || (VALUES[key] && !VALUES[key].test(value))) reject(token);
      seen.add(name);
      if (LOADS.includes(key)) refs.push(value);
      if (key === 'source srcset') refs.push(...value.split(', ').map(x => /^(\S+) \d+w$/.exec(x)?.[1] ?? reject(token)));
    }
    // Only .css files are read as stylesheets below, so nothing else may be linked as one.
    if (tag === 'link' && token.includes('rel="stylesheet"') && !/\shref="[^"]*\.css"/.test(token)) reject(token);
    if (tag === 'style' && !closing) { const end = html.indexOf('</style>', at); if (end < 0 || html.slice(at, end).includes('<')) reject('<style>'); checkStyles(html.slice(at, end), path); at = end; }
  }
  return refs.map(ref => {
    if (!/^\/?[A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(ref)) reject(`file address ${JSON.stringify(ref)}`);
    return ref.startsWith('/') ? ref.slice(1) : join(dirname(path), ref);
  });
}
function siteFile(root, path) {
  let real; try { real = lstatSync(join(root, path)).isFile() && realpathSync(join(root, path)); } catch { real = null; }
  if (real !== join(realpathSync(root), path)) fail(`Published file is missing or not a regular file: ${path}`);
  return readFileSync(real);
}
// Path and SHA-256 of a page and every file it loads. Showcase media is not
// listed: each showcase approval binds its files one by one through the manifest,
// so here each one only has to be exactly the file the manifest names.
function pageFiles(path, html, root, media) {
  const files = { [path]: sha256(html) };
  for (const file of references(path, html)) {
    if (Object.hasOwn(files, file)) continue;
    const bytes = siteFile(root, file);
    if (file.startsWith(MEDIA)) { if (media.get(file) !== sha256(bytes)) fail(`Page loads media that is not approved: ${file}`); continue; }
    if (file.endsWith('.css')) checkStyles(plainText(bytes, file), file);
    files[file] = sha256(bytes);
  }
  return files;
}

// --- Approvals ----------------------------------------------------------------
// Everything in the manifest that needs an approval, with what it approves.
function activations(data) {
  const out = [];
  for (const p of data.products) {
    if (p.showcase !== null) out.push([`${p.id}/showcase`, { showcase: p.showcase, platforms: p.platforms }]);
    for (const r of p.platforms) if (r.state !== 'planned') out.push([`${p.id}/${r.id}`, r]);
    if (p.id === 'myram' && p.platforms.slice(0, 2).some(r => r.claims?.includes('two-way-sync'))) out.push(['myram/sync-pair', p.platforms.slice(0, 2)]);
  }
  return out;
}
// The digest each activation needs for these exact pages. A product's approvals
// bind its own page, the home page, any page whose product has no approval of
// its own, and every file those pages load, so an approval binds every page.
export function requiredDigests(data, pages, root) {
  if (Object.keys(pages).sort().join('|') !== [...PAGES].sort().join('|')) fail('Unexpected or missing published page');
  const media = new Map(data.products.flatMap(p => p.showcase?.assets.flatMap(a => a.files.map(f => [f.path, f.sha256])) ?? []));
  const files = Object.fromEntries(Object.entries(pages).map(([path, html]) => [path, pageFiles(path, html, root, media)]));
  const needed = activations(data), approvedProducts = new Set(needed.map(([key]) => key.split('/')[0]));
  const boundFiles = product => Object.assign({}, ...PRODUCTS.filter(([id]) => id === product || !approvedProducts.has(id)).map(([id]) => files[pagePath(id)]), files['index.html']);
  return Object.fromEntries(needed.map(([key, content]) => [key, activationDigest(key, content, boundFiles(key.split('/')[0]))]));
}
export function checkApprovals(data, pages, { root = ROOT, policy = approvals } = {}) {
  const digests = requiredDigests(data, pages, root);
  for (const [key, sha] of Object.entries(digests)) { granted(key, policy); if (policy[key].sha256 !== sha) fail(`Approval does not bind exact content: ${key}`); }
  return digests;
}
// The files as they are on disk, which is what gets published.
export function checkPublished(root = ROOT, policy = approvals) {
  // Without this marker GitHub Pages would build the site and could replace files.
  siteFile(root, '.nojekyll');
  const data = JSON.parse(siteFile(root, 'scripts/portfolio-content.json').toString('utf8'));
  const pages = Object.fromEntries(PAGES.map(path => [path, plainText(siteFile(root, path), path)]));
  const digests = checkApprovals(data, pages, { root, policy });
  if (!Object.keys(digests).length) fail('No approval covers the published pages');
  return digests;
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) fail('Usage: node scripts/portfolio-published.mjs');
  console.log(`PASS: ${PAGES.length} published pages and every file they load match ${Object.keys(checkPublished()).length} approvals`);
}
