// Local-only browser regression for the generated portfolio; uses an installed
// Chrome and its DevTools pipe (no browser download, package installation, or
// live dashboard). Every scenario is registered in verification/ui-catalog.json
// and captures a screenshot and accessibility tree at each registered
// checkpoint into a new sealed evidence run:
//   node scripts/test-portfolio-browser.mjs <workspace>/Evidence/NorthSignalStudio/<work-unit>/<run-id>
// The run binds the clean committed candidate; validate it with
//   node scripts/portfolio-evidence.mjs <run-dir> --candidate <commit>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { browserEnvironment, findChrome } from './chrome.mjs';
import { render } from './portfolio.mjs';
import { CATALOG_PATH, EvidenceRun, candidateIdentity, catalogScenarios, checkRunDir, formatAxTree, pageFile } from './portfolio-evidence.mjs';
import { checkAccessibility, expectedAccessibility } from './portfolio-accessibility.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = 'scripts/test-portfolio-browser.mjs';
const ROUTES = ['/', '/timerline/', '/myram/', '/lifeline.html', '/runline/', '/farmline/', '/homepage-dashboard/'];
const BETA = '/beta/', BETA_FILES = ['/beta/index.html', '/beta/beta.css', '/beta/beta.js'];
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const sha = b => createHash('sha256').update(b).digest('hex');

// Registered scenario implementations. test-ui-catalog.mjs requires these ids
// to equal the catalog entries whose source is this file.
export const SCENARIOS = Object.freeze({
  'portfolio.desktop-1440': ctx => ctx.routeChecks(),
  'portfolio.narrow-390': ctx => ctx.routeChecks(),
  'portfolio.narrow-320': ctx => ctx.routeChecks(),
  'portfolio.mobile-390': ctx => ctx.routeChecks(),
  'portfolio.keyboard': ctx => ctx.keyboard(),
  'portfolio.media': ctx => ctx.media(),
  'portfolio.availability': ctx => ctx.availability(),
  'beta.links': ctx => ctx.betaLinks(),
  'beta.desktop-1440': ctx => ctx.betaLayout(),
  'beta.mobile-390': ctx => ctx.betaLayout(),
  'beta.narrow-320': ctx => ctx.betaLayout(),
  'beta.keyboard': ctx => ctx.betaKeyboard(),
  'beta.signup': ctx => ctx.betaSignup(),
  'beta.sends-nothing': ctx => ctx.betaSendsNothing(),
  'beta.no-script': ctx => ctx.betaNoScript()
});

// Expected availability per route, from the generator output for the
// committed manifest and approvals.
function expectedAvailability() {
  const data = JSON.parse(readFileSync(join(root, 'scripts/portfolio-content.json'), 'utf8'));
  const pages = render(data, readFileSync(join(root, 'lifeline.html'), 'utf8'), { root });
  const out = {};
  for (const r of ROUTES) {
    const html = pages[pageFile(r)];
    out[r] = {
      statuses: r === '/' ? [...html.matchAll(/<div>((?:iOS|macOS|Android) — [^<]+)<\/div>/g)].map(m => m[1]) : [...html.matchAll(/<h3>(iOS|macOS|Android)<\/h3><p class="small">([^<]+)</g)].map(m => `${m[1]}: ${m[2]}`),
      actions: [...html.matchAll(/<a [^>]*>((?:Request |Download |View on |Watch )[^<]*)<\/a>/g)].map(m => m[1])
    };
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  assert.equal(args.length, 1, 'Usage: node scripts/test-portfolio-browser.mjs <workspace>/Evidence/<project>/<work-unit>/<run-id>');
  const catalogBytes = readFileSync(join(root, CATALOG_PATH));
  const catalog = JSON.parse(catalogBytes);
  const registered = catalogScenarios(catalog, SOURCE);
  assert.deepEqual(registered.map(s => s.id).sort(), Object.keys(SCENARIOS).sort(), 'Runner scenarios must equal the catalog registration');
  // Fail closed before any output: exact clean candidate and a fresh run directory.
  const runDir = args[0];
  checkRunDir(runDir, catalog);
  const candidate = candidateIdentity(root);
  const chrome = findChrome(), environment = browserEnvironment(chrome);
  for (const p of ['support.html', 'privacy.html', 'terms.html', 'dashboard/index.html', 'myhealth.html', 'lifeline/oauth/callback/index.html', 'lifeline/sandbox/oauth/callback/index.html', 'icon.png', 'timerline/play-review/index.html']) assert.ok(statSync(join(root, p)).isFile(), `Missing preserved path ${p}`);
  const expected = expectedAvailability();
  const accessible = Object.fromEntries([...ROUTES, BETA].map(r => [r, expectedAccessibility(readFileSync(join(root, pageFile(r)), 'utf8'), pageFile(r))]));
  const data = JSON.parse(readFileSync(join(root, 'scripts/portfolio-content.json'), 'utf8'));
  const mediaFiles = data.products.flatMap(p => p.showcase ? p.showcase.assets.flatMap(a => a.files.map(f => '/' + f.path)) : []);
  const videoCount = Object.fromEntries(ROUTES.map(r => [r, 0]));
  for (const p of data.products) if (p.showcase) videoCount[p.id === 'lifeline' ? '/lifeline.html' : `/${p.id}/`] = p.showcase.assets.filter(a => a.type === 'video').length;
  const siteFiles = new Set([...BETA_FILES, '/privacy.html', ...ROUTES.map(r => r.endsWith('/') ? r + 'index.html' : r), '/portfolio/style.css', '/portfolio/showcase.css', ...mediaFiles, '/assets/studio-theme.css', '/icon.png', ...['myram', 'lifeline', 'timerline', 'homepage-dashboard'].map(id => '/assets/apps/' + id + '.png')]);
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url });
    try {
      let path = new URL(req.url, 'http://localhost').pathname; if (path.endsWith('/')) path += 'index.html';
      if (!siteFiles.has(path)) return res.writeHead(404).end();
      const f = join(root, path), body = readFileSync(f);
      const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.txt': 'text/plain' }[extname(f)];
      // Byte ranges let the media element seek and play like a static host.
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      if (range) { const start = +range[1], end = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1; return res.writeHead(206, { 'Content-Type': mime, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }).end(body.subarray(start, end + 1)); }
      res.writeHead(200, { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  const profile = mkdtempSync(join(tmpdir(), 'portfolio-browser-'));
  let child, run, log = '', current, captureFailure;
  const note = s => { log += s + '\n'; console.log(s); };
  try {
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
    const base = `http://127.0.0.1:${server.address().port}`;
    child = spawn(chrome, ['--headless', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--mute-audio', `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
    const pending = new Map(); let seq = 0; let buffer = Buffer.alloc(0); let browserError = '';
    child.stderr.on('data', b => { browserError = (browserError + b.toString()).slice(-8000); });
    const failPending = e => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(e); } pending.clear(); };
    child.on('error', failPending); child.on('exit', () => failPending(new Error('Browser exited: ' + browserError)));
    child.stdio[4].on('data', b => { buffer = Buffer.concat([buffer, b]); let index; while ((index = buffer.indexOf(0)) >= 0) { const raw = buffer.subarray(0, index); buffer = buffer.subarray(index + 1); if (!raw.length) continue; const msg = JSON.parse(raw.toString()); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); clearTimeout(p.timer); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); } } });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timeout: ${method}\n${browserError}`)); }, 15000); pending.set(id, { resolve, reject, timer }); child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); });
    const version = await send('Browser.getVersion');
    run = new EvidenceRun(runDir, catalog, { candidate, verifier: { commit: candidate.commit, source_sha256: sha(readFileSync(join(root, SOURCE))), catalog_sha256: sha(Buffer.from(JSON.stringify(catalog))) }, command: ['node', SOURCE, runDir], browser: { ...environment, product: version.product, revision: version.revision, user_agent: version.userAgent } });
    note(`Candidate ${candidate.commit} (tree ${candidate.tree}); ${version.product}; run ${run.id.runId}`);
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params = {}) => send(method, params, sessionId);
    const evalJS = async expression => { const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
    await call('Page.enable'); await call('Accessibility.enable');
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    async function until(expr, label, tries = 100) { for (let i = 0; i < tries; i++) { try { if (await evalJS(expr)) return; } catch {} await sleep(50); } throw new Error('Timed out: ' + label); }
    async function navigate(route) { const url = base + route; const result = await call('Page.navigate', { url }); if (result.errorText) throw new Error(result.errorText); await until(`location.href===${JSON.stringify(url)} && document.readyState==='complete'`, route); }
    async function key(name, code) { const params = { key: name, code: name, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }; await call('Input.dispatchKeyEvent', { type: 'keyDown', ...params }); await call('Input.dispatchKeyEvent', { type: 'keyUp', ...params }); }
    async function capture(scenario, checkpoint) {
      const png = Buffer.from((await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64');
      const { nodes } = await call('Accessibility.getFullAXTree');
      const text = formatAxTree(nodes);
      checkAccessibility(text, accessible[checkpoint.route], scenario.id, checkpoint.id);
      return run.checkpoint(scenario, checkpoint, png, text);
    }
    async function viewport(v) {
      await call('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: v.mobile ? 3 : 1, mobile: v.mobile, screenWidth: v.width, screenHeight: v.height });
      await call('Emulation.setTouchEmulationEnabled', { enabled: v.mobile, maxTouchPoints: v.mobile ? 5 : 1 });
      await call('Emulation.setUserAgentOverride', { userAgent: v.mobile ? MOBILE_UA : version.userAgent });
    }
    captureFailure = async s => {
      const png = Buffer.from((await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64');
      const { nodes } = await call('Accessibility.getFullAXTree');
      run.scenarios.at(-1).checkpoints.push(run.checkpoint(s, { id: 'failure', route: 'n/a' }, png, formatAxTree(nodes)));
    };
    const checkpointFor = (s, route) => s.checkpoints.find(c => c.route === route);
    // --- Beta signup page ---
    const click = async (selector, button = 'left') => {
      const at = await evalJS(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getClientRects()[0];return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...at, button, clickCount: 1 });
    };
    const colorScheme = value => call('Emulation.setEmulatedMedia', { features: value ? [{ name: 'prefers-color-scheme', value }] : [] });
    // Opens the page with a listener that runs after the page's own. It records
    // whether the page cancelled an email link, then cancels it itself, so no email
    // app opens.
    const openBeta = async () => {
      await navigate(BETA);
      await evalJS(`(()=>{window.mail=[];window.blocked=[];for(const type of ['click','auxclick'])addEventListener(type,e=>{const a=e.target.closest('a[href^="mailto:"]');if(a){window.mail.push({cancelled:e.defaultPrevented,href:a.href});e.preventDefault()}});document.addEventListener('securitypolicyviolation',e=>window.blocked.push(e.effectiveDirective))})()`);
    };
    const layout = async where => {
      assert.equal(await evalJS('document.querySelectorAll("h1").length'), 1, where);
      assert.ok(await evalJS('document.documentElement.scrollWidth <= innerWidth'), `${where} horizontal overflow`);
      assert.ok(await evalJS('[...document.images].every(i=>i.complete&&i.naturalWidth>0)'), `Broken image at ${where}`);
    };
    // The link, the visible message and its address must always agree.
    const draft = async (body, label) => {
      const shown = await evalJS('({text:document.getElementById("message").textContent,href:document.getElementById("send").getAttribute("href")})');
      const url = new URL(shown.href);
      assert.equal(url.protocol + url.pathname, 'mailto:northsignalstudio@proton.me', label);
      assert.deepEqual([...url.searchParams.keys()], ['subject', 'body'], label);
      assert.equal(url.searchParams.get('subject'), 'Timerline Android beta signup', label);
      assert.equal(url.searchParams.get('body').replaceAll('\r\n', '\n'), shown.text, label);
      for (const line of body) assert.ok(shown.text.split('\n').includes(line), `${label}: ${line}`);
    };
    const status = () => evalJS('document.getElementById("status").textContent');
    const fill = async () => { await click('#email'); await call('Input.insertText', { text: 'tester@example.com' }); await click('#agreement'); await click('#future'); };
    for (const scenario of registered) {
      current = scenario; requests.length = 0;
      const record = { id: scenario.id, result: 'FAIL', checkpoints: [] };
      run.scenarios.push(record);
      await viewport(scenario.viewport);
      const ctx = {
        // Established PR #65 route assertions, retained for every viewport.
        async routeChecks() {
          const { width } = scenario.viewport;
          for (const route of ROUTES) {
            await navigate(route);
            if (scenario.viewport.mobile) assert.ok(await evalJS('navigator.maxTouchPoints>0 && matchMedia("(pointer: coarse)").matches && /iPhone/.test(navigator.userAgent)'), 'Mobile emulation inactive');
            assert.equal(await evalJS('document.querySelectorAll("h1").length'), 1, route);
            assert.ok(await evalJS('document.documentElement.scrollWidth <= innerWidth'), `${route} horizontal overflow at ${width}`);
            assert.ok(await evalJS('(async()=>{await Promise.all([...document.images].map(i=>{i.loading="eager";return i.decode().catch(()=>null)}));return [...document.images].every(i=>i.complete&&i.naturalWidth>0)})()'), `Broken image at ${route}`);
            assert.equal(await evalJS('document.querySelectorAll("video").length'), videoCount[route], 'Unexpected video count');
            assert.ok(await evalJS('[...document.querySelectorAll("video")].every(v=>v.controls&&!v.autoplay&&v.querySelector("track[kind=captions]")&&v.closest("figure").querySelector("details"))'), 'Accessible video controls/captions/transcript');
            assert.deepEqual(await evalJS('[...document.links].map(a=>a.textContent.trim()).filter(t=>/^(Request |Download |View on |Watch )/i.test(t))'), expected[route].actions, `Access actions ${route}`);
            if (route !== '/lifeline.html') {
              await key('Tab', 9); assert.equal(await evalJS('document.activeElement.textContent.trim()'), 'Skip to content', route);
              await key('Enter', 13); await until('location.hash==="#main"', 'skip link');
              await evalJS('scrollTo(0,0)');
            }
            record.checkpoints.push(await capture(scenario, checkpointFor(scenario, route)));
          }
          await navigate('/'); await evalJS('[...document.links].find(a=>a.textContent.trim()==="Explore MyRAM").click()'); await until(`location.href===${JSON.stringify(base + '/myram/')} && document.readyState==='complete'`, 'MyRAM navigation');
          assert.deepEqual(await evalJS('[...document.querySelectorAll("section.platform")].map(s=>s.querySelector("h3").textContent+": "+s.querySelector("p.small").textContent)'), expected['/myram/'].statuses, 'MyRAM availability after navigation');
          note(`PASS ${scenario.id}: 7 generated pages, navigation, no overflow and keyboard skip link at ${width}px${scenario.viewport.mobile ? ' with mobile emulation' : ''}`);
        },
        async keyboard() {
          for (const route of ROUTES) {
            await navigate(route);
            // Tabbable elements in document order, excluding the header when the skip link is used.
            const expectedStops = await evalJS(`(()=>{const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'};const all=[...document.querySelectorAll('a[href],button,input,select,textarea,summary')].filter(vis);const main=document.getElementById('main');const skip=document.querySelector('a.skip');return all.filter(e=>!skip||main.compareDocumentPosition(e)&(Node.DOCUMENT_POSITION_FOLLOWING|Node.DOCUMENT_POSITION_CONTAINED_BY)).map((e,i)=>{e.dataset.kbdStop=String(i);return e.outerHTML.slice(0,160)})})()`);
            await key('Tab', 9);
            if (route !== '/lifeline.html') {
              assert.equal(await evalJS('document.activeElement.textContent.trim()'), 'Skip to content', route);
              await key('Enter', 13); await until('location.hash==="#main"', 'skip link');
              await key('Tab', 9);
            }
            const stops = [];
            // Native video controls add their own focus stops between page elements.
            for (let i = 0; i < expectedStops.length + 12 * videoCount[route] + 12 && stops.length < expectedStops.length; i++) {
              const focus = await evalJS(`(()=>{const e=document.activeElement;if(!e||e===document.body)return null;const s=getComputedStyle(e);return {stop:e.dataset.kbdStop===undefined?null:Number(e.dataset.kbdStop),visible:e.matches(':focus-visible')&&(s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0||s.boxShadow!=='none')}})()`);
              if (focus && focus.stop !== null && stops.at(-1) !== focus.stop) { assert.ok(focus.visible, `No visible focus indicator on ${route}: ${expectedStops[focus.stop]}`); stops.push(focus.stop); }
              if (stops.length < expectedStops.length) await key('Tab', 9);
            }
            assert.deepEqual(stops.map(i => expectedStops[i]), expectedStops, `Keyboard focus order on ${route}`);
            await evalJS('scrollTo(0,0)');
            record.checkpoints.push(await capture(scenario, checkpointFor(scenario, route)));
          }
          note(`PASS ${scenario.id}: skip link and complete visible keyboard focus order on 7 pages`);
        },
        async media() {
          let played = 0;
          for (const c of scenario.checkpoints) {
            await navigate(c.route);
            const n = await evalJS('document.querySelectorAll("video").length');
            assert.equal(n, videoCount[c.route], `Video count ${c.route}`);
            for (let i = 0; i < n; i++) {
              const v = `document.querySelectorAll("video")[${i}]`;
              await evalJS(`(async()=>{const v=${v};v.scrollIntoView();v.muted=true;v.preload='auto';const t=v.querySelector('track');t.track.mode='showing';await v.play();return true})()`);
              await until(`${v}.currentTime>0.5&&${v}.readyState>=2&&!${v}.error&&${v}.videoWidth>0`, `playback ${c.route} #${i}`, 200);
              await until(`${v}.querySelector('track').readyState===2&&${v}.textTracks[0].cues.length>0`, `captions ${c.route} #${i}`);
              assert.ok(await evalJS(`(()=>{const v=${v};const t=v.textTracks[0];return t.kind==='captions'&&t.language==='en'&&t.mode==='showing'&&[...t.cues].some(q=>q.text.trim())&&v.closest('figure').querySelector('details p').textContent.trim().length>20})()`), `Captions/transcript ${c.route} #${i}`);
              await evalJS(`${v}.pause()`);
              played++;
            }
            assert.ok(await evalJS('(async()=>{const ps=[...document.querySelectorAll("video")].map(v=>{const i=new Image();i.src=v.poster;return i.decode().then(()=>i.naturalWidth>0,()=>false)});return (await Promise.all(ps)).every(Boolean)})()'), `Poster decode ${c.route}`);
            record.checkpoints.push(await capture(scenario, c));
          }
          assert.equal(played, Object.values(videoCount).reduce((a, b) => a + b, 0));
          note(`PASS ${scenario.id}: ${played} videos played with loaded English captions and transcripts`);
        },
        async availability() {
          for (const route of ROUTES) {
            await navigate(route);
            const shown = await evalJS(route === '/' ? '[...document.querySelectorAll(".card .status div")].map(d=>d.textContent.trim())' : '[...document.querySelectorAll("section.platform")].map(s=>s.querySelector("h3").textContent+": "+s.querySelector("p.small").textContent)');
            assert.deepEqual(shown, expected[route].statuses, `Rendered availability ${route}`);
            const actions = await evalJS('[...document.links].map(a=>a.textContent.trim()).filter(t=>/^(Request |Download |View on |Watch )/.test(t))');
            assert.deepEqual(actions, expected[route].actions, `Access actions ${route}`);
            assert.ok(await evalJS('!/Request Beta Access|TestFlight|Private beta|release pending/i.test(document.body.innerText)'), `Unapproved availability claim ${route}`);
            record.checkpoints.push(await capture(scenario, checkpointFor(scenario, route)));
          }
          note(`PASS ${scenario.id}: rendered statuses equal approved generator output; access actions limited to approved records (${Object.values(expected).reduce((n, x) => n + x.actions.length, 0)})`);
        }
      };
      Object.assign(ctx, {
        async betaLinks() {
          for (const [i, [route, label]] of [['/', 'Join the Android beta'], ['/timerline/', 'Volunteer to test Timerline on Android.']].entries()) {
            await navigate(route);
            assert.deepEqual(await evalJS('[...document.links].filter(a=>a.getAttribute("href")==="/beta/").map(a=>a.textContent)'), [label], route);
            await click('a[href="/beta/"]'); await until(`location.href===${JSON.stringify(base + BETA)} && document.readyState==='complete' && !document.getElementById('fields').hidden`, `beta link on ${route}`);
            record.checkpoints.push(await capture(scenario, scenario.checkpoints[i]));
          }
          for (const route of ROUTES.filter(r => !['/', '/timerline/'].includes(r))) { await navigate(route); assert.equal(await evalJS('[...document.links].filter(a=>a.pathname.startsWith("/beta")).length'), 0, route); }
          await openBeta(); await click('a[href="/privacy.html#beta-testing"]'); await until(`location.pathname==='/privacy.html' && document.readyState==='complete'`, 'privacy link');
          assert.ok(await evalJS('document.body.innerText.includes("Beta Testing")'), 'Privacy policy covers beta testing');
        },
        async betaLayout() {
          for (const c of scenario.checkpoints) {
            await colorScheme(c.id); await openBeta();
            assert.ok(await evalJS(`matchMedia('(prefers-color-scheme: ${c.id})').matches`), 'Color scheme inactive');
            await layout(`${scenario.id}/${c.id}`);
            record.checkpoints.push(await capture(scenario, c));
            // Error text and the filled states must fit and stay readable too.
            await click('#send'); await layout(`${scenario.id}/${c.id} with errors`); await fill();
            const contrast = await evalJS(`(()=>{const lum=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);return v[0]*0.2126+v[1]*0.7152+v[2]*0.0722};const bg=e=>{while(e){const c=getComputedStyle(e).backgroundColor;if(!/, 0\\)$/.test(c))return c;e=e.parentElement}return 'rgb(255,255,255)'};return [...document.querySelectorAll('main *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||e.matches('.error')).map(e=>{const [a,b]=[lum(getComputedStyle(e).color),lum(bg(e))].sort((x,y)=>y-x);return [(a+0.05)/(b+0.05),e.id||e.className||e.tagName]}).filter(([r])=>r<4.5)})()`);
            assert.deepEqual(contrast, [], `Low contrast at ${scenario.id}/${c.id}`);
            await evalJS('scrollTo(0,document.body.scrollHeight)'); await click('#copy'); await until('document.getElementById("status").textContent', 'copy result');
            assert.ok(await evalJS('(()=>{const r=document.getElementById("status").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()'), `Copy result out of view at ${scenario.id}/${c.id}`);
            assert.ok(await evalJS(`['#agreement','#future'].every(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return e.checked&&r.width===r.height&&r.width>=24&&c.borderRadius==='0px'})`), 'Square checkboxes');
          }
        },
        async betaKeyboard() {
          await openBeta();
          const stops = [];
          for (let i = 0; i < 40; i++) {
            await key('Tab', 9);
            const focus = await evalJS(`(()=>{const e=document.activeElement;if(!e||e===document.body)return null;const s=getComputedStyle(e);return {name:e.id||e.textContent.trim(),visible:e.matches(':focus-visible')&&(s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0||e.classList.contains('skip'))}})()`);
            if (!focus || stops.includes(focus.name)) break;
            assert.ok(focus.visible, `No visible focus indicator: ${focus.name}`); stops.push(focus.name);
          }
          assert.deepEqual(stops, ['Skip to content', 'North Signal Studio', 'Projects', 'Engineering', 'Contact', 'email', 'agreement', 'future', 'send', 'copy', 'Read how we handle signups', 'Support', 'Privacy Policy', 'Terms & Conditions', 'Open Flight Control']);
          await evalJS('document.activeElement.blur();scrollTo(0,0)');
          record.checkpoints.push(await capture(scenario, scenario.checkpoints[0]));
          // The whole signup works from the keyboard.
          await evalJS('document.getElementById("email").focus()'); await call('Input.insertText', { text: 'tester@example.com' });
          await key('Tab', 9); await key(' ', 32); await key('Tab', 9); await key('Tab', 9); await key('Enter', 13);
          assert.deepEqual(await evalJS('window.mail.map(m=>m.cancelled)'), [false], 'Keyboard signup');
          await draft(['Google Play account email: tester@example.com', 'I can test for at least 14 days and provide feedback: yes', 'Email me about future beta tests: no'], 'keyboard');
        },
        async betaSignup() {
          const at = id => scenario.checkpoints.find(c => c.id === id);
          await openBeta(); await draft(['Google Play account email: [your Google Play account email]', 'I can test for at least 14 days and provide feedback: not given', 'Email me about future beta tests: no'], 'initial');
          assert.equal(await evalJS('document.getElementById("future").checked||document.getElementById("agreement").checked'), false, 'Nothing is preselected');
          for (const control of ['#copy', '#send']) { await click(control); assert.equal(await evalJS('document.activeElement.id'), 'email', control); assert.match(await status(), /isn’t complete yet/, control); }
          assert.deepEqual(await evalJS('window.mail.map(m=>m.cancelled)'), [true], 'An incomplete signup must not open the message');
          record.checkpoints.push(await capture(scenario, at('errors')));
          await openBeta(); await click('#send', 'middle');
          assert.deepEqual(await evalJS('[window.mail.map(m=>m.cancelled),document.activeElement.id]'), [[true], 'email'], 'A middle click must not open an incomplete message');
          await click('#email'); await call('Input.insertText', { text: 'tester@' }); await click('#agreement'); await click('#send');
          assert.deepEqual(await evalJS('[window.mail.at(-1).cancelled,document.getElementById("email").getAttribute("aria-invalid"),document.getElementById("agreement").getAttribute("aria-invalid")]'), [true, 'true', 'false'], 'Partial email');
          await openBeta(); await fill(); await click('#send');
          assert.deepEqual(await evalJS('window.mail.map(m=>m.cancelled)'), [false], 'A complete signup opens the message');
          const filled = ['Google Play account email: tester@example.com', 'I can test for at least 14 days and provide feedback: yes', 'Email me about future beta tests: yes'];
          await draft(filled, 'complete');
          record.checkpoints.push(await capture(scenario, at('complete')));
          await click('#send', 'middle'); assert.deepEqual(await evalJS('window.mail.map(m=>m.cancelled)'), [false, false], 'A middle click opens a complete message');
          const permission = (name, setting) => send('Browser.setPermission', { permission: { name, ...(name === 'clipboard-write' ? { allowWithoutSanitization: false } : {}) }, setting, origin: base });
          for (const name of ['clipboard-write', 'clipboard-read']) await permission(name, 'granted');
          await click('#copy'); await until('/^Message copied/.test(document.getElementById("status").textContent)', 'copy');
          assert.equal(await evalJS('navigator.clipboard.readText()'), await evalJS('document.getElementById("message").textContent'), 'Copied text');
          record.checkpoints.push(await capture(scenario, at('copied')));
          await permission('clipboard-write', 'denied');
          await click('#copy'); await until('/couldn’t be copied/.test(document.getElementById("status").textContent)', 'copy failure');
          await draft(filled, 'after a failed copy');
          record.checkpoints.push(await capture(scenario, at('copy-failed')));
        },
        async betaSendsNothing() {
          await openBeta(); await click('#email'); await call('Input.insertText', { text: 'tester@example.com' });
          requests.length = 0; await key('Enter', 13); await sleep(200);
          assert.equal(await evalJS('location.href'), base + BETA); assert.deepEqual(requests, []); assert.deepEqual(await evalJS('window.mail'), []);
          assert.deepEqual(await evalJS('[localStorage.length,sessionStorage.length,document.cookie]'), [0, 0, '']);
          record.checkpoints.push(await capture(scenario, scenario.checkpoints[0]));
          assert.equal(await evalJS('fetch("/icon.png").then(()=>"sent",()=>"blocked")'), 'blocked', 'Network request');
          await evalJS('(()=>{const f=document.createElement("form"),i=document.createElement("input");f.action="/privacy.html";i.name="email";i.value="tester@example.com";f.append(i);document.body.append(f);f.submit()})()'); await sleep(200);
          assert.equal(await evalJS('location.href'), base + BETA, 'Form submission'); assert.deepEqual(requests, []);
          assert.deepEqual(await evalJS('window.blocked'), ['connect-src', 'form-action']);
        },
        async betaNoScript() {
          await call('Emulation.setScriptExecutionDisabled', { value: true });
          try {
            await navigate(BETA); await layout(scenario.id);
            await draft(['Google Play account email: [your Google Play account email]', 'I can test for at least 14 days and provide feedback: [yes or no]', 'Email me about future beta tests: [yes or no]'], 'without JavaScript');
            record.checkpoints.push(await capture(scenario, scenario.checkpoints[0]));
          } finally { await call('Emulation.setScriptExecutionDisabled', { value: false }); }
        }
      });
      await SCENARIOS[scenario.id](ctx);
      if (scenario.id.startsWith('beta.')) {
        await colorScheme(null);
        for (const r of requests) assert.ok(r.method === 'GET' && siteFiles.has(r.url.endsWith('/') ? r.url + 'index.html' : r.url), `Unexpected request in ${scenario.id}: ${r.method} ${r.url}`);
        note(`PASS ${scenario.id}: ${scenario.checkpoints.length} checkpoints; no submission or unexpected request`);
      }
      record.result = 'PASS';
    }
    await send('Browser.close').catch(() => {});
    const manifest = run.seal('PASS', log);
    console.log(`PASS: ${manifest.scenarios.length} registered scenarios, ${manifest.artifacts.length} artifacts sealed in ${runDir}`);
  } catch (err) {
    if (run && current) {
      note(`FAIL ${current.id}: ${err.stack ?? err}`);
      if (captureFailure) await captureFailure(current).catch(e => note('Failure capture unavailable: ' + e.message));
      try { run.seal('FAIL', log); } catch {}
    }
    throw err;
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(r => { const t = setTimeout(r, 2000); child.once('exit', () => { clearTimeout(t); r(); }); }); if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }
    // A Chrome helper can outlive the browser and hold this pipe open.
    child?.stderr.destroy();
    await new Promise(r => server.close(() => r()));
    // That helper can also still be writing to the profile, so retry until it is gone.
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
