// Installs scripts/pre-push as a standalone copy shared by every branch and
// worktree of this clone:
//   node scripts/setup-git-hooks.mjs
// Earlier versions set core.hooksPath=.githooks, which made each checkout run
// its own branch's hook. This removes that setting, so an older branch can no
// longer start its older, expensive hook. It never overwrites a hook or a hooks
// path it does not own.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKER = '# North Signal Studio pre-push check.';
const LEGACY = '.githooks';
const fail = msg => { console.error(`setup-git-hooks: ${msg}`); process.exit(1); };
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const gitMaybe = (...args) => { try { return git(...args); } catch { return ''; } };
if (process.argv.length > 2) fail('Usage: node scripts/setup-git-hooks.mjs');

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'pre-push'), 'utf8');
const hooks = join(resolve(git('rev-parse', '--path-format=absolute', '--git-common-dir')), 'hooks');
const target = join(hooks, 'pre-push');

// Check everything before changing anything.
const paths = gitMaybe('config', '--get-all', 'core.hooksPath').split('\n').filter(Boolean);
const foreign = paths.find(p => p !== LEGACY);
if (foreign) fail(`core.hooksPath is ${JSON.stringify(foreign)}; not overwriting it`);
if (paths.length !== gitMaybe('config', '--local', '--get-all', 'core.hooksPath').split('\n').filter(Boolean).length) fail(`core.hooksPath=${LEGACY} is also set outside this clone; remove it there first`);
if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARKER)) fail(`${target} is a different hook; not overwriting it`);

// Install first, then drop the old path, so there is never a moment without a hook.
mkdirSync(hooks, { recursive: true });
const tmp = `${target}.${process.pid}.tmp`;
writeFileSync(tmp, source, { flag: 'wx' }); chmodSync(tmp, 0o755); renameSync(tmp, target);
if (paths.length) git('config', '--local', '--unset-all', 'core.hooksPath');
if (gitMaybe('config', '--get', 'core.hooksPath') || readFileSync(target, 'utf8') !== source) fail('verification of the installed hook failed');
console.log(`PASS: installed ${target}${paths.length ? `; removed core.hooksPath=${LEGACY}` : ''}`);
