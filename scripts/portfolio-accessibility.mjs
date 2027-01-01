// Accessibility contract for the published pages. Landmarks are fixed here; the
// page's other content comes from its HTML. What Chrome exposed is read from the
// captured tree. The browser runner checks every checkpoint before recording it,
// and the evidence validator repeats every check on the sealed trees, so a check
// that the runner skipped still cannot produce valid evidence.
const fail = msg => { throw new Error(msg); };
const decode = s => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
const squash = s => s.replace(/\s+/g, ' ').trim();
const plain = html => squash(decode(html.replace(/<[^>]*>/g, ' ')));
const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? squash(decode(m[1])) : null; };
// Chrome's native video controls, by role and accepted names for each state.
const VIDEO_CONTROLS = [['button', ['play', 'pause']], ['button', ['mute', 'unmute']], ['button', ['enter full screen']], ['slider', ['video time scrubber']]];
// Required landmarks, by tag, role and name. A page cannot lower this: one that
// loses a landmark fails. lifeline.html is a hand-written page without landmarks.
const LANDMARKS = [['header', 'banner', ''], ['nav', 'navigation', 'Main navigation'], ['main', 'main', ''], ['footer', 'contentinfo', '']];
const WITHOUT_LANDMARKS = ['lifeline.html'];
export const ACTIONS = ['link', 'button', 'slider', 'DisclosureTriangle'];
// Form fields, whose checked, required and invalid states are also recorded.
export const FIELDS = ['textbox', 'checkbox'];
const FIELD_ROLE = { email: 'textbox', checkbox: 'checkbox' };
// What the beta page must expose at each checkpoint, by scenario/checkpoint. The
// page's HTML cannot say this, because its script changes it. `fields` lists the
// states of each field in page order; null means the fields and the copy button
// are hidden. Chrome does not expose that a checkbox is required, so the page
// says so in text (REQUIRED). Each text in `shows` must be exposed; `status` is the whole status
// message. A beta checkpoint missing from this table fails.
const signup = (email, agreement, future) => `Product: timerline-android Google Play account email: ${email} I can test for at least 14 days and provide feedback: ${agreement} Email me about future beta tests: ${future} Consent version: 2027-01-01`;
const ADDRESS = 'northsignalstudio@proton.me', BLANK = '[your Google Play account email]', REQUIRED = 'Your email and the first checkbox are required.';
const INITIAL = { fields: [['focusable', 'required'], ['focusable'], ['focusable']], shows: [ADDRESS, REQUIRED, signup(BLANK, 'not given', 'no')], status: '' };
const COMPLETE = { fields: [['focusable', 'required'], ['focusable', 'checked'], ['focusable', 'checked']], shows: [ADDRESS, REQUIRED, signup('tester@example.com', 'yes', 'yes')] };
export const BETA_STATES = Object.freeze({
  'beta.links/from-home': INITIAL,
  'beta.links/from-timerline': INITIAL,
  'beta.desktop-1440/light': INITIAL,
  'beta.desktop-1440/dark': INITIAL,
  'beta.mobile-390/light': INITIAL,
  'beta.mobile-390/dark': INITIAL,
  'beta.narrow-320/light': INITIAL,
  'beta.keyboard/end': INITIAL,
  'beta.signup/errors': { fields: [['focusable', 'required', 'invalid'], ['focusable', 'invalid'], ['focusable']], shows: [ADDRESS, REQUIRED, signup(BLANK, 'not given', 'no'), 'Enter your Google Play account email.', 'Check this box to take part in the test.'], status: 'Your signup isn’t complete yet. Check the marked fields.' },
  'beta.signup/complete': { ...COMPLETE, status: 'Your email app should open with your signup. Press send to finish. If it didn’t open, copy the message below.' },
  'beta.signup/copied': { ...COMPLETE, status: 'Message copied. Paste it into an email to northsignalstudio@proton.me and send it to finish.' },
  'beta.signup/copy-failed': { ...COMPLETE, status: 'The message couldn’t be copied. Select the text below and copy it yourself.' },
  'beta.sends-nothing/after-enter': { ...INITIAL, shows: [ADDRESS, REQUIRED, signup('tester@example.com', 'not given', 'no')] },
  'beta.no-script/static': { fields: null, shows: [ADDRESS, signup(BLANK, '[yes or no]', '[yes or no]')], status: '' }
});
// Every link and control must be focusable and not disabled. Chrome disables two
// kinds of native video control by design: seeking and full screen until the
// video has loaded (these pages use preload="none"), so they are required in the
// scenario that plays every video; and mute, because the media policy permits no
// audio track.
const PLAYING_SCENARIO = 'portfolio.media';
const NEEDS_LOADED_VIDEO = ['slider video time scrubber', 'button enter full screen'];
const NEEDS_AUDIO = ['button mute', 'button unmute'];

export function expectedAccessibility(html, path) {
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '');
  const tags = name => [...body.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>`, 'g'))].map(m => m[0]);
  const imageAlt = inner => [...inner.matchAll(/<img\s[^>]*>/g)].map(m => attr(m[0], 'alt') ?? '').join(' ');
  const expected = {
    title: plain(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''),
    landmarks: WITHOUT_LANDMARKS.includes(path) ? [] : LANDMARKS.map(([, role, name]) => ({ role, name })),
    regions: tags('section').map(t => attr(t, 'aria-labelledby')).filter(Boolean).map(id => plain(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</h[1-6]>`).exec(body)?.[1] ?? '')),
    headings: [...body.matchAll(/<h([1-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/g)].map(m => plain(m[2])),
    links: [...body.matchAll(/<a(\s[^>]*)>([\s\S]*?)<\/a>/g)].filter(m => attr(m[1], 'href') !== null).map(m => attr(m[1], 'aria-label') ?? squash(imageAlt(m[2]) + ' ' + plain(m[2]))),
    images: tags('img').map(t => attr(t, 'alt')).filter(alt => alt !== ''),
    videos: tags('video').map(t => attr(t, 'aria-label')),
    fields: tags('input').map(t => ({ role: FIELD_ROLE[attr(t, 'type')] ?? fail(`Page has an unsupported field: ${path}`), name: plain(new RegExp(`<label for="${attr(t, 'id')}">([\\s\\S]*?)</label>`).exec(body)?.[1] ?? '') })),
    buttons: [...body.matchAll(/<button(?:\s[^>]*)?>([\s\S]*?)<\/button>/g)].map(m => plain(m[1])),
    disclosures: [...body.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map(m => plain(m[1]))
  };
  for (const [kind, names] of Object.entries(expected)) if (Array.isArray(names) && kind !== 'landmarks' && names.some(n => !(n?.name ?? n))) fail(`Page has an unnamed ${kind.slice(0, -1)}`);
  const present = LANDMARKS.flatMap(([tag, role]) => tags(tag).map(t => ({ role, name: attr(t, 'aria-label') ?? '' })));
  if (JSON.stringify(present) !== JSON.stringify(expected.landmarks)) fail(`Page does not have exactly its required landmarks: ${path}`);
  if (!expected.title || !expected.headings.length || !expected.links.length) fail('Page has no title, headings or links to verify');
  return expected;
}

// Parses the captured `role "name" [state]` tree written by formatAxTree().
export function parseAxText(text) {
  return text.split('\n').slice(1).filter(Boolean).map(line => {
    const m = /^( *)([A-Za-z][A-Za-z0-9]*)(?: ("(?:[^"\\]|\\.)*"))?(?: \[([a-z ]+)\])?$/.exec(line);
    if (!m) fail(`Malformed accessibility line: ${line}`);
    return { depth: m[1].length, role: m[2], name: m[3] ? squash(JSON.parse(m[3])) : '', states: m[4]?.split(' ') ?? [] };
  });
}

export function checkAccessibility(text, expected, scenario, checkpoint) {
  const where = `${scenario}/${checkpoint}`, played = scenario === PLAYING_SCENARIO;
  const nodes = parseAxText(text);
  const names = role => nodes.filter(n => n.role === role).map(n => n.name);
  const same = (kind, actual, wanted) => {
    if (JSON.stringify(actual) === JSON.stringify(wanted)) return;
    const i = wanted.findIndex((w, k) => w !== actual[k]);
    fail(`Accessibility ${kind} mismatch at ${where}: expected ${JSON.stringify(i < 0 ? 'nothing more' : wanted[i])}, found ${JSON.stringify(actual[i < 0 ? wanted.length : i] ?? null)}`);
  };
  same('page title', names('RootWebArea'), [expected.title]);
  for (const [, role] of LANDMARKS) same(`${role} landmark`, names(role), expected.landmarks.filter(l => l.role === role).map(l => l.name));
  same('region', names('region'), expected.regions);
  same('heading', names('heading'), expected.headings);
  same('link', names('link'), expected.links);
  same('image', names('image'), expected.images);
  same('video', names('Video'), expected.videos);
  same('disclosure', names('DisclosureTriangle'), expected.disclosures);
  const state = expected.fields.length ? BETA_STATES[where] ?? fail(`No expected field states for ${where}`) : { fields: [] };
  const fields = state.fields ? expected.fields.map((f, i) => `${f.role} ${f.name} [${state.fields[i].join(' ')}]`) : [];
  same('field', nodes.filter(n => FIELDS.includes(n.role)).map(n => `${n.role} ${n.name} [${n.states.join(' ')}]`), fields);
  for (const [i, n] of nodes.entries()) {
    if (ACTIONS.includes(n.role)) {
      const control = `${n.role} ${n.name}`;
      if (!n.name) fail(`Unnamed ${n.role} at ${where}`);
      if (!NEEDS_AUDIO.includes(control) && (played || !NEEDS_LOADED_VIDEO.includes(control)) && (!n.states.includes('focusable') || n.states.includes('disabled'))) fail(`Accessible ${control} is not operable at ${where}`);
    }
    if (n.role !== 'Video') continue;
    const end = nodes.findIndex((x, k) => k > i && x.depth <= n.depth), controls = nodes.slice(i + 1, end < 0 ? undefined : end);
    for (const [role, accepted] of VIDEO_CONTROLS) if (!controls.some(c => c.role === role && accepted.includes(c.name))) fail(`Video ${JSON.stringify(n.name)} has no ${accepted[0]} ${role} at ${where}`);
  }
  if (!expected.fields.length) return;
  same('button', names('button'), state.fields ? expected.buttons : []);
  const exposed = nodes.filter(n => n.role === 'StaticText').map(n => n.name);
  for (const text of state.shows) if (!exposed.includes(text)) fail(`Accessible text ${JSON.stringify(text)} is missing at ${where}`);
  const at = nodes.findIndex(n => n.role === 'status'), end = nodes.findIndex((n, k) => k > at && n.depth <= nodes[at]?.depth);
  same('status message', [at < 0 ? '' : nodes.slice(at + 1, end < 0 ? undefined : end).filter(n => n.role === 'StaticText').map(n => n.name).join(' ')], [state.status]);
}
