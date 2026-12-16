/* 45-share：长图的两套调色板 + 三个动作入口
   画布没法在 node 里真的画，所以这里钉两件事：
   ① 每个主题的字段必须齐（少一个就画出透明块）；② 深浅主题的方向不能反。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl(id + '-q')); },
    querySelectorAll() { return []; }, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, shared() { return null; }, ver() { return 'x'; } };
['09-index', '10-core', '12-tags', '14-types', '15-store', '25-draw', '45-share']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }

App.Types.init();
App.Store.init();

const TH = App.Share._themes();
const KEYS = ['bg', 'foot', 'text', 'date', 'tagBg', 'tagTx', 'brand', 'meta', 'note', 'line', 'zebra', 'cell', 'cellOn', 'dot'];

/* 1. 两套主题都在 */
eq('有深色和浅色两套', Object.keys(TH).sort(), ['dark', 'light']);

/* 2. 字段齐全 */
KEYS.forEach(k => {
  ok('dark 有 ' + k, typeof TH.dark[k] === 'string' && TH.dark[k].length > 0);
  ok('light 有 ' + k, typeof TH.light[k] === 'string' && TH.light[k].length > 0);
});
eq('两套主题字段一样多', Object.keys(TH.dark).sort().join(), Object.keys(TH.light).sort().join());

/* 3. 颜色格式：要么 #rrggbb，要么 rgba(...) */
function isColor(v) { return /^#[0-9a-fA-F]{6}$/.test(v) || /^rgba?\(/.test(v); }
let badColor = [];
['dark', 'light'].forEach(t => KEYS.forEach(k => { if (!isColor(TH[t][k])) badColor.push(t + '.' + k + '=' + TH[t][k]); }));
eq('所有颜色都是 #xxxxxx 或 rgba()', badColor, []);

/* 4. 明暗方向不能反：深色底应该比浅色底暗 */
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
}
ok('dark 的底比 light 暗', lum(TH.dark.bg) < lum(TH.light.bg));
ok('dark 的字比底亮（深底浅字）', lum(TH.dark.text) > lum(TH.dark.bg));
ok('light 的字比底暗（浅底深字）', lum(TH.light.text) < lum(TH.light.bg));
ok('dark 的脚注区比正文区亮一点点（分层）', lum(TH.dark.foot) >= lum(TH.dark.bg));

/* 5. 斑马带颜色不透明到底（画最上面那条带） */
function alpha(v) { const m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(v); return m ? parseFloat(m[1]) : -1; }
ok('dark 的斑马带 alpha ≥ .4', alpha(TH.dark.zebra) >= 0.4);
ok('light 的斑马带 alpha ≥ .1', alpha(TH.light.zebra) >= 0.1);

/* 6. 三个入口都还在（别把谁删了） */
eq('note / open / init 三个出口', ['note', 'open', 'init'].every(k => typeof App.Share[k] === 'function'), true);

/* 7. 换主题的函数不会把主题弄丢 */
App.Share._setTheme('light');
eq('切到浅色后主题记录还在', typeof App.Share._themes().light, 'object');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
