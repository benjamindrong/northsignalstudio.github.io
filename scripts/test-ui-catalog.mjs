// Rejection and acceptance tests for the UI verification catalog check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCatalog } from './ui-catalog.mjs';
import { SCENARIOS, SOURCE } from './test-portfolio-browser.mjs';

const catalog = JSON.parse(readFileSync(new URL('../verification/ui-catalog.json', import.meta.url), 'utf8'));
const implemented = { [SOURCE]: Object.keys(SCENARIOS) };
const edit = fn => { const c = structuredClone(catalog); fn(c); return c; };
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
test('committed catalog matches runner registration and its own baseline', () => { checkCatalog(catalog, { implemented, baseline: null }); checkCatalog(catalog, { implemented, baseline: catalog }); });
test('unregistered runner scenario rejected', () => assert.throws(() => checkCatalog(catalog, { implemented: { [SOURCE]: [...implemented[SOURCE], 'portfolio.extra'] } }), /Unregistered scenarios/));
test('cataloged scenario without implementation rejected', () => assert.throws(() => checkCatalog(catalog, { implemented: { [SOURCE]: implemented[SOURCE].slice(1) } }), /missing from/));
test('scenario removed without retirement rejected', () => assert.throws(() => checkCatalog(edit(c => c.scenarios.pop()), { baseline: catalog }), /removed without an approved retirement/));
test('approved retirement accepted only with a reason', () => { const id = catalog.scenarios.at(-1).id; checkCatalog(edit(c => { c.scenarios.pop(); c.retired.push({ id, reason: 'Requirement withdrawn by operator', replacement: null }); }), { baseline: catalog }); assert.throws(() => checkCatalog(edit(c => { c.scenarios.pop(); c.retired.push({ id, reason: '', replacement: null }); }), { baseline: catalog }), /non-empty/); });
test('checkpoint removed from a baseline scenario rejected', () => assert.throws(() => checkCatalog(edit(c => c.scenarios[0].checkpoints.pop()), { baseline: catalog }), /Checkpoint removed/));
test('retirement record removed from the baseline rejected', () => { const base = edit(c => { const s = c.scenarios.pop(); c.retired.push({ id: s.id, reason: 'x', replacement: null }); }); assert.throws(() => checkCatalog(edit(c => c.scenarios.pop()), { baseline: base }), /Retirement record removed/); });
test('checkpoint without accessibility evidence rejected', () => assert.throws(() => checkCatalog(edit(c => { c.scenarios[0].checkpoints[0].artifacts = ['screenshot']; })), /screenshot and accessibility/));
test('missing source, duplicate id and malformed entries rejected', () => {
  assert.throws(() => checkCatalog(edit(c => { c.scenarios[0].source = 'scripts/missing.mjs'; })), /source does not exist/);
  assert.throws(() => checkCatalog(edit(c => { c.scenarios[1].id = c.scenarios[0].id; })), /duplicate scenario/);
  assert.throws(() => checkCatalog(edit(c => { delete c.scenarios[0].invocation; })), /unexpected or missing fields/);
  assert.throws(() => checkCatalog(edit(c => { c.scenarios[0].checkpoints[1].id = c.scenarios[0].checkpoints[0].id; })), /duplicate checkpoint/);
  assert.throws(() => checkCatalog(edit(c => { c.migrations[0].to = ['portfolio.unknown']; })), /Migration targets/);
});
console.log(`PASS: ${tests} UI catalog test groups`);
