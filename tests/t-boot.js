/* 80-init：启动装配里那些能被单测钉住的东西
   重点是 bareUrl —— 决定「分享进来的东西是纯链接还是带话」，
   判错了要么没抓标题，要么把他想补的话吞掉。另外钉几个装配不变量。 */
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
  createElement() { return mkEl('c'); }, visibilityState: 'visible' };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite() {}, writeIndex() {},
  readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; },
  shared() { return null; }, ver() { return 'x'; } };
['09-index', '10-core', '12-tags', '14-types', '15-store', '80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

/* 1. 纯链接才抓标题 */
eq('只有一条链接', App.bareUrl('https://example.com/a'), 'https://example.com/a');
eq('链接后面只有空格', App.bareUrl('  https://example.com/a  '), 'https://example.com/a');
eq('链接后面跟了个句号', App.bareUrl('https://example.com/a。'), 'https://example.com/a');
eq('链接外面包着中文括号（复制来的样子）', App.bareUrl('（https://example.com/a）'), 'https://example.com/a');
eq('两条链接只取第一条', App.bareUrl('https://a.com/1 https://b.com/2'), 'https://a.com/1');

/* 2. 带话就不算纯链接 */
eq('前头有话', App.bareUrl('看看这个 https://example.com/a'), '');
eq('后头有话', App.bareUrl('https://example.com/a 这个不错'), '');
eq('中间夹话', App.bareUrl('https://a.com/1 顺便 https://b.com/2'), '');
eq('只有「收藏」两个字也算带话', App.bareUrl('https://example.com/a 收藏'), '');

/* 3. 边界 */
eq('没有链接', App.bareUrl('今天天气不错'), '');
eq('空串', App.bareUrl(''), '');
eq('null', App.bareUrl(null), '');
eq('只有链接和标点', App.bareUrl('https://example.com/a！！！'), 'https://example.com/a');
eq('http 也认', App.bareUrl('http://example.com/a'), 'http://example.com/a');

/* 4. 装配不变量（静态） */
const boot = fs.readFileSync(BASE + '80-init.js', 'utf8');
eq('bareUrl 是导出的（分享流程要用）', /App\.bareUrl = bareUrl/.test(boot), true);
eq('启动会检查小组件点击', /checkWidget/.test(boot), true);
eq('启动会检查快捷方式', /checkAct/.test(boot), true);
eq('启动会检查分享进来的内容', /checkShared/.test(boot), true);
eq('返回键有统一处理', /__handleBack/.test(boot), true);

/* 5. 核心钩子还在（这些错了会白屏或交互失灵） */
const core = fs.readFileSync(BASE + '10-core.js', 'utf8');
eq('showPanel / hidePanel 都在', /App\.showPanel = /.test(core) && /App\.hidePanel = /.test(core), true);
eq('isOpen 统一判断还在', /App\.isOpen = /.test(core), true);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
