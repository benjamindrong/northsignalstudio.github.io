// Timerline Android beta signup. This page sends nothing: it writes a message
// that the visitor sends from their own email app, or copies. The page's content
// security policy blocks network requests and form submissions.
export const STUDIO = 'northsignalstudio@proton.me';
export const SUBJECT = 'Timerline Android beta signup';
// Change this whenever the wording of either checkbox changes.
export const CONSENT_VERSION = '2027-01-01';

const lines = (email, agreement, future) => [
  'Product: timerline-android',
  `Google Play account email: ${email}`,
  `I can test for at least 14 days and provide feedback: ${agreement}`,
  `Email me about future beta tests: ${future}`,
  `Consent version: ${CONSENT_VERSION}`
].join('\n');
// An entry always stays on its own line of the message.
const oneLine = s => String(s).replace(/\p{Surrogate}/gu, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();

// The fill-in message shown when JavaScript is off.
export const blankMessage = () => lines('[your Google Play account email]', '[yes or no]', '[yes or no]');
export const message = ({ email, agreement, future }) =>
  lines(oneLine(email) || '[your Google Play account email]', agreement ? 'yes' : 'not given', future ? 'yes' : 'no');
export const mailto = body => `mailto:${STUDIO}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}`;

// What still has to be fixed, by field. Empty when the signup is complete.
export function problems({ email, agreement }) {
  const out = {}, address = String(email).trim();
  if (!address) out.email = 'Enter your Google Play account email.';
  else if (address.length > 254 || !/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]+$/.test(address)) out.email = 'Enter a complete email address, like name@example.com.';
  if (!agreement) out.agreement = 'Check this box to take part in the test.';
  return out;
}

export const STATUS = Object.freeze({
  fix: 'Your signup isn’t complete yet. Check the marked fields.',
  opened: 'Your email app should open with your signup. Press send to finish. If it didn’t open, copy the message below.',
  copied: `Message copied. Paste it into an email to ${STUDIO} and send it to finish.`,
  copyFailed: 'The message couldn’t be copied. Select the text below and copy it yourself.'
});

function start() {
  const $ = id => document.getElementById(id);
  const email = $('email'), agreement = $('agreement'), future = $('future'), send = $('send'), copy = $('copy'), status = $('status');
  const fields = { email, agreement };
  const entries = () => ({ email: email.value, agreement: agreement.checked, future: future.checked });
  const found = () => {
    const out = problems(entries());
    if (!out.email && !email.validity.valid) out.email = 'Enter a complete email address, like name@example.com.';
    return out;
  };
  const mark = (name, text = '') => {
    fields[name].setAttribute('aria-invalid', String(Boolean(text)));
    $(`${name}-error`).textContent = text;
  };
  // On a small screen the message can be out of sight of the control just used.
  const say = text => { status.textContent = text; status.scrollIntoView({ block: 'nearest' }); };
  const refresh = () => {
    const text = message(entries());
    $('message').textContent = text;
    send.href = mailto(text);
  };
  const edited = () => {
    refresh();
    status.textContent = '';
    // Clear a mark as soon as its field is fixed; never add one while typing.
    const now = found();
    for (const name of Object.keys(fields)) if (!now[name]) mark(name);
  };
  const complete = () => {
    refresh();
    const now = found();
    for (const name of Object.keys(fields)) mark(name, now[name]);
    const first = Object.keys(fields).find(name => now[name]);
    if (!first) return true;
    status.textContent = STATUS.fix;
    fields[first].focus();
    return false;
  };
  for (const field of [email, agreement, future]) for (const type of ['input', 'change']) field.addEventListener(type, edited);
  const open = event => { if (!complete()) event.preventDefault(); else say(STATUS.opened); };
  send.addEventListener('click', open);
  // A middle click also follows the link, but is not a click event.
  send.addEventListener('auxclick', event => { if (event.button === 1) open(event); });
  copy.addEventListener('click', async () => {
    if (!complete()) return;
    try { await navigator.clipboard.writeText($('message').textContent); say(STATUS.copied); } catch { say(STATUS.copyFailed); }
  });
  // A browser can restore earlier entries when the visitor comes back.
  addEventListener('pageshow', refresh);
  refresh();
  $('fields').hidden = false;
  copy.hidden = false;
}
if (typeof document !== 'undefined') start();
