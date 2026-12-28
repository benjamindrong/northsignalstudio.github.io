import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const css = await read('assets/studio-theme.css');
const palette = source => Object.fromEntries([...source.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(m => [m[1], m[2]]));
const luminance = hex => {
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};
const contrast = (a, b) => {
  assert.ok(a && b, 'Both palette tokens must exist');
  const [hi, lo] = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
};
const verify = (p, fg, bg) => assert.ok(contrast(p[fg], p[bg]) >= 4.5, `${fg} / ${bg} contrast`);
assert.match(css, /color-scheme: light dark;/);
const dark = css.split('@media (prefers-color-scheme: dark)');
assert.equal(dark.length, 2);
for (const p of dark.map(palette)) {
  for (const bg of ['studio-bg', 'studio-notice']) {
    verify(p, 'studio-text', bg);
    verify(p, 'studio-link', bg);
  }
}
assert.notEqual(palette(dark[0])['studio-bg'], palette(dark[1])['studio-bg']);
for (const page of ['support.html', 'privacy.html', 'terms.html', 'lifeline.html']) {
  const html = await read(page);
  assert.ok(html.includes('<link rel="stylesheet" href="assets/studio-theme.css">'), page);
  assert.doesNotMatch(html, /color:\s*(?:#222;|#0066cc;)/);
}
for (const page of ['index.html','timerline/index.html','myram/index.html','farmline/index.html','runline/index.html','homepage-dashboard/index.html']) {
  const html = await read(page);
  assert.ok(html.includes('<link rel="stylesheet" href="/assets/studio-theme.css"><link rel="stylesheet" href="/portfolio/style.css">'), page);
}
for (const p of dark.map(palette)) {
  for (const bg of ['studio-bg','studio-notice']) verify(p, 'studio-muted', bg);
}
const portfolio = await read('portfolio/style.css');
assert.match(portfolio, /--surface:var\(--studio-bg\)/);
assert.doesNotMatch(portfolio, /color-scheme:light;|background:white/);
const board = (await read('dashboard/ticket-flight-board.html')).split('</style>')[0];
assert.match(board, /color-scheme: light dark;/);
const light = board.split('@media (prefers-color-scheme: light)');
assert.equal(light.length, 2);
for (const p of light.map(palette)) {
  for (const bg of ['bg', 'row-alt', 'row-hover']) {
    for (const fg of ['text', 'key-text', 'extra-text', 'todo', 'progress', 'review', 'blocked', 'done', 'unknown']) verify(p, fg, bg);
  }
  for (const bg of ['panel', 'panel-2']) verify(p, 'muted', bg);
  verify(p, 'counts-text', 'panel');
}
assert.notEqual(palette(light[0]).bg, palette(light[1]).bg);
console.log('Studio and Ticket Flight Board system appearance contract: PASS');
