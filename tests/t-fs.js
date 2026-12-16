/* 显示大小三档（19-theme 的 fs 部分）
   覆盖：默认标准档 / 三档切换改对属性、系数、ui.json / 重进 App 能读回 /
        app.css 里字号·控件高度·折叠高度都乘了 --fx / 设置页有那三个 chip */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/';

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

/* ---------- 假环境 ---------- */
const FILES = {};
const els = {};
function mkEl(id) {
  return {
    id, className: '', textContent: '', innerHTML: '', style: {}, children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelectorAll() { return []; },
    querySelector() { return null; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; }
  };
}
const docEl = {
  _a: {},
  setAttribute(k, v) { this._a[k] = v; }, removeAttribute(k) { delete this._a[k]; },
  getAttribute(k) { return this._a[k] || null; }
};
global.window = global;
global.document = {
  readyState: 'complete', documentElement: docEl,
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; },
  addEventListener() {}, createElement() { return mkEl('c'); }
};
global.XB = { setBars() {} };
window.App = {
  $: id => document.getElementById(id),
  Store: {
    readJson(n, d) { return FILES[n] ? JSON.parse(FILES[n]) : d; },
    writeJson(n, o) { FILES[n] = JSON.stringify(o); }
  },
  toast() {}, showPanel() {}, hidePanel() {}
};

function loadTheme() {
  delete window.App.Theme;
  eval(fs.readFileSync(BASE + 'js/19-theme.js', 'utf8'));
}
loadTheme();
App.Theme.init();

/* 1. 默认标准档 */
eq('默认系数是 1', App.Theme.fx(), 1);
eq('默认档名是标准', App.Theme.fsName(), '标准');
eq('默认不挂 data-fs', docEl.getAttribute('data-fs'), null);

/* 2. 三档切换 */
App.Theme.setFs('l', true, false);
eq('大档系数 1.14', App.Theme.fx(), 1.14);
eq('大档挂 data-fs=l', docEl.getAttribute('data-fs'), 'l');
eq('大档存进 ui.json', JSON.parse(FILES['ui.json']).fs, 'l');

App.Theme.setFs('s', true, false);
eq('小档系数 .92', App.Theme.fx(), 0.92);
eq('小档挂 data-fs=s', docEl.getAttribute('data-fs'), 's');

App.Theme.setFs('m', true, false);
eq('回标准系数 1', App.Theme.fx(), 1);
eq('标准档把属性摘掉', docEl.getAttribute('data-fs'), null);
eq('标准档也写 ui.json（下次照样认）', JSON.parse(FILES['ui.json']).fs, 'm');

/* 3. 未知值当标准档 */
App.Theme.setFs('???', true, false);
eq('未知档位退回标准', [App.Theme.fx(), docEl.getAttribute('data-fs')], [1, null]);

/* 4. 重进 App 能读回 */
App.Theme.setFs('l', true, false);
loadTheme();
App.Theme.init();
eq('重启后读回大档', App.Theme.fx(), 1.14);
eq('重启后属性也在', docEl.getAttribute('data-fs'), 'l');

/* 5. 主题不受字号影响 */
App.Theme.apply('cream', false);
eq('换主题后字号档不变', App.Theme.fx(), 1.14);

/* ---------- 静态检查 ---------- */
const css = fs.readFileSync(BASE + 'app.css', 'utf8');
eq('定义了三档选择器', [/html\[data-fs="s"\]/.test(css), /html\[data-fs="l"\]/.test(css)], [true, true]);
eq('--fx 默认 1', /--fx:1;/.test(css), true);
eq('字号全乘 --fx', (css.match(/--fs[1-6]:calc\(\d+px \* var\(--fx\)\)/g) || []).length, 6);
eq('控件高度乘 --fx', (css.match(/--h-(ctl|mini|in):calc\(\d+px \* var\(--fx\)\)/g) || []).length, 3);
eq('正文行高乘 --fx', /\.card \.text\{[^}]*line-height:calc\(26px \* var\(--fx\)\)/.test(css), true);
eq('折叠限高乘 --fx', /\.card \.text\.fold\{max-height:calc\(156px \* var\(--fx\)\)\}/.test(css), true);

const html = fs.readFileSync(BASE + 'index.html', 'utf8');
eq('设置页有三个档位 chip', (html.match(/<b data-fs="[sml]">/g) || []).length, 3);
eq('三个 chip 的 id 对得上', /id="stFsSeg"/.test(html), true);

const theme = fs.readFileSync(BASE + 'js/19-theme.js', 'utf8');
eq('30-list 能拿到系数', /fx: fx/.test(theme), true);
eq('字号切换后重画列表', /App\.List\.reflow/.test(theme), true);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
