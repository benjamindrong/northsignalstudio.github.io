// Tests for scripts/setup-git-hooks.mjs and scripts/pre-push in disposable
// repositories (no network, no changes to this clone's configuration).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitVars } from './git-env.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const setup = join(root, 'scripts/setup-git-hooks.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'portfolio-hook-tests-'));
// Never inherit repository variables (a hook exports GIT_DIR, GIT_INDEX_FILE, ...):
// every git command here must act only on its own disposable repository.
const env = { ...withoutGitVars(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const cfg = (cwd, key) => spawnSync('git', ['config', '--local', '--get', key], { cwd, encoding: 'utf8', env }).stdout.trim();
const commit = (dir, msg) => { git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-qm', msg); return git(dir, 'rev-parse', 'HEAD'); };
const run = cwd => spawnSync(process.execPath, [setup], { cwd, encoding: 'utf8', env });
let n = 0;
// A disposable clone on a feature branch, with a local bare remote as origin.
function repo() {
  const dir = join(tmp, `repo-${n}`), remote = join(tmp, `remote-${n++}.git`); mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main'); writeFileSync(join(dir, 'file.txt'), 'base\n'); commit(dir, 'base');
  git(tmp, 'init', '-q', '--bare', remote);
  git(dir, 'remote', 'add', 'origin', remote); git(dir, 'push', '-q', 'origin', 'main'); git(dir, 'fetch', '-q', 'origin');
  git(dir, 'switch', '-qc', 'feature'); writeFileSync(join(dir, 'file.txt'), 'base\nfeature\n'); commit(dir, 'feature');
  return { dir, remote, hook: join(dir, '.git/hooks/pre-push') };
}
// Pushes for real, with recording stand-ins for everything a check could launch.
function push(dir, ...args) {
  const bin = mkdtempSync(join(tmp, 'bin-')), ran = join(bin, 'ran.txt');
  for (const name of ['node', 'python3', 'google-chrome', 'chromium']) { writeFileSync(join(bin, name), `#!/bin/sh\necho ${name} >> '${ran}'\n`); chmodSync(join(bin, name), 0o755); }
  const r = spawnSync('git', ['push', 'origin', ...args], { cwd: dir, encoding: 'utf8', env: { ...env, PATH: bin + delimiter + env.PATH } });
  return { ...r, launched: existsSync(ran) ? readFileSync(ran, 'utf8') : '' };
}
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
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
  try { const { dir, hook } = repo(); assert.equal(run(dir).status, 0); assert.ok(existsSync(hook)); } finally { rmSync(tmp, { recursive: true, force: true }); }
  process.exit(0);
}
try {
  test('fixture repositories stay isolated from inherited repository variables', () => assertIsolated(fileURLToPath(import.meta.url), PROBE));
  test('removing the isolation is detected, and only the decoy is altered', () => {
    const copy = join(tmp, 'unisolated'); cpSync(join(root, 'scripts'), join(copy, 'scripts'), { recursive: true });
    writeFileSync(join(copy, 'scripts/git-env.mjs'), 'export const withoutGitVars = (env = process.env) => ({ ...env });\n');
    assert.throws(() => assertIsolated(join(copy, 'scripts/test-git-hooks.mjs'), PROBE), /acted on the repository named by inherited GIT_\* variables/);
  });
  test('setup installs a standalone copy, idempotently and from any worktree', () => {
    const { dir, hook } = repo();
    for (let i = 0; i < 2; i++) { const r = run(dir); assert.equal(r.status, 0, r.stderr); }
    assert.equal(readFileSync(hook, 'utf8'), readFileSync(join(root, 'scripts/pre-push'), 'utf8')); assert.ok(lstatSync(hook).mode & 0o111);
    rmSync(hook); const linked = join(tmp, 'linked'); git(dir, 'worktree', 'add', '-q', '--detach', linked);
    assert.equal(run(linked).status, 0); assert.ok(existsSync(hook));
  });
  test('setup refuses a foreign hooks path or hook, changing nothing', () => {
    const a = repo(); git(a.dir, 'config', '--local', 'core.hooksPath', '.husky');
    const r = run(a.dir); assert.notEqual(r.status, 0); assert.match(r.stderr, /not overwriting/); assert.equal(cfg(a.dir, 'core.hooksPath'), '.husky'); assert.ok(!existsSync(a.hook));
    const b = repo(); git(b.dir, 'config', '--local', 'core.hooksPath', '.githooks'); writeFileSync(b.hook, '#!/bin/sh\nexit 0\n');
    const s = run(b.dir); assert.notEqual(s.status, 0); assert.match(s.stderr, /different hook/); assert.equal(cfg(b.dir, 'core.hooksPath'), '.githooks'); assert.equal(readFileSync(b.hook, 'utf8'), '#!/bin/sh\nexit 0\n');
  });
  test('an older branch cannot run its own tracked hook after setup', () => {
    const { dir } = repo(); mkdirSync(join(dir, '.githooks')); writeFileSync(join(dir, '.githooks/pre-push'), '#!/bin/sh\necho OLD-HOOK >&2\nnode scripts/verify-portfolio.mjs\nexit 1\n'); chmodSync(join(dir, '.githooks/pre-push'), 0o755);
    commit(dir, 'older branch'); git(dir, 'config', '--local', 'core.hooksPath', '.githooks');
    const before = push(dir, 'feature'); assert.equal(before.status, 1); assert.match(before.stderr, /OLD-HOOK/); assert.equal(before.launched, 'node\n');
    assert.equal(run(dir).status, 0); assert.equal(cfg(dir, 'core.hooksPath'), '');
    const after = push(dir, 'feature'); assert.equal(after.status, 0, after.stderr); assert.doesNotMatch(after.stderr, /OLD-HOOK/); assert.equal(after.launched, '');
  });
  test('branch, HEAD, raw SHA and expression pushes are checked alike and launch nothing', () => {
    const { dir, remote } = repo(); assert.equal(run(dir).status, 0); const sha = git(dir, 'rev-parse', 'HEAD');
    for (const [i, source] of ['feature', 'HEAD', sha, 'HEAD@{0 days ago}'].entries()) {
      const r = push(dir, `${source}:refs/heads/copy-${i}`); assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout + r.stderr, new RegExp(`git diff --check [0-9a-f]{40}\\.\\.${sha}`)); assert.equal(r.launched, ''); assert.equal(git(remote, 'rev-parse', `copy-${i}`), sha);
    }
    assert.equal(git(dir, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).length, 1);
  });
  test('a pushed whitespace error or conflict marker is rejected from every kind of source', () => {
    const { dir, remote } = repo(); assert.equal(run(dir).status, 0); writeFileSync(join(dir, 'file.txt'), 'base\ntrailing \n'); const sha = commit(dir, 'bad');
    for (const source of ['feature', 'HEAD', sha]) assert.notEqual(push(dir, `${source}:refs/heads/bad`).status, 0);
    assert.equal(git(remote, 'branch', '--list', 'bad'), '');
  });
  test('only the pushed commits are checked, never the working tree', () => {
    const { dir } = repo(); assert.equal(run(dir).status, 0); writeFileSync(join(dir, 'file.txt'), 'unsaved \n');
    const r = push(dir, 'feature'); assert.equal(r.status, 0, r.stderr); assert.equal(readFileSync(join(dir, 'file.txt'), 'utf8'), 'unsaved \n');
  });
  test('deletions and tags pass; malformed input fails', () => {
    const { dir, hook } = repo(); assert.equal(run(dir).status, 0); assert.equal(push(dir, 'feature').status, 0);
    git(dir, 'tag', 'v1'); for (const args of [['v1'], ['--delete', 'feature']]) { const r = push(dir, ...args); assert.equal(r.status, 0, r.stderr); }
    assert.notEqual(spawnSync(hook, ['origin', 'url'], { cwd: dir, input: 'nonsense\n', encoding: 'utf8', env }).status, 0);
  });
  console.log(`PASS: ${tests} git hook test groups`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
