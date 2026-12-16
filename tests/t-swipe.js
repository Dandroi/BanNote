/* 抽屉手势：右滑拉出、左滑推回；手指落在抽屉面板（.dscroll）里也要能推回 */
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
const handlers = {};
global.window = global;
global.innerHeight = 800;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; },
  addEventListener(t, fn) { (handlers[t] = handlers[t] || []).push(fn); },
  createElement() { return mkEl('c'); } };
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
App.List.init();

document.getElementById('drawer');
/* 抽屉开合只记次数，不真的渲染 */
let opened = 0, closed = 0;
App.Drawer.open = function () { opened++; els.drawer.className = 'on'; };
App.Drawer.close = function () { closed++; els.drawer.className = ''; };

/* 造元素链：<div class="dscroll"> → dpanel → drawer */
function chain(cls) {
  const draw = { nodeType: 1, className: '', parentNode: null };
  const panel = { nodeType: 1, className: 'dpanel', parentNode: draw };
  const scroll = { nodeType: 1, className: cls, parentNode: panel };
  return scroll;
}
const main = { nodeType: 1, className: 'mainpage', parentNode: null, tagName: 'DIV' };

function fire(type, ev) { (handlers[type] || []).forEach(fn => fn(ev)); }
function swipe(target, x1, y1, x2, y2) {
  fire('touchstart', { touches: [{ clientX: x1, clientY: y1 }], target });
  fire('touchend', { changedTouches: [{ clientX: x2, clientY: y2 }] });
}

/* 1. 抽屉关着，主界面右滑 → 拉出 */
els.drawer.className = '';
opened = closed = 0;
swipe(main, 20, 400, 220, 405);
eq('主界面右滑 → 打开抽屉', opened, 1);

/* 2. 抽屉开着，手指落在面板的 .dscroll 里左滑 → 推回（原来的 bug） */
els.drawer.className = 'on';
opened = closed = 0;
swipe(chain('dscroll'), 300, 400, 90, 406);
eq('面板里左滑 → 关掉抽屉', closed, 1);

/* 3. 抽屉开着，在面板里右滑 → 不关 */
els.drawer.className = 'on';
opened = closed = 0;
swipe(chain('dscroll'), 100, 400, 320, 402);
eq('面板里右滑 → 不关', closed, 0);

/* 4. 左滑距离太短（< 60）不动 */
els.drawer.className = 'on';
opened = closed = 0;
swipe(chain('dscroll'), 300, 400, 265, 402);
eq('左滑太短 → 不关', closed, 0);

/* 5. 竖向滑动（滚抽屉里的标签）不动 */
els.drawer.className = 'on';
opened = closed = 0;
swipe(chain('dscroll'), 300, 600, 290, 300);
eq('竖着滚 → 不关', closed, 0);

/* 6. 抽屉关着，手指落在横向滚动控件 .row 里右滑 → 不当抽屉手势 */
els.drawer.className = '';
opened = closed = 0;
swipe(chain('row'), 20, 400, 220, 402);
eq('横滑控件里的右滑 → 不打开抽屉', opened, 0);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
