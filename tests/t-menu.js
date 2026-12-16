/* 32-note-actions 卡片菜单测试：头部时间 + 三个常用 + 下面还是列表 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  const el = { id, style: {}, className: '', value: '', textContent: '', innerHTML: '',
    children: [], _attrs: {}, _click: null,
    setAttribute(k, v) { el._attrs[k] = String(v); }, getAttribute(k) { return el._attrs[k] || ''; },
    addEventListener() {}, appendChild(c) { el.children.push(c); },
    querySelector() { return el._q || (el._q = mkEl('q')); }, querySelectorAll() { return []; } };
  Object.defineProperty(el, 'onclick', { get() { return el._click; }, set(v) { el._click = v; } });
  let html = '';
  Object.defineProperty(el, 'innerHTML', {
    get() { return html; },
    set(v) { html = String(v); el.children.length = 0; }   // 跟浏览器一样：写 innerHTML 会清掉子节点
  });
  return el;
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {},
  readText() { return ''; }, writeText() {}, dirPath() { return '/x'; }, copy(t) { FILES['clip'] = t; },
  shared() { return null; }, ver() { return 'x'; }, pickZip() {}, pickExport() {}, readRel() { return ''; },
  listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','27-link','32-note-actions']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function nos(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();

// 打桩：菜单只负责叫，不自己干活
let called = {};
App.Composer = { open(id) { called.edit = id; } };
App.NoteAI = { pick(id) { called.ai = id; } };
App.Share = { note(it) { called.share = it.id; } };
App.Article = { fetch(id, f) { called.fetch = id; }, show(id) { called.art = id; } };
App.ChatUI = { open(seed) { called.talk = seed; } };   // v3.49.0「问这条」
const realLinkOpen = App.Link.open;
App.Link.open = function (id) { called.rel = id; };

S.items = [
  { id: 'n1', ts: now, mt: now + 1000, type: '想法', text: '判断先说，这套方案对作者可行', tags: ['感悟', '方法'],
    imgs: [], audios: [], links: ['https://a.com/x'], pin: false, art: { u: 'https://a.com/x', c: 485, st: 'ok' } },
  { id: 'n2', ts: now, mt: now, type: '收件箱', text: '没有链接的一条', tags: [], imgs: [], audios: [], links: [], pin: true }
];
App.Store.changed();
App.Menu.init();

// ---- 1. 带链接的笔记 ----
App.Menu.open('n1');
const box = els['menuBox'];
const head = box.children[0];
eq('第一个是头部', head.className, 'mhead');
has('头部有字数分类', head.innerHTML, '字 · 想法');
has('头部留了创建时间', head.innerHTML, '创建 ');
has('头部留了修改时间', head.innerHTML, '修改 ');
has('创建和修改是两行', (head.innerHTML.match(/class="m2"/g) || []).length, 2);

const quick = head.children[0];
eq('头部右边是三个快捷', quick.className, 'mquick');
eq('快捷一共三个', quick.children.length, 3);
has('第一个是复制', quick.children[0].innerHTML, '复制');
has('第二个是分享', quick.children[1].innerHTML, '分享');
has('第三个是编辑', quick.children[2].innerHTML, '编辑');
has('快捷带图标', quick.children[0].innerHTML, '<svg');

// 列表项
const rows = box.children.slice(1);
eq('列表项数（带链接 6 项 + 多选 + 删掉）', rows.length, 8);
eq('第一项是 AI 处理', rows[0].textContent, 'AI 处理');
eq('第二项是问这条', rows[1].textContent, '问这条');
eq('第三项是上下文与关联', rows[2].textContent, '上下文与关联');
eq('第四项是看链接正文', rows[3].textContent, '看链接正文（485 字）');
eq('第五项是钉住', rows[4].textContent, '钉到最上面');
eq('第六项是复制双链', rows[5].textContent, '复制双链链接');
eq('第七项是多选', rows[6].textContent, '多选');
eq('最后是删掉', rows[7].textContent, '删掉');
eq('删掉是红色那一类', rows[7].className, 'it danger');
nos('列表里不再有编辑/分享/复制全文', rows.map(r => r.textContent).join('|'), '复制全文');

// ---- 2. 点快捷 ----
quick.children[0].onclick();
eq('复制全文带正文和标签', FILES['clip'], '判断先说，这套方案对作者可行\n#感悟 #方法');
eq('点完菜单关掉', els['menu'].className, '');
App.Menu.open('n1');
els['menuBox'].children[0].children[0].children[1].onclick();
eq('分享叫的是那张笔记', called.share, 'n1');
App.Menu.open('n1');
els['menuBox'].children[0].children[0].children[2].onclick();
eq('编辑打开的是那张笔记', called.edit && called.edit.id, 'n1');
App.Menu.open('n1');
els['menuBox'].children[0].children[0].children[0].onclick();
eq('复制不会误碰别的', called.share, 'n1');

// ---- 3. 不带链接 + 已钉住 ----
called = {};
App.Menu.open('n2');
const rows2 = els['menuBox'].children.slice(1);
eq('没链接就少一行', rows2.length, 7);
nos('没有看链接正文', rows2.map(r => r.textContent).join('|'), '看链接正文');
eq('钉住的写成取消钉住', rows2[3].textContent, '取消钉住');
eq('头部分类是收件箱', els['menuBox'].children[0].innerHTML.indexOf('收件箱') >= 0, true);

// ---- 4. 点 AI 处理 / 关联 ----
App.Menu.open('n1');
els['menuBox'].children[1].onclick();
eq('AI 处理叫了 pick', called.ai, 'n1');
App.Menu.open('n1');
els['menuBox'].children[2].onclick();
eq('问这条带上了笔记上下文', called.talk && called.talk.ctx.k, 'note');
eq('问这条的 id 对', called.talk && called.talk.ctx.id, 'n1');
eq('问这条的标题取正文', called.talk && called.talk.ctx.t, '判断先说，这套方案对作者可行');
App.Menu.open('n1');
els['menuBox'].children[3].onclick();
eq('上下文与关联叫了 Link.open', called.rel, 'n1');
App.Menu.open('n1');
els['menuBox'].children[1 + 3].onclick();
eq('看链接正文记了要读的笔记', called.art, 'n1');

// ---- 5. 删除 ----
App.Menu.open('n2');
els['menuBox'].children[els['menuBox'].children.length - 1].onclick();
eq('删掉真的删了', !!App.Store.get('n2'), false);
eq('删完菜单关了', els['menu'].className, '');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
