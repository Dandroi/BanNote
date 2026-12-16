/* 30-list 顶部标签行：选中的标签一定出现，且带 × */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();
S.items = [];
for (let i = 1; i <= 30; i++) {
  const t = 't' + (i < 10 ? '0' + i : i);
  S.items.push({ id: 'n' + i, ts: now - i * 1000, mt: now, type: '想法', text: '笔记 ' + i,
    tags: [t], imgs: [], audios: [], links: [] });
}
App.List.init();

// 1. 没选任何标签：只有前 24 个（t30 排不进）
App.List.render();
let html = els.tagRow.innerHTML;
eq('默认 24 个 chip', (html.match(/data-g=/g) || []).length, 24);
hasnt('t30 默认不在行里', html, 'data-g="t30"');

// 2. 从抽屉点 t30 → 首页必须能看到它，并且带 ×
App.List.filterByTag('t30');
html = els.tagRow.innerHTML;
has('选中的 t30 出现', html, 'data-g="t30"');
has('t30 带 on', html, 'class="chip on" data-g="t30"');
has('选中的带 × 号', html, 'class="cx"');
eq('选中的排第一', html.indexOf('data-g="t30"') < html.indexOf('data-g="t01"'), true);
eq('总数 = 24 + 选中的', (html.match(/data-g=/g) || []).length, 25);

// 3. 列表只剩这个标签的笔记
eq('列表只剩 1 条', (els.list.innerHTML.match(/class="card"/g) || []).length, 1);

// 4. 换成 t05：t30 的 on 和 × 消失
App.List.filterByTag('t05');
html = els.tagRow.innerHTML;
has('t05 带 on', html, 'data-g="t05"');
hasnt('上一轮选中状态清掉', html, 'data-g="t30"');
eq('还是 25 个 chip', (html.match(/data-g=/g) || []).length, 25);

// 5. 筛一个已经被删干净的标签（笔记里没有它）→ 也要有个壳能点掉
App.List.filterByTag('ghost');
html = els.tagRow.innerHTML;
has('幽灵标签也有壳', html, 'data-g="ghost"');
has('幽灵标签计数 0', html, '<span class="sl">0</span>');

// 6. reset 全部清掉
App.List.reset();
App.List.render();
html = els.tagRow.innerHTML;
hasnt('reset 后没有幽灵', html, 'data-g="ghost"');
hasnt('reset 后没有 ×', html, 'class="cx"');
eq('reset 后回到 24 个', (html.match(/data-g=/g) || []).length, 24);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
