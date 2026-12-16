/* 34-draft + 编辑器草稿：存/读/清、时间文案、上限、恢复、丢弃、改旧笔记回原文 */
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
    set onkeydown(v) { this._key = v; }, get onkeydown() { return this._key || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  readRel() { return ''; }, writeRel() {}, dirPath() { return '/fake'; }, copy() {}, shared() { return null; },
  fetchTitle() {}, fetchArticle() {}, ver() { return 'x'; }, pickZip() {}, pickExport() {}, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {}, pickImage() {}, takePhoto() {}, hasMic() { return true; },
  askMic() {}, delFile() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','36-writeai','40-audio','43-prompts','46-noteai','47-article',
 '50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
App.Composer.init();
const D = App.Draft;
const NOW = Date.now();   // 原先写死 1796000000000，过了 7 天 TTL 就整组挂

/* ---------- 1. 什么算「写了东西」 ---------- */
eq('全空算空', D.empty({ t: '  ', imgs: [], audios: [] }), true);
eq('只挑了标签也算空', D.empty({ t: '', tags: ['想法'] }), true);
eq('有正文不算空', D.empty({ t: '一句话' }), false);
eq('只有图不算空', D.empty({ t: '', imgs: ['img/a.jpg'] }), false);
eq('只有语音不算空', D.empty({ t: '', audios: [{ p: 'au/a.m4a', ms: 1000 }] }), false);
eq('半截标签不算空', D.empty({ t: '', tin: '产品/' }), false);

/* ---------- 2. 存 / 读 / 清 ---------- */
D.save(D.NEW, { t: '存一条', ty: '想法', tags: ['a/b'], imgs: [], audios: [], tin: '', mt: NOW });
eq('存进去能读出来', D.get(D.NEW).t, '存一条');
eq('标签跟着走', D.get(D.NEW).tags, ['a/b']);
D.save(D.NEW, { t: '', ty: '想法', tags: [], imgs: [], audios: [], tin: '' });
eq('空内容存一下等于删掉', D.get(D.NEW), null);
D.save(D.NEW, { t: '又来一条', mt: NOW });
D.drop(D.NEW);
eq('drop 之后没了', D.get(D.NEW), null);

/* ---------- 3. 时间文案 ---------- */
eq('30 秒 → 刚刚', D.ago(NOW - 30000, NOW), '刚刚');
eq('5 分钟', D.ago(NOW - 5 * 60000, NOW), '5 分钟前');
eq('3 小时', D.ago(NOW - 3 * 3600000, NOW), '3 小时前');
eq('2 天', D.ago(NOW - 2 * 86400000, NOW), '2 天前');

/* ---------- 4. 上限 8 份 / 过期 7 天 ---------- */
for (let i = 0; i < 10; i++) D.save('id' + i, { t: '第' + i, mt: NOW + i * 1000 });
const keys = Object.keys(D.read().d);
eq('最多留 8 份', keys.length, 8);
eq('留的是最新的 8 份', keys.indexOf('id0') < 0 && keys.indexOf('id9') >= 0, true);
D.save('old', { t: '放了很久的', mt: NOW - 8 * 86400000 });
D.save('fresh', { t: '新的', mt: NOW });
eq('过期的不给读', D.get('old'), null);

/* ---------- 5. 笔记删了，草稿跟着清 ---------- */
D.save('alive', { t: '还活着的笔记', mt: NOW + 100000 });
D.save('gone', { t: '已经删掉的笔记', mt: NOW + 100000 });
D.prune({ alive: 1 });
eq('删掉的笔记草稿被清', D.get('gone'), null);
eq('还在的笔记草稿留着', D.get('alive').t, '还活着的笔记');

/* ---------- 6. 编辑器：关闭 → 再开，内容回来 ---------- */
D.save(D.NEW, { t: '', mt: NOW });          // 先清干净
App.Composer.open(null);
els.ta.value = '写到一半退出去的内容';
App.Composer.close();
eq('关掉后草稿存下来', D.get(D.NEW).t, '写到一半退出去的内容');
App.Composer.open(null);
eq('再打开正文回来了', els.ta.value, '写到一半退出去的内容');
eq('顶部草稿条出现', els.draftBar.className, 'on');
eq('草稿条写着草稿', els.draftAgo.textContent.indexOf('草稿 · ') === 0, true);
els.okBtn.onclick();
eq('保存成笔记后草稿清掉', D.get(D.NEW), null);
eq('草稿条收起', els.draftBar.className, '');

/* ---------- 7. 丢弃要点两下 ---------- */
App.Composer.open(null);
els.ta.value = '这条不要了';
App.Composer.close();
App.Composer.open(null);
eq('丢弃前是普通文字', els.draftDrop.className, '');
els.draftDrop.onclick();
eq('点一下变「真的丢？」', els.draftDrop.textContent, '真的丢？');
eq('点一下还没丢', D.get(D.NEW).t, '这条不要了');
els.draftDrop.onclick();
eq('再点一下才丢', D.get(D.NEW), null);
eq('正文跟着清空', els.ta.value, '');
eq('草稿条收起', els.draftBar.className, '');
App.Composer.close();

/* ---------- 8. 改旧笔记：没动过不留草稿，改一半能接上 ---------- */
const note = { id: 'n1', ts: NOW, mt: NOW, type: '想法', text: '原文', tags: ['x'], imgs: [], audios: [], links: [], pin: false };
App.State.items.push(note);
App.Composer.open(note);
App.Composer.close();
eq('点开没改 → 不留草稿', D.get('n1'), null);

App.Composer.open(note);
els.ta.value = '原文 + 我加的';
App.Composer.close();
eq('改一半能存下', D.get('n1').t, '原文 + 我加的');
App.Composer.open(note);
eq('再点开同一条接着改', els.ta.value, '原文 + 我加的');
els.draftDrop.onclick(); els.draftDrop.onclick();
eq('丢弃后回到原文', els.ta.value, '原文');
eq('丢弃后草稿没了', D.get('n1'), null);
App.Composer.close();

/* ---------- 9. 分享进来不拿旧草稿盖 ---------- */
App.Composer.open(null);
els.ta.value = '手头写到一半的';
App.Composer.close();
App.Composer.addPrefill('分享进来的话');
eq('分享内容优先', els.ta.value, '分享进来的话');
App.Composer.close();

/* ---------- 10. 笔记被删：打开编辑器顺手清掉它的草稿 ---------- */
D.drop(D.NEW);
D.save('dead', { t: '死人的草稿', mt: NOW });
App.Composer.open(null);
App.Composer.close();
eq('打开编辑器时清掉删掉的笔记草稿', D.get('dead'), null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
