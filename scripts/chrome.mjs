// The installed Chrome used by browser checks, and the conditions their results
// depend on besides the committed files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { release } from 'node:os';

export function findChrome() {
  const chrome = [process.env.PORTFOLIO_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && existsSync(p));
  assert.ok(chrome, 'Installed Google Chrome not found; set PORTFOLIO_CHROME to its existing executable.');
  return chrome;
}

// Each sealed run records these, and verify-portfolio.mjs reuses a run only while they are equal.
export function browserEnvironment(chrome = findChrome()) {
  return { product: 'Chrome/' + execFileSync(chrome, ['--version'], { encoding: 'utf8' }).match(/[\d.]+/)[0], executable_sha256: createHash('sha256').update(readFileSync(chrome)).digest('hex'), platform: `${process.platform} ${process.arch}`, os_release: release(), node: process.version };
}
