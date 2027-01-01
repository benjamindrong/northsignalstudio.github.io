// Local verification for the whole website and dashboard. It runs only the
// checks whose inputs changed since the baseline, and says why each runs or not.
//
//   node scripts/verify-portfolio.mjs --focused
//       Affected checks, including uncommitted work. For use while developing.
//   node scripts/verify-portfolio.mjs --completion [--evidence <run-dir>] [--browser <new-run-dir>]
//       Every outstanding check for the clean committed candidate. When the
//       portfolio pages or their browser scenarios are affected, it accepts an
//       earlier sealed run (--evidence) if everything that run depended on is
//       unchanged; otherwise it needs a new run (--browser).
//
// Options: --baseline <git-ref> (default: merge base with origin/main) and
// --inventory <private-inventory.json> (default: git config portfolio.privateInventory).
// The pre-push level is scripts/pre-push, which runs Git checks only.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitVars } from './git-env.mjs';
import { ROOT, candidateIdentity, catalogAt, validateEvidence } from './portfolio-evidence.mjs';
import { browserEnvironment } from './chrome.mjs';
import { SOURCE as BROWSER } from './test-portfolio-browser.mjs';

const SITE = [/^(index|lifeline)\.html$/, /^(timerline|myram|runline|farmline|homepage-dashboard)\/index\.html$/, /^portfolio\//, /^assets\/(studio-theme\.css$|apps\/|portfolio-media\/)/, /^icon\.png$/, /^scripts\/portfolio-content\.json$/];
const BETA = [/^beta\//, /^privacy\.html$/];
// The beta tests compare the owner's checklist with the privacy policy.
const BETA_CHECKLIST = /^docs\/beta-testing\.md$/;
const HTML = /\.html$/, DASHBOARD = /^dashboard\/(index\.html|display\.html|theme\.css|[^/]+\.js)$/, WORKFLOWS = /^\.github\/workflows\//;
const HARNESS = /^scripts\/test-(dashboard-work-items-browser(-ci)?|benchmark-review-disclosure-browser)\.py$/;
// Each check's command and the files it reads. Its own source and the modules
// and files that source names literally are added by sources() below.
export const CHECKS = [
  { run: ['scripts/test-verify-portfolio.mjs'], inputs: [] },
  { run: ['scripts/test-git-hooks.mjs'], inputs: [/^scripts\/(pre-push|setup-git-hooks\.mjs)$/, /^\.githooks\//] },
  { run: ['scripts/test-portfolio.mjs'], inputs: SITE },
  { run: ['scripts/test-portfolio-showcase.mjs'], inputs: SITE },
  { run: ['scripts/test-beta.mjs'], inputs: [...BETA, BETA_CHECKLIST] },
  { run: ['scripts/portfolio.mjs', '--check'], inputs: SITE },
  { run: ['scripts/portfolio-published.mjs'], inputs: SITE },
  { run: ['scripts/test-portfolio-inventory.mjs'], inputs: [] },
  { run: ['scripts/portfolio-inventory.mjs'], inputs: [/^scripts\/portfolio-content\.json$/], inventory: true },
  { run: ['scripts/test-portfolio-evidence.mjs'], inputs: [...SITE, ...BETA] },
  { run: ['scripts/test-ui-catalog.mjs'], inputs: [] },
  { run: ['scripts/ui-catalog.mjs', '--baseline'], inputs: [/^verification\/ui-catalog\.json$/, /^scripts\/test-portfolio-browser\.mjs$/], baseline: true },
  { run: ['scripts/test-studio-homepage.mjs'], inputs: [HTML, /^icon\.png$/, /^assets\/apps\//] },
  { run: ['scripts/test-studio-appearance.mjs'], inputs: [HTML, /^assets\/studio-theme\.css$/, /^portfolio\/style\.css$/] },
  { run: ['scripts/test-review-pages.mjs'], inputs: [HTML, /^assets\/timerline\//] },
  { run: ['scripts/test-public-product-names.mjs'], inputs: [HTML] },
  { run: ['scripts/test-lifeline-ios-associated-domains.mjs'], inputs: [] },
  { run: ['scripts/test-web-app-icon.mjs'], inputs: [/^dashboard\/(index\.html|manifest\.webmanifest|flight-control-app-icon\.png|flight-control-icon\.svg)$/] },
  { run: ['scripts/test-dashboard-theme.mjs'], inputs: [DASHBOARD] },
  { run: ['scripts/test-dashboard-work-items.mjs'], inputs: [] },
  { run: ['scripts/test-dashboard-work-relationships.mjs'], inputs: [] },
  { run: ['scripts/test-dashboard-refresh.mjs'], inputs: [DASHBOARD, WORKFLOWS] },
  { run: ['scripts/test-benchmark-registry.mjs'], inputs: [] },
  { run: ['scripts/test-benchmark-review-seams.mjs'], inputs: [DASHBOARD] },
  { run: ['scripts/test-native-benchmark-review.mjs'], inputs: [] },
  { run: ['scripts/refresh-jira-flight-control.mjs', '--self-test'], inputs: [/^dashboard\/jira-flight-control\.config\.json$/] },
  { run: ['scripts/refresh-github-prs.mjs', '--self-test'], inputs: [/^dashboard\/github-prs\.config\.json$/] },
  { run: ['scripts/verify-github-repository-coverage.mjs', '--self-test'], inputs: [/^dashboard\/github-prs\.config\.json$/] },
  // Scans every tracked text file except documentation, so it never classifies a file by itself.
  { run: ['scripts/test-home24-hardening.mjs'], inputs: [/^(?!.*\.(md|markdown)$)/], scansAll: true },
  { run: ['scripts/test-dashboard-work-items-browser.mjs'], inputs: [DASHBOARD, HARNESS] },
  { run: ['python3', 'scripts/test-benchmark-review-disclosure-browser.py'], inputs: [DASHBOARD, HARNESS] },
  { run: ['scripts/test-native-benchmark-review-browser.mjs'], inputs: [DASHBOARD, /^dashboard\/benchmark-review-native\.config\.json$/] },
  { run: [BROWSER], inputs: [...SITE, ...BETA, /^verification\/ui-catalog\.json$/], sealed: true }
];
// Files no check reads. A change here is reported for review, not verified.
export const NOT_CHECKED = [/^(?!docs\/beta-testing\.md$).*\.(md|markdown)$/, /^(CNAME|\.nojekyll|\.gitignore)$/, /^\.well-known\/assetlinks\.json$/, /^dashboard\/(icon\.png|ticket-flight-board-icon\.svg)$/];

// A script, every local module it imports, and every file those name literally.
export function sources(script, root = ROOT, seen = new Set()) {
  if (seen.has(script) || !existsSync(join(root, script))) return seen;
  seen.add(script);
  if (!/\.m?js$/.test(script)) return seen;
  for (const [, ref] of readFileSync(join(root, script), 'utf8').matchAll(/(?:\bfrom|\bimport|\brequire\(|\bnew URL\()\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) if (!ref.endsWith('/')) sources(posix.join(posix.dirname(script), ref), root, seen);
  return seen;
}
export const name = check => check.run.join(' ');
const script = check => check.run.find(a => a.startsWith('scripts/'));
export const affectedBy = (check, changed, root = ROOT) => { const own = sources(script(check), root); return changed.filter(f => own.has(f) || check.inputs.some(r => r.test(f))); };
export const unclassified = (changed, root = ROOT) => changed.filter(f => !NOT_CHECKED.some(r => r.test(f)) && !CHECKS.some(c => affectedBy(c.scansAll ? { ...c, inputs: [] } : c, [f], root).length));

// Why a sealed run's result cannot stand for this candidate; empty when it can.
export function reuseBlockers(recorded, changedSince, current) {
  const out = affectedBy(CHECKS.find(c => c.sealed), changedSince).map(f => `${f} changed since that run`);
  for (const [key, value] of Object.entries(current)) if (recorded[key] !== value) out.push(recorded[key] === undefined ? `that run did not record ${key}` : `${key} was ${recorded[key]}, now ${value}`);
  return out;
}

const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', env: withoutGitVars(), stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const lines = s => s.split('\n').filter(Boolean);
const changedBetween = (...range) => lines(git('diff', '--name-only', '--no-renames', '--no-ext-diff', ...range, '--'));

function options(args) {
  const usage = 'Usage: node scripts/verify-portfolio.mjs --focused|--completion [--baseline <git-ref>] [--inventory <private-inventory.json>] [--evidence <run-dir>] [--browser <new-run-dir>]';
  const level = args.shift(), opt = {};
  if (level !== '--focused' && level !== '--completion') throw new Error(usage);
  for (let i = 0; i < args.length; i += 2) { const key = args[i]?.slice(2); if (!['--baseline', '--inventory', ...(level === '--completion' ? ['--evidence', '--browser'] : [])].includes(args[i]) || !args[i + 1] || opt[key]) throw new Error(usage); opt[key] = args[i + 1]; }
  return { completion: level === '--completion', ...opt };
}

function acceptEvidence(dir, candidate) {
  const manifest = join(resolve(dir), 'manifests/run.json'), bytes = readFileSync(manifest), original = JSON.parse(bytes).candidate?.commit;
  // The run is validated against its own commit; its identity is never rewritten.
  const run = validateEvidence(resolve(dir), { candidate: original, catalog: catalogAt(original) });
  const blockers = reuseBlockers(run.browser, changedBetween(original, candidate), browserEnvironment());
  if (blockers.length) return { blockers };
  return { note: `reused ${run.run_id}: passed on ${original}, manifest ${createHash('sha256').update(bytes).digest('hex')}, same inputs and environment` };
}

function main() {
  const opt = options(process.argv.slice(2)), started = new Date();
  const candidate = opt.completion ? candidateIdentity().commit : git('rev-parse', 'HEAD');
  const baseline = git('merge-base', opt.baseline ?? 'origin/main', 'HEAD');
  const changed = opt.completion ? changedBetween(baseline, candidate) : [...new Set([...changedBetween(baseline), ...lines(git('ls-files', '--others', '--exclude-standard'))])];
  let inventory = opt.inventory; try { inventory ??= git('config', '--get', 'portfolio.privateInventory'); } catch {}
  console.log(`${opt.completion ? 'Completion' : 'Focused'} verification of ${candidate}${opt.completion ? '' : ' and uncommitted changes'}\nBaseline ${baseline}; ${changed.length} changed file(s); started ${started.toISOString()}`);
  const results = [], outstanding = [], record = (check, status, why) => { results.push(`${status.padEnd(14)} ${name(check)} — ${why}`); if (status === 'OUTSTANDING') outstanding.push(name(check)); };
  const execute = args => { console.log(`\n$ ${[args[0].startsWith('scripts/') ? 'node' : '', ...args].join(' ').trim()}`); execFileSync(args[0].startsWith('scripts/') ? process.execPath : args[0], args[0].startsWith('scripts/') ? args : args.slice(1), { cwd: ROOT, stdio: 'inherit', env: { ...withoutGitVars(), PYTHONDONTWRITEBYTECODE: '1' } }); };
  for (const check of CHECKS) {
    const why = affectedBy(check, changed);
    if (!why.length) { record(check, 'not applicable', 'no input changed since the baseline'); continue; }
    const reason = `${why[0]}${why.length > 1 ? ` and ${why.length - 1} more` : ''} changed`;
    if (check.sealed) {
      if (!opt.completion) { record(check, 'later', `${reason}; needed at completion`); continue; }
      const earlier = opt.evidence ? acceptEvidence(opt.evidence, candidate) : null;
      if (earlier?.note) { record(check, 'satisfied', earlier.note); continue; }
      const refused = earlier ? `; evidence not reusable: ${earlier.blockers.join('; ')}` : '';
      if (!opt.browser) { record(check, 'OUTSTANDING', `${reason}${refused}; pass --browser <new-run-dir>`); continue; }
      execute([BROWSER, opt.browser]); execute(['scripts/portfolio-evidence.mjs', opt.browser, '--candidate', candidate]);
      record(check, 'passed', `${reason}${refused}; new sealed run ${opt.browser}`); continue;
    }
    if (check.inventory && !inventory) { record(check, opt.completion ? 'OUTSTANDING' : 'later', `${reason}; needs --inventory <path>`); continue; }
    execute([...check.run, ...(check.inventory ? [resolve(inventory)] : []), ...(check.baseline ? [baseline] : [])]);
    record(check, 'passed', reason);
  }
  const unknown = unclassified(changed), finished = new Date();
  console.log(`\n${results.join('\n')}`);
  const review = changed.filter(f => NOT_CHECKED.some(r => r.test(f))); if (review.length) console.log(`No automated check, review by hand: ${review.join(', ')}`);
  if (unknown.length) console.log(`UNCLASSIFIED: ${unknown.join(', ')} — add each to a check's inputs or to NOT_CHECKED in scripts/verify-portfolio.mjs`);
  const failed = opt.completion && (outstanding.length || unknown.length);
  console.log(`${failed ? 'INCOMPLETE' : 'PASS'}: finished ${finished.toISOString()} after ${((finished - started) / 1000).toFixed(1)}s`);
  if (failed) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
