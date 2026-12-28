import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root));
const blob = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
const icons = {
  "assets/apps/myram.png": "2634e65bbcb343fa57de2fb51eb42d66068d80cd",
  "assets/apps/lifeline.png": "e55ae031831dc955271abe1e6347bcce11077874",
  "assets/apps/timerline.png": "8d5db13e4b054447bf81e7f8201c7e7ded1f5a99",
  "assets/apps/homepage-dashboard.png": "52c8f89c1de5adb40b7622b8331a181d68bf1cce",
  "icon.png": "251e4fbc99f2f77f55998e04eb7c86edefcd3f8e"
};
const html = (await read('index.html')).toString('utf8');
const products = [['MyRAM','myram'], ['Lifeline','lifeline'], ['Timerline','timerline'], ['Homepage Dashboard','homepage-dashboard']];
const cards = [...html.matchAll(/<article class="card">([\s\S]*?)<\/article>/g)].map(m => m[1]);
assert.equal(cards.length, 6);
for (const [name,slug] of products) {
  const matches = cards.filter(card => card.includes('<h3>' + name + '</h3>'));
  assert.equal(matches.length,1,name + ': unique card');
  assert.ok(matches[0].includes('<img src="/assets/apps/' + slug + '.png" alt="" width="72" height="72">'),name + ': matching icon');
}
assert.equal(new Set(Object.values(icons)).size,5,'Distinct app and company icons');
for (const [path,identity] of Object.entries(icons)) {
  const bytes = await read(path);
  assert.ok(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),path + ': PNG');
  assert.equal(bytes.toString('ascii',12,16),'IHDR');
  assert.equal(bytes.readUInt32BE(16),192);
  assert.equal(bytes.readUInt32BE(20),192);
  assert.equal(blob(bytes),identity,path + ': reviewed asset identity');
}
for (const path of ['lifeline.html','privacy.html','support.html','terms.html']) {
  const page = (await read(path)).toString('utf8');
  assert.ok(page.includes('<link rel="icon" type="image/png" href="icon.png">'),path + ': studio favicon');
  assert.ok(page.includes('<img src="icon.png" alt="North Signal Studio logo">'),path + ': studio header');
}
for (const path of ['index.html','timerline/index.html','myram/index.html','farmline/index.html','runline/index.html','homepage-dashboard/index.html']) {
  const page = (await read(path)).toString('utf8');
  assert.ok(page.includes('<link rel="icon" type="image/png" href="/icon.png">'),path + ': studio favicon');
  assert.ok(page.includes('<a class="brand" href="/"><img src="/icon.png" width="36" height="36" alt="">North Signal Studio</a>'),path + ': studio header');
}
for (const href of ['lifeline.html','/dashboard/','/support.html','/privacy.html','/terms.html']) {
  assert.ok(html.includes('href="' + href + '"'),'Preserved link: ' + href);
}
console.log('Studio homepage and branding contract: PASS');
