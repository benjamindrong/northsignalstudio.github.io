// The approval check for the published portfolio pages. It compares the finished
// files with one fixed list of approved hashes, so it does not matter how or
// where a change was made. It never calls the page generator.
//
// It covers the seven portfolio pages, the shared files they load and all
// showcase media. Other pages of the site (dashboard, support, legal pages) are
// not part of this approval.
//
// CLI: node scripts/portfolio-published.mjs   checks the files in this checkout
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvals } from './portfolio-approvals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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
// Every file the approvals cover, apart from showcase media, whose hashes are in
// the manifest. A page that starts loading another file needs it added here:
// until then nothing can be approved, generated or published.
export const PUBLISHED_FILES = Object.freeze([...PAGES, 'icon.png', 'assets/studio-theme.css', 'portfolio/style.css', 'portfolio/showcase.css', ...['homepage-dashboard', 'lifeline', 'myram', 'timerline'].map(n => `assets/apps/${n}.png`)]);

function canonical(x) {
  if (Array.isArray(x)) return '['+x.map(canonical).join(',')+']';
  if (isObject(x)) return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
export const digest = x => sha256(canonical(x));
// Every public activation needs an approval: `<product>/<platform>` availability
// records, the `myram/sync-pair` record pair and `<product>/showcase` media
// groups. There is no time expiry. An approval stays valid only while every
// listed renewal condition is unchanged, because each condition's subject is part
// of the approved digest:
//   media-content            exact files, hashes, captions, transcripts, alt and public text
//   associated-claims        claim texts, the product's availability records and
//                            the approved list of published files
//   build-provenance         private inventory commitment (inventorySha256) or record version
//   privacy-classification   private inventory commitment (privacy and consent review)
//   distribution-eligibility the product's platform states and actions
export const SHOWCASE_CONDITIONS = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
export const RECORD_CONDITIONS = Object.freeze(['record-content', 'associated-claims', 'build-provenance', 'distribution-eligibility']);
export const conditionsFor = key => key.endsWith('/showcase') ? SHOWCASE_CONDITIONS : RECORD_CONDITIONS;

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
function siteFile(root, path) {
  let real; try { real = lstatSync(join(root, path)).isFile() && realpathSync(join(root, path)); } catch { real = null; }
  if (real !== join(realpathSync(root), path)) fail(`Published file is missing or not a regular file: ${path}`);
  return readFileSync(real);
}
// --- The list is complete ------------------------------------------------------
// Pages and stylesheets may use only the tags, attributes and CSS features below,
// and every file they load must be on the list or be approved media. Anything
// else is rejected, not ignored, so a new way to load a file cannot go unnoticed.
// Add to these lists only with a rule for any file the addition can load.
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
// What has to be approved: the hash of every published file and the digest of
// every activation, each bound to all of those files. `pages` holds generated
// pages that are not written yet, and must be exactly the published pages: one
// that is missing is never read from disk instead. Without `pages`, and for every
// other file, the files on disk are used.
export function required(data, { root = ROOT, pages } = {}) {
  if (pages !== undefined && Object.keys(pages).sort().join('|') !== [...PAGES].sort().join('|')) fail('Unexpected or missing published page');
  const media = data.products.flatMap(p => p.showcase?.assets.flatMap(a => a.files) ?? []);
  for (const f of media) if (sha256(siteFile(root, f.path)) !== f.sha256) fail(`Published media is not approved: ${f.path}`);
  const approved = new Set([...PUBLISHED_FILES, ...media.map(f => f.path)]);
  const published = Object.fromEntries(PUBLISHED_FILES.map(path => {
    const bytes = pages && PAGES.includes(path) ? pages[path] : siteFile(root, path);
    if (path.endsWith('.html')) for (const file of references(path, plainText(bytes, path))) if (!approved.has(file)) fail(`Page loads a file that is not approved: ${file} in ${path}`);
    if (path.endsWith('.css')) checkStyles(plainText(bytes, path), path);
    return [path, sha256(bytes)];
  }));
  const digests = Object.fromEntries(activations(data).map(([key, content]) => [key, digest({ key, conditions: conditionsFor(key), content, claimTexts: CLAIMS[key.split('/')[0]], published })]));
  return { published, digests };
}
export function checkApprovals(data, { root = ROOT, pages, policy = approvals } = {}) {
  const { published, digests } = required(data, { root, pages });
  for (const key of Object.keys(digests)) {
    if (!Object.hasOwn(policy, key)) fail(`No reviewed activation: ${key}`);
    const a = policy[key];
    if (!isObject(a) || Object.keys(a).sort().join('|') !== 'conditions|sha256') fail(`Unexpected or missing fields: ${key} approval`);
    if (!Array.isArray(a.conditions) || a.conditions.join('|') !== conditionsFor(key).join('|')) fail(`Approval renewal conditions missing or weakened: ${key}`);
  }
  for (const path of PUBLISHED_FILES) if (policy.published?.[path] !== published[path]) fail(`Published file is not approved: ${path}`);
  for (const [key, sha] of Object.entries(digests)) if (policy[key].sha256 !== sha) fail(`Approval does not bind exact content: ${key}`);
  return digests;
}
// The files as they are on disk, which is what gets published.
export function checkPublished(root = ROOT, policy = approvals) {
  // Without this marker GitHub Pages would build the site and could replace files.
  siteFile(root, '.nojekyll');
  const data = JSON.parse(siteFile(root, 'scripts/portfolio-content.json').toString('utf8'));
  const digests = checkApprovals(data, { root, policy });
  if (!Object.keys(digests).length) fail('No approval covers the published pages');
  return digests;
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) fail('Usage: node scripts/portfolio-published.mjs');
  const count = Object.keys(checkPublished()).length;
  console.log(`PASS: ${PUBLISHED_FILES.length} published files and all showcase media match ${count} approvals`);
}
