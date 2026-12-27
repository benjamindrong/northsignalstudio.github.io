// Rejection and acceptance tests for the portfolio UI evidence contract.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AX_HEADER, EvidenceRun, checkRunDir, formatAxTree, newRunId, validateEvidence } from './portfolio-evidence.mjs';
import { SCENARIOS, SOURCE } from './test-portfolio-browser.mjs';

const catalog = JSON.parse(readFileSync(new URL('../verification/ui-catalog.json', import.meta.url), 'utf8'));
const sha = b => createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', ['-C', fileURLToPath(new URL('..', import.meta.url)), ...args]);
const candidate = { commit: git('rev-parse', 'HEAD').toString().trim(), tree: git('rev-parse', 'HEAD^{tree}').toString().trim() };
const sourceHash = sha(git('show', candidate.commit + ':' + SOURCE));
const other = 'c'.repeat(40);
const tmp = mkdtempSync(join(tmpdir(), 'portfolio-evidence-tests-'));
const work = join(tmp, 'Evidence', catalog.evidence.project, 'NORD-4');
mkdirSync(work, { recursive: true });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRxoAAAAASUVORK5CYII=', 'base64');
const ax = formatAxTree([{ nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Fixture' }, childIds: ['2'] }, { nodeId: '2', parentId: '1', role: { value: 'main' }, childIds: ['3'] }, { nodeId: '3', parentId: '2', role: { value: 'heading' }, name: { value: 'Synthetic' } }]);
let n = 0;
function makeRun(scenarioFilter = () => true) {
  const dir = join(work, newRunId(new Date(Date.UTC(2026, 11, 24, 0, 0, n++))));
  const run = new EvidenceRun(dir, catalog, { candidate, verifier: { commit: candidate.commit, source_sha256: sourceHash, catalog_sha256: sha(Buffer.from(JSON.stringify(catalog))) }, command: ['node', SOURCE, dir], browser: { product: 'Chrome/fixture' } });
  for (const s of catalog.scenarios.filter(s => s.source === SOURCE).filter(scenarioFilter)) {
    run.scenarios.push({ id: s.id, result: 'PASS', checkpoints: s.checkpoints.map(c => run.checkpoint(s, c, png, ax)) });
  }
  run.seal('PASS', 'fixture log\n');
  return dir;
}
const manifestPath = dir => join(dir, 'manifests/run.json');
const editManifest = (dir, fn) => { const m = JSON.parse(readFileSync(manifestPath(dir), 'utf8')); fn(m); writeFileSync(manifestPath(dir), JSON.stringify(m)); };
const check = (dir, opts = {}) => validateEvidence(dir, { candidate: candidate.commit, catalog, ...opts });
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
try {
  test('runner scenarios equal catalog registration', () => assert.deepEqual(Object.keys(SCENARIOS).sort(), catalog.scenarios.filter(s => s.source === SOURCE).map(s => s.id).sort()));
  const valid = makeRun();
  test('correctly bound sealed evidence is accepted', () => { const m = check(valid); assert.equal(m.scenarios.length, Object.keys(SCENARIOS).length); assert.ok(readFileSync(join(valid, m.scenarios[0].checkpoints[0].artifacts.accessibility), 'utf8').startsWith(AX_HEADER)); });
  test('run directory outside Evidence, wrong project or work unit, bad run id, or reused directory rejected before output', () => {
    for (const dir of [join(tmp, 'NotEvidence', 'NorthSignalStudio', 'NORD-4', newRunId()), join(tmp, 'Evidence', 'OtherProject', 'NORD-4', newRunId()), join(tmp, 'Evidence', 'NorthSignalStudio', 'scratch', newRunId()), join(work, 'run-1'), join(work, newRunId()) + '/../x', 'relative/Evidence/NorthSignalStudio/NORD-4/' + newRunId(), valid]) assert.throws(() => checkRunDir(dir, catalog), undefined, dir);
    assert.throws(() => checkRunDir(join(tmp, 'Missing', 'Evidence', 'NorthSignalStudio', 'NORD-4', newRunId()), catalog), /Evidence root does not exist/);
    assert.throws(() => makeRunInto(valid), /already exists/);
  });
  function makeRunInto(dir) { return new EvidenceRun(dir, catalog, { candidate, verifier: {}, command: [], browser: {} }); }
  test('artifacts are never overwritten within a run', () => { const dir = join(work, newRunId(new Date(Date.UTC(2026, 11, 25)))); const run = makeRunInto(dir); const s = catalog.scenarios[0]; run.checkpoint(s, s.checkpoints[0], png, ax); assert.throws(() => run.checkpoint(s, s.checkpoints[0], png, ax), /already written/); rmSync(dir, { recursive: true }); });
  const cases = [
    ['missing manifest', d => unlinkSync(manifestPath(d)), /Missing or malformed evidence manifest/],
    ['malformed manifest', d => writeFileSync(manifestPath(d), '{"schema":'), /Missing or malformed/],
    ['unexpected manifest field', d => editManifest(d, m => { m.note = 'x'; }), /unexpected or missing fields/],
    ['wrong schema', d => editManifest(d, m => { m.schema = 'other.v1'; }), /schema/],
    ['unsealed run', d => editManifest(d, m => { m.retention_state = 'active'; }), /not sealed/],
    ['run id differs from directory', d => editManifest(d, m => { m.run_id = newRunId(); }), /Run identity/],
    ['work unit differs from directory', d => editManifest(d, m => { m.work_unit = 'NORD-5'; }), /Run identity/],
    ['mismatched candidate', d => editManifest(d, m => { m.candidate.commit = other; }), /does not match expected/],
    ['verifier from another commit', d => editManifest(d, m => { m.verifier.commit = other; }), /Verifier was not run from the candidate/],
    ['forged candidate tree', d => editManifest(d, m => { m.candidate.tree = '0'.repeat(40); }), /candidate tree mismatch/],
    ['forged verifier source', d => editManifest(d, m => { m.verifier.source_sha256 = '0'.repeat(64); }), /verifier source hash mismatch/],
    ['catalog binding mismatch', d => editManifest(d, m => { m.catalog_sha256 = 'e'.repeat(64); }), /registered catalog/],
    ['failed run', d => editManifest(d, m => { m.result = 'FAIL'; }), /result is "FAIL"/],
    ['failed scenario', d => editManifest(d, m => { m.scenarios[0].result = 'FAIL'; }), /Scenario .* result/],
    ['missing registered scenario', d => editManifest(d, m => { m.scenarios.pop(); }), /Registered scenario missing/],
    ['unregistered scenario', d => editManifest(d, m => { m.scenarios.push({ ...m.scenarios[0], id: 'portfolio.unregistered' }); }), /Unregistered scenario/],
    ['duplicate scenario', d => editManifest(d, m => { m.scenarios.push(m.scenarios[0]); }), /Duplicate scenario/],
    ['incomplete checkpoints', d => editManifest(d, m => { m.scenarios[0].checkpoints.pop(); }), /checkpoints do not match/],
    ['checkpoint route mismatch', d => editManifest(d, m => { m.scenarios[0].checkpoints[0].route = '/other/'; }), /route mismatch/],
    ['checkpoint missing accessibility evidence', d => editManifest(d, m => { delete m.scenarios[0].checkpoints[0].artifacts.accessibility; }), /artifacts has unexpected or missing fields/],
    ['checkpoint bound to another checkpoint artifact', d => editManifest(d, m => { const c = m.scenarios[0].checkpoints; c[0].artifacts.screenshot = c[1].artifacts.screenshot; }), /missing bound screenshot/],
    ['missing artifact file', d => unlinkSync(join(d, JSON.parse(readFileSync(manifestPath(d))).artifacts[0].path)), /Missing evidence artifact/],
    ['modified artifact', d => appendFileSync(join(d, JSON.parse(readFileSync(manifestPath(d))).artifacts[0].path), 'x'), /hash mismatch/],
    ['empty accessibility file', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'accessibility'); writeFileSync(join(d, a.path), ''); Object.assign(a, { sha256: sha(Buffer.alloc(0)), logical_content_sha256: sha(Buffer.alloc(0)), size_bytes: 0 }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Empty evidence artifact/],
    ['accessibility text without a tree', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'accessibility'); const b = Buffer.from('PASS\n'); writeFileSync(join(d, a.path), b); Object.assign(a, { sha256: sha(b), logical_content_sha256: sha(b), size_bytes: b.length }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Invalid accessibility evidence/],
    ['screenshot that is not a PNG', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'screenshot'); const b = Buffer.from('not a png'); writeFileSync(join(d, a.path), b); Object.assign(a, { sha256: sha(b), logical_content_sha256: sha(b), size_bytes: b.length }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Invalid screenshot/],
    ['unreferenced extra file', d => writeFileSync(join(d, 'raw/extra.png'), png), /Unreferenced file/],
    ['evidence mixed from another run', d => { const src = JSON.parse(readFileSync(manifestPath(valid))).artifacts[0].path; cpSync(join(valid, src), join(d, 'raw/mixed.png')); }, /Unreferenced file/],
    ['artifact path traversal', d => editManifest(d, m => { m.artifacts[0].path = 'raw/../manifests/run.json'; }), /Invalid artifact path/],
    ['duplicate artifact id', d => editManifest(d, m => { m.artifacts[1].artifact_id = m.artifacts[0].artifact_id; }), /Duplicate artifact/],
    ['purged or supporting artifact', d => editManifest(d, m => { m.artifacts[0].disposition = 'purged'; }), /retention record/]
  ];
  for (const [name, mutate, reason] of cases) test(`rejects ${name}`, () => { const dir = makeRun(); mutate(dir); assert.throws(() => check(dir), reason); });
  test('requires an expected candidate', () => { assert.throws(() => validateEvidence(valid, { catalog }), /Expected candidate/); assert.throws(() => check(valid, { candidate: other }), /does not match expected/); });
  test('evidence missing a scenario registered later is rejected', () => { const partial = makeRun(s => s.id !== 'portfolio.media'); assert.throws(() => check(partial), /Registered scenario missing from evidence: portfolio.media/); });
  console.log(`PASS: ${tests} evidence contract test groups`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
