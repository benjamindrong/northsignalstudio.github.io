// Idempotently enables the tracked pre-push hook for this clone:
//   node scripts/setup-git-hooks.mjs --inventory <private-inventory.json>
// Sets core.hooksPath=.githooks and portfolio.privateInventory in the local Git
// config, then verifies both. It never overwrites or silently disables existing
// hooks: a different core.hooksPath or an active hook in the default hooks
// directory stops the setup with no change.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { checkInventory } from './portfolio-inventory.mjs';

const fail = msg => { console.error(`setup-git-hooks: ${msg}`); process.exit(1); };
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const gitMaybe = (...args) => { try { return git(...args); } catch { return ''; } };
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--inventory') fail('Usage: node scripts/setup-git-hooks.mjs --inventory <private-inventory.json>');
const inventory = resolve(args[1]);
const root = git('rev-parse', '--show-toplevel');
const HOOKS = '.githooks';

// 1. The tracked hook must exist and be executable in the index and on disk.
const hook = join(root, HOOKS, 'pre-push');
if (!existsSync(hook) || !(statSync(hook).mode & 0o111)) fail(`${HOOKS}/pre-push is missing or not executable`);
const mode = gitMaybe('-C', root, 'ls-files', '-s', `${HOOKS}/pre-push`).split(/\s+/)[0];
if (mode !== '100755') fail(`${HOOKS}/pre-push is not tracked as executable (mode ${mode || 'untracked'})`);

// 2. Never overwrite an existing hook configuration.
const current = gitMaybe('-C', root, 'config', '--local', '--get', 'core.hooksPath');
if (current && current !== HOOKS) fail(`core.hooksPath is already ${JSON.stringify(current)}; not overwriting it`);
if (!current) {
  const defaultDir = resolve(root, git('-C', root, 'rev-parse', '--git-path', 'hooks'));
  const active = existsSync(defaultDir) ? readdirSync(defaultDir).filter(n => !n.endsWith('.sample') && statSync(join(defaultDir, n)).isFile()) : [];
  if (active.length) fail(`active hooks in ${defaultDir} (${active.join(', ')}) would be disabled by core.hooksPath; move them into ${HOOKS} or remove them first`);
}

// 3. The private inventory must exist and match the current manifest before it is recorded.
if (!isAbsolute(inventory) || !existsSync(inventory)) fail(`private inventory not found: ${inventory}`);
try { checkInventory(JSON.parse(readFileSync(inventory, 'utf8')), JSON.parse(readFileSync(join(root, 'scripts/portfolio-content.json'), 'utf8'))); }
catch (e) { fail(`private inventory rejected: ${e.message}`); }

// 4. Apply and verify.
if (!current) git('-C', root, 'config', '--local', 'core.hooksPath', HOOKS);
const previous = gitMaybe('-C', root, 'config', '--local', '--get', 'portfolio.privateInventory');
if (previous !== inventory) git('-C', root, 'config', '--local', 'portfolio.privateInventory', inventory);
if (git('-C', root, 'config', '--local', '--get', 'core.hooksPath') !== HOOKS || git('-C', root, 'config', '--local', '--get', 'portfolio.privateInventory') !== inventory) fail('verification of the written configuration failed');
console.log(`PASS: core.hooksPath=${HOOKS}${current ? ' (already set)' : ''}; portfolio.privateInventory=${inventory}${previous && previous !== inventory ? ` (was ${previous})` : previous ? ' (unchanged)' : ''}`);
