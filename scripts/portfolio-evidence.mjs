// UI evidence contract for registered portfolio scenarios: where a run may be
// written, how its manifest binds candidate, catalog, scenarios, checkpoints and
// artifact hashes, and a fail-closed validator for a sealed run.
//
// CLI: node scripts/portfolio-evidence.mjs <run-dir> --candidate <commit>
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, FIELDS, checkAccessibility, expectedAccessibility } from './portfolio-accessibility.mjs';
import { withoutGitVars } from './git-env.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_PATH = 'verification/ui-catalog.json';
export const MANIFEST_SCHEMA = 'northsignalstudio.ui-evidence.v1';
const ARTIFACT_EXT = { screenshot: '.png', accessibility: '-ax.txt' };
export const AX_HEADER = '# accessibility-tree v2';
const fail = msg => { throw new Error(msg); };
const sha = b => createHash('sha256').update(b).digest('hex');
// Always reads the named repository and its real objects: inherited GIT_* variables
// and replacement refs must not be able to substitute another identity.
const gitIn = (root, ...args) => execFileSync('git', ['-C', root, ...args], { env: { ...withoutGitVars(), GIT_NO_REPLACE_OBJECTS: '1' }, maxBuffer: 64 * 1024 * 1024 });
export const pageFile = route => route === '/' ? 'index.html' : route.endsWith('/') ? route.slice(1) + 'index.html' : route.slice(1);
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names, where) => { if (!isObject(x) || Object.keys(x).sort().join('|') !== [...names].sort().join('|')) fail(`Evidence ${where} has unexpected or missing fields`); };

export const catalogScenarios = (catalog, source) => catalog.scenarios.filter(s => s.source === source);
export const newRunId = (now = new Date()) => `portfolio-browser-${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}-${randomBytes(4).toString('hex')}`;

// A run directory must be <Evidence>/<project>/<work-unit>/<run-id>, inside an
// Evidence root that already exists, and must not exist yet: evidence from
// different runs or candidates can never be mixed or overwritten.
export function checkRunDir(runDir, catalog) {
  if (typeof runDir !== 'string' || !isAbsolute(runDir) || resolve(runDir) !== runDir.replace(/\/+$/, '')) fail('Run directory must be an absolute normalized path');
  const run = basename(runDir), work = basename(dirname(runDir)), project = basename(dirname(dirname(runDir))), evidence = dirname(dirname(dirname(runDir)));
  if (basename(evidence) !== 'Evidence') fail('Run directory must be <Evidence>/<project>/<work-unit>/<run-id>');
  if (project !== catalog.evidence.project) fail(`Evidence project must be ${catalog.evidence.project}`);
  if (!/^[A-Z][A-Z0-9]*-[0-9]+$/.test(work)) fail('Work unit must be a ticket key such as NORD-4');
  if (!new RegExp(catalog.evidence.run_id_pattern).test(run)) fail('Run id does not match the catalog run_id_pattern');
  let real; try { real = realpathSync(evidence); } catch { fail('Evidence root does not exist or does not resolve'); }
  if (!lstatSync(real).isDirectory()) fail('Evidence root is not a directory');
  if (existsSync(runDir)) fail('Run directory already exists; evidence runs are never reused or overwritten');
  return { project, workUnit: work, runId: run };
}

// The verifier must run from a committed, clean checkout so the evidence binds
// one immutable candidate.
export function candidateIdentity(root = ROOT) {
  const git = (...args) => gitIn(root, ...args).toString().trim();
  const status = git('status', '--porcelain', '--untracked-files=all', '--ignored=no');
  if (status) fail('Working tree is not clean; commit the candidate before qualifying evidence:\n' + status);
  return { commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}') };
}

export function formatAxTree(nodes) {
  const byId = new Map(nodes.map(n => [n.nodeId, n]));
  const lines = [AX_HEADER];
  const visit = (n, depth) => {
    const role = n.role?.value ?? 'unknown', name = n.name?.value ?? '';
    const shown = !n.ignored && role !== 'InlineTextBox';
    // Chrome reports checked and invalid as text. A field's typed value is never a state.
    const names = ACTIONS.includes(role) ? ['focusable', 'disabled'] : FIELDS.includes(role) ? ['focusable', 'disabled', 'checked', 'required', 'invalid'] : [];
    const states = names.filter(s => [true, 'true'].includes(n.properties?.find(p => p.name === s)?.value?.value));
    if (shown) lines.push(`${'  '.repeat(depth)}${role}${name ? ' ' + JSON.stringify(name) : ''}${states.length ? ` [${states.join(' ')}]` : ''}`);
    for (const c of n.childIds ?? []) if (byId.has(c)) visit(byId.get(c), shown ? depth + 1 : depth);
  };
  for (const n of nodes.filter(n => !n.parentId || !byId.has(n.parentId))) visit(n, 0);
  return lines.join('\n') + '\n';
}

// Writes the run's artifacts under raw/ and seals manifests/run.json atomically.
export class EvidenceRun {
  constructor(runDir, catalog, { candidate, verifier, command, browser }) {
    const id = checkRunDir(runDir, catalog);
    mkdirSync(runDir, { recursive: true }); mkdirSync(join(runDir, 'raw'));
    Object.assign(this, { runDir, catalog, id, candidate, verifier, command, browser, scenarios: [], artifacts: [], started: new Date().toISOString() });
  }
  write(rel, bytes, kind, supports) {
    const path = 'raw/' + rel, target = join(this.runDir, path);
    if (existsSync(target)) fail(`Artifact already written: ${path}`);
    mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes, { flag: 'wx' });
    const digest = sha(bytes);
    this.artifacts.push({ artifact_id: rel.replace(/[^A-Za-z0-9]+/g, '-'), path, artifact_kind: 'file', evidence_kind: kind, retention_class: 'canonical', disposition: 'retained', sha256: digest, logical_content_sha256: digest, size_bytes: bytes.length, supports });
    return path;
  }
  checkpoint(scenario, checkpoint, png, ax) {
    const supports = [scenario.id + '/' + checkpoint.id];
    const shot = this.write(`${scenario.id}/${checkpoint.id}${ARTIFACT_EXT.screenshot}`, png, 'screenshot', supports);
    const tree = this.write(`${scenario.id}/${checkpoint.id}${ARTIFACT_EXT.accessibility}`, Buffer.from(ax), 'accessibility', supports);
    return { id: checkpoint.id, route: checkpoint.route, artifacts: { screenshot: shot, accessibility: tree } };
  }
  seal(result, log) {
    if (log !== undefined) this.write('runner-log.txt', Buffer.from(log), 'log', ['run']);
    const manifest = { schema: MANIFEST_SCHEMA, run_id: this.id.runId, project: this.id.project, work_unit: this.id.workUnit, started_at: this.started, finished_at: new Date().toISOString(), candidate: this.candidate, verifier: this.verifier, command: this.command, browser: this.browser, catalog_sha256: this.verifier.catalog_sha256, result, scenarios: this.scenarios, artifacts: this.artifacts, retention_state: 'sealed' };
    const dir = join(this.runDir, 'manifests'); mkdirSync(dir);
    const tmp = join(dir, '.run.json.tmp'); writeFileSync(tmp, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' }); renameSync(tmp, join(dir, 'run.json'));
    return manifest;
  }
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), st = lstatSync(p);
    if (st.isSymbolicLink()) fail(`Symbolic link in evidence: ${relative(base, p)}`);
    if (st.isDirectory()) out.push(...listFiles(p, base)); else if (st.isFile()) out.push(relative(base, p).split(sep).join('/')); else fail(`Nonregular evidence entry: ${relative(base, p)}`);
  }
  return out;
}

// Fails closed unless the sealed run proves every registered scenario and
// checkpoint for `source` passed on `candidate`, with intact artifacts and
// accessibility trees that expose what the candidate's pages require.
export function validateEvidence(runDir, { candidate, catalog, source = 'scripts/test-portfolio-browser.mjs' }) {
  if (!/^[0-9a-f]{40}$/.test(candidate ?? '')) fail('Expected candidate commit is required');
  let m; try { m = JSON.parse(readFileSync(join(runDir, 'manifests/run.json'), 'utf8')); } catch (e) { fail(`Missing or malformed evidence manifest: ${e.message}`); }
  keys(m, ['schema', 'run_id', 'project', 'work_unit', 'started_at', 'finished_at', 'candidate', 'verifier', 'command', 'browser', 'catalog_sha256', 'result', 'scenarios', 'artifacts', 'retention_state'], 'manifest');
  if (m.schema !== MANIFEST_SCHEMA || m.schema !== catalog.evidence.manifest_schema) fail('Unexpected evidence manifest schema');
  if (m.retention_state !== 'sealed') fail('Evidence run is not sealed');
  if (m.run_id !== basename(runDir) || m.work_unit !== basename(dirname(runDir)) || m.project !== basename(dirname(dirname(runDir))) || m.project !== catalog.evidence.project) fail('Run identity does not match its directory');
  if (!new RegExp(catalog.evidence.run_id_pattern).test(m.run_id)) fail('Run id does not match the catalog run_id_pattern');
  keys(m.candidate, ['commit', 'tree'], 'candidate');
  if (m.candidate.commit !== candidate) fail(`Evidence candidate ${m.candidate.commit} does not match expected ${candidate}`);
  if (!/^[0-9a-f]{40}$/.test(m.candidate.tree)) fail('Invalid candidate tree');
  keys(m.verifier, ['commit', 'source_sha256', 'catalog_sha256'], 'verifier');
  if (m.verifier.commit !== candidate) fail('Verifier was not run from the candidate commit');
  const git = (...args) => gitIn(ROOT, ...args);
  if (m.candidate.tree !== git('rev-parse', candidate + '^{tree}').toString().trim()) fail('Evidence candidate tree mismatch');
  if (m.verifier.source_sha256 !== sha(git('show', candidate + ':' + source))) fail('Evidence verifier source hash mismatch');
  const catalogSha = sha(Buffer.from(JSON.stringify(catalog)));
  if (m.catalog_sha256 !== catalogSha || m.verifier.catalog_sha256 !== catalogSha) fail('Evidence is not bound to the registered catalog');
  if (!Array.isArray(m.command) || !m.command.length || !isObject(m.browser) || typeof m.browser.product !== 'string' || !m.browser.product) fail('Missing command or browser identity');
  if (m.result !== 'PASS') fail(`Evidence run result is ${JSON.stringify(m.result)}`);
  if (!Array.isArray(m.artifacts) || !Array.isArray(m.scenarios)) fail('Missing artifact or scenario records');
  const artifacts = new Map(), ids = new Set();
  for (const a of m.artifacts) {
    keys(a, ['artifact_id', 'path', 'artifact_kind', 'evidence_kind', 'retention_class', 'disposition', 'sha256', 'logical_content_sha256', 'size_bytes', 'supports'], 'artifact');
    if (ids.has(a.artifact_id) || artifacts.has(a.path)) fail(`Duplicate artifact record: ${a.path}`);
    ids.add(a.artifact_id); artifacts.set(a.path, a);
    if (!/^raw\/[A-Za-z0-9._/-]+$/.test(a.path) || a.path.split('/').includes('..')) fail(`Invalid artifact path: ${a.path}`);
    if (a.artifact_kind !== 'file' || a.retention_class !== 'canonical' || a.disposition !== 'retained' || a.sha256 !== a.logical_content_sha256 || !Array.isArray(a.supports) || !a.supports.length) fail(`Invalid artifact retention record: ${a.path}`);
    const p = join(runDir, a.path);
    let st; try { st = lstatSync(p); } catch { fail(`Missing evidence artifact: ${a.path}`); }
    if (!st.isFile()) fail(`Nonregular evidence artifact: ${a.path}`);
    const b = readFileSync(p);
    if (!b.length) fail(`Empty evidence artifact: ${a.path}`);
    if (b.length !== a.size_bytes || sha(b) !== a.sha256) fail(`Evidence artifact hash mismatch: ${a.path}`);
    if (a.evidence_kind === 'screenshot' && (!b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || b.toString('ascii', 12, 16) !== 'IHDR')) fail(`Invalid screenshot: ${a.path}`);
    if (a.evidence_kind === 'accessibility') { const t = b.toString('utf8'); if (!t.startsWith(AX_HEADER + '\n') || !/\n\s*RootWebArea\b/.test(t) || t.split('\n').length < 4) fail(`Invalid accessibility evidence: ${a.path}`); }
  }
  const present = listFiles(runDir).filter(f => f !== 'manifests/run.json');
  for (const f of present) if (!artifacts.has(f)) fail(`Unreferenced file in evidence run: ${f}`);
  const registered = catalogScenarios(catalog, source);
  const seen = new Set(), pages = new Map();
  const pageAt = route => { if (!pages.has(route)) pages.set(route, expectedAccessibility(git('show', `${candidate}:${pageFile(route)}`).toString(), pageFile(route))); return pages.get(route); };
  for (const s of m.scenarios) {
    keys(s, ['id', 'result', 'checkpoints'], 'scenario');
    const reg = registered.find(r => r.id === s.id);
    if (!reg) fail(`Unregistered scenario in evidence: ${s.id}`);
    if (seen.has(s.id)) fail(`Duplicate scenario in evidence: ${s.id}`);
    seen.add(s.id);
    if (s.result !== 'PASS') fail(`Scenario ${s.id} result is ${JSON.stringify(s.result)}`);
    if (!Array.isArray(s.checkpoints) || s.checkpoints.map(c => c.id).join('|') !== reg.checkpoints.map(c => c.id).join('|')) fail(`Scenario ${s.id} checkpoints do not match the catalog`);
    for (const [i, c] of s.checkpoints.entries()) {
      keys(c, ['id', 'route', 'artifacts'], 'checkpoint');
      if (c.route !== reg.checkpoints[i].route) fail(`Checkpoint ${s.id}/${c.id} route mismatch`);
      keys(c.artifacts, reg.checkpoints[i].artifacts, `checkpoint ${s.id}/${c.id} artifacts`);
      for (const kind of reg.checkpoints[i].artifacts) {
        const a = artifacts.get(c.artifacts[kind]);
        if (!a || a.evidence_kind !== kind || c.artifacts[kind] !== `raw/${s.id}/${c.id}${ARTIFACT_EXT[kind]}` || !a.supports.includes(`${s.id}/${c.id}`)) fail(`Checkpoint ${s.id}/${c.id} is missing bound ${kind} evidence`);
      }
      checkAccessibility(readFileSync(join(runDir, c.artifacts.accessibility), 'utf8'), pageAt(c.route), s.id, c.id);
    }
  }
  for (const r of registered) if (!seen.has(r.id)) fail(`Registered scenario missing from evidence: ${r.id}`);
  return m;
}

// The validator reads the catalog as committed in the candidate, never the
// working tree, so a later catalog edit cannot reinterpret old evidence.
export function catalogAt(commit, root = ROOT) {
  return JSON.parse(gitIn(root, 'show', `${commit}:${CATALOG_PATH}`).toString());
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 3 || args[1] !== '--candidate') fail('Usage: node scripts/portfolio-evidence.mjs <run-dir> --candidate <commit>');
  const m = validateEvidence(resolve(args[0]), { candidate: args[2], catalog: catalogAt(args[2]) });
  console.log(`PASS: sealed evidence ${m.run_id} binds ${m.scenarios.length} registered scenarios, ${m.scenarios.reduce((n, s) => n + s.checkpoints.length, 0)} checkpoints and ${m.artifacts.length} artifacts to ${m.candidate.commit}`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
