/* t-gloss —— 概念索引（48-gloss）的数据层
   守这几条：
   1. 概念名清洗：选中时带的引号、句号、空格要剃掉；
   2. 太短（1 个字）太长（>24）不收，免得把「我」「这」都变成概念；
   3. 同一个概念重复记 = 更新指向，不叠两条；
   4. 别名能反查回同一个概念（划线命中别名也算）；
   5. 解释笔记删了，prune 要把它摘掉；
   6. 导入是并集、本地优先。
   注意：mark() 要在真 DOM 里跑，这里只测数据，划线靠真机验。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core', '12-tags', '14-types', '15-store', '28-md', '48-gloss'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
S.items = [{ id: 'n1', ts: 1, mt: 1, type: '想法', text: '语义漂移', tags: [], imgs: [], audios: [], links: [] }];

// 1. 空文件起步
App.Gloss.init();
eq('空库 list = 0', App.Gloss.list().length, 0);

// 2. 清洗 + 长度门槛
eq('带标点引号会剃掉', App.Gloss.add('“语义漂移。”', 'n1').t, '语义漂移');
eq('1 个字不收', App.Gloss.add('我', 'n1'), null);
eq('超 24 字不收', App.Gloss.add('这一段特别长特别长特别长特别长特别长特别长特别长特别长特别长', 'n1'), null);
eq('2 个字可以', !!App.Gloss.add('内卷', 'n1'), true);
eq('现在有 2 个概念', App.Gloss.list().length, 2);

// 3. 重复记 = 更新指向
App.Gloss.add('语义漂移', 'n2');
eq('同名不叠', App.Gloss.list().length, 2);
eq('指向换到 n2', App.Gloss.find('语义漂移').id, 'n2');

// 4. 别名反查
App.Gloss.add('上下文窗口', 'n3', { a: ['context window', '上下文'] });
eq('别名能查到', App.Gloss.find('context window').t, '上下文窗口');
eq('大小写不敏感', App.Gloss.find('CONTEXT WINDOW').t, '上下文窗口');
eq('中文别名也能查', App.Gloss.find('上下文').id, 'n3');
eq('没有的不硬凑', App.Gloss.find('量子玄学'), null);

// 5. 删解释笔记 → prune 摘掉（n2 活着，n3 不在库里）
S.items.push({ id: 'n2', ts: 2, mt: 2, type: '想法', text: 'x', tags: [], imgs: [], audios: [], links: [] });
const dropped = App.Gloss.prune();
eq('摘掉 1 个孤儿', dropped, 1);
eq('剩下的都是活笔记', App.Gloss.list().map(x => x.id).sort(), ['n1', 'n2']);

// 6. 导入：并集 + 本地优先
const add = App.Gloss.mergeFrom({ v: 1, list: [
  { t: '语义漂移', id: 'old', a: [] },          // 本地有 → 跳过
  { t: '注意力机制', id: 'n9', a: ['attention'] },
  { t: '', id: 'x' },                           // 空名跳过
  { t: '语义漂移', id: 'dup' }                   // 同一批里重复也跳过
] });
eq('只补了新的 1 个', add, 1);
eq('本地指向没被覆盖', App.Gloss.find('语义漂移').id, 'n2');
eq('新概念进来了', App.Gloss.find('attention').id, 'n9');

// 7. 落盘的是 v1 并且能读回来
const raw = JSON.parse(FILES['gloss.json']);
eq('文件版本 v1', raw.v, 1);
eq('落盘条数一致', raw.list.length, App.Gloss.list().length);

// 8. drop 后立即生效
App.Gloss.drop('内卷');
eq('drop 之后查不到', App.Gloss.find('内卷'), null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
