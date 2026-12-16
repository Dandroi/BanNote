/* 60-insight 范围/预算逻辑测试：全部 / 标签多选 / 预算截断 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();
function note(i, text, tags, daysAgo) {
  return { id: 'n' + i, ts: now - (daysAgo || 0) * 86400000, mt: now, type: '想法', text, tags: tags || [], imgs: [], audios: [], links: [], pin: false };
}
// 5 条普通 + 1 条很长 + 2 条带标签
S.items = [
  note(1, '短想法一', ['a'], 1),
  note(2, '短想法二', ['b'], 2),
  note(3, 'x'.repeat(3000), ['a'], 3),
  note(4, '短想法四', [], 40),
  note(5, '短想法五', ['a/b'], 0),
  note(6, '', ['a'], 0),
];

App.Insight.init();

// 1. 全部 + 默认预算
S.ins.range = 'all'; S.ins.tags = []; S.ins.budget = 24000;
let r = App.Insight._pick();
eq('all total', r.total, 5);
eq('all picked', r.notes.length, 5);      // 空正文的不算
eq('all cut', r.cut, 0);
eq('all chars', r.chars, 501 + 4 * 4);   // 超 500 字的截到 500 + 省略号

// 2. 预算卡到 1000 字：长文排不进去，其它还能进
S.ins.budget = 100;
r = App.Insight._pick();
eq('budget 100 cut > 0', r.cut > 0, true);
eq('budget 100 chars <= 100', r.chars <= 100, true);

// 3. 标签单选
S.ins.range = 'tag'; S.ins.tags = ['a']; S.ins.budget = 24000;
r = App.Insight._pick();
eq('tag a total', r.total, 3);   // 1 / 3 / 5(父级命中)            // 1(直接 a) / 3(a) / 5(a/b 命中父级)
eq('tag label', App.Insight._rangeLabel(), '#a');

// 4. 标签多选
S.ins.tags = ['a', 'b'];
r = App.Insight._pick();
eq('tag a+b total', r.total, 4);

// 5. 标签没选 → 空
S.ins.tags = [];
r = App.Insight._pick();
eq('tag empty', r.notes.length, 0);
eq('tag empty label', App.Insight._rangeLabel(), '按标签（还没选）');

// 6. 7 天
S.ins.range = '7d';
r = App.Insight._pick();
eq('7d total', r.total, 4);   // 1/2/3/5，6 是空正文被剔               // 1/2/3/5/6 都在 7 天内

// 7. 报告里的引用角标：**2** 和 [2] 都要认，markdown 别原样露出来
const ids = ['a', 'b', 'c'];
const out = () => document.getElementById('resOut').innerHTML;
App.Insight._report('第一段 **2** 说「x」\n## 小标题\n- 一条\n**重点** 加粗', ids);
eq('加粗引用转角标', out().indexOf('class="cite" data-n="2"') >= 0, true);
eq('方括号引用', (App.Insight._report('看看 [1] 这条', ids), out().indexOf('data-n="1"') >= 0), true);
App.Insight._report('## 小标题', ids);
eq('标题渲染', out().indexOf('class="mdh md2">小标题') >= 0, true);
App.Insight._report('**重点** 加粗', ids);
eq('加粗渲染', out().indexOf('<b>重点</b>') >= 0, true);
App.Insight._report('- 一条', ids);
eq('列表点', out().indexOf('<li>一条</li>') >= 0, true);
App.Insight._report('**9** 越界', ids);
eq('越界不转角标', out().indexOf('class="cite"'), -1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
