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
// the manifest. A page that starts loading another file needs it added here;
// test-portfolio-showcase.mjs fails until it is.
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
// What has to be approved: the hash of every published file and the digest of
// every activation, each bound to all of those files. `pages` holds pages that
// are not written yet; everything else is read from disk.
export function required(data, { root = ROOT, pages = {} } = {}) {
  const published = Object.fromEntries(PUBLISHED_FILES.map(path => [path, sha256(pages[path] ?? siteFile(root, path))]));
  const digests = Object.fromEntries(activations(data).map(([key, content]) => [key, digest({ key, conditions: conditionsFor(key), content, claimTexts: CLAIMS[key.split('/')[0]], published })]));
  return { published, digests };
}
export function checkApprovals(data, { root = ROOT, pages = {}, policy = approvals } = {}) {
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
  for (const f of data.products.flatMap(p => p.showcase?.assets.flatMap(a => a.files) ?? [])) if (sha256(siteFile(root, f.path)) !== f.sha256) fail(`Published media is not approved: ${f.path}`);
  return checkApprovals(data, { root, policy });
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) fail('Usage: node scripts/portfolio-published.mjs');
  const count = Object.keys(checkPublished()).length;
  console.log(`PASS: ${PUBLISHED_FILES.length} published files and all showcase media match ${count} approvals`);
}
