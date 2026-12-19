// Demo media are independent of distribution activation. This exact catalog
// digest binds the operator-approved media, public descriptions and captions.
// Changing the catalog requires a new explicit review, not a manifest-only edit.
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const SHA = '5aa1d0b258897f22c5ae866748e5c38769259be15acd562ee06da35d898e1528';
const hash=b=>createHash('sha256').update(b).digest('hex');
const e=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const require=(ok,msg)=>{if(!ok)throw new Error(msg);};
const products=['timerline','myram','lifeline','runline','farmline','homepage-dashboard'];
export function loadShowcase(root){
  const bytes=readFileSync(join(root,'scripts/portfolio-showcase.json'));
  require(hash(bytes)===SHA,'Unapproved showcase catalog');
  const data=JSON.parse(bytes), paths=new Set(), ids=new Set();
  require(Object.keys(data).join('|')===products.join('|'),'Invalid showcase product set');
  let images=0,videos=0,total=0;
  for(const [product,group] of Object.entries(data)){
    require(group.assets.some(a=>a.id===group.cover&&a.type==='image'),'Invalid cover');
    for(const a of group.assets){
      require(!ids.has(a.id)&&a.id.startsWith(product+'-')&&a.alt&&a.title,'Invalid showcase metadata');ids.add(a.id);
      const exts=a.files.map(f=>f.path.split('.').pop());
      require(a.type==='image'?(exts.filter(x=>x==='png').length===1&&exts.filter(x=>x==='webp').length===exts.length-1):a.type==='video'&&exts.slice().sort().join('|')==='mp4|txt|vtt|webp','Invalid media derivatives');
      if(a.type==='image')images++;else videos++;
      for(const f of a.files){
        require(new RegExp('^assets/portfolio-media/'+product+'/[a-z0-9.-]+\\.(png|webp|mp4|vtt|txt)$').test(f.path)&&!f.path.includes('..')&&!paths.has(f.path),'Invalid media path');
        paths.add(f.path);
        const p=join(root,f.path), b=readFileSync(p);
        require(lstatSync(p).isFile()&&realpathSync(p)===join(realpathSync(root),f.path)&&hash(b)===f.sha256&&b.length===f.size_bytes,'Showcase media integrity: '+f.path);
        const ext=f.path.split('.').pop();
        require(b.length>0&&b.length<=(ext==='mp4'?20_000_000:5_000_000),'Showcase asset budget');
        if(ext==='png')require(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(16)===f.width&&b.readUInt32BE(20)===f.height,'Invalid screenshot dimensions');
        if(ext==='webp')require(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP','Invalid WebP');
        if(ext==='mp4')require(b.toString('ascii',4,8)==='ftyp'&&f.width>0&&f.height>0,'Invalid video');
        if(ext==='vtt')require(/^WEBVTT[\r\n]/.test(b.toString('utf8'))&&b.includes('-->'),'Invalid captions');
        if(ext==='txt')require(b.toString('utf8').trim().length>0,'Empty transcript');
        total+=b.length;
      }
    }
  }
  const scan=dir=>{for(const name of readdirSync(join(root,dir))){const path=dir+'/'+name,st=lstatSync(join(root,path));require(!st.isSymbolicLink(),'Symlink in showcase');if(st.isDirectory())scan(path);else require(st.isFile()&&paths.has(path),'Unapproved showcase file: '+path);}};
  scan('assets/portfolio-media');
  require(images===20&&videos===7&&paths.size===87&&total<150_000_000,'Showcase inventory or budget mismatch');
  return data;
}
const file=(a,ext)=>a.files.find(f=>f.path.endsWith('.'+ext));
const responsive=(a,cover=false)=>{
  const png=file(a,'png'),webps=a.files.filter(f=>f.path.endsWith('.webp')).sort((a,b)=>a.width-b.width);
  return '<picture><source type="image/webp" srcset="'+webps.map(f=>'/'+e(f.path)+' '+f.width+'w').join(', ')+'" sizes="(max-width:650px) 100vw, '+(cover?'360':'520')+'px"><img src="/'+e(png.path)+'" alt="'+e(a.alt)+'" width="'+png.width+'" height="'+png.height+'" loading="lazy" decoding="async"></picture>';
};
export function showcaseCover(group){return group?'<div class="showcase-cover">'+responsive(group.assets.find(a=>a.id===group.cover),true)+'</div>':'';}
export function showcaseGallery(group,root){
  if(!group)return '';
  const videos=group.assets.filter(a=>a.type==='video').map(a=>{
    const v=file(a,'mp4'),poster=file(a,'webp'),captions=file(a,'vtt'),transcript=file(a,'txt');
    return '<figure class="showcase-video'+(v.width>v.height?' wide':'')+'" id="'+e(a.id)+'"><figcaption><h3>'+e(a.title)+'</h3><p>'+e(a.platform)+' · demonstration</p></figcaption><video controls playsinline preload="none" width="'+v.width+'" height="'+v.height+'" poster="/'+e(poster.path)+'" aria-label="'+e(a.alt)+'"><source src="/'+e(v.path)+'" type="video/mp4"><track kind="captions" src="/'+e(captions.path)+'" srclang="en" label="English" default>Your browser does not support video.</video><details><summary>Video transcript</summary><p class="showcase-transcript">'+e(readFileSync(join(root,transcript.path),'utf8'))+'</p></details></figure>';
  }).join('');
  const images=group.assets.filter(a=>a.type==='image').map(a=>{
    const png=file(a,'png'),largest=a.files.filter(f=>f.path.endsWith('.webp')).sort((a,b)=>b.width-a.width)[0];
    return '<figure class="showcase-shot'+(png.width>png.height?' wide':'')+'"><a href="/'+e(largest.path)+'" aria-label="Open full size: '+e(a.title)+'">'+responsive(a)+'</a><figcaption><strong>'+e(a.title)+'</strong> · '+e(a.platform)+'</figcaption></figure>';
  }).join('');
  return '<section class="showcase-gallery" aria-labelledby="showcase-gallery-title"><h2 id="showcase-gallery-title">Demonstrations</h2><p class="showcase-note">'+e(group.note)+'</p><div class="showcase-videos">'+videos+'</div><h2>Screenshots</h2><p class="showcase-note">Select any screenshot to view it at full size.</p><div class="showcase-shots">'+images+'</div></section>';
}
