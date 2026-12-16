/* 用航航真实导出的 flomo html 跑一遍解析（只读，不写任何数据） */
const fs = require('fs');
const path = require('path');
const BASE = '/workspace/memo-android/assets/js/';
const DIR = '/workspace/tmp/flomo/flomo@droi-20261130';
const HTML = DIR + '/droi的笔记.html';

const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) {}, get onclick() { return null; }, set oninput(v) {}, get oninput() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel(n) { return FILES[n] || ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {} };
['10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

const html = fs.readFileSync(HTML, 'utf8');
const raw = App.Port.parseFlomo(html);
console.log('html 大小', html.length, '解析条数', raw.length);

const r = App.Port.toItems(raw, 'flomo@droi-20261130/');
console.log('转成条目', r.items.length, '跳过', r.skipped, '要搬的文件', r.moves.length, '远程附件', r.remote);

let badMove = 0, tagsCount = 0, withImg = 0, withAudio = 0;
r.items.forEach(it => { tagsCount += it.tags.length; if (it.imgs.length) withImg++; if (it.audios.length) withAudio++; });
r.moves.forEach(m => { if (!fs.existsSync(path.join(DIR, '..', m.f.replace(/^import\//, '')))) badMove++; });

console.log('带标签的条目', r.items.filter(i => i.tags.length).length, '标签总数', tagsCount);
console.log('带图', withImg, '带语音', withAudio);
console.log('搬运路径对不上的', badMove);
console.log('时间范围', new Date(Math.min(...r.items.map(i => i.ts))).toISOString().slice(0, 10),
  '→', new Date(Math.max(...r.items.map(i => i.ts))).toISOString().slice(0, 10));

console.log('\n--- 样例 1 ---');
const a = r.items.find(i => i.imgs.length) || r.items[0];
console.log('ts', new Date(a.ts).toLocaleString('zh-CN'));
console.log('tags', a.tags);
console.log('imgs', a.imgs);
console.log('text', a.text.slice(0, 80).replace(/\n/g, '⏎'));

console.log('\n--- 样例 2（带语音）---');
const b = r.items.find(i => i.audios.length) || r.items[0];
console.log('tags', b.tags, 'audios', b.audios);
console.log('text', b.text.slice(0, 60).replace(/\n/g, '⏎'));

console.log('\n--- 最长一条 ---');
const c = r.items.slice().sort((x, y) => y.text.length - x.text.length)[0];
console.log('字数', c.text.length, 'tags', c.tags);
console.log(c.text.slice(0, 120).replace(/\n/g, '⏎'));
