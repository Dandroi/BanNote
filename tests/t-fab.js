/* 首页悬浮球：点一下开 AI 管理，并且要拦掉补发的 mousedown（不然输入法弹一下就收） */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, _ls: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener(t, fn) { (this._ls[t] = this._ls[t] || []).push(fn); },
    fire(t, ev) { (this._ls[t] || []).forEach(fn => fn(ev)); },
    appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 300, top: 500, width: 44, height: 44, right: 344, bottom: 544 }; },
    focus() { this.focused = (this.focused || 0) + 1; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onkeydown(v) { this._key = v; }, get onkeydown() { return this._key || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.innerWidth = 390; global.innerHeight = 844;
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

App.Types.init();
App.Store.init();
App.Manage.init();

const fab = document.getElementById('fab'), mgview = document.getElementById('mgview'), mgIn = document.getElementById('mgIn');
mgview.className = 'fv'; mgview.style.display = 'none';
eq('mgview 一开始是关的', mgview.style.display, 'none');

/* 1. 点一下（touchstart → touchend）→ 面板开、拦掉补发事件 */
let prevented = 0;
fab.fire('touchstart', { touches: [{ clientX: 320, clientY: 520 }] });
fab.fire('touchend', { cancelable: true, preventDefault() { prevented++; },
  changedTouches: [{ clientX: 322, clientY: 521 }] });
eq('点悬浮球 → 打开 AI 管理', mgview.style.display, 'flex');
eq('点悬浮球 → 拦掉补发的 mousedown/click', prevented, 1);

/* focus 是 60ms 之后才给的：等它 */
setTimeout(function () {
  eq('延迟后输入框拿到焦点', mgIn.focused || 0, 1);

  /* 2. 拖动球不打开面板、也不拦事件 */
  App.Manage.close();
  eq('关掉后逻辑上已关（退场中）', App.isOpen('mgview'), false);
  prevented = 0; mgIn.focused = 0;
  fab.fire('touchstart', { touches: [{ clientX: 320, clientY: 520 }] });
  fab.fire('touchmove', { cancelable: true, preventDefault() {}, touches: [{ clientX: 250, clientY: 430 }] });
  fab.fire('touchend', { cancelable: true, preventDefault() { prevented++; },
    changedTouches: [{ clientX: 250, clientY: 430 }] });
  eq('拖球 → 不打开面板', App.isOpen('mgview'), false);
  eq('拖球 → 不拦 touchend', prevented, 0);

  /* 3. 面板已经关了以后，延迟的 focus 不能再去抢焦点 */
  setTimeout(function () {
    eq('关掉之后不再抢焦点', mgIn.focused || 0, 0);
    setTimeout(function () {
      eq('退场结束后 display 才是 none', mgview.style.display, 'none');
      console.log(pass + ' passed, ' + fail + ' failed');
      process.exit(fail ? 1 : 0);
    }, 300);
  }, 100);
}, 100);
