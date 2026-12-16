/* 31-ref：编辑器「引一条笔记」
   纯逻辑（token / filter / insertText）+ 插入行为 + 光标位置 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    selectionStart: 0, selectionEnd: 0, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
    querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onkeydown(v) {}, get onkeydown() { return null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) { FILES['index.md'] = s; }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; },
  ver() { return 'x'; }, pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '29-rel','30-list','31-ref','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat',
 '62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const R = App.Ref;
const now = Date.now();
const A = { id: 'fa0000000001', ts: now, mt: now, type: '想法', text: '判断先说，后面再补理由。', tags: ['话术'], imgs: [], audios: [], links: [] };
const B = { id: 'fb0000000002', ts: now - 60000, mt: now, type: '想法', text: '家长说再考虑下怎么接', tags: ['话术'], imgs: [], audios: [], links: [] };
const C = { id: 'fc0000000003', ts: now - 120000, mt: now, type: '灵感', text: '另一个话题', tags: ['别的'], imgs: [], audios: [], links: [] };
S.items = [A, B, C];

/* ============ 1. token ============ */
eq('token 带 id', R.token(A), '[[判断先说，后面再补理由|fa0000000001]]');
eq('短笔记取 short', R.token({ id: 'zz', text: '好的' }), '[[好的|zz]]');

/* ============ 2. filter ============ */
eq('空词出全部', R.filter('', S.items, '').length, 3);
eq('最新在前', R.filter('', S.items, '')[0].id, 'fa0000000001');
eq('排除自己', R.filter('', S.items, 'fa0000000001').length, 2);
eq('搜内容', R.filter('再考虑', S.items, '').length, 1);
eq('#话术 也能搜', R.filter('#话术', S.items, '').length, 2);
eq('搜标签命中两条', R.filter('话术', S.items, '').length, 2);
eq('搜不到就空', R.filter('不存在的东西', S.items, '').length, 0);

/* ============ 3. insertText ============ */
const r1 = R.insertText('前后', 1, '[[x|1]]');
eq('插在光标处', r1.text, '前[[x|1]]后');
eq('光标移到插入点之后', r1.pos, 1 + '[[x|1]]'.length);
const r2 = R.insertText('abc', 99, 'Z');
eq('越界收到结尾', r2.text, 'abcZ');
const r3 = R.insertText('abc', -3, 'Z');
eq('负数当开头', r3.text, 'Zabc');

/* ============ 4. 打开面板记光标 ============ */
const ta = document.getElementById('ta');
ta.value = '第一行\n第二行';
ta.selectionStart = 4; ta.selectionEnd = 4;
R.open();
eq('面板打开', els['refpick'].className, 'on');
eq('记住光标', R._state().at, 4);
eq('列表渲染出来了', els['rfList'].innerHTML.indexOf('data-rf="fa0000000001"') >= 0, true);

/* ============ 5. 插入 ============ */
eq('插入成功', R.insert('fb0000000002'), true);
eq('正文里真的有了', ta.value, '第一行\n[[' + '家长说再考虑下怎么接' + '|fb0000000002]]' + '第二行');
eq('计数 +1', R._state().done, 1);
eq('重复插被拦住', R.insert('fb0000000002'), false);
eq('已引标记出现', els['rfList'].innerHTML.indexOf('已引') >= 0, true);
eq('连插第二条', R.insert('fc0000000003'), true);
eq('两条都在', ta.value.indexOf('fc0000000003') > 0, true);

/* 新插入接在上一条之后，不是插回开头 */
eq('位置往前走', R._state().at > 4, true);

R.close();
eq('面板关掉', els['refpick'].className, '');
eq('关闭后焦点回正文', ta.selectionStart, R._state().at);

/* ============ 6. 分类浮层不再抢 id（静态检查结构） ============ */
const HTML = fs.readFileSync('/workspace/memo-android/assets/index.html', 'utf8');
has('编辑浮层用 tyPopList', HTML, 'id="tyPopList"');
eq('tyList 只出现一次', (HTML.match(/id="tyList"/g) || []).length, 1);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
