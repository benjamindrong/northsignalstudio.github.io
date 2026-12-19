// Local-only browser regression; uses an installed Chrome/Chromium and its
// DevTools pipe (no browser download, package installation, or live dashboard).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const evidence=process.argv[2];
assert.ok(evidence,'Usage: node scripts/test-portfolio-browser.mjs <private evidence directory>');
const chrome=[process.env.PORTFOLIO_CHROME,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>p&&existsSync(p));
assert.ok(chrome,'Installed Chrome/Chromium not found; set PORTFOLIO_CHROME to its existing executable.');
const profile=mkdtempSync(join(tmpdir(),'portfolio-browser-'));
const routes=['/','/timerline/','/myram/','/lifeline.html','/runline/','/farmline/','/homepage-dashboard/'];
import { loadShowcase } from './portfolio-showcase.mjs';
const showcase=loadShowcase(root);
const mediaFiles=Object.values(showcase).flatMap(g=>g.assets.flatMap(a=>a.files.map(f=>'/'+f.path)));
const siteFiles=new Set([...routes.map(r=>r.endsWith('/')?r+'index.html':r),'/portfolio/style.css','/portfolio/showcase.css',...mediaFiles,'/assets/studio-theme.css','/icon.png',...['myram','lifeline','timerline','homepage-dashboard'].map(id=>'/assets/apps/'+id+'.png')]);
const server=createServer((req,res)=>{
  try {let path=new URL(req.url,'http://localhost').pathname;if(path.endsWith('/'))path+='index.html';
    if(!siteFiles.has(path))return res.writeHead(404).end();
    const f=join(root,path);const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.vtt':'text/vtt','.txt':'text/plain'}[extname(f)];
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store'}).end(readFileSync(f));
  }catch{res.writeHead(404).end();}
});
let child;
try{
  for(const p of ['support.html','privacy.html','terms.html','dashboard/index.html','myhealth.html','lifeline/oauth/callback/index.html','lifeline/sandbox/oauth/callback/index.html','icon.png'])assert.ok(statSync(join(root,p)).isFile(),`Missing preserved path ${p}`);
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const base=`http://127.0.0.1:${server.address().port}`;
  child=spawn(chrome,['--headless','--disable-background-networking','--no-first-run','--no-default-browser-check',`--user-data-dir=${profile}`,'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
  const pending=new Map();let seq=0;let buffer=Buffer.alloc(0);let browserError='';
  child.stderr.on('data',b=>{browserError=(browserError+b.toString()).slice(-8000);});
  const failPending=e=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(e);}pending.clear();};
  child.on('error',failPending);child.on('exit',()=>failPending(new Error('Browser exited: '+browserError)));
  child.stdio[4].on('data',b=>{buffer=Buffer.concat([buffer,b]);let index;while((index=buffer.indexOf(0))>=0){const raw=buffer.subarray(0,index);buffer=buffer.subarray(index+1);if(!raw.length)continue;const msg=JSON.parse(raw.toString());if(msg.id&&pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(new Error(JSON.stringify(msg.error))):p.resolve(msg.result);}}});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`Browser command timeout: ${method}\n${browserError}`));},15000);pending.set(id,{resolve,reject,timer});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const call=(method,params={})=>send(method,params,sessionId);
  const evalJS=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
  await call('Page.enable');
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(expr,label){for(let i=0;i<100;i++){try{if(await evalJS(expr))return;}catch{}await sleep(50);}throw new Error('Timed out: '+label);}
  async function navigate(route){const url=base+route;const result=await call('Page.navigate',{url});if(result.errorText)throw new Error(result.errorText);await until(`location.href===${JSON.stringify(url)} && document.readyState==='complete'`,route);}
  async function key(name,code){const params={key:name,code:name,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await call('Input.dispatchKeyEvent',{type:'keyDown',...params});await call('Input.dispatchKeyEvent',{type:'keyUp',...params});}
  mkdirSync(evidence,{recursive:true});
  for(const [width,height] of [[1440,900],[390,844],[320,800]]){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    for(const route of routes){await navigate(route);
      assert.equal(await evalJS('document.querySelectorAll("h1").length'),1,route);
      assert.ok(await evalJS('document.documentElement.scrollWidth <= innerWidth'),`${route} horizontal overflow at ${width}`);
      assert.ok(await evalJS('(async()=>{await Promise.all([...document.images].map(i=>{i.loading="eager";return i.decode().catch(()=>null)}));return [...document.images].every(i=>i.complete&&i.naturalWidth>0)})()'),`Broken image at ${route}`);
      const expectedVideos=route==='/'?0:route==='/myram/'?2:1;
      assert.equal(await evalJS('document.querySelectorAll("video").length'),expectedVideos,'Unexpected video count');
      assert.ok(await evalJS('[...document.querySelectorAll("video")].every(v=>v.controls&&!v.autoplay&&v.querySelector("track[kind=captions]")&&v.closest("figure").querySelector("details"))'),'Accessible video controls/captions/transcript');
      assert.equal(await evalJS('[...document.links].filter(a=>a.textContent.trim()==="Request Beta Access").length'),route==='/myram/'?1:0);
      assert.ok(await evalJS('![...document.links].some(a=>/^(Download |Request .* test access|Watch .* demo)/.test(a.textContent.trim()))'),'Unexpected availability action');
      if(route!=='/lifeline.html'){
        await key('Tab',9);assert.equal(await evalJS('document.activeElement.textContent.trim()'),'Skip to content',route);
        await key('Enter',13);await until('location.hash==="#main"','skip link');
      }
      if((route==='/'&&width!==320)||(route==='/myram/'&&width===390)){
        const result=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(evidence,`${route==='/'?'home':'myram'}-${width}.png`),Buffer.from(result.data,'base64'));
      }
    }
    await navigate('/');await evalJS('[...document.links].find(a=>a.textContent.trim()==="Explore MyRAM").click()');await until(`location.href===${JSON.stringify(base+'/myram/')} && document.readyState==='complete'`,'MyRAM navigation');assert.ok(await evalJS('document.body.innerText.includes("Release planned; synchronization not ready")'));
    console.log(`PASS: 7 generated pages, navigation, no overflow and keyboard skip link at ${width}px`);
  }
  await send('Browser.close').catch(()=>{});
} finally {
  if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>{const t=setTimeout(r,2000);child.once('exit',()=>{clearTimeout(t);r();});});if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');}
  await new Promise(r=>server.close(()=>r()));rmSync(profile,{recursive:true,force:true});
}
