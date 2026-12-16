/* 67-settle 测试：候选主题 / 挑笔记预算 / [n] 替换 / 推荐 JSON 解析 / 存与覆盖 */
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
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','64-diff','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','67-settle','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, v) { eq(name, !!v, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();
function note(i, text, tags, type) {
  return { id: 'n' + i, ts: now - i * 86400000, mt: now, type: type || '想法', text,
    tags: tags || [], imgs: [], audios: [], links: [], pin: false };
}

S.items = [
  note(1, '第一篇关于复盘的碎碎念，写了挺长一段话', ['复盘']),
  note(2, '第二篇复盘的碎碎念，又写了挺长一段', ['复盘']),
  note(3, '第三篇复盘', ['复盘']),
  note(4, '第四篇复盘', ['复盘']),
  note(5, '子标签的东西', ['复盘/小象地推']),
  note(6, '只有一条的标签', ['冷门']),
  note(7, '前端笔记 A', ['技术/前端']),
  note(8, '前端笔记 B', ['技术/前端']),
  note(9, '前端笔记 C', ['技术/前端']),
  note(10, '前端笔记 D', ['技术/前端']),
  note(11, '', ['复盘']),                                   // 空正文不算
  note(12, '一篇主题页正文', ['技术/前端'], '主题页')
];

// ---- 1. allPaths：父级自动带出 ----
eq('父路径出现', App.Settle._allPaths(S.items).indexOf('技术') >= 0, true);
eq('子路径出现', App.Settle._allPaths(S.items).indexOf('技术/前端') >= 0, true);

// ---- 2. 候选 ----
let cs = App.Settle.cands(S.items);
let byTag = {};
cs.forEach(x => { byTag[x.t] = x; });
eq('复盘 5 条（空正文不算）', byTag['复盘'].n, 5);
eq('技术 含子级 4 条', byTag['技术'].n, 4);
eq('冷门 1 条不列', !!byTag['冷门'], false);
eq('有主题页的标出来', !!byTag['技术/前端'].theme, true);
eq('没主题页的为 null', byTag['复盘'].theme, null);
ok('没主题页的排在前面', cs.findIndex(x => x.t === '复盘') < cs.findIndex(x => x.t === '技术/前端'));
eq('主题页不算进候选条数（技术=4 不含主题页）', byTag['技术'].n, 4);

// ---- 3. 挑笔记 ----
let p1 = App.Settle.pick(S.items, { tag: '复盘', budget: 10000 });
eq('按标签挑到 5 条', p1.notes.length, 5);
eq('按时间倒序', p1.notes[0].it.id, 'n1');
let p2 = App.Settle.pick(S.items, { tag: '复盘', budget: 12 });
ok('预算截断后有 cut', p2.cut > 0);
ok('截断后字数不超预算', p2.chars <= 12);
let p3 = App.Settle.pick(S.items, { ids: ['n3', 'n7'], budget: 10000 });
eq('按 ids 挑', p3.notes.length, 2);
eq('不存在的 id 被丢掉', App.Settle.pick(S.items, { ids: ['nope'], budget: 9999 }).notes.length, 0);

// ---- 4. [n] → 双链 ----
let notes = [{ it: S.items[0], text: 'x' }, { it: S.items[6], text: 'y' }];
let s1 = App.Settle.subst('他说过 [1]，也说过 [2]。', notes);
ok('编号换成双链', s1.indexOf('[[') === 0 || s1.indexOf('[[') > 0);
eq('第一条 id 对', App.Link.parse(s1)[0].id, 'n1');
eq('第二条 id 对', App.Link.parse(s1)[1].id, 'n7');
eq('越界编号原样留着', App.Settle.subst('看 [9]', notes), '看 [9]');
eq('加粗编号也认', App.Link.parse(App.Settle.subst('**[1]**', notes))[0].id, 'n1');
eq('同一条引用两次都换', App.Link.parse(App.Settle.subst('[1] [1]', notes)).length, 2);

// ---- 5. 推荐 JSON ----
let pro = App.Settle.parsePro('```json\n[{"name":"和钱","why":"说得多","n":[1,2,"3"]}]\n```');
eq('解析出一条', pro.length, 1);
eq('名字', pro[0].name, '和钱');
eq('编号转数字', pro[0].ns, [1, 2, 3]);
eq('前面的废话不影响', App.Settle.parsePro('好的：\n[{"name":"A","n":[1]}]').length, 1);
eq('坏的 JSON 返回空', App.Settle.parsePro('什么都没').length, 0);
eq('没有 name 的丢掉', App.Settle.parsePro('[{"n":[1]}]').length, 0);
eq('没有编号的丢掉', App.Settle.parsePro('[{"name":"A","n":[]}]').length, 0);

// ---- 6. tidy ----
eq('吃掉围栏', App.Settle._tidy('```markdown\n# 标题\n正文\n```'), '# 标题\n正文');

// ---- 7. 存 ----
App.Settle._st.draft = '# 复盘里的事\n\n他说 [1]';
App.Settle._st.draftTitle = '#复盘';
App.Settle._st.tag = '复盘';
App.Settle._st.target = '';
let before = S.items.length;
App.Settle.save(false);
eq('新建了一条', S.items.length, before + 1);
let newIt = S.items[S.items.length - 1];
eq('类型是主题页', newIt.type, '主题页');
eq('带上了标签', newIt.tags, ['复盘']);
let db = JSON.parse(FILES['settle.json']);
eq('留了一份快照', db.snaps.length, 1);
eq('快照记了笔记 id', db.snaps[0].noteId, newIt.id);

// 覆盖：先改 draft 再存
App.Settle._st.draft = '# 新版\n\n改过了';
App.Settle._st.target = newIt.id;
let before2 = S.items.length;
App.Settle.save(true);
eq('覆盖不新增笔记', S.items.length, before2);
eq('正文被换了', App.Store.get(newIt.id).text, '# 新版\n\n改过了');
db = JSON.parse(FILES['settle.json']);
eq('覆盖前留了旧版', db.snaps.length, 2);
eq('旧版是上一版正文', db.snaps[0].text.indexOf('复盘里的事') >= 0, true);

// ---- 8. 引用计数 ----
eq('数引用', App.Settle._countRefs('看 [[a|n1]] 和 [[b|n7]] 还有 [[c|n1]]'), 2);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
