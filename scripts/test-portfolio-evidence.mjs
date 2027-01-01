// Rejection and acceptance tests for the portfolio UI evidence contract.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AX_HEADER, EvidenceRun, candidateIdentity, checkRunDir, formatAxTree, newRunId, pageFile, validateEvidence } from './portfolio-evidence.mjs';
import { ACTIONS, BETA_STATES, FIELDS, checkAccessibility, expectedAccessibility } from './portfolio-accessibility.mjs';
import { withoutGitVars } from './git-env.mjs';
import { SCENARIOS, SOURCE } from './test-portfolio-browser.mjs';

const catalog = JSON.parse(readFileSync(new URL('../verification/ui-catalog.json', import.meta.url), 'utf8'));
const sha = b => createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', ['-C', fileURLToPath(new URL('..', import.meta.url)), ...args], { env: withoutGitVars(), maxBuffer: 64 * 1024 * 1024 });
const candidate = { commit: git('rev-parse', 'HEAD').toString().trim(), tree: git('rev-parse', 'HEAD^{tree}').toString().trim() };
const sourceHash = sha(git('show', candidate.commit + ':' + SOURCE));
const other = 'c'.repeat(40);
const tmp = mkdtempSync(join(tmpdir(), 'portfolio-evidence-tests-'));
const work = join(tmp, 'Evidence', catalog.evidence.project, 'NORD-4');
mkdirSync(work, { recursive: true });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRxoAAAAASUVORK5CYII=', 'base64');
// DevTools-shaped nodes exposing exactly what a page requires at a checkpoint.
function axNodes(expected, state) {
  const nodes = [];
  const add = (parent, role, name = '') => { const id = String(nodes.length + 1); nodes.push({ nodeId: id, parentId: parent ?? undefined, role: { value: role }, name: { value: name }, childIds: [], properties: ACTIONS.includes(role) ? [{ name: 'focusable', value: { value: true } }] : [] }); if (parent) nodes[parent - 1].childIds.push(id); return id; };
  const top = add(null, 'RootWebArea', expected.title);
  for (const l of expected.landmarks) add(top, l.role, l.name);
  for (const [role, names] of [['region', expected.regions], ['heading', expected.headings], ['link', expected.links], ['image', expected.images], ['DisclosureTriangle', expected.disclosures]]) for (const name of names) add(top, role, name);
  for (const name of expected.videos) { const v = add(top, 'Video', name); for (const [role, label] of [['button', 'play'], ['button', 'mute'], ['button', 'enter full screen'], ['slider', 'video time scrubber']]) add(v, role, label); }
  if (!state) return nodes;
  for (const text of state.shows) add(top, 'StaticText', text);
  const status = add(top, 'status'); if (state.status) add(status, 'StaticText', state.status);
  if (!state.fields) return nodes;
  for (const name of expected.buttons) add(top, 'button', name);
  // Chrome reports checked and invalid as text, and every other state as a boolean.
  for (const [i, f] of expected.fields.entries()) { const id = add(top, f.role, f.name); nodes[id - 1].properties = ['focusable', 'disabled', 'checked', 'required', 'invalid'].map(name => { const on = state.fields[i].includes(name); return { name, value: { value: ['checked', 'invalid'].includes(name) ? String(on) : on } }; }); }
  return nodes;
}
const expectedAt = Object.fromEntries([...new Set(catalog.scenarios.flatMap(s => s.checkpoints.map(c => c.route)))].map(r => [r, expectedAccessibility(git('show', `${candidate.commit}:${pageFile(r)}`).toString(), pageFile(r))]));
const axAt = Object.fromEntries(Object.entries(expectedAt).map(([r, e]) => [r, formatAxTree(axNodes(e))]));
const axFor = (s, c) => BETA_STATES[`${s.id}/${c.id}`] ? formatAxTree(axNodes(expectedAt[c.route], BETA_STATES[`${s.id}/${c.id}`])) : axAt[c.route];
let n = 0;
function makeRun(scenarioFilter = () => true) {
  const dir = join(work, newRunId(new Date(Date.UTC(2026, 11, 24, 0, 0, n++))));
  const run = new EvidenceRun(dir, catalog, { candidate, verifier: { commit: candidate.commit, source_sha256: sourceHash, catalog_sha256: sha(Buffer.from(JSON.stringify(catalog))) }, command: ['node', SOURCE, dir], browser: { product: 'Chrome/fixture' } });
  for (const s of catalog.scenarios.filter(s => s.source === SOURCE).filter(scenarioFilter)) {
    run.scenarios.push({ id: s.id, result: 'PASS', checkpoints: s.checkpoints.map(c => run.checkpoint(s, c, png, axFor(s, c))) });
  }
  run.seal('PASS', 'fixture log\n');
  return dir;
}
const manifestPath = dir => join(dir, 'manifests/run.json');
const editManifest = (dir, fn) => { const m = JSON.parse(readFileSync(manifestPath(dir), 'utf8')); fn(m); writeFileSync(manifestPath(dir), JSON.stringify(m)); };
const check = (dir, opts = {}) => validateEvidence(dir, { candidate: candidate.commit, catalog, ...opts });
// Rewrites one sealed accessibility tree and its hashes, so only content is wrong.
const editTree = (d, route, fn, scenario = '') => { const m = JSON.parse(readFileSync(manifestPath(d))); const path = m.scenarios.filter(s => s.id.startsWith(scenario)).flatMap(s => s.checkpoints).find(c => c.route === route).artifacts.accessibility, a = m.artifacts.find(a => a.path === path); const before = readFileSync(join(d, path), 'utf8'), after = fn(before); assert.notEqual(after, before); const b = Buffer.from(after); writeFileSync(join(d, path), b); Object.assign(a, { sha256: sha(b), logical_content_sha256: sha(b), size_bytes: b.length }); writeFileSync(manifestPath(d), JSON.stringify(m)); };
let tests = 0; function test(name, fn) { fn(); tests++; console.log('PASS: ' + name); }
try {
  test('runner scenarios equal catalog registration', () => assert.deepEqual(Object.keys(SCENARIOS).sort(), catalog.scenarios.filter(s => s.source === SOURCE).map(s => s.id).sort()));
  const valid = makeRun();
  test('correctly bound sealed evidence is accepted', () => { const m = check(valid); assert.equal(m.scenarios.length, Object.keys(SCENARIOS).length); assert.ok(readFileSync(join(valid, m.scenarios[0].checkpoints[0].artifacts.accessibility), 'utf8').startsWith(AX_HEADER)); });
  test('run directory outside Evidence, wrong project or work unit, bad run id, or reused directory rejected before output', () => {
    for (const dir of [join(tmp, 'NotEvidence', 'NorthSignalStudio', 'NORD-4', newRunId()), join(tmp, 'Evidence', 'OtherProject', 'NORD-4', newRunId()), join(tmp, 'Evidence', 'NorthSignalStudio', 'scratch', newRunId()), join(work, 'run-1'), join(work, newRunId()) + '/../x', 'relative/Evidence/NorthSignalStudio/NORD-4/' + newRunId(), valid]) assert.throws(() => checkRunDir(dir, catalog), undefined, dir);
    assert.throws(() => checkRunDir(join(tmp, 'Missing', 'Evidence', 'NorthSignalStudio', 'NORD-4', newRunId()), catalog), /Evidence root does not exist/);
    assert.throws(() => makeRunInto(valid), /already exists/);
  });
  function makeRunInto(dir) { return new EvidenceRun(dir, catalog, { candidate, verifier: {}, command: [], browser: {} }); }
  test('artifacts are never overwritten within a run', () => { const dir = join(work, newRunId(new Date(Date.UTC(2026, 11, 25)))); const run = makeRunInto(dir); const s = catalog.scenarios[0]; run.checkpoint(s, s.checkpoints[0], png, axAt['/']); assert.throws(() => run.checkpoint(s, s.checkpoints[0], png, axAt['/']), /already written/); rmSync(dir, { recursive: true }); });
  const cases = [
    ['missing manifest', d => unlinkSync(manifestPath(d)), /Missing or malformed evidence manifest/],
    ['malformed manifest', d => writeFileSync(manifestPath(d), '{"schema":'), /Missing or malformed/],
    ['unexpected manifest field', d => editManifest(d, m => { m.note = 'x'; }), /unexpected or missing fields/],
    ['wrong schema', d => editManifest(d, m => { m.schema = 'other.v1'; }), /schema/],
    ['unsealed run', d => editManifest(d, m => { m.retention_state = 'active'; }), /not sealed/],
    ['run id differs from directory', d => editManifest(d, m => { m.run_id = newRunId(); }), /Run identity/],
    ['work unit differs from directory', d => editManifest(d, m => { m.work_unit = 'NORD-5'; }), /Run identity/],
    ['mismatched candidate', d => editManifest(d, m => { m.candidate.commit = other; }), /does not match expected/],
    ['verifier from another commit', d => editManifest(d, m => { m.verifier.commit = other; }), /Verifier was not run from the candidate/],
    ['forged candidate tree', d => editManifest(d, m => { m.candidate.tree = '0'.repeat(40); }), /candidate tree mismatch/],
    ['forged verifier source', d => editManifest(d, m => { m.verifier.source_sha256 = '0'.repeat(64); }), /verifier source hash mismatch/],
    ['catalog binding mismatch', d => editManifest(d, m => { m.catalog_sha256 = 'e'.repeat(64); }), /registered catalog/],
    ['failed run', d => editManifest(d, m => { m.result = 'FAIL'; }), /result is "FAIL"/],
    ['failed scenario', d => editManifest(d, m => { m.scenarios[0].result = 'FAIL'; }), /Scenario .* result/],
    ['missing registered scenario', d => editManifest(d, m => { m.scenarios.pop(); }), /Registered scenario missing/],
    ['unregistered scenario', d => editManifest(d, m => { m.scenarios.push({ ...m.scenarios[0], id: 'portfolio.unregistered' }); }), /Unregistered scenario/],
    ['duplicate scenario', d => editManifest(d, m => { m.scenarios.push(m.scenarios[0]); }), /Duplicate scenario/],
    ['incomplete checkpoints', d => editManifest(d, m => { m.scenarios[0].checkpoints.pop(); }), /checkpoints do not match/],
    ['checkpoint route mismatch', d => editManifest(d, m => { m.scenarios[0].checkpoints[0].route = '/other/'; }), /route mismatch/],
    ['checkpoint missing accessibility evidence', d => editManifest(d, m => { delete m.scenarios[0].checkpoints[0].artifacts.accessibility; }), /artifacts has unexpected or missing fields/],
    ['checkpoint bound to another checkpoint artifact', d => editManifest(d, m => { const c = m.scenarios[0].checkpoints; c[0].artifacts.screenshot = c[1].artifacts.screenshot; }), /missing bound screenshot/],
    ['missing artifact file', d => unlinkSync(join(d, JSON.parse(readFileSync(manifestPath(d))).artifacts[0].path)), /Missing evidence artifact/],
    ['modified artifact', d => appendFileSync(join(d, JSON.parse(readFileSync(manifestPath(d))).artifacts[0].path), 'x'), /hash mismatch/],
    ['empty accessibility file', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'accessibility'); writeFileSync(join(d, a.path), ''); Object.assign(a, { sha256: sha(Buffer.alloc(0)), logical_content_sha256: sha(Buffer.alloc(0)), size_bytes: 0 }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Empty evidence artifact/],
    ['accessibility text without a tree', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'accessibility'); const b = Buffer.from('PASS\n'); writeFileSync(join(d, a.path), b); Object.assign(a, { sha256: sha(b), logical_content_sha256: sha(b), size_bytes: b.length }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Invalid accessibility evidence/],
    ['accessibility tree without the navigation landmark', d => editTree(d, '/', t => t.replace(/^ *navigation .*\n/m, '')), /navigation landmark mismatch/],
    ['accessibility tree with a renamed navigation landmark', d => editTree(d, '/', t => t.replace('navigation "Main navigation"', 'navigation')), /navigation landmark mismatch/],
    ['accessibility tree without the main landmark', d => editTree(d, '/myram/', t => t.replace(/^ *main\n/m, '')), /main landmark mismatch/],
    ['accessibility tree of another page', d => editTree(d, '/myram/', () => axAt['/timerline/']), /page title mismatch/],
    ['accessibility tree with a missing link', d => editTree(d, '/', t => t.replace(/^ *link "Explore MyRAM".*\n/m, '')), /link mismatch/],
    ['accessibility tree with an unnamed link', d => editTree(d, '/', t => t.replace('link "Explore MyRAM"', 'link')), /link mismatch/],
    ['accessibility tree with an unexpected link', d => editTree(d, '/', t => t + '  link "Download"\n'), /link mismatch/],
    ['accessibility tree with a missing heading', d => editTree(d, '/', t => t.replace(/^ *heading "Engineering approach"\n/m, '')), /heading mismatch/],
    ['accessibility tree with missing image alternative text', d => editTree(d, '/timerline/', t => t.replace(/^( *image) ".*"$/m, '$1')), /image mismatch/],
    ['accessibility tree with an unnamed video', d => editTree(d, '/timerline/', t => t.replace(/^( *Video) ".*"$/m, '$1')), /video mismatch/],
    ...['button "play"', 'button "mute"', 'button "enter full screen"', 'slider "video time scrubber"'].map(control => [`video without its ${control} control`, d => editTree(d, '/timerline/', t => t.replace(`${control} [focusable]\n`, 'generic\n')), /has no .* (?:button|slider)/]),
    ['video controls outside their video', d => editTree(d, '/timerline/', t => t.replace(/^ +(button|slider) /gm, '  $1 ')), /has no play button/],
    ['accessibility tree without a transcript disclosure', d => editTree(d, '/timerline/', t => t.replace(/^ *DisclosureTriangle .*\n/m, '')), /disclosure mismatch/],
    ['unnamed control', d => editTree(d, '/', t => t + '  button\n'), /Unnamed button/],
    ['malformed accessibility line', d => editTree(d, '/', t => t + '!!\n'), /Malformed accessibility line/],
    ['screenshot that is not a PNG', d => { const m = JSON.parse(readFileSync(manifestPath(d))); const a = m.artifacts.find(a => a.evidence_kind === 'screenshot'); const b = Buffer.from('not a png'); writeFileSync(join(d, a.path), b); Object.assign(a, { sha256: sha(b), logical_content_sha256: sha(b), size_bytes: b.length }); writeFileSync(manifestPath(d), JSON.stringify(m)); }, /Invalid screenshot/],
    ['unreferenced extra file', d => writeFileSync(join(d, 'raw/extra.png'), png), /Unreferenced file/],
    ['evidence mixed from another run', d => { const src = JSON.parse(readFileSync(manifestPath(valid))).artifacts[0].path; cpSync(join(valid, src), join(d, 'raw/mixed.png')); }, /Unreferenced file/],
    ['artifact path traversal', d => editManifest(d, m => { m.artifacts[0].path = 'raw/../manifests/run.json'; }), /Invalid artifact path/],
    ['duplicate artifact id', d => editManifest(d, m => { m.artifacts[1].artifact_id = m.artifacts[0].artifact_id; }), /Duplicate artifact/],
    ['purged or supporting artifact', d => editManifest(d, m => { m.artifacts[0].disposition = 'purged'; }), /retention record/]
  ];
  for (const [name, mutate, reason] of cases) test(`rejects ${name}`, () => { const dir = makeRun(); mutate(dir); assert.throws(() => check(dir), reason); });
  test('controls that are disabled or cannot take focus are rejected in sealed trees', () => {
    // The validator itself must reject these: a runner that skipped the check, or
    // recorded a video as unplayed, still cannot produce valid evidence.
    const media = 'portfolio.media', other = 'portfolio.desktop-1440', state = (control, to) => t => t.replace(`${control} [focusable]`, control + to);
    const attempt = (control, to, scenario) => { const d = makeRun(); editTree(d, '/timerline/', state(control, to), scenario); return () => check(d); };
    for (const to of ['', ' [disabled]', ' [focusable disabled]']) {
      for (const control of ['link "Projects"', 'button "play"', 'DisclosureTriangle "Video transcript"']) for (const scenario of [other, media]) assert.throws(attempt(control, to, scenario), /is not operable at/, control);
      // Seeking and full screen are required only once the video has played; mute never is (no audio).
      for (const control of ['slider "video time scrubber"', 'button "enter full screen"']) { attempt(control, to, other)(); assert.throws(attempt(control, to, media), /is not operable at portfolio\.media\//, control); }
      for (const scenario of [other, media]) attempt('button "mute"', to, scenario)();
    }
    // Trees recorded before control state was captured cannot prove any of this.
    const old = makeRun(); editTree(old, '/', t => t.replace(AX_HEADER, '# accessibility-tree v1')); assert.throws(() => check(old), /Invalid accessibility evidence/);
  });
  test('beta signup trees with a wrong field, message, status, link or button are rejected', () => {
    const attempt = (key, from, to, reason) => { const [scenario, id] = key.split('/'), s = catalog.scenarios.find(s => s.id === scenario), c = s.checkpoints.find(c => c.id === id), good = axFor(s, c), bad = good.replace(from, to); assert.notEqual(bad, good, `${key}: ${from}`); checkAccessibility(good, expectedAt['/beta/'], scenario, id); assert.throws(() => checkAccessibility(bad, expectedAt['/beta/'], scenario, id), reason, `${key}: ${from}`); };
    const email = 'textbox "Google Play account email"', agreement = 'checkbox "I can participate in the Android test for at least 14 days and provide feedback."', future = 'checkbox "Email me about future North Signal Studio beta tests."', field = /field mismatch/;
    for (const [key, from, to, reason] of [
      ['beta.keyboard/end', email, 'textbox', field], ['beta.keyboard/end', agreement, 'checkbox', field],
      ['beta.keyboard/end', `${email} [focusable required]`, `${email} [focusable]`, field], ['beta.keyboard/end', `${email} [focusable required]`, `${email} [disabled required]`, field],
      ['beta.keyboard/end', `${future} [focusable]`, `${future} [focusable checked]`, field], ['beta.signup/complete', `${agreement} [focusable checked]`, `${agreement} [focusable]`, field],
      ['beta.signup/errors', `${email} [focusable required invalid]`, `${email} [focusable required]`, field], ['beta.signup/errors', /^ *StaticText "Check this box.*\n/m, '', /Accessible text .* is missing/],
      ['beta.no-script/static', /$/, `  ${email} [focusable required]\n`, field], ['beta.no-script/static', /$/, '  button "Copy message" [focusable]\n', /button mismatch/],
      ['beta.keyboard/end', /^ *StaticText "Your email and.*\n/m, '', /Accessible text .* is missing/],
      ['beta.keyboard/end', /^ *button "Copy message".*\n/m, '', /button mismatch/], ['beta.no-script/static', /^ *link "Sign up by email".*\n/m, '', /link mismatch/],
      ['beta.signup/copy-failed', /^ *StaticText "northsignalstudio@proton\.me"\n/m, '', /Accessible text .* is missing/], ['beta.signup/complete', 'provide feedback: yes', 'provide feedback: not given', /Accessible text .* is missing/],
      ['beta.signup/copied', /^ *StaticText "Message copied.*\n/m, '', /status message mismatch/], ['beta.signup/copied', /^ *status\n/m, '  generic\n', /status message mismatch/]
    ]) attempt(key, from, to, reason);
    assert.throws(() => checkAccessibility(axFor({ id: 'beta.keyboard' }, { id: 'end', route: '/beta/' }), expectedAt['/beta/'], 'beta.keyboard', 'unlisted'), /No expected field states for beta\.keyboard\/unlisted/);
    assert.throws(() => checkAccessibility(axAt['/'] + `  ${email} [focusable]\n`, expectedAt['/'], 'portfolio.desktop-1440', 'home'), field);
    // The validator repeats this on sealed trees.
    const sealed = makeRun(); editTree(sealed, '/beta/', t => t.replace(`${email} [focusable required]`, `${email} [focusable]`), 'beta.keyboard'); assert.throws(() => check(sealed), field);
    assert.deepEqual(Object.keys(BETA_STATES).sort(), catalog.scenarios.filter(s => s.id.startsWith('beta.')).flatMap(s => s.checkpoints.map(c => `${s.id}/${c.id}`)).sort());
  });
  test('field states are recorded only for fields, and never a typed value', () => {
    const node = role => [{ nodeId: '1', role: { value: role }, name: { value: 'x' }, value: { value: 'typed@example.com' }, childIds: [], properties: [['focusable', true], ['required', true], ['checked', 'true'], ['invalid', 'false']].map(([name, value]) => ({ name, value: { value } })) }];
    for (const role of ACTIONS) assert.equal(formatAxTree(node(role)), `${AX_HEADER}\n${role} "x" [focusable]\n`);
    for (const role of FIELDS) assert.equal(formatAxTree(node(role)), `${AX_HEADER}\n${role} "x" [focusable checked required]\n`);
    assert.equal(formatAxTree(node('heading')), `${AX_HEADER}\nheading "x"\n`);
  });
  test('a page that lost, renamed or repeated a landmark cannot define an expectation', () => {
    for (const route of Object.keys(expectedAt).filter(r => r !== '/lifeline.html')) {
      const path = pageFile(route), html = git('show', `${candidate.commit}:${path}`).toString();
      for (const tag of ['header', 'nav', 'main', 'footer']) { const without = html.replace(new RegExp(`<${tag}(?=[ >])`), '<div').replace(`</${tag}>`, '</div>'); assert.notEqual(without, html); assert.throws(() => expectedAccessibility(without, path), /exactly its required landmarks/, `${path} ${tag}`); }
      for (const changed of [html.replace('aria-label="Main navigation"', ''), html.replace('</main>', '</main><main></main>')]) assert.throws(() => expectedAccessibility(changed, path), /exactly its required landmarks/);
      assert.deepEqual(expectedAt[route].landmarks.map(l => l.role), ['banner', 'navigation', 'main', 'contentinfo']);
    }
  });
  test('pages with unnamed images, links or videos cannot define an expectation', () => {
    const html = git('show', `${candidate.commit}:timerline/index.html`).toString(); checkAccessibility(axAt['/timerline/'], expectedAccessibility(html, 'timerline/index.html'), 'portfolio.media', 'fixture');
    for (const [from, to] of [[/(<video [^>]*?) aria-label="[^"]*"/, '$1'], [/(<img [^>]*?) alt="[^"]+"/, '$1'], [/(<a class="details"|<a href="\/#projects")>[^<]*</, '$1><']]) { assert.match(html, from); assert.throws(() => expectedAccessibility(html.replace(from, to), 'timerline/index.html'), /unnamed/); }
  });
  test('inherited Git variables cannot substitute another candidate identity', () => {
    const saved = { ...process.env }; try { Object.assign(process.env, { GIT_DIR: join(tmp, 'nowhere.git'), GIT_WORK_TREE: tmp, GIT_OBJECT_DIRECTORY: join(tmp, 'objects') }); check(valid); } finally { for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_OBJECT_DIRECTORY']) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  test('replacement refs cannot substitute another candidate identity', () => {
    // In a disposable repository, replace the committed candidate by an empty commit.
    const repo = join(tmp, 'replaced'), env = { ...withoutGitVars(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    mkdirSync(repo); const inRepo = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { env, input: '' }).toString().trim();
    inRepo('init', '-q'); writeFileSync(join(repo, 'page.html'), 'reviewed\n'); inRepo('add', '-A'); inRepo('commit', '-qm', 'candidate');
    const real = candidateIdentity(repo); inRepo('replace', real.commit, inRepo('commit-tree', inRepo('mktree'), '-m', 'forged'));
    assert.notEqual(inRepo('rev-parse', 'HEAD^{tree}'), real.tree, 'the replacement must work for ordinary Git commands');
    assert.deepEqual(candidateIdentity(repo), real);
  });
  test('requires an expected candidate', () => { assert.throws(() => validateEvidence(valid, { catalog }), /Expected candidate/); assert.throws(() => check(valid, { candidate: other }), /does not match expected/); });
  test('evidence missing a scenario registered later is rejected', () => { const partial = makeRun(s => s.id !== 'portfolio.media'); assert.throws(() => check(partial), /Registered scenario missing from evidence: portfolio.media/); });
  console.log(`PASS: ${tests} evidence contract test groups`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
