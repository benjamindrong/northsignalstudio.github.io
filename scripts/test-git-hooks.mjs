// Tests for scripts/setup-git-hooks.mjs and .githooks/pre-push in disposable
// repositories (no network, no changes to this clone's configuration).
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitVars } from './git-env.mjs';
import { SHOWCASE_CONDITIONS } from './portfolio-published.mjs';
import { INVENTORY_SCHEMA, inventoryCommitment } from './portfolio-inventory.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const setup = join(root, 'scripts/setup-git-hooks.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'portfolio-hook-tests-'));
// Never inherit repository variables (a hook exports GIT_DIR, GIT_INDEX_FILE, ...):
// every git command here must act only on its own disposable repository.
const env = { ...withoutGitVars(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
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
let tests = 0; async function test(name, fn) { await fn(); tests++; console.log('PASS: ' + name); }
// Isolation regression. The probe runs a test script with every repository
// variable aimed at a disposable decoy repository; the decoy must stay
// byte-identical. The decoy is built with a literal environment, never the one
// under test, and the probes run before any other git command here: if the
// isolation is removed they fail first, so only a decoy can ever be altered.
const PROBE = '--isolation-probe';
const literalEnv = { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const fingerprint = dir => { const h = createHash('sha256'); const walk = d => { for (const name of readdirSync(d).sort()) { const p = join(d, name), st = lstatSync(p); h.update(p + '\0' + st.mode + '\0'); if (st.isDirectory()) walk(p); else h.update(readFileSync(p)); } }; walk(dir); return h.digest('hex'); };
function assertIsolated(script, ...args) {
  const decoy = mkdtempSync(join(tmp, 'decoy-')), git = (...a) => execFileSync('git', a, { cwd: decoy, env: literalEnv });
  git('init', '-q'); writeFileSync(join(decoy, 'file.txt'), 'decoy\n'); git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'decoy');
  const before = fingerprint(decoy), dot = join(decoy, '.git');
  const r = spawnSync(process.execPath, [script, ...args], { cwd: tmp, encoding: 'utf8', env: { ...literalEnv, GIT_DIR: dot, GIT_WORK_TREE: decoy, GIT_INDEX_FILE: join(dot, 'index'), GIT_OBJECT_DIRECTORY: join(dot, 'objects'), GIT_COMMON_DIR: dot, GIT_PREFIX: '' } });
  assert.equal(fingerprint(decoy), before, `${script} acted on the repository named by inherited GIT_* variables`);
  assert.equal(r.status, 0, `${script} failed with inherited GIT_* variables:\n${r.stderr}`);
}
if (process.argv[2] === PROBE) {
  // Build, commit and configure a fixture exactly as the tests below do, then stop.
  try { const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0); assert.equal(cfg(dir, 'core.hooksPath'), '.githooks'); assert.ok(existsSync(join(dir, '.git/HEAD'))); } finally { rmSync(tmp, { recursive: true, force: true }); }
  process.exit(0);
}
try {
  await test('fixture repositories stay isolated from inherited repository variables', () => assertIsolated(fileURLToPath(import.meta.url), PROBE));
  await test('removing the isolation is detected, and only the decoy is altered', () => {
    const copy = join(tmp, 'unisolated'); for (const d of ['scripts', '.githooks']) cpSync(join(root, d), join(copy, d), { recursive: true });
    writeFileSync(join(copy, 'scripts/git-env.mjs'), 'export const withoutGitVars = (env = process.env) => ({ ...env });\n');
    assert.throws(() => assertIsolated(join(copy, 'scripts/test-git-hooks.mjs'), PROBE), /acted on the repository named by inherited GIT_\* variables/);
  });
  await test('setup enables the tracked hook and records the inventory, idempotently', () => {
    const { dir, inv } = repo();
    const first = run(dir, inv); assert.equal(first.status, 0, first.stderr);
    assert.equal(cfg(dir, 'core.hooksPath'), '.githooks'); assert.equal(cfg(dir, 'portfolio.privateInventory'), inv);
    const second = run(dir, inv); assert.equal(second.status, 0, second.stderr); assert.match(second.stdout, /already set/);
  });
  await test('setup refuses to overwrite a different core.hooksPath', () => {
    const { dir, inv } = repo(); git(dir, 'config', '--local', 'core.hooksPath', '.husky');
    const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /not overwriting/); assert.equal(cfg(dir, 'core.hooksPath'), '.husky'); assert.equal(cfg(dir, 'portfolio.privateInventory'), '');
  });
  await test('setup refuses to disable an active hook in the default hooks directory', () => {
    const { dir, inv } = repo(); writeFileSync(join(dir, '.git/hooks/pre-push'), '#!/bin/sh\nexit 0\n'); chmodSync(join(dir, '.git/hooks/pre-push'), 0o755);
    const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /would be disabled/); assert.equal(cfg(dir, 'core.hooksPath'), '');
  });
  await test('setup rejects a missing or mismatched inventory without changing configuration', () => {
    const { dir, inv } = repo();
    assert.notEqual(run(dir, join(tmp, 'missing.json')).status, 0);
    const bad = JSON.parse(readFileSync(inv, 'utf8')); bad.products.myram.assets[0].privacy = 'changed'; const badPath = join(tmp, 'bad.json'); writeFileSync(badPath, JSON.stringify(bad));
    const r = run(dir, badPath); assert.notEqual(r.status, 0); assert.match(r.stderr, /commitment mismatch/); assert.equal(cfg(dir, 'core.hooksPath'), '');
  });
  await test('setup rejects a hook that is not tracked as executable', () => { const { dir, inv } = repo({ executable: false }); const r = run(dir, inv); assert.notEqual(r.status, 0); assert.match(r.stderr, /not executable/); });
  const hook = (dir, input) => spawnSync('sh', ['.githooks/pre-push', 'origin', 'url'], { cwd: dir, input, encoding: 'utf8', env });
  await test('pre-push fails closed without a configured private inventory', () => { const { dir } = repo(); const r = hook(dir, ''); assert.notEqual(r.status, 0); assert.match(r.stderr, /portfolio.privateInventory/); });
  await test('pre-push rejects a portfolio commit without the verification runner', () => {
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0);
    writeFileSync(join(dir, 'scripts/portfolio.mjs'), '// fixture\n'); git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'portfolio');
    const sha = git(dir, 'rev-parse', 'HEAD');
    const r = hook(dir, `refs/heads/x ${sha} refs/heads/x ${'0'.repeat(40)}\n`); assert.notEqual(r.status, 0); assert.match(r.stderr, /not scripts\/verify-portfolio.mjs/);
  });
  await test('pre-push allows branch deletion and commits that predate the portfolio', () => {
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0); const sha = git(dir, 'rev-parse', 'HEAD');
    const r = hook(dir, `(delete) ${'0'.repeat(40)} refs/heads/old ${sha}\nrefs/heads/y ${sha} refs/heads/y ${'0'.repeat(40)}\n`); assert.equal(r.status, 0, r.stderr);
  });
  await test('repository variables from a calling hook cannot reach another repository', () => {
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
  // The hook against a stub verification, with its own TMPDIR so leftovers are visible.
  function hooked(body) {
    const { dir, inv } = repo(); assert.equal(run(dir, inv).status, 0);
    writeFileSync(join(dir, '.gitignore'), 'ignored/\n'); writeFileSync(join(dir, 'scripts/portfolio.mjs'), '// fixture\n');
    writeFileSync(join(dir, 'scripts/verify-portfolio.mjs'), `import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process';\nconst dirty = () => { writeFileSync('scripts/portfolio.mjs', 'changed'); writeFileSync('untracked.txt', 'x'); mkdirSync('ignored/nested', { recursive: true }); writeFileSync('ignored/nested/f', 'x'); };\n${body}\n`);
    git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'stub');
    const scratch = mkdtempSync(join(tmp, 'hook-tmp-')), operator = join(dir, '..', `operator-${n}`);
    // An operator's own dirty worktree of the same repository must never be touched.
    git(dir, 'worktree', 'add', '--detach', '-q', operator); writeFileSync(join(operator, 'unsaved.txt'), 'operator work');
    const sha = git(dir, 'rev-parse', 'HEAD'), before = fingerprint(operator), config = readFileSync(join(dir, '.git/config'), 'utf8');
    return { dir, scratch, input: `refs/heads/x ${sha} refs/heads/x ${'0'.repeat(40)}\n`, env: { ...env, TMPDIR: scratch },
      worktrees: () => git(dir, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).length,
      operatorIntact: () => { assert.equal(fingerprint(operator), before, 'operator worktree changed'); assert.equal(readFileSync(join(dir, '.git/config'), 'utf8'), config); assert.equal(git(dir, 'status', '--porcelain'), ''); } };
  }
  const push = h => spawnSync('sh', ['.githooks/pre-push', 'origin', 'url'], { cwd: h.dir, input: h.input, encoding: 'utf8', env: h.env });
  const assertClean = h => { assert.deepEqual(readdirSync(h.scratch), [], 'temporary directory left behind'); assert.equal(h.worktrees(), 2, 'temporary worktree still registered'); h.operatorIntact(); };
  for (const [name, code] of [['failed', 1], ['successful', 0]]) await test(`${name} verification that dirtied its worktree is cleaned up`, () => {
    const h = hooked(`dirty(); process.exit(${code});`), r = push(h);
    assert.equal(r.status, code, r.stderr); assert.match(r.stderr, /discarding files[\s\S]*scripts\/portfolio\.mjs[\s\S]*untracked\.txt[\s\S]*ignored\//); assertClean(h);
  });
  await test('a failed ref stops the push after cleanup, before later refs run', () => {
    const h = hooked("dirty(); console.log('VERIFY-RAN'); process.exit(1);"); h.input += h.input; const r = push(h);
    assert.equal(r.status, 1); assert.equal(r.stdout.split('VERIFY-RAN').length, 2); assertClean(h);
  });
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) await test(`${signal} during verification still cleans up`, async () => {
    const h = hooked("dirty(); console.log('READY'); setTimeout(() => {}, 20000);");
    const child = spawn('sh', ['.githooks/pre-push', 'origin', 'url'], { cwd: h.dir, env: h.env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const done = new Promise(ok => child.once('exit', (status, sig) => ok(status ?? sig)));
    child.stdin.end(h.input); let out = '';
    await new Promise((ok, no) => { child.stdout.on('data', b => { out += b; if (out.includes('READY')) ok(); }); done.then(() => no(new Error('hook ended before verification started'))); });
    process.kill(-child.pid, signal); assert.equal(await done, code); assertClean(h);
  });
  await test('a temporary worktree that is no longer the hook checkout is reported and kept', () => {
    const h = hooked("dirty(); execFileSync('git', ['add', 'untracked.txt']); execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', 'work']); process.exit(1);"), r = push(h);
    assert.equal(r.status, 1); assert.match(r.stderr, /no longer the checkout this hook created; not removing it/);
    const [kept] = readdirSync(h.scratch); assert.ok(existsSync(join(realpathSync(h.scratch), kept, 'wt/ignored/nested/f'))); assert.equal(h.worktrees(), 3); h.operatorIntact();
  });
  // Ownership is re-established before anything is cleaned: each of these leaves
  // something at the hook's path that it did not create.
  const kept = h => join(realpathSync(h.scratch), readdirSync(h.scratch)[0], 'wt');
  const assertKept = (h, r) => { assert.equal(r.status, 1); assert.match(r.stderr, /no longer the checkout this hook created; not removing it/); assert.ok(existsSync(join(kept(h), 'untracked.txt')), 'someone else\'s files were cleaned'); h.operatorIntact(); };
  await test('a worktree switched to a branch is kept', () => { const h = hooked("dirty(); execFileSync('git', ['switch', '-qc', 'work']);"); assertKept(h, push(h)); });
  await test('another clone at the same commit in place of the worktree is kept', () => {
    const h = hooked("const at = process.cwd(), common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim(), sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); process.chdir('/'); rmSync(at, { recursive: true }); execFileSync('git', ['clone', '-q', common, at]); process.chdir(at); execFileSync('git', ['checkout', '-q', '--detach', sha]); dirty();");
    assertKept(h, push(h)); assert.equal(readFileSync(join(kept(h), 'scripts/portfolio.mjs'), 'utf8'), 'changed');
  });
  await test('a worktree that lost its Git link never leads cleanup to the repository around it', () => {
    // TMPDIR inside the operator's own detached checkout: without wt/.git, Git finds that checkout instead.
    const h = hooked("dirty(); rmSync('.git');"); git(h.dir, 'checkout', '-q', '--detach'); const inside = join(h.dir, 'ignored'); mkdirSync(inside); writeFileSync(join(inside, 'operator.txt'), 'operator work');
    writeFileSync(join(h.dir, '.gitignore'), 'ignored/\n# operator edit\n'); h.env.TMPDIR = inside;
    const r = push(h); assert.equal(r.status, 1); assert.match(r.stderr, /no longer the checkout this hook created; not removing it/);
    assert.equal(readFileSync(join(h.dir, '.gitignore'), 'utf8'), 'ignored/\n# operator edit\n'); assert.equal(readFileSync(join(inside, 'operator.txt'), 'utf8'), 'operator work');
  });
  for (const [what, body] of [['worktree', "const at = process.cwd(); process.chdir('/'); rmSync(at, { recursive: true });"], ['temporary directory', "const at = process.cwd(); process.chdir('/'); rmSync(at.slice(0, at.lastIndexOf('/')), { recursive: true });"]]) await test(`verification that deleted its ${what} leaves no stale registration`, () => { const h = hooked(`${body} console.log('LEFT ' + readdirSync(process.env.TMPDIR).length);`), r = push(h); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, what === 'worktree' ? /^LEFT 1$/m : /^LEFT 0$/m, `the stub did not delete exactly its ${what}`); assertClean(h); });
  console.log(`PASS: ${tests} git hook test groups`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
