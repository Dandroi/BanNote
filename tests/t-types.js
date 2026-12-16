/* 14-types / 17-typesui 测试：分类增删改、笔记跟着搬、旧分类、转发收件箱 */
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
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
let SHARED = null;
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) { FILES['index.md'] = s; }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { const s = SHARED; SHARED = null; return s; },
  ver() { return 'x'; }, pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
const S = App.State;
const T = App.Types;

/* ============ 1. 默认分类 ============ */
T.init();
eq('默认 8 个分类（多了主题页）', T.list().length, 8);
eq('默认分类是想法', T.def(), '想法');
eq('默认收件箱是收件箱', T.inbox(), '收件箱');
eq('想法颜色', T.color('想法'), '#ffb454');
eq('收件箱在列表里', T.has('收件箱'), true);
eq('默认写进了 types.json', JSON.parse(FILES['types.json']).list.length, 8);
eq('主题页在默认分类里', T.has('主题页'), true);

/* ============ 2. 新建 / 校验 ============ */
let r = T.add('Inbox');
eq('新建成功', r.ok, true);
eq('新建后 9 个', T.list().length, 9);
eq('重名拦住', T.add('Inbox').err, '已经有这个分类了');
eq('空名拦住', T.add('   ').err, '名字不能为空');
r = T.add('#  读书/笔记 ');
eq('名字去掉井号斜杠', r.n, '读书笔记');
r = T.add('一二三四五六七八九十十一十二十三');
eq('名字最多 12 字', r.n.length, 12);

/* ============ 3. 笔记跟着分类搬 ============ */
App.Store.init();
const now = Date.now();
function note(i, type, text) {
  return { id: 'n' + i, ts: now - i * 1000, mt: now, type: type, text: text || '笔记' + i,
    tags: [], imgs: [], audios: [], links: [], pin: false };
}
S.items = [note(1, '想法'), note(2, '想法'), note(3, '摘录'), note(4, '旧分类')];
eq('想法 2 条', T.count('想法'), 2);

r = T.rename('想法', '灵感');
eq('改名搬了 2 条', r.moved, 2);
eq('改名后没有想法', T.has('想法'), false);
eq('笔记变成灵感', S.items.filter(x => x.type === '灵感').length, 2);
eq('默认分类跟着改', T.def(), '灵感');
eq('落盘的 list 也改了', JSON.parse(FILES['types.json']).list.some(x => x.n === '灵感'), true);

/* 改成已有的名字 = 合并 */
S.items.push(note(9, '摘录'));
const before = T.count('摘录');
r = T.rename('灵感', '摘录');
eq('合并标记', r.merged, true);
eq('合并搬了 2 条', r.moved, 2);
eq('合并后灵感没了', T.has('灵感'), false);
eq('摘录条数对', T.count('摘录'), before + 2);
eq('默认跟着落到摘录', T.def(), '摘录');

/* ============ 4. 删除 ============ */
r = T.add('临时');
S.items.push(note(10, '临时'), note(11, '临时'));
eq('临时 2 条', T.count('临时'), 2);
r = T.remove('临时');
eq('删除搬走 2 条', r.moved, 2);
eq('转到默认分类', r.to, '摘录');
eq('临时没了', T.has('临时'), false);
eq('笔记都还在', S.items.length > 0, true);

T.setInbox('临时2');
eq('收件箱换成临时2', T.inbox(), '临时2');
T.remove('临时2');
eq('删掉收件箱就关掉开关', T.inbox(), '');

/* ============ 5. 旧分类 ============ */
T.init();
S.items = [note(20, '外来的'), note(21, '摘录')];
const un = T.unknown();
eq('认出旧分类', un.length, 1);
eq('旧分类名', un[0].n, '外来的');
eq('旧分类条数', un[0].count, 1);
eq('旧分类没有颜色', T.color('外来的'), '#8b93a7');
T.add('外来的');
eq('收进列表后不再是旧分类', T.unknown().length, 0);

/* ============ 6. 转发收件箱 ============ */
T.setInbox('收件箱');
SHARED = '从微信转过来的一段话';
const n0 = S.items.length;
window.__checkShared();
eq('转发直接进库', S.items.length, n0 + 1);
eq('落在收件箱', S.items[S.items.length - 1].type, '收件箱');
eq('正文原样', S.items[S.items.length - 1].text, '从微信转过来的一段话');
eq('没弹编辑器', document.getElementById('sheet').className === 'on', false);

T.setInbox('');
SHARED = '第二阶段的话';
const n1 = S.items.length;
window.__checkShared();
eq('关掉后不落库', S.items.length, n1);
eq('关掉后弹编辑器预填', document.getElementById('sheet').className === 'on', true);
eq('编辑器里是那段话', document.getElementById('ta').value, '第二阶段的话');

/* ============ 7. 空转发不落库 ============ */
T.setInbox('收件箱');
SHARED = '   ';
const n2 = S.items.length;
window.__checkShared();
eq('空白转发不落库', S.items.length, n2);

/* ============ 8. 默认分类影响新笔记 ============ */
T.setDef('摘录');
eq('新笔记默认分类', T.def(), '摘录');

/* ============ 8.5 排序 ============ */
T.init();
const names0 = T.names().slice();
eq('挪不动（已在最前）', T.move(names0[0], -1).err, '');
eq('顺序没变', T.names()[0], names0[0]);
T.move(names0[0], 1);
eq('往后挪成功', T.names()[1], names0[0]);
eq('原来的第二个顶上来', T.names()[0], names0[1]);
eq('落盘顺序也变了', JSON.parse(FILES['types.json']).list[1].n, names0[0]);

/* ============ 9. 删到只剩一个（放最后，会清空分类表） ============ */
while (T.list().length > 1) T.remove(T.list()[0].n);
eq('最后一个删不掉', T.remove(T.list()[0].n).err, '至少留一个分类');
eq('还剩一个', T.list().length, 1);

/* 10. 拖动排序（v3.11.8）：按名字数组重排，一条都不能丢 */
const nm = T.names().slice();
const lastNm = nm[nm.length - 1];
T.reorder([lastNm]);
eq('拖到第一位', T.names()[0], lastNm);
eq('条数没变', T.names().length, nm.length);
T.reorder([]);
eq('空顺序不动', T.names().length, nm.length);
T.reorder(['不存在的分类', nm[0]]);
eq('不存在的名字跳过', T.names()[0], nm[0]);
eq('还是那么多', T.names().length, nm.length);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
