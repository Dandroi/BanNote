/* 33-multiselect：选中集合、批量加标签/搬笔记本/复制/删除 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); }, remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
    toggle(c, v) { if (v === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else if (v) set.add(c); else set.delete(c); },
    _set: set
  };
}
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], classList: mkClassList(),
    _attrs: {}, _ls: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener(t, fn) { (this._ls[t] = this._ls[t] || []).push(fn); },
    fire(t, ev) { (this._ls[t] || []).forEach(fn => fn(ev)); },
    appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; },
    focus() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) {}, get oninput() { return null; },
    set onblur(v) {}, get onblur() { return null; },
    set onkeydown(v) { this._key = v; }, get onkeydown() { return this._key || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
let copied = '';
global.window = global;
global.document = { readyState: 'loading', documentElement: { classList: mkClassList(), style: { setProperty() {} } },
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy(t) { copied = t; }, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','31-ref','32-note-actions','33-multiselect','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','64-diff','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
App.List.init();
App.Multi.init();
const S = App.State;
const now = Date.now();
S.items = [
  { id: 'a', ts: now - 3000, mt: now, type: '想法', text: '第一条', tags: ['旧'], imgs: [], audios: [], links: [] },
  { id: 'b', ts: now - 2000, mt: now, type: '想法', text: '第二条', tags: [], imgs: [], audios: [], links: [] },
  { id: 'c', ts: now - 1000, mt: now, type: '想法', text: '第三条', tags: [], imgs: [], audios: [], links: [] }
];

/* 1. 进入多选 / 点卡片切换 / 计数 */
App.Multi.start('a');
eq('进去先选中长按的那条', [App.Multi.on(), App.Multi.count(), App.Multi.has('a')], [true, 1, true]);
App.Multi.toggle('b');
eq('再点一条 → 2 条', App.Multi.count(), 2);
App.Multi.toggle('b');
eq('再点一次取消', App.Multi.count(), 1);

/* 2. 全选 / 取消全选（只认当前列表可见的） */
App.Multi.selectAll();
eq('全选选上 3 条', App.Multi.count(), 3);
App.Multi.selectAll();
eq('再点全选 → 全清', App.Multi.count(), 0);

/* 3. 标签归一化 */
eq('标签去 # 去重', App.Multi._normTags(['# 甲', '乙', '甲', '', '  ']), ['甲', '乙']);

/* 4. 批量加标签：只动选中的，追加不覆盖 */
App.Multi.start('a'); App.Multi.toggle('b');
const added = App.Multi.addTags(['#新标签', '另一个', '新标签']);
eq('加标签：a 两条、b 两条 + 另一个、再一个重复', added, 4);
eq('a 的标签', App.Store.get('a').tags.slice().sort(), ['另一个', '新标签', '旧'].sort());
eq('b 的标签', App.Store.get('b').tags.slice().sort(), ['另一个', '新标签'].sort());
eq('没选中的 c 不动', App.Store.get('c').tags, []);

/* 5. 批量搬笔记本 */
eq('搬两条', App.Multi.moveTo('灵感'), 2);
eq('a 的分类', App.Store.get('a').type, '灵感');
eq('b 的分类', App.Store.get('b').type, '灵感');
eq('c 的分类没变', App.Store.get('c').type, '想法');

/* 6. 复制：按时间从旧到新，带 #标签，选完自动退出 */
S.items[0].type = '想法';
App.Multi.exit();
App.Multi.start('a'); App.Multi.toggle('b');
copied = '';
eq('复制了两条', App.Multi.copyAll(), 2);
eq('复制内容按时间顺序', copied.indexOf('第一条') < copied.indexOf('第二条'), true);
eq('复制带标签', copied.indexOf('#新标签') >= 0, true);
eq('复制完退出多选', App.Multi.on(), false);

/* 7. 删除：确认文案 + 真删 + 退出 */
App.Multi.exit();
App.Multi.start('c');
App.Multi.askDelete();
eq('确认框里有条数', els.msConfirmText.textContent.indexOf('1 条') >= 0, true);
eq('删掉 1 条', App.Multi.doDelete(), 1);
eq('c 没了', S.items.map(x => x.id), ['a', 'b']);
eq('删完退出多选', App.Multi.on(), false);

/* 8. 多选进来的 AI 管理：范围锁在那几条 */
const sc = App.Manage._applyScope({ ids: ['a'], label: '选中的 1 条' });
eq('AI 管理的范围只认选中的', sc.map(x => x.id), ['a']);

/* 9. 退出后清干净 */
App.Multi.start('a');
App.Multi.exit();
eq('退出后没有选中', [App.Multi.on(), App.Multi.count()], [false, 0]);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
