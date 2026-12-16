/* 36-writeai 测试：编辑器帮写的提示词拼接和「结果怎么放进输入框」 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    selectionStart: 0, selectionEnd: 0,
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {}, setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
    querySelector(sel) { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) { FILES['index.md'] = s; }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy(s) { FILES['__clip'] = s; },
  shared() { return null; }, fetchTitle() {}, ver() { return 'x'; }, pickZip() {}, pickExport() {},
  readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','36-writeai','40-audio','43-prompts','45-share','46-noteai','50-ai','60-insight',
 '62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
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
App.Prompts.init();

/* ============ 1. 帮写的方法 ============ */
const W = App.Prompts.list('write');
eq('帮写内置 6 条', W.length, 6);
eq('名字对', W.map(x => x.n).join(','), '润色通顺,精简,扩写,整理成要点,接着写,说人话');
eq('笔记类没被污染', App.Prompts.list('note').length, 6);

/* ============ 2. 提示词 ============ */
has('系统提示改文字只出结果', App.WriteAI._sys(), '只输出改好的文字本身');
has('系统提示区分两种要求', App.WriteAI._sys(), '先判断是哪一种');
has('系统提示保留标记', App.WriteAI._sys(), 'Markdown 标记');
const polish = App.Prompts.get('w-polish');

const all = '今天试着把笔记 App 的分类改成能自己加的，感觉有点绕。';
let ctx = { all: all, start: 0, end: 0 };
let u = App.WriteAI._user(polish, ctx);
has('整篇：写了整篇', u, '（整篇 ' + all.length + ' 字）');
has('整篇：带原文', u, all);
hasnt('整篇：不带参考段', u, '【整篇笔记，只作上下文参考');
has('带方法提示词', u, polish.prompt);

ctx = { all: all, start: 0, end: 4 };
u = App.WriteAI._user(polish, ctx);
has('选中：写了选中的字数', u, '选中的 4 字');
has('选中：只带选中的字', u, '---\n今天试着');
has('选中：带上整篇当参考', u, '【整篇笔记，只作上下文参考');

/* 整篇太长时参考段会截断 */
const longAll = 'x'.repeat(9000);
u = App.WriteAI._user(polish, { all: longAll, start: 0, end: 10 });
has('参考段截断提示', u, '后面还有，没给全');

/* ============ 3. 结果放进输入框 ============ */
const base = '第一段。第二段。第三段。';
ctx = { all: base, start: 4, end: 8 };     // 选中「第二段。」
let r = App.WriteAI._apply(ctx, '改好的第二段。', 'replace');
eq('替换选中：正文', r.text, '第一段。改好的第二段。第三段。');
eq('替换选中：光标在替换内容后', r.start, '第一段。改好的第二段。'.length);
eq('替换选中：无选区', r.end, r.start);

ctx = { all: base, start: 0, end: 0 };
eq('替换整篇', App.WriteAI._apply(ctx, '全新内容', 'replace').text, '全新内容');

ctx = { all: base, start: 4, end: 8 };
r = App.WriteAI._apply(ctx, '插入的话', 'insert');
eq('插入不删选中', r.text, '第一段。插入的话第二段。第三段。');

ctx = { all: base, start: 0, end: 0 };
r = App.WriteAI._apply(ctx, '补一句。', 'append');
eq('接在末尾', r.text, '第一段。第二段。第三段。\n\n补一句。');
eq('末尾时光标在最后', r.end, r.text.length);

eq('空笔记接在末尾不留空行', App.WriteAI._apply({ all: '', start: 0, end: 0 }, '第一句', 'append').text, '第一句');
eq('未知方式返回 null', App.WriteAI._apply(ctx, 'x', 'zzz'), null);

/* ============ 4. 老文件升级会补上帮写那批 ============ */
FILES['prompts.json'] = JSON.stringify({ list: [
  { id: 'b-plan', n: '想法转方案', desc: '', prompt: '把想法变方案', scope: 'note' }
] });
App.Prompts.init();
eq('老文件补到 14 条', App.Prompts.list().length, 14);
eq('帮写的也补上了', App.Prompts.list('write').length, 6);
eq('文件版本升到 3', JSON.parse(FILES['prompts.json']).v, 3);
eq('再 init 不重复加', (App.Prompts.init(), App.Prompts.list().length), 14);

/* ============ 5. 方法可以改成给编辑器用 ============ */
App.Prompts.update('b-plan', { scope: 'write' });
eq('b-plan 挪到帮写', App.Prompts.list('write').length, 7);
eq('笔记类少了它', App.Prompts.list('note').length, 5);

/* ============ 6. 悬浮球面板：选范围 / 自定义要求 ============ */
let LAST = null;
App.WriteAI.init();
App.AI.stream = function(s, u, t, o){ LAST = { s: s, u: u }; };

has('自定义要求会包成提示词', App.WriteAI._ask('更口语一点'), '【我的要求】');
has('不逼他保持原文字数', App.WriteAI._ask('给我解个梦'), '不要迁就原文的字数');
hasnt_placeholder = App.WriteAI._ask('给我解个梦').indexOf('保持和原文差不多') < 0;
eq('不再要求保持原字数', hasnt_placeholder, true);
has('系统提示知道可能是问问题', App.WriteAI._sys(), '不是改文字');
has('要求原文在', App.WriteAI._ask('更口语一点'), '更口语一点');
eq('空要求不包', App.WriteAI._ask('   '), '');

const ta = document.getElementById('ta');
ta.value = '今天试着把分类改成能自己加的，感觉有点绕。';
ta.selectionStart = 0; ta.selectionEnd = 6;
App.WriteAI.open();
eq('点球后面板打开', els['wpick'].className, 'on');
has('提示改的是选中段', els['wpickNote'].textContent, '选中的 6 字');
eq('打开时清空上次输入', els['wpickAsk'].value, '');
eq('面板里列了方法', els['wpickList'].innerHTML.indexOf('data-wpid') >= 0, true);

els['wpickAsk'].value = '把这段改短一点';
App.WriteAI._custom();
has('方法名是「按我说的改」', LAST.u, '【处理方式：按我说的改】');
has('要求进了提示词', LAST.u, '把这段改短一点');
has('只喂选中的那 6 个字', LAST.u, '今天试着把');
eq('跑完面板关掉', els['wpick'].className, '');

LAST = null;
ta.value = 'x'; ta.selectionStart = 0; ta.selectionEnd = 0;
App.WriteAI.open();
els['wpickAsk'].value = '  ';
App.WriteAI._custom();
eq('空要求不调模型', LAST, null);

els['wpickAsk'].value = '换成给家长的语气';
let prevented = false;
els['wpickAsk'].onkeydown({ key: 'Enter', shiftKey: false, preventDefault: function(){ prevented = true; } });
eq('回车能提交', prevented, true);
has('回车的内容进了提示词', LAST.u, '换成给家长的语气');

App.WriteAI.open();
has('没选就是整篇', els['wpickNote'].textContent, '整篇');

/* ============ 选区实时同步（v3.11.4） ============ */
const taEl = document.getElementById('ta');
taEl.value = '第一段文字\n第二段要改的话';
taEl.selectionStart = 0; taEl.selectionEnd = 0;
App.WriteAI.open();
eq('面板开了', document.getElementById('wpick').className, 'on');
has('默认整篇', document.getElementById('wpickNote').textContent, '改整篇');
taEl.selectionStart = 6; taEl.selectionEnd = 12;
App.WriteAI._sync();
has('选完就变了', document.getElementById('wpickNote').textContent, '只改选中的 6 字');
taEl.selectionStart = 2; taEl.selectionEnd = 2;
App.WriteAI._sync();
has('取消选区回整篇', document.getElementById('wpickNote').textContent, '改整篇');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
