// Canonical local verification for the portfolio. Runs every permission-
// independent portfolio check, the private inventory check and the regression
// suites for routes it touches. The tracked pre-push hook runs this on the
// exact pushed commit. The completion gate adds --browser: it runs the
// registered browser scenarios into a new sealed evidence run for the clean
// committed candidate and validates that run against the candidate SHA.
//
//   node scripts/verify-portfolio.mjs --inventory <private-inventory.json> [--baseline <git-ref>] [--browser <workspace>/Evidence/NorthSignalStudio/<work-unit>/<run-id>]
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const usage = 'Usage: node scripts/verify-portfolio.mjs --inventory <private-inventory.json> [--baseline <git-ref>] [--browser <run-dir>]';
for (let i = 0; i < args.length; i += 2) if (!['--inventory', '--baseline', '--browser'].includes(args[i]) || !args[i + 1]) throw new Error(usage);
if (!opt('--inventory')) throw new Error(usage);
const steps = [
  ['scripts/test-portfolio.mjs'],
  ['scripts/test-portfolio-showcase.mjs'],
  ['scripts/portfolio.mjs', '--check'],
  ['scripts/portfolio-published.mjs'],
  ['scripts/test-portfolio-inventory.mjs'],
  ['scripts/portfolio-inventory.mjs', resolve(opt('--inventory'))],
  ['scripts/test-git-hooks.mjs'],
  ['scripts/test-portfolio-evidence.mjs'],
  ['scripts/test-ui-catalog.mjs'],
  ['scripts/ui-catalog.mjs', '--baseline', opt('--baseline') ?? 'origin/main'],
  ['scripts/test-studio-homepage.mjs'],
  ['scripts/test-studio-appearance.mjs'],
  ['scripts/test-review-pages.mjs'],
  ['scripts/test-public-product-names.mjs'],
  ['scripts/test-lifeline-ios-associated-domains.mjs'],
  ['scripts/test-web-app-icon.mjs']
];
const browser = opt('--browser');
if (browser) {
  const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  steps.push(['scripts/test-portfolio-browser.mjs', browser], ['scripts/portfolio-evidence.mjs', browser, '--candidate', commit]);
}
for (const step of steps) {
  console.log(`\n$ node ${step.join(' ')}`);
  execFileSync(process.execPath, step, { cwd: root, stdio: 'inherit' });
}
console.log(`\nPASS: ${steps.length} portfolio verification steps${browser ? ' including sealed browser evidence' : ' (browser evidence not requested)'}`);
