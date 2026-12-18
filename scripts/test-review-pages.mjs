import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

// Store-review pages must stay reachable by direct URL only: never indexed, never linked from the site.
const reviewPages = ['timerline/play-review/index.html'];

const trackedHtml = execFileSync('git', ['ls-files', '-z', '*.html'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

for (const page of reviewPages) {
  const html = await readFile(page, 'utf8');
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/, `${page} must be noindex`);
  assert.ok(html.includes('<link rel="stylesheet" href="../../assets/studio-theme.css">'), `${page} studio theme`);

  const sources = [...html.matchAll(/<source src="([^"]+)" type="video\/mp4">/g)].map(m => m[1]);
  assert.ok(sources.length > 0, `${page} must embed an MP4 video`);
  for (const src of sources) {
    const asset = normalize(join(dirname(page), src));
    assert.ok((await stat(asset)).size > 0, `${page} video asset ${asset} must exist`);
  }

  const route = dirname(page) + '/';
  for (const other of trackedHtml.filter(path => path !== page)) {
    assert.ok(!(await readFile(other, 'utf8')).includes(route), `${other} must not link to review page ${route}`);
  }
}

console.log(`PASS: ${reviewPages.length} review page(s) unindexed, unlinked, and backed by tracked video.`);
