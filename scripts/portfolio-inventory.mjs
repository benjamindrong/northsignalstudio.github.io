// Checks the private portfolio asset/claim inventory (kept in the durable
// evidence store, never in this repository) against the public manifest.
// Each product showcase carries `inventorySha256`, the digest of its private
// inventory entry, so a change to build provenance, original evidence,
// privacy classification or access review changes the commitment and
// invalidates the showcase approval until it is renewed.
//
// CLI: node scripts/portfolio-inventory.mjs <private-inventory.json>
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOWCASE_CONDITIONS, digest } from './portfolio-published.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const INVENTORY_SCHEMA = 'northsignalstudio.portfolio-private-inventory.v1';
const fail = msg => { throw new Error(msg); };
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names, where) => { if (!isObject(x) || Object.keys(x).sort().join('|') !== [...names].sort().join('|')) fail(`Inventory ${where} has unexpected or missing fields`); };
const text = (x, where) => { if (typeof x !== 'string' || !x.trim()) fail(`Inventory ${where} must be non-empty text`); };
const filled = (x, where) => { if (!(isObject(x) ? Object.keys(x).length : typeof x === 'string' ? x.trim() : Array.isArray(x) && x.length)) fail(`Inventory ${where} is missing`); };

export const inventoryCommitment = entry => digest(entry);

export function checkInventory(inventory, data) {
  keys(inventory, ['schema', 'products'], 'root');
  if (inventory.schema !== INVENTORY_SCHEMA) fail('Unexpected inventory schema');
  if (!isObject(inventory.products)) fail('Inventory products must be an object');
  const ids = data.products.map(p => p.id);
  for (const id of Object.keys(inventory.products)) if (!ids.includes(id)) fail(`Inventory has unknown product: ${id}`);
  for (const p of data.products) {
    const entry = inventory.products[p.id];
    if (!p.showcase) { if (entry !== undefined) fail(`Inventory entry for ${p.id} has no public showcase`); continue; }
    if (!entry) fail(`Missing inventory entry: ${p.id}`);
    keys(entry, ['assets', 'reviewer_decision', 'renewal_conditions'], p.id);
    keys(entry.reviewer_decision, ['decision', 'basis', 'requalification'], `${p.id} reviewer_decision`);
    for (const f of ['decision', 'basis', 'requalification']) text(entry.reviewer_decision[f], `${p.id} reviewer_decision.${f}`);
    if (!Array.isArray(entry.renewal_conditions) || entry.renewal_conditions.join('|') !== SHOWCASE_CONDITIONS.join('|')) fail(`Inventory renewal conditions missing or weakened: ${p.id}`);
    if (!Array.isArray(entry.assets) || entry.assets.map(a => a.id).join('|') !== p.showcase.assets.map(a => a.id).join('|')) fail(`Inventory assets do not match public showcase: ${p.id}`);
    for (const [i, a] of entry.assets.entries()) {
      keys(a, ['id', 'platform', 'type', 'source', 'source_sha256', 'build_provenance', 'privacy', 'access_classification', 'approved_derivatives'], `${p.id}/${a.id}`);
      for (const f of ['platform', 'type', 'source', 'access_classification']) text(a[f], `${a.id}.${f}`);
      if (!/^[a-f0-9]{64}$/.test(a.source_sha256 ?? '')) fail(`Inventory source hash invalid: ${a.id}`);
      filled(a.build_provenance, `${a.id}.build_provenance`);
      filled(a.privacy, `${a.id}.privacy`);
      const pub = p.showcase.assets[i];
      if (a.platform !== pub.platform) fail(`Inventory platform differs from public asset: ${a.id}`);
      if (a.type !== pub.type) fail(`Inventory type differs from public asset: ${a.id}`);
      const derived = JSON.stringify(a.approved_derivatives), published = JSON.stringify(pub.files.map(f => ({ path: f.path, sha256: f.sha256, size_bytes: f.size_bytes })));
      if (derived !== published) fail(`Approved derivatives differ from published files: ${a.id}`);
    }
    if (inventoryCommitment(entry) !== p.showcase.inventorySha256) fail(`Inventory commitment mismatch: ${p.id}`);
  }
  return inventory;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) fail('Usage: node scripts/portfolio-inventory.mjs <private-inventory.json>');
  const data = JSON.parse(readFileSync(join(ROOT, 'scripts/portfolio-content.json'), 'utf8'));
  let inventory; try { inventory = JSON.parse(readFileSync(args[0], 'utf8')); } catch (e) { fail(`Missing or malformed private inventory: ${e.message}`); }
  checkInventory(inventory, data);
  console.log(`PASS: private inventory matches ${Object.keys(inventory.products).length} showcase commitments, derivatives and renewal conditions`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
