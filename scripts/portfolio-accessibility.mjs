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
    disclosures: [...body.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map(m => plain(m[1]))
  };
  for (const [kind, names] of Object.entries(expected)) if (Array.isArray(names) && kind !== 'landmarks' && names.some(n => !n)) fail(`Page has an unnamed ${kind.slice(0, -1)}`);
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
}
