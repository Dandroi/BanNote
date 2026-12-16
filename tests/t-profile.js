/* 16-profile 冒烟测试：最小 DOM stub 下加载全部前端脚本，验证资料读写与 forPrompt/summary */
const fs = require('fs'), path = require('path');
const BASE = '/workspace/memo-android/assets/js/';

const els = {};
function mkEl(id) {
  return {
    id, style: {}, className: '', value: '', textContent: '', innerHTML: '',
    children: [], scrollTop: 0, scrollHeight: 0,
    _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : ''; },
    addEventListener() {}, appendChild() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onchange(v) { this._change = v; }, get onchange() { return this._change || null; }
  };
}
const FILES = {};
global.window = global;
global.document = {
  readyState: 'loading',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement() { return mkEl('c'); }
};
global.XB = {
  load() { return global.__MEMO || ''; },
  save(s) { global.__MEMO = s; },
  rewrite(s) { global.__MEMO = s; },
  readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; },
  writeIndex() {}, dirPath() { return '/fake'; },
  copy() {}, shared() { return null; }, ver() { return '2.9.5'; }
};

const order = ['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','70-drawer','80-init'];
order.forEach(f => {
  const code = fs.readFileSync(BASE + f + '.js', 'utf8');
  try { eval(code); } catch (e) { console.log('LOAD FAIL', f, e.message); process.exit(1); }
});

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) {
  if (String(s).indexOf(sub) >= 0) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got:', JSON.stringify(s), '\n   want contains:', sub); }
}

App.Types.init();
App.Store.init();
App.Profile.init();
// 抽屉月份行需要 3 个空子元素（stub 的 children 默认空）
document.getElementById('dmonths').children = [mkEl('c'), mkEl('c'), mkEl('c')];

// 1. 空资料
eq('empty summary', App.Profile.summary(), '');
eq('empty forPrompt', App.Profile.forPrompt(), '');

// 2. 完整资料（从 profile.json 读）
FILES['profile.json'] = JSON.stringify({ name: '航航', gender: '男', birth: '2002-06-16', about: '在西安做体验课班主任' });
App.Profile.reload();
eq('summary', App.Profile.summary(), '航航 · 男 · 24 岁（2002-06-16）');
const p = App.Profile.forPrompt();
has('forPrompt 名字', p, '名叫「航航」');
has('forPrompt 称呼指令', p, '用「航航」来称呼他');
has('forPrompt 生日', p, '出生于 2002-06-16（24 岁）');
has('forPrompt 补充', p, '他自己补充的：在西安做体验课班主任');
has('forPrompt 禁编造', p, '不要编造资料里没有的身份信息');

// 3. 只填名字 → 不应出现性别/生日字样
FILES['profile.json'] = JSON.stringify({ name: '小航' });
App.Profile.reload();
eq('only name summary', App.Profile.summary(), '小航');
has('only name prompt', App.Profile.forPrompt(), '名叫「小航」自己写的');
eq('no gender leak', App.Profile.forPrompt().indexOf('性别'), -1);

// 4. 脏数据：非法性别/生日被丢弃
FILES['profile.json'] = JSON.stringify({ name: '  x  ', gender: '外星人', birth: '2002/6/16', about: '' });
App.Profile.reload();
const q = App.Profile.get();
eq('trim name', q.name, 'x');
eq('bad gender dropped', q.gender, '');
eq('bad birth dropped', q.birth, '');

// 5. 年龄边界：按今天的日期算，别写死（2026-12-15 生日一过就会变成 24 岁）
FILES['profile.json'] = JSON.stringify({ name: 'A', birth: '2002-12-15' });
App.Profile.reload();
const _n = new Date(), _bm = 12, _bd = 15;
let _age = _n.getFullYear() - 2002;
if (_n.getMonth() + 1 < _bm || (_n.getMonth() + 1 === _bm && _n.getDate() < _bd)) _age--;
has('age before birthday', App.Profile.summary(), 'A · ' + _age + ' 岁');

// 6. 保存：面板填写后写回 profile.json
App.Profile.open();
const g = id => document.getElementById(id);
g('pfName').value = '航航 ';       // fill() 会用文件里的数据覆盖表单
g('pfGender').setAttribute('data-v', '男');
g('pfBirth').value = '2002-06-16';
g('pfAbout').value = '班主任';
g('pfSave').onclick();
const saved = JSON.parse(FILES['profile.json']);
eq('saved name', saved.name, '航航');
eq('saved gender', saved.gender, '男');
eq('saved birth', saved.birth, '2002-06-16');
eq('saved about', saved.about, '班主任');

// 7. 抽屉右上角：有名字显示名字，没名字显示「完善信息」
App.Drawer.render();
eq('drawer name', document.getElementById('dName').textContent, '航航');
eq('drawer name cls', document.getElementById('dName').className, 'mename');
FILES['profile.json'] = JSON.stringify({});
App.Profile.reload();
App.Drawer.render();
eq('drawer empty', document.getElementById('dName').textContent, '完善信息');
eq('drawer empty cls', document.getElementById('dName').className, 'mename noName');

// 8. 设置页：资料空态、数据统计、版本
App.Settings.init();
App.Settings.open();
eq('settings name empty', document.getElementById('stName').textContent, '未填写');
eq('settings data', document.getElementById('stData').textContent, '0 条笔记');
eq('settings ver', document.getElementById('stVer').textContent, '2.9.5');
FILES['profile.json'] = JSON.stringify({ name: '航航' });
App.Profile.reload();
App.Settings.refresh();
eq('settings name filled', document.getElementById('stName').textContent, '航航');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
