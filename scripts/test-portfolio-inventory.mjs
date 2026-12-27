// Private-inventory contract tests using a synthetic inventory built from the
// public manifest (no private data is read or committed).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHOWCASE_CONDITIONS } from './portfolio-published.mjs';
import { INVENTORY_SCHEMA, checkInventory, inventoryCommitment } from './portfolio-inventory.mjs';

const data = JSON.parse(readFileSync(new URL('./portfolio-content.json', import.meta.url), 'utf8'));
function synthetic() {
  const inventory = { schema: INVENTORY_SCHEMA, products: {} };
  const bound = structuredClone(data);
  for (const p of bound.products) {
    inventory.products[p.id] = {
      assets: p.showcase.assets.map(a => ({ id: a.id, platform: a.platform, type: a.type, source: 'synthetic/source', source_sha256: 'a'.repeat(64), build_provenance: { candidate_sha: 'b'.repeat(40) }, privacy: 'Synthetic data only', access_classification: 'Demonstration only', approved_derivatives: a.files.map(f => ({ path: f.path, sha256: f.sha256, size_bytes: f.size_bytes })) })),
      reviewer_decision: { decision: 'Retain', basis: 'Synthetic review', requalification: 'Synthetic requalification' },
      renewal_conditions: [...SHOWCASE_CONDITIONS]
    };
    p.showcase.inventorySha256 = inventoryCommitment(inventory.products[p.id]);
  }
  return { inventory, bound };
}
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
test('bound synthetic inventory accepted', () => { const { inventory, bound } = synthetic(); checkInventory(inventory, bound); });
test('recommitted cross-platform inventory rejected', () => { const { inventory, bound } = synthetic(); const entry = inventory.products.timerline; entry.assets[0].platform = entry.assets[0].platform === 'Android' ? 'iOS' : 'Android'; bound.products.find(p => p.id === 'timerline').showcase.inventorySha256 = inventoryCommitment(entry); assert.throws(() => checkInventory(inventory, bound), /Inventory platform differs/); });
const cases = [
  ['changed build provenance', i => { i.products.myram.assets[0].build_provenance.candidate_sha = 'c'.repeat(40); }, /commitment mismatch: myram/],
  ['changed privacy classification', i => { i.products.lifeline.assets[0].privacy = 'Real data'; }, /commitment mismatch: lifeline/],
  ['changed access classification', i => { i.products.runline.assets[0].access_classification = 'Public download'; }, /commitment mismatch: runline/],
  ['missing build provenance', i => { i.products.timerline.assets[0].build_provenance = {}; }, /build_provenance is missing/],
  ['missing privacy review', i => { i.products.farmline.assets[0].privacy = ' '; }, /privacy is missing/],
  ['weakened renewal conditions', i => { i.products.timerline.renewal_conditions.pop(); }, /renewal conditions missing or weakened/],
  ['derivative hash differs from published file', i => { i.products.timerline.assets[0].approved_derivatives[0].sha256 = '0'.repeat(64); }, /Approved derivatives differ/],
  ['missing asset', i => { i.products.myram.assets.pop(); }, /assets do not match/],
  ['unknown product', i => { i.products.extra = {}; }, /unknown product/],
  ['missing product entry', i => { delete i.products['homepage-dashboard']; }, /Missing inventory entry/],
  ['missing reviewer decision', i => { delete i.products.myram.reviewer_decision; }, /unexpected or missing fields/],
  ['unexpected private field', i => { i.products.myram.assets[0].raw_path = '/Users/x'; }, /unexpected or missing fields/],
  ['wrong schema', i => { i.schema = 'other'; }, /schema/]
];
for (const [name, mutate, reason] of cases) test(`rejects ${name}`, () => { const { inventory, bound } = synthetic(); mutate(inventory); assert.throws(() => checkInventory(inventory, bound), reason); });
test('committed manifest carries a commitment for every showcase', () => { for (const p of data.products) assert.match(p.showcase.inventorySha256, /^[a-f0-9]{64}$/); });
console.log(`PASS: ${tests} private inventory test groups`);
