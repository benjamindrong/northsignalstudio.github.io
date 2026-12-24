// Tests for scripts/setup-git-hooks.mjs and .githooks/pre-push in disposable
// repositories (no network, no changes to this clone's configuration).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOWCASE_CONDITIONS } from './portfolio.mjs';
import { INVENTORY_SCHEMA, inventoryCommitment } from './portfolio-inventory.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const setup = join(root, 'scripts/setup-git-hooks.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'portfolio-hook-tests-'));
// Never inherit repository variables (a hook exports GIT_DIR, GIT_INDEX_FILE, ...):
// every git command here must act only on its own disposable repository.
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim();
const cfg = (cwd, key) => spawnSync('git', ['config', '--local', '--get', key], { cwd, encoding: 'utf8', env }).stdout.trim();
let n = 0;
// A disposable repository with the tracked hook and a manifest bound to a synthetic inventory.
function repo({ executable = true } = {}) {
  const dir = join(tmp, `repo-${n++}`); mkdirSync(join(dir, '.githooks'), { recursive: true }); mkdirSync(join(dir, 'scripts'));
  git(dir, 'init', '-q');
  copyFileSync(join(root, '.githooks/pre-push'), join(dir, '.githooks/pre-push')); chmodSync(join(dir, '.githooks/pre-push'), executable ? 0o755 : 0o644);
  const data = JSON.parse(readFileSync(join(root, 'scripts/portfolio-content.json'), 'utf8'));
  const inventory = { schema: INVENTORY_SCHEMA, products: {} };
  for (const p of data.products) {
    inventory.products[p.id] = { assets: p.showcase.assets.map(a => ({ id: a.id, platform: a.platform, type: a.type, source: 'synthetic', source_sha256: 'a'.repeat(64), build_provenance: { build: 'synthetic' }, privacy: 'Synthetic', access_classification: 'Demonstration only', approved_derivatives: a.files.map(f => ({ path: f.path, sha256: f.sha256, size_bytes: f.size_bytes })) })), reviewer_decision: { decision: 'Retain', basis: 'Synthetic', requalification: 'Synthetic' }, renewal_conditions: [...SHOWCASE_CONDITIONS] };
    p.showcase.inventorySha256 = inventoryCommitment(inventory.products[p.id]);
  }
  writeFileSync(join(dir, 'scripts/portfolio-content.json'), JSON.stringify(data));
  const inv = join(dir, '..', `inventory-${n}.json`); writeFileSync(inv, JSON.stringify(inventory));
  git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'fixture');
  return { dir, inv };
}
const run = (cwd, inv) => spawnSync(process.execPath, [setup, '--inventory', inv], { cwd, encoding: 'utf8', env });
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
try {
  test('setup enables the tracked hook and records the inventory, idempotently', () => {
    const { dir, inv } = repo();
    const first = run(dir, inv); assert.equal(first.status, 0, first.stderr);
    assert.equal(cfg(dir, 'core.hooksPath'), '.githooks'); assert.equal(cfg(dir, 'portfolio.privateInventory'), inv);
    const second = run(dir, inv); assert.equal(second.status, 0, second.stderr); assert.match(second.stdout, /already set/);
  });
  test('setup refuses to overwrite a different core.hooksPath', () => {
    const { dir, inv } = repo(); git(dir, 'config', '--local', 'core.hooksPath', '.husky');
    const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /not overwriting/); assert.equal(cfg(dir, 'core.hooksPath'), '.husky'); assert.equal(cfg(dir, 'portfolio.privateInventory'), '');
  });
  test('setup refuses to disable an active hook in the default hooks directory', () => {
    const { dir, inv } = repo(); writeFileSync(join(dir, '.git/hooks/pre-push'), '#!/bin/sh\nexit 0\n'); chmodSync(join(dir, '.git/hooks/pre-push'), 0o755);
    const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /would be disabled/); assert.equal(cfg(dir, 'core.hooksPath'), '');
  });
  test('setup rejects a missing or mismatched inventory without changing configuration', () => {
    const { dir, inv } = repo();
    assert.notEqual(run(dir, join(tmp, 'missing.json')).status, 0);
    const bad = JSON.parse(readFileSync(inv, 'utf8')); bad.products.myram.assets[0].privacy = 'changed'; const badPath = join(tmp, 'bad.json'); writeFileSync(badPath, JSON.stringify(bad));
    const r = run(dir, badPath); assert.notEqual(r.status, 0); assert.match(r.stderr, /commitment mismatch/); assert.equal(cfg(dir, 'core.hooksPath'), '');
  });
  test('setup rejects a hook that is not tracked as executable', () => { const { dir, inv } = repo({ executable: false }); const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /not executable/); });
  const hook = (dir, input) => spawnSync('sh', ['.githooks/pre-push', 'origin', 'url'], { cwd: dir, input, encoding: 'utf8', env });
  test('pre-push fails closed without a configured private inventory', () => { const { dir } = repo(); const r = hook(dir, ''); assert.notEqual(r.status, 0); assert.match(r.stderr, /portfolio.privateInventory/); });
  test('pre-push rejects a portfolio commit without the verification runner', () => {
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0);
    writeFileSync(join(dir, 'scripts/portfolio.mjs'), '// fixture\n'); git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'portfolio');
    const sha = git(dir, 'rev-parse', 'HEAD');
    const r = hook(dir, `refs/heads/x ${sha} refs/heads/x ${'0'.repeat(40)}\n`); assert.notEqual(r.status, 0); assert.match(r.stderr, /not scripts\/verify-portfolio.mjs/);
  });
  test('pre-push allows branch deletion and commits that predate the portfolio', () => {
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0); const sha = git(dir, 'rev-parse', 'HEAD');
    const r = hook(dir, `(delete) ${'0'.repeat(40)} refs/heads/old ${sha}\nrefs/heads/y ${sha} refs/heads/y ${'0'.repeat(40)}\n`); assert.equal(r.status, 0, r.stderr);
  });
  test('repository variables from a calling hook cannot reach another repository', () => {
    const outer = repo(); const before = [git(outer.dir, 'rev-parse', 'HEAD'), readFileSync(join(outer.dir, '.git/config'), 'utf8')];
    // The hook unsets inherited variables before verification: a stub runner records its environment.
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0);
    writeFileSync(join(dir, 'scripts/portfolio.mjs'), '// fixture\n');
    writeFileSync(join(dir, 'scripts/verify-portfolio.mjs'), "import {writeFileSync} from 'node:fs';writeFileSync(process.env.ENV_PROBE, Object.keys(process.env).filter(k=>k.startsWith('GIT_')).join(','));\n");
    git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'stub');
    const sha = git(dir, 'rev-parse', 'HEAD'), probe = join(tmp, 'env-probe.txt');
    const leaked = { ...env, GIT_DIR: join(outer.dir, '.git'), GIT_INDEX_FILE: join(outer.dir, '.git/index'), GIT_WORK_TREE: outer.dir, ENV_PROBE: probe };
    const r = spawnSync('sh', [join(dir, '.githooks/pre-push'), 'origin', 'url'], { cwd: dir, input: `refs/heads/z ${sha} refs/heads/z ${'0'.repeat(40)}\n`, encoding: 'utf8', env: { ...leaked, GIT_DIR: join(dir, '.git'), GIT_INDEX_FILE: join(dir, '.git/index'), GIT_WORK_TREE: dir } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(probe, 'utf8').split(',').filter(k => ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'].includes(k)).join(','), '', 'hook leaked repository variables to verification');
    assert.deepEqual([git(outer.dir, 'rev-parse', 'HEAD'), readFileSync(join(outer.dir, '.git/config'), 'utf8')], before);
    assert.equal(git(dir, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).length, 1, 'temporary worktree not removed');
  });
  console.log(`PASS: ${tests} git hook test groups`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
