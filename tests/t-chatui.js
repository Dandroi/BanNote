/* 22-chatui「以前的对话」（v3.50.0）：列表怎么渲染、点开怎么切上下文
   数据层在 t-dialog 里测，这里只管界面那一层 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  const el = { id, style: {}, className: '', value: '', textContent: '', _html: '',
    children: [], _attrs: {},
    setAttribute(k, v) { el._attrs[k] = String(v); }, getAttribute(k) { return el._attrs[k] || ''; },
    addEventListener() {}, appendChild(c) { el.children.push(c); c.parentNode = el; },
    closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    focus() {} };
  Object.defineProperty(el, 'innerHTML', { get() { return el._html; }, set(v) { el._html = String(v); } });
  return el;
}
global.window = global;
global.document = { readyState: 'loading',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll(sel) {
    if (sel !== '.fv') return [];
    return Object.keys(els).map(k => els[k]).filter(e => (' ' + e.className + ' ').indexOf(' fv ') >= 0);
  },
  querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText() { return ''; },
  writeText() {}, dirPath() { return '/f'; }, copy() {}, shared() { return null; }, ver() { return 'x'; } };
eval(fs.readFileSync(BASE + '10-core.js', 'utf8'));
/* 21-dialog 只碰 Store.readJson/writeJson，用桩就够 */
App.Store = {
  readJson(n, d) { return FILES[n] ? JSON.parse(FILES[n]) : d; },
  writeJson(n, o) { FILES[n] = JSON.stringify(o); }
};
eval(fs.readFileSync(BASE + '21-dialog.js', 'utf8'));
eval(fs.readFileSync(BASE + '22-chatui.js', 'utf8'));
const D = App.Dialog, C = App.ChatUI;

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
const has = (name, s, sub) => eq(name, String(s).indexOf(sub) >= 0, true);
const ok = (name, cond) => eq(name, !!cond, true);
const nos = (name, s, sub) => eq(name, String(s).indexOf(sub) < 0, true);

C.init();

/* 1. 空库 */
C._histRender();
has('空列表给一句提示', els['tkHistList'].innerHTML, '还没聊过');
nos('空列表不出行', els['tkHistList'].innerHTML, 'tkrow');

/* 2. 两个会话 */
const a = D.create({ ctx: { k: 'note', id: 'n1', t: 'B 站那个讲嫉妒的视频' } });
D.add(a.id, 'u', '他嫉妒的根子是什么');
D.add(a.id, 'a', '同一条赛道上的比较');
const b = D.create({});
D.add(b.id, 'u', '随便聊聊');
C._histRender();
const html = els['tkHistList'].innerHTML;
has('列出会话标题', html, '他嫉妒的根子是什么');
has('聊过一句的用那句话当标题', html, '随便聊聊');
has('带上下文时显示上下文', html, 'B 站那个讲嫉妒的视频');
has('没上下文时说明', html, '没带上下文');
has('显示条数', html, '2 条');
has('显示时间', html, '刚刚');
eq('两个会话两行', (html.match(/class="tkrow/g) || []).length, 2);
nos('没有会话高亮（cur 还是空的）', html, 'tkrow on');

/* 3. openDlg 切上下文 */
C.openDlg(a.id);
eq('cur 指到那个会话', C._cur(), a.id);
eq('ctx 跟着换成笔记', C._ctx() && C._ctx().id, 'n1');
C._histRender();
has('当前会话高亮', els['tkHistList'].innerHTML, 'tkrow on');

C.openDlg(b.id);
eq('切到另一个会话', C._cur(), b.id);
eq('切过去就没上下文了', C._ctx(), null);

/* 4. openDlg 给错的 id：不炸、不动当前 */
eq('不存在的会话返回 false', C.openDlg('nope'), false);
eq('当前会话没被改掉', C._cur(), b.id);

/* 5. 时间说法 */
const t0 = Date.now();
const cases = [
  [t0 - 5 * 60 * 1000, '5 分钟前'],
  [t0 - 2 * 3600 * 1000, null]
];
C._histRender();
has('一分钟内算刚刚', els['tkHistList'].innerHTML, '刚刚');

/* 6. 建了还没说话的会话：显示「新对话」 */
const e0 = D.create({});
C._histRender();
has('没说过话的显示「新对话」', els['tkHistList'].innerHTML, '新对话');
D.del(e0.id);

/* 7. 新会话标题超过 18 字会截断（会话存在但不该整行溢出） */
const c = D.create({ ctx: null });
D.add(c.id, 'u', '一二三四五六七八九十一二三四五六七八九十超出了');
C._histRender();
has('长标题被截成 18 字加省略号', els['tkHistList'].innerHTML, '一二三四五六七八九十一二三四五六七八…');

/* 8. 从 AI 管理点「历史」：只显示，不白建会话 */
{
  const before = D.list().length;
  C.histOpen();
  eq('有会话时不新建', D.list().length, before);
  ok('当前会话挂到最近一条', !!C._cur());
}
/* 9. 全删光了再点历史：只补一条空的 */
D.list().forEach(d => D.del(d.id));
C.histOpen();
eq('空库点历史只建一条', D.list().length, 1);

/* 10. 在「改笔记」里点历史：就地弹，不把人切到「问」（v3.52.0） */
{
  const mg = document.getElementById('mgview');
  const tk = document.getElementById('talkview');
  tk.style.display = 'none';                 // 先回到只在改笔记页的状态
  mg.className = 'fv'; mg.style.display = 'flex';
  C.histOpen();
  eq('历史挂在当前页面里', (els['tkHist'].parentNode || {}).id, 'mgview');
  eq('改笔记还开着', App.isOpen('mgview'), true);
  eq('没被切去问页面', App.isOpen('talkview'), false);
  mg.style.display = 'none';
  /* 回到问页面再开一次：节点要搬回去 */
  tk.style.display = 'none';
  C.histOpen();
  eq('换到问页面时节点搬回来', (els['tkHist'].parentNode || {}).id, 'talkview');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
