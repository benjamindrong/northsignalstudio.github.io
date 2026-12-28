// Benchmark Review UI seams: the markers its loader, Display Mode and native
// projection depend on, and a syntax check of every dashboard script.
//   node scripts/test-benchmark-review-seams.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
for (const file of fs.readdirSync('dashboard').filter(f => f.endsWith('.js'))) execFileSync(process.execPath, ['--check', `dashboard/${file}`], { stdio: 'inherit' });
const display = fs.readFileSync('dashboard/display.html', 'utf8');
const health = fs.readFileSync('dashboard/refresh-health.js', 'utf8');
const benchmark = fs.readFileSync('dashboard/benchmark-review.js', 'utf8');
const required = [
  [display, 'data-view="3"', 'Benchmark Review Display Mode button'],
  [display, "selector: '.widget--benchmark'", 'Benchmark Review Display Mode selector'],
  [display, '.benchmark-board', 'Benchmark Review focused sizing'],
  [display, 'MutationObserver', 'dynamic widget Display Mode guard'],
  [health, "script.src = './benchmark-review.js'", 'Benchmark Review loader'],
  [health, 'renderBenchmarkReview', 'standalone native Benchmark Review renderer'],
  [fs.readFileSync('dashboard/native-benchmark-review.js', 'utf8'), 'projectNativeReview', 'native publication adapter'],
  [benchmark, "run.status === 'Running'", 'running-only active benchmark grouping'],
  [benchmark, "run.status === 'Preparing'", 'preparing benchmark On Deck grouping'],
  [benchmark, "run.status === 'Blocked'", 'blocked benchmark grouping'],
  [benchmark, 'orderedNextRuns', 'native selected-next projection'],
  [benchmark, 'orderedOnDeckRuns', 'non-selected Preparing On Deck projection'],
  [benchmark, "registry.authority !== 'dashboard-native-benchmark-review'", 'native-only render admission'],
  [benchmark, 'benchmark-columns completed-only', 'completed-only full-width layout'],
  [benchmark, "source.textContent = 'Dashboard-native Benchmark Review'", 'native registry source metadata'],
  [benchmark, "run.activityKind === 'benchmark-testing'", 'Application Testing result distinction'],
  [benchmark, 'Defined unused benchmarks', 'defined-unused registry distinction']
];
for (const [source, marker, label] of required) {
  if (!source.includes(marker)) throw new Error(`Missing ${label}`);
}
console.log('Benchmark Review UI seam checks passed');
