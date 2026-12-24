// Integrity check for verification/ui-catalog.json: schema, source paths,
// runner registration, and no scenario or checkpoint removed from the baseline
// catalog without an explicit retirement or migration record.
//
// CLI: node scripts/ui-catalog.mjs [--baseline <git-ref>]   (default origin/main)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG_PATH, ROOT } from './portfolio-evidence.mjs';

const fail = msg => { throw new Error(msg); };
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names, where) => { if (!isObject(x) || Object.keys(x).sort().join('|') !== [...names].sort().join('|')) fail(`Catalog ${where} has unexpected or missing fields`); };
const text = (x, where) => { if (typeof x !== 'string' || !x.trim()) fail(`Catalog ${where} must be non-empty text`); };

export function checkCatalog(catalog, { root = ROOT, baseline = null, implemented = {} } = {}) {
  keys(catalog, ['schema', 'description', 'evidence', 'scenarios', 'migrations', 'retired'], 'root');
  if (catalog.schema !== 'northsignalstudio.ui-verification-catalog.v1') fail('Unexpected catalog schema');
  keys(catalog.evidence, ['project', 'manifest', 'manifest_schema', 'run_id_pattern', 'validator'], 'evidence');
  new RegExp(catalog.evidence.run_id_pattern);
  if (!Array.isArray(catalog.scenarios) || !Array.isArray(catalog.migrations) || !Array.isArray(catalog.retired)) fail('Catalog scenarios, migrations and retired must be arrays');
  const ids = new Set();
  for (const s of catalog.scenarios) {
    keys(s, ['id', 'behavior', 'platform', 'viewport', 'source', 'invocation', 'prerequisites', 'checkpoints'], `scenario ${s?.id}`);
    if (!/^[a-z][a-z0-9-]*\.[a-z0-9-]+$/.test(s.id) || ids.has(s.id)) fail(`Invalid or duplicate scenario id: ${s.id}`);
    ids.add(s.id);
    for (const f of ['behavior', 'platform', 'source', 'invocation']) text(s[f], `${s.id}.${f}`);
    if (!existsSync(join(root, s.source))) fail(`Scenario source does not exist: ${s.source}`);
    if (!s.invocation.includes(s.source)) fail(`Scenario invocation does not use its source: ${s.id}`);
    keys(s.viewport, ['width', 'height', 'mobile'], `${s.id}.viewport`);
    if (!Array.isArray(s.prerequisites) || !s.prerequisites.length) fail(`Scenario prerequisites missing: ${s.id}`);
    if (!Array.isArray(s.checkpoints) || !s.checkpoints.length) fail(`Scenario has no checkpoints: ${s.id}`);
    const cps = new Set();
    for (const c of s.checkpoints) {
      keys(c, ['id', 'route', 'artifacts'], `checkpoint ${s.id}/${c?.id}`);
      if (!/^[a-z0-9-]+$/.test(c.id) || cps.has(c.id)) fail(`Invalid or duplicate checkpoint: ${s.id}/${c.id}`);
      cps.add(c.id);
      if (c.artifacts.slice().sort().join('|') !== 'accessibility|screenshot') fail(`Checkpoint must capture screenshot and accessibility evidence: ${s.id}/${c.id}`);
    }
  }
  // Runner registration: every implemented scenario is cataloged and vice versa.
  for (const [source, scenarioIds] of Object.entries(implemented)) {
    const cataloged = catalog.scenarios.filter(s => s.source === source).map(s => s.id).sort();
    const unregistered = scenarioIds.filter(id => !cataloged.includes(id)), unimplemented = cataloged.filter(id => !scenarioIds.includes(id));
    if (unregistered.length) fail(`Unregistered scenarios in ${source}: ${unregistered.join(', ')}`);
    if (unimplemented.length) fail(`Cataloged scenarios missing from ${source}: ${unimplemented.join(', ')}`);
  }
  // Coverage preservation against the baseline catalog.
  const retired = new Map();
  for (const r of catalog.retired) { keys(r, ['id', 'reason', 'replacement'], `retirement ${r?.id}`); text(r.reason, `retirement ${r.id}`); if (ids.has(r.id)) fail(`Retired scenario is still registered: ${r.id}`); retired.set(r.id, r); }
  for (const m of catalog.migrations) { keys(m, ['from', 'to', 'reason'], 'migration'); text(m.reason, 'migration reason'); if (!Array.isArray(m.to) || m.to.some(id => !ids.has(id))) fail(`Migration targets must be registered scenarios: ${m.from}`); }
  for (const b of baseline?.scenarios ?? []) {
    const now = catalog.scenarios.find(s => s.id === b.id);
    if (!now) { if (!retired.has(b.id)) fail(`Scenario removed without an approved retirement record: ${b.id}`); continue; }
    for (const c of b.checkpoints) if (!now.checkpoints.some(x => x.id === c.id)) fail(`Checkpoint removed from ${b.id} without migration: ${c.id}`);
  }
  for (const b of baseline?.retired ?? []) if (!retired.has(b.id)) fail(`Retirement record removed: ${b.id}`);
  return catalog;
}

// Baseline from Git; a catalog absent at the baseline (its introduction) is empty.
export function baselineCatalog(ref, root = ROOT) {
  execFileSync('git', ['-C', root, 'rev-parse', '--verify', `${ref}^{commit}`], { stdio: 'ignore' });
  const listed = execFileSync('git', ['-C', root, 'ls-tree', '--name-only', ref, CATALOG_PATH], { encoding: 'utf8' }).trim();
  return listed ? JSON.parse(execFileSync('git', ['-C', root, 'show', `${ref}:${CATALOG_PATH}`], { encoding: 'utf8' })) : null;
}

async function main() {
  const args = process.argv.slice(2);
  if (!(args.length === 0 || (args.length === 2 && args[0] === '--baseline'))) fail('Usage: node scripts/ui-catalog.mjs [--baseline <git-ref>]');
  const ref = args[1] ?? 'origin/main';
  const catalog = JSON.parse(readFileSync(join(ROOT, CATALOG_PATH), 'utf8'));
  const sources = [...new Set(catalog.scenarios.map(s => s.source))];
  const implemented = {};
  for (const source of sources) { const mod = await import(join(ROOT, source)); if (!mod.SCENARIOS) fail(`${source} does not export SCENARIOS`); implemented[source] = Object.keys(mod.SCENARIOS); }
  const baseline = baselineCatalog(ref);
  checkCatalog(catalog, { baseline, implemented });
  console.log(`PASS: UI catalog registers ${catalog.scenarios.length} scenarios (${catalog.scenarios.reduce((n, s) => n + s.checkpoints.length, 0)} checkpoints); baseline ${ref} ${baseline ? `${baseline.scenarios.length} scenarios preserved` : 'has no catalog (introduction)'}`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
