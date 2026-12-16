/* 悬浮「收起」：只在「展开的正文还在屏上、自己的收起还没滑到眼前」时出现 */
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
let openedSet = [];
global.window = global;
global.innerHeight = 800;
global.getComputedStyle = function () { return { lineHeight: '26px' }; };
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll(sel) { return sel === '#list .text.open' ? openedSet : []; },
  querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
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

App.Types.init();
App.Store.init();
const S = App.State;
S.items = [{ id: 'n1', ts: Date.now(), mt: Date.now(), type: '想法',
  text: '很长很长的一条笔记 '.repeat(60), tags: [], imgs: [], audios: [], links: [] }];
App.List.init();

/* 造一个展开的笔记卡：text 元素 + 卡片 + 自己的「收起」按钮，矩形随便调 */
function makeOpen(txRect, exRect) {
  const tx = { closest() { return card; }, getBoundingClientRect() { return txRect; } };
  const ex = { getBoundingClientRect() { return exRect; }, textContent: '收起' };
  const card = { querySelector(sel) { return sel === '.expand' ? ex : null; } };
  return tx;
}
const btn = els.collapseBtn;

/* 1. 展开的正文在屏上，自己的收起在下面没露头 → 悬浮出现 */
openedSet = [makeOpen({ top: 100, bottom: 2000 }, { top: 1900, bottom: 1940 })];
App.List.render();
eq('正文在屏上、收起没到 → 悬浮出现', btn.className, 'on');

/* 2. 自己的收起滑到眼前 → 悬浮消失 */
openedSet = [makeOpen({ top: -800, bottom: 900 }, { top: 700, bottom: 740 })];
App.List.render();
eq('自己的收起在眼前 → 悬浮消失', btn.className, '');

/* 3. 整条笔记滑出屏幕（在看后面的笔记）→ 悬浮不再冒出来（这次的 bug） */
openedSet = [makeOpen({ top: -2200, bottom: -200 }, { top: -160, bottom: -120 })];
App.List.render();
eq('展开的笔记整条滑出屏 → 悬浮不出现', btn.className, '');

/* 4. 两条展开：一条滑出屏、另一条还在看且收起没到 → 悬浮要出现 */
openedSet = [makeOpen({ top: -2200, bottom: -200 }, { top: -160, bottom: -120 }),
             makeOpen({ top: 120, bottom: 1600 }, { top: 1500, bottom: 1540 })];
App.List.render();
eq('另一条展开还在看 → 悬浮出现', btn.className, 'on');

/* 5. 没有展开的笔记 → 完全不出现 */
openedSet = [];
App.List.render();
eq('没有展开 → 悬浮不出现', btn.className, '');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
