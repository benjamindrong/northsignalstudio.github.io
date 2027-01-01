// Tests for the change-aware selection and evidence reuse in verify-portfolio.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { CHECKS, NOT_CHECKED, affectedBy, name, reuseBlockers, sources, unclassified } from './verify-portfolio.mjs';
import { ROOT } from './portfolio-evidence.mjs';
import { withoutGitVars } from './git-env.mjs';

const tracked = execFileSync('git', ['-C', ROOT, 'ls-files', '-z'], { encoding: 'utf8', env: withoutGitVars() }).split('\0').filter(Boolean);
const selected = (...changed) => CHECKS.filter(c => affectedBy(c, changed).length).map(name);
const PORTFOLIO_BROWSER = 'scripts/test-portfolio-browser.mjs', DASHBOARD_BROWSER = ['scripts/test-dashboard-work-items-browser.mjs', 'python3 scripts/test-benchmark-review-disclosure-browser.py', 'scripts/test-native-benchmark-review-browser.mjs'];
const environment = { product: 'Chrome/1', executable_sha256: 'a'.repeat(64), platform: 'darwin arm64', os_release: '27.2.0', node: 'v24' };
let tests = 0; function test(label, fn) { fn(); tests++; console.log('PASS: ' + label); }

test('a documentation change selects nothing', () => { assert.deepEqual(selected('README.md'), []); assert.deepEqual(unclassified(['README.md']), []); });
test('a media change selects portfolio checks and its browser run, not the dashboard', () => {
  const s = selected('assets/portfolio-media/myram/myram-iphone-notes-demo.en.vtt');
  for (const c of [PORTFOLIO_BROWSER, 'scripts/portfolio.mjs --check', 'scripts/portfolio-published.mjs', 'scripts/test-portfolio-showcase.mjs']) assert.ok(s.includes(c), c);
  for (const c of DASHBOARD_BROWSER) assert.ok(!s.includes(c), c);
});
test('a dashboard change selects dashboard checks, not portfolio media or its browser run', () => {
  const s = selected('dashboard/benchmark-review.js'); for (const c of [...DASHBOARD_BROWSER, 'scripts/test-dashboard-theme.mjs', 'scripts/test-benchmark-registry.mjs', 'scripts/test-benchmark-review-seams.mjs']) assert.ok(s.includes(c), c);
  assert.ok(!s.some(c => c === PORTFOLIO_BROWSER || c.startsWith('scripts/portfolio')), s.join());
});
test('a beta page or privacy policy change selects the beta tests and the browser run, and invalidates evidence', () => {
  for (const f of ['beta/index.html', 'beta/beta.css', 'beta/beta.js', 'privacy.html']) {
    const s = selected(f); for (const c of ['scripts/test-beta.mjs', PORTFOLIO_BROWSER]) assert.ok(s.includes(c), `${f}: ${c}`);
    for (const c of DASHBOARD_BROWSER) assert.ok(!s.includes(c), `${f}: ${c}`);
    assert.deepEqual(reuseBlockers(environment, [f], environment), [`${f} changed since that run`]);
  }
});
test('a beta checklist change selects only the beta tests and keeps browser evidence', () => {
  assert.deepEqual(selected('docs/beta-testing.md'), ['scripts/test-beta.mjs']); assert.deepEqual(unclassified(['docs/beta-testing.md']), []);
  assert.deepEqual(reuseBlockers(environment, ['docs/beta-testing.md'], environment), []);
});
test('a hook change selects no browser', () => { const s = selected('scripts/pre-push'); assert.ok(s.includes('scripts/test-git-hooks.mjs')); for (const c of [PORTFOLIO_BROWSER, ...DASHBOARD_BROWSER]) assert.ok(!s.includes(c)); });
test('imported modules count as inputs', () => { for (const f of ['scripts/portfolio-accessibility.mjs', 'scripts/portfolio-approvals.mjs', 'scripts/git-env.mjs']) assert.ok(sources(PORTFOLIO_BROWSER).has(f), f); assert.ok(selected('scripts/portfolio-approvals.mjs').includes('scripts/portfolio-inventory.mjs')); });
test('every tracked file is classified, and a new unknown one is reported', () => { assert.deepEqual(unclassified(tracked), []); assert.deepEqual(unclassified(['new-area/file.bin']), ['new-area/file.bin']); });
test('nothing is both checked and listed as not checked', () => assert.deepEqual(tracked.filter(f => NOT_CHECKED.some(r => r.test(f)) && CHECKS.some(c => !c.scansAll && affectedBy(c, [f]).length)), []));
test('every test in scripts/ is run by some check', () => { const all = new Set(CHECKS.flatMap(c => [...sources(c.run.find(a => a.startsWith('scripts/')))])); for (const f of tracked.filter(f => /^scripts\/test-/.test(f))) assert.ok(all.has(f) || f === 'scripts/test-dashboard-work-items-browser.py', `${f} is not registered in CHECKS`); });
test('evidence is reused across unrelated changes', () => assert.deepEqual(reuseBlockers({ ...environment, revision: 'x' }, ['README.md', 'dashboard/index.html', 'scripts/pre-push', 'scripts/verify-portfolio.mjs'], environment), []));
test('a changed page, asset, dependency, scenario or catalog invalidates evidence', () => { for (const f of ['myram/index.html', 'portfolio/style.css', 'assets/portfolio-media/myram/myram-iphone-notes-demo.en.vtt', 'scripts/portfolio-content.json', 'scripts/portfolio-approvals.mjs', 'scripts/portfolio-accessibility.mjs', PORTFOLIO_BROWSER, 'verification/ui-catalog.json']) assert.deepEqual(reuseBlockers(environment, ['README.md', f], environment), [`${f} changed since that run`]); });
test('a changed or unrecorded browser, OS or Node version invalidates evidence', () => { for (const key of Object.keys(environment)) { assert.match(reuseBlockers({ ...environment, [key]: 'other' }, [], environment).join(), new RegExp(`^${key} was other`)); const { [key]: _, ...rest } = environment; assert.deepEqual(reuseBlockers(rest, [], environment), [`that run did not record ${key}`]); } });
console.log(`PASS: ${tests} verification selection test groups`);
