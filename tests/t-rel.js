/* 29-rel：关联（被引用 / 提到过 / 同标签）+ 主题页
   只测纯逻辑和渲染出来的 HTML，不测别人家的面板 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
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
 '29-rel','30-list','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const R = App.Rel;
const now = Date.now();
function N(id, text, tags, type, ts) {
  return { id, ts: ts || now, mt: ts || now, type: type || '想法', text,
    tags: tags || [], imgs: [], audios: [], links: [] };
}
const A = N('ra0000000001', '判断先说，后面再补理由。', ['话术']);
const Bt = N('rb0000000002', '昨天跟王姐聊，判断先说，后面再补理由这句真管用', ['话术']);
const Ct = N('rc0000000003', '参考 ' + App.Link.token(A) + ' 这条', ['话术']);
const Dt = N('rd0000000004', '完全无关的一句话啦啦啦啦啦', ['别的']);
S.items = [A, Bt, Ct, Dt];

/* ============ 1. 标题候选 ============ */
eq('title 取首句', R.title(A), '判断先说，后面再补理由');
eq('keys 最多两条', R.keys(A).length, 1);
eq('短句不配当键', R.keys(N('x1', '好的')).length, 0);
has('长首行截断', R.keys(N('x2', '一二三四五六七八九十一二三四五六七八九十'))[0].length, 16);
eq('双链不算文字', R.keys(N('x3', '[[判断先说|ra0000000001]]，这句话还有别的意思'))[0], '这句话还有别的意思');
eq('两端标点洗掉', R.title(N('x4', '判断先说，后面再补理由。')), '判断先说，后面再补理由');

/* ============ 2. 提到过 ============ */
const mn = R.mentions('ra0000000001');
eq('只算 B 一条', mn.length, 1);
eq('B 被认出来', mn[0].it.id, 'rb0000000002');
eq('已双链的 C 不算', mn.filter(function(x){ return x.it.id === 'rc0000000003'; }).length, 0);
eq('自己不算', mn.filter(function(x){ return x.it.id === 'ra0000000001'; }).length, 0);
eq('无关的 D 不算', mn.filter(function(x){ return x.it.id === 'rd0000000004'; }).length, 0);

/* ============ 3. 被引用 / 同标签 ============ */
const bl = R.blocks('ra0000000001');
eq('被引用 C', bl.backs.length, 1);
eq('被引用 id', bl.backs[0].id, 'rc0000000003');
eq('同标签排除已列的', bl.sames.length, 0);
eq('同标签找回去', R.sames('rc0000000003', { rb0000000002: 1 })[0].id, 'ra0000000001');
eq('counts 汇总', JSON.stringify(R.counts('ra0000000001')), '{"backs":1,"ments":1,"sames":0}');

/* ============ 4. 连上 ============ */
eq('连上成功', R.link('ra0000000001', 'rb0000000002'), true);
has('B 里写进了双链', S.items[1].text, '[[判断先说，后面再补理由|ra0000000001]]');
hasnt('被替换的原句不再裸露', S.items[1].text, '，判断先说，后面再补理由这句');
eq('连完 mentions 清空', R.mentions('ra0000000001').length, 0);
eq('连完 B 进被引用', R.blocks('ra0000000001').backs.length, 2);
eq('连不存在的就 false', R.link('zzzz9999', 'rb0000000002'), false);
const txtBefore = S.items[1].text;
R.link('ra0000000001', 'rb0000000002');
eq('重复连不重复插', S.items[1].text, txtBefore);

/* ============ 5. render 出的 HTML ============ */
R.render('ra0000000001');
const h = els['npRel'].innerHTML;
has('有被引用标题', h, '被 2 条引用');
has('有行', h, 'class="nri"');
hasnt('没得连了就没有全连上', h, '全连上');
R.render('rd0000000004');
hasnt('没关系时给提示', els['npRel'].innerHTML, 'class="nri"');

/* ============ 6. 主题页 ============ */
const Tp = N('rt0000000009', '# 怎么让人愿意开口\n\n家长不缺信息...\n\n' +
  App.Link.token(A) + App.Link.token(Bt), ['体系/沟通'], '主题页');
S.items.push(Tp);
eq('是主题页', R.isTheme(Tp), true);
eq('普通笔记不是', R.isTheme(A), false);
const cx = R.cardExtra(Tp);
has('主题页标题', cx, '◇ 引用 2 条');
has('挂了行', cx, 'thli');
has('编号从 1 开始', cx, '<b>1</b>');
hasnt('普通笔记没有块', R.cardExtra(A), 'thblock');
eq('refs 去重', R.refs(Tp).length, 2);
has('空主题页有提示', R.cardExtra(N('rt2', '# 空', [], '主题页')), '正文里打 [[');

/* ============ 7. 做成主题页 ============ */
const calls = [];
const realOpen = App.Composer.open;
App.Composer.open = function(it, pre, opt){ calls.push([it, pre, opt]); };
R.asTheme('ra0000000001');
App.Composer.open = realOpen;
eq('调了一次编辑器', calls.length, 1);
eq('新建不是编辑', calls[0][0], null);
has('预填标题', calls[0][1], '# 判断先说，后面再补理由');
eq('分类是主题页', calls[0][2].type, '主题页');
R.asTheme('不存在');
eq('不存在不崩也不开', calls.length, 1);

/* ============ 8. 主题页分类 ============ */
eq('分类表里有主题页', App.Types.has('主题页'), true);
eq('主题页有颜色', App.Types.color('主题页'), '#7dd3fc');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
