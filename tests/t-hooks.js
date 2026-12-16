/* 30-list 只对外开三个钩子：装饰 / 点卡片 / 长按；列表本身不认识任何功能模块 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
let cards = [];
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll(sel) { return (id === 'list' && sel === '.card') ? cards : []; },
    focus() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) {}, get oninput() { return null; },
    set onblur(v) {}, get onblur() { return null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.innerHeight = 800;
global.getComputedStyle = function () { return { lineHeight: '26px' }; };
global.document = { readyState: 'loading', documentElement: { classList: { add() {}, remove() {}, toggle() {} } },
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
App.List.init();
const S = App.State;
S.items = [
  { id: 'a', ts: Date.now() - 1000, mt: Date.now(), type: '想法', text: '甲', tags: [], imgs: [], audios: [], links: [] },
  { id: 'b', ts: Date.now(), mt: Date.now(), type: '想法', text: '乙', tags: [], imgs: [], audios: [], links: [] }
];

/* 1. 没登记钩子时，卡片 HTML 里没有多余 class */
App.List.render();
eq('默认没有额外 class', els.list.innerHTML.indexOf('card sel') < 0, true);

/* 2. decorate 决定卡片 class */
App.List.use({ decorate(it) { return it.id === 'a' ? 'sel' : ''; } });
App.List.render();
eq('decorate 给 a 加 sel', els.list.innerHTML.indexOf('data-id="a"') >= 0 &&
   els.list.innerHTML.indexOf('card sel" data-id="a"') >= 0, true);
eq('b 没有 sel', els.list.innerHTML.indexOf('card sel" data-id="b"') < 0, true);

/* 3. markSelected 只改选中态，不重建列表 */
const htmlBefore = els.list.innerHTML;
cards = [
  { _cls: '', getAttribute() { return 'a'; }, classList: { toggle(c, v) { this.on = !!v; } }, on: false },
  { _cls: '', getAttribute() { return 'b'; }, classList: { toggle(c, v) { this.on = !!v; } }, on: false }
];
App.List.markSelected(function (id) { return id === 'b'; });
eq('markSelected 只选中 b', [cards[0].classList.on, cards[1].classList.on], [false, true]);
eq('markSelected 不重画列表', els.list.innerHTML === htmlBefore, true);
cards = [];

/* 4. 列表源码里不许出现任何功能模块的名字（解耦的硬检查） */
const src = fs.readFileSync(BASE + '30-list.js', 'utf8');
eq('30-list 不认识 App.Multi', src.indexOf('App.Multi') < 0, true);
eq('30-list 对外有 use / markSelected', ['use: use', 'markSelected: markSelected'].every(k => src.indexOf(k) >= 0), true);

/* 5. 多选反过来是通过钩子接进来的 */
const msrc = fs.readFileSync(BASE + '33-multiselect.js', 'utf8');
eq('33-multiselect 用 App.List.use 登记', msrc.indexOf('App.List.use(') >= 0, true);
eq('33-multiselect 不直接摸 #list 的 DOM', msrc.indexOf("'#list .card'") < 0, true);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
