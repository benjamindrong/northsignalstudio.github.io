// Showcase media schema, integrity and rendering. A product's showcase lives in
// scripts/portfolio-content.json and can render only when portfolio.mjs finds an
// exact, condition-bound `<product>/showcase` approval in portfolio-approvals.mjs.
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { checkMediaMetadata } from './portfolio-media-policy.mjs';

export const MEDIA_ROOT = 'assets/portfolio-media';
const hash = b => createHash('sha256').update(b).digest('hex');
const e = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const fail = msg => { throw new Error(msg); };
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names, where) => { if (!isObject(x) || Object.keys(x).sort().join('|') !== [...names].sort().join('|')) fail(`Unexpected or missing showcase fields: ${where}`); };
const text = (x, where, max) => { if (typeof x !== 'string' || !x.trim() || x.length > max || /[\u0000-\u001f\u007f]/u.test(x)) fail(`Invalid showcase text: ${where}`); };
// The displayed platform label determines the platform ids an asset may cover.
const PLATFORM_LABELS = { iOS: ['ios'], macOS: ['macos'], Android: ['android'], 'iPhone + Mac': ['ios', 'macos'] };
// Platform words in an asset id must agree with those platforms.
const ID_PLATFORM = { iphone: 'ios', ipad: 'ios', ios: 'ios', mac: 'macos', macos: 'macos', android: 'android' };
const LIMIT = { png: 5_000_000, webp: 5_000_000, mp4: 20_000_000, vtt: 200_000, txt: 200_000 };
const DIMENSIONED = new Set(['png', 'webp', 'mp4']);

// Validates one product showcase and returns {paths, bytes}. Every file is
// checked for exact identity, format, dimensions and the metadata policy.
export function validateShowcase(root, product, platforms, group) {
  keys(group, ['cover', 'note', 'inventorySha256', 'assets'], product + ' showcase');
  // Commitment to the private asset/claim inventory entry (build provenance,
  // original evidence, privacy and access review); never the private data itself.
  if (typeof group.inventorySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(group.inventorySha256)) fail(`Invalid inventory commitment: ${product}`);
  text(group.note, product + ' note', 500);
  if (!Array.isArray(group.assets) || !group.assets.length) fail(`Empty showcase: ${product}`);
  const ids = new Set(), paths = new Set(); let bytes = 0;
  for (const a of group.assets) {
    keys(a, ['id', 'type', 'platform', 'platforms', 'title', 'alt', 'files'], product + ' asset');
    if (typeof a.id !== 'string' || !new RegExp(`^${product}-[a-z0-9-]+$`).test(a.id) || ids.has(a.id)) fail(`Invalid showcase asset id: ${a.id}`);
    ids.add(a.id);
    for (const [v, n] of [[a.platform, 100], [a.title, 200], [a.alt, 300]]) text(v, a.id, n);
    if (!Array.isArray(a.platforms) || !a.platforms.length || new Set(a.platforms).size !== a.platforms.length || a.platforms.some(p => !platforms.includes(p))) fail(`Invalid showcase platforms: ${a.id}`);
    if (!Object.hasOwn(PLATFORM_LABELS, a.platform) || PLATFORM_LABELS[a.platform].join('|') !== a.platforms.join('|') || a.id.split('-').some(w => Object.hasOwn(ID_PLATFORM, w) && !a.platforms.includes(ID_PLATFORM[w]))) fail(`Showcase platform mismatch: ${a.id}`);
    if (!Array.isArray(a.files)) fail(`Invalid showcase files: ${a.id}`);
    const exts = a.files.map(f => String(f?.path).split('.').pop());
    const shape = a.type === 'image' ? exts.filter(x => x === 'png').length === 1 && exts.filter(x => x === 'webp').length === exts.length - 1 && exts.length > 1
      : a.type === 'video' && exts.slice().sort().join('|') === 'mp4|txt|vtt|webp';
    if (!shape) fail(`Invalid media derivatives: ${a.id}`);
    for (const f of a.files) {
      const ext = f.path.split('.').pop();
      keys(f, DIMENSIONED.has(ext) ? ['path', 'sha256', 'size_bytes', 'width', 'height'] : ['path', 'sha256', 'size_bytes'], a.id + ' file');
      if (!new RegExp(`^${MEDIA_ROOT}/${product}/[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(png|webp|mp4|vtt|txt)$`).test(f.path) || f.path.includes('..') || paths.has(f.path)) fail(`Invalid media path: ${f.path}`);
      if (typeof f.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(f.sha256)) fail(`Invalid media digest: ${f.path}`);
      if (!new RegExp(`/${a.id}(?:-[0-9]+w)?(?:\\.en)?\\.[a-z0-9]+$`).test(f.path)) fail(`Media file belongs to another asset: ${f.path}`);
      paths.add(f.path);
      const p = join(root, f.path);
      let st; try { st = lstatSync(p); } catch { fail(`Missing media file: ${f.path}`); }
      if (!st.isFile() || realpathSync(p) !== join(realpathSync(root), f.path)) fail(`Missing or nonregular media file: ${f.path}`);
      const b = readFileSync(p);
      if (hash(b) !== f.sha256 || b.length !== f.size_bytes) fail(`Showcase media integrity: ${f.path}`);
      if (b.length <= 0 || b.length > LIMIT[ext]) fail(`Showcase asset budget: ${f.path}`);
      if (DIMENSIONED.has(ext)) for (const n of [f.width, f.height]) if (!Number.isSafeInteger(n) || n < 1 || n > 10000) fail(`Invalid dimensions: ${f.path}`);
      if (ext === 'png' && (b.length < 24 || b.toString('ascii', 12, 16) !== 'IHDR' || b.readUInt32BE(16) !== f.width || b.readUInt32BE(20) !== f.height)) fail(`Invalid screenshot dimensions: ${f.path}`);
      checkMediaMetadata(b, ext, f.path);
      bytes += b.length;
    }
  }
  if (!group.assets.some(a => a.id === group.cover && a.type === 'image')) fail(`Invalid cover: ${product}`);
  return { paths, bytes, assets: new Map(group.assets.map(a => [a.id, a])) };
}

const file = (a, ext) => a.files.find(f => f.path.endsWith('.' + ext));
const responsive = (a, cover = false) => {
  const png = file(a, 'png'), webps = a.files.filter(f => f.path.endsWith('.webp')).sort((x, y) => x.width - y.width);
  return '<picture><source type="image/webp" srcset="' + webps.map(f => '/' + e(f.path) + ' ' + f.width + 'w').join(', ') + '" sizes="(max-width:650px) 100vw, ' + (cover ? '360' : '520') + 'px"><img src="/' + e(png.path) + '" alt="' + e(a.alt) + '" width="' + png.width + '" height="' + png.height + '" loading="lazy" decoding="async"></picture>';
};
export function showcaseImage(a) { return responsive(a); }
export function showcaseCover(group) { return group ? '<div class="showcase-cover">' + responsive(group.assets.find(a => a.id === group.cover), true) + '</div>' : ''; }
export function showcaseGallery(group, root, read = path => readFileSync(join(root, path), 'utf8')) {
  if (!group) return '';
  const videos = group.assets.filter(a => a.type === 'video').map(a => {
    const v = file(a, 'mp4'), poster = file(a, 'webp'), captions = file(a, 'vtt'), transcript = file(a, 'txt');
    return '<figure class="showcase-video' + (v.width > v.height ? ' wide' : '') + '" id="' + e(a.id) + '"><figcaption><h3>' + e(a.title) + '</h3><p>' + e(a.platform) + ' · demonstration</p></figcaption><video controls playsinline preload="none" width="' + v.width + '" height="' + v.height + '" poster="/' + e(poster.path) + '" aria-label="' + e(a.alt) + '"><source src="/' + e(v.path) + '" type="video/mp4"><track kind="captions" src="/' + e(captions.path) + '" srclang="en" label="English" default>Your browser does not support video.</video><details><summary>Video transcript</summary><p class="showcase-transcript">' + e(read(transcript.path)) + '</p></details></figure>';
  }).join('');
  const images = group.assets.filter(a => a.type === 'image').map(a => {
    const png = file(a, 'png'), largest = a.files.filter(f => f.path.endsWith('.webp')).sort((x, y) => y.width - x.width)[0];
    return '<figure class="showcase-shot' + (png.width > png.height ? ' wide' : '') + '"><a href="/' + e(largest.path) + '" aria-label="Open full size: ' + e(a.title) + '">' + responsive(a) + '</a><figcaption><strong>' + e(a.title) + '</strong> · ' + e(a.platform) + '</figcaption></figure>';
  }).join('');
  return '<section class="showcase-gallery" aria-labelledby="showcase-gallery-title"><h2 id="showcase-gallery-title">Demonstrations</h2><p class="showcase-note">' + e(group.note) + '</p><div class="showcase-videos">' + videos + '</div><h2>Screenshots</h2><p class="showcase-note">Select any screenshot to view it at full size.</p><div class="showcase-shots">' + images + '</div></section>';
}
