// Tests for the Timerline Android beta signup: the message, its email link, the
// entry checks and the static page. The page's behavior in a browser is covered
// by the beta scenarios in test-portfolio-browser.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONSENT_VERSION, STUDIO, SUBJECT, blankMessage, mailto, message, problems } from '../beta/beta.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('beta/index.html'), script = read('beta/beta.js'), privacy = read('privacy.html'), checklist = read('docs/beta-testing.md');
const decode = s => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
const entries = (extra = {}) => ({ email: 'tester@example.com', agreement: true, future: false, ...extra });
// Reads a link the way an email app does (RFC 6068): "+" is a plus sign.
function parse(link) {
  const m = /^mailto:([^?]*)\?([^#]*)$/.exec(link); assert.ok(m, link);
  return { to: decodeURIComponent(m[1]), headers: m[2].split('&').map(h => h.split('=')).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]) };
}
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }

test('missing and invalid entries are each reported, and complete ones pass', () => {
  assert.deepEqual(Object.keys(problems({ email: '', agreement: false })), ['email', 'agreement']);
  for (const email of ['', '   ', 'tester', 'tester@', '@example.com', 'tester@example', 'a b@example.com', 'a@b@example.com', 'a@example.com,b@example.com', 'a@example.com;b@example.com', 'a@example.com.', '<a@example.com>', 'a'.repeat(250) + '@example.com']) assert.deepEqual(Object.keys(problems(entries({ email }))), ['email'], email);
  assert.deepEqual(Object.keys(problems(entries({ agreement: false }))), ['agreement']);
  for (const email of ['tester@example.com', ' tester@example.com ', 'first.last+play@mail.example.co.uk', "o'neil_1@example.com"]) for (const future of [true, false]) assert.deepEqual(problems(entries({ email, future })), {}, email);
});
test('the message has exactly the five approved lines and states both choices', () => {
  assert.equal(message(entries({ email: ' tester@example.com ' })), `Product: timerline-android\nGoogle Play account email: tester@example.com\nI can test for at least 14 days and provide feedback: yes\nEmail me about future beta tests: no\nConsent version: ${CONSENT_VERSION}`);
  assert.match(message(entries({ future: true })), /\nEmail me about future beta tests: yes\n/);
  assert.match(message(entries({ agreement: false })), /provide feedback: not given\n/);
});
test('the link opens the same message, addressed only to the studio, whatever is entered', () => {
  for (const email of ['tester@example.com', 'a+b@example.com', 'x&cc=other@example.com', 'x?bcc=other@example.com', 'x#y%0D%0ABcc: other@example.com', 'x\r\nBcc: other@example.com', 'x\nProduct: other', 'x\u2028y\u0000z', '\ud800', '"><script>alert(1)</script>', 'é@例え.jp']) {
    const body = message(entries({ email })), { to, headers } = parse(mailto(body));
    assert.equal(to, STUDIO, email);
    assert.deepEqual(headers, [['subject', SUBJECT], ['body', body.replaceAll('\n', '\r\n')]], email);
    assert.equal(body.split('\n').length, 5, email);
    assert.doesNotMatch(body, /[\u0000-\u0009\u000b-\u001f\u2028\u2029]/, email);
    assert.match(mailto(body), /^mailto:northsignalstudio@proton\.me\?subject=[\w%.!~*'()-]+&body=[\w%.!~*'()-]+$/, email);
  }
});
test('the page policy precedes every file it loads, and nothing can be submitted', () => {
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">`;
  assert.equal(html.split(policy).length, 2);
  assert.ok(html.indexOf(policy) < Math.min(html.indexOf('<link'), html.indexOf('<script')));
  assert.doesNotMatch(html, /<form|<style|\sstyle=|\son\w+=|<iframe|\sformaction=/i);
  assert.deepEqual(html.match(/<script[\s\S]*?<\/script>/g), ['<script type="module" src="/beta/beta.js"></script>']);
  for (const [, url] of html.matchAll(/\s(?:src|href)="([^"]*)"/g)) assert.match(url, /^(?:\/(?!\/)|#|mailto:northsignalstudio@proton\.me\?)/, url);
  const fields = html.match(/<(?:input|button|select|textarea)\b[^>]*>/g); assert.equal(fields.length, 4);
  for (const f of fields) { assert.doesNotMatch(f, /\sname=/, f); assert.doesNotMatch(f, /\schecked/, f); }
  assert.doesNotMatch(script, /fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|cookie|location|innerHTML|import\s*\(/);
});
test('without JavaScript the fields and copy button are hidden and the fill-in message works', () => {
  assert.match(html, /<div id="fields" hidden>/); assert.match(html, /<button id="copy" type="button" hidden>/);
  assert.equal(decode(/<a id="send" class="action" href="([^"]*)">/.exec(html)[1]), mailto(blankMessage()));
  assert.equal(decode(/<pre id="message" class="message">([^<]*)<\/pre>/.exec(html)[1]), blankMessage());
  assert.ok(html.includes(`<strong>${STUDIO}</strong> with the subject “${SUBJECT}”`));
});
test('the page makes no availability claim and asks for nothing else', () => {
  assert.doesNotMatch(html, /Request Beta Access|TestFlight|available (?:now|on)|download|your name|device model|password/i);
  assert.match(html, /Signing up is a request to join\./);
});
// The owner approved these rules. Change them here only with new approval, and check the
// rest of the checklist by hand for anything that contradicts them.
const WITHDRAWALS = `As soon as you read a withdrawal, before replying:

1. Remove the person from future invitations immediately. The 30-day retention period never delays this.
2. If they are leaving the current test, remove them from the Play Console list.

Then confirm by reply. Keep the withdrawal emails for 30 days after the last message, only as a record of the request, then delete them. Never use them to contact the person again.

If they left the current test, delete their tester records and feedback 30 days after the last message too.`;
const DELETION = `If someone asks for their information to be deleted, do it as soon as you read the request. No retention period applies.

1. Remove them from future invitations and the Play Console list.
2. Delete their entry and feedback from your private records.
3. Delete their other emails from the inbox, spam and sent mail, then from trash. Keep only the deletion request for now.
4. Reply to the request with a short confirmation. Then delete the request and the confirmation from the inbox, spam and sent mail, then from trash.
5. Search for both their Play email and their sending address. Nothing should be left.`;
test('the privacy policy and owner checklist state the same retention periods', () => {
  const section = /<h2 id="beta-testing">[\s\S]*?(?=<h2)/.exec(privacy)[0];
  for (const text of ['Google Play account email', 'Proton', 'Google Play Console', `mailto:${STUDIO}`]) assert.ok(section.includes(text), text);
  for (const period of ['30 days after the last message', '90 days after the test ends', '30 days after the last message if you leave the test early', '24 months after the last invitation']) { assert.ok(section.includes(period), period); if (!period.includes('leave')) assert.ok(checklist.includes(period), period); }
  assert.match(checklist, /\| Testers who leave the test early, and their feedback \| 30 days after the last message \|/);
  assert.ok(section.includes('If you withdraw, you are removed from future invitations immediately.'));
  const steps = heading => new RegExp(`\\n## ${heading}\\n\\n([\\s\\S]*?)\\n\\n## `).exec(checklist)[1];
  assert.equal(steps('Withdrawals'), WITHDRAWALS); assert.equal(steps('Deletion requests'), DELETION);
  assert.ok(section.includes('ask for your information to be deleted'));
});
console.log(`PASS: ${tests} beta signup test groups`);
