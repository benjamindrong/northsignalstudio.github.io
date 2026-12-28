// Browser states of the native Benchmark Review widget: an authorized native
// publication renders, and a Jira-sourced registry is refused. Uses installed
// Chrome against fixture pages served from memory on loopback only.
//   node scripts/test-native-benchmark-review-browser.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { findChrome } from './chrome.mjs';

const projectId = '22222222-2222-4222-8222-222222222222';
const ids = [...Array(7)].map((_, i) =>
  `11111111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`);
const stamp = Date.parse('2026-10-10T15:00:00.000Z');
const native = {
  version: 1, authority: 'dashboard-native-benchmark-review',
  generatedAt: new Date(stamp).toISOString(), nativeProjectionSha256: 'a'.repeat(64),
  registry: {projectId, selectedNextTicketId: null, selectedNextLegacyDisplayKey: null},
  records: ids.map((ticketId, i) => ({
    ticketId, summary: 'Completed review ' + (i + 1), lifecycle: 'Completed',
    activityKind: 'candidate-evaluation', ideaCategory: null,
    legacyDisplayKey: i === 0 ? 'BEN-14' : null, legacySourceKey: null,
    sourceTicketId: null, result: {kind: 'unknown'}, notableFinding: null,
    completedAtEpochMillis: String(stamp - i * 60000),
  })),
  completedOrder: ids,
};
const data = JSON.stringify(native);
const acceptance = `<!doctype html><html><head><meta charset="utf-8"></head><body>
  <div class="dashboard-grid"></div>
  <script src="./native-benchmark-review.js"></` + `script>
  <script src="./benchmark-review.js"></` + `script>
  <script>const value=${data};
    DashboardBenchmarkReview.render(
      DashboardNativeBenchmarkReview.projectNativeReview(value,{
        expectedProjectId:'${projectId}', now:${stamp}
      }));
    document.querySelectorAll('script').forEach(node => node.remove());
  </` + `script></body></html>`;
const refusal = '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
  '<div class="dashboard-grid"></div><script src="./benchmark-review.js"></' + 'script>' +
  '<script>DashboardBenchmarkReview.render({state:"ready",authority:"jira-native",' +
  'sourceLabel:"Jira-native BEN registry",runs:[{key:"BEN-21",status:"Running",title:"Unauthorized"}]});' +
  'document.querySelectorAll("script").forEach(node=>node.remove());</' + 'script></body></html>';

const script = file => readFileSync(new URL(`../dashboard/${file}`, import.meta.url));
const served = {
  '/dashboard/acceptance.html': ['text/html', acceptance], '/dashboard/refusal.html': ['text/html', refusal],
  '/dashboard/native-benchmark-review.js': ['text/javascript', script('native-benchmark-review.js')],
  '/dashboard/benchmark-review.js': ['text/javascript', script('benchmark-review.js')]
};
const server = createServer((req, res) => { const hit = served[new URL(req.url, 'http://localhost').pathname]; hit ? res.writeHead(200, { 'Content-Type': `${hit[0]}; charset=utf-8` }).end(hit[1]) : res.writeHead(404).end(); });
const profile = mkdtempSync(join(tmpdir(), 'native-benchmark-browser-'));
try {
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const dom = async page => (await promisify(execFile)(findChrome(), ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', `--user-data-dir=${profile}`, '--virtual-time-budget=1500', '--dump-dom', `http://127.0.0.1:${server.address().port}/dashboard/${page}.html`], { timeout: 45000, maxBuffer: 16 * 1024 * 1024 })).stdout;
  const accepted = await dom('acceptance');
  for (const text of ['Dashboard-native Benchmark Review', 'Completed · 7', 'Show all 7', 'BEN-14 · Completed review 1', 'Native ticket:']) assert.ok(accepted.includes(text), `Accepted publication must show: ${text}`);
  assert.ok(!accepted.includes('Jira-native BEN registry'), 'Accepted publication must not show a Jira source');
  const refused = await dom('refusal');
  assert.ok(refused.includes('Benchmark registry is unavailable.'), 'Jira-sourced registry must be refused');
  assert.ok(!refused.includes('BEN-21 · Unauthorized'), 'Refused registry content must not render');
  console.log('Native Benchmark Review browser states: PASS');
} finally {
  await new Promise(ok => server.close(ok));
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
