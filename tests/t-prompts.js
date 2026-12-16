/* 43-prompts / 46-noteai 测试：方法库、拼提示词、结果落到笔记、转发抓标题 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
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
let SHARED = null;
const TITLES = [];
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) { FILES['index.md'] = s; }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy(s) { FILES['__clip'] = s; },
  shared() { const s = SHARED; SHARED = null; return s; }, fetchTitle(id, url) { TITLES.push([id, url]); },
  ver() { return 'x'; }, pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','40-audio','43-prompts','45-share','46-noteai','50-ai','60-insight','62-chat',
 '62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

const S = App.State;
App.Types.init();
App.Store.init();
App.Prompts.init();

/* ============ 1. 内置方法 ============ */
const L = App.Prompts.list();
eq('内置 14 条', L.length, 14);
eq('笔记类 6 条', App.Prompts.list('note').length, 6);
eq('帮写类 6 条', App.Prompts.list('write').length, 6);
eq('选中解释 2 条', App.Prompts.list('sel').length, 2);
eq('选中解释名字对', App.Prompts.list('sel').map(x => x.n).join(','), '解释概念,翻译');
eq('笔记类 scope 都对', App.Prompts.list('note').every(x => x.scope === 'note'), true);
eq('笔记类名字都对', App.Prompts.list('note').map(x => x.n).join(','), '想法转方案,方案可行性,可复用原则,统一格式,提炼摘要,追问漏洞');
eq('帮写类名字都对', App.Prompts.list('write').map(x => x.n).join(','), '润色通顺,精简,扩写,整理成要点,接着写,说人话');
eq('写进 prompts.json', JSON.parse(FILES['prompts.json']).list.length, 14);
eq('按 id 取到', App.Prompts.get('b-plan').n, '想法转方案');

/* ============ 2. 增删改 ============ */
let r = App.Prompts.add({ n: '转周报', desc: '给老板看的版本', prompt: '把这条改写成周报语气。' });
eq('新增成功', r.ok, true);
eq('一共 15 条', App.Prompts.list().length, 15);
eq('空名字拦住', App.Prompts.add({ n: '', prompt: 'x' }).err, '先起个名字');
eq('空提示词拦住', App.Prompts.add({ n: 'x', prompt: '  ' }).err, '提示词不能空');
const mine = App.Prompts.list().filter(x => x.n === '转周报')[0];
App.Prompts.update(mine.id, { n: '改周报', prompt: '改成周报。' });
eq('改名生效', App.Prompts.get(mine.id).n, '改周报');
eq('改提示词生效', App.Prompts.get(mine.id).prompt, '改成周报。');
eq('删掉', App.Prompts.remove(mine.id).ok, true);
eq('删完 14 条', App.Prompts.list().length, 14);
eq('删不存在', App.Prompts.remove('nope').err, '没这个处理方法');
App.Prompts.remove('b-plan');
eq('删内置也能删', App.Prompts.list().length, 13);
eq('恢复内置补 1 条', App.Prompts.resetBuiltins(), 1);
eq('恢复后 14 条', App.Prompts.list().length, 14);
eq('再恢复不重复加', App.Prompts.resetBuiltins(), 0);

/* ============ 3. 拼提示词 ============ */
const now = Date.now();
const note = { id: 'n1', ts: now, mt: now, type: '想法', text: '想做个只给自己看的记事本，能语音输入。',
  tags: ['产品/点子'], imgs: [], audios: [], links: [], pin: false };
S.items = [note];
const method = App.Prompts.get('b-plan');
has('系统提示带规则', App.NoteAI._sys(), '只输出处理结果本身');
const u = App.NoteAI._user(method, note);
has('user 带时间分类', u, '· 想法');
has('user 带标签', u, '#产品/点子');
has('user 带正文', u, '想做个只给自己看的记事本');
has('user 带方法名', u, '【处理方法：想法转方案】');
has('user 带方法提示词', u, method.prompt);

const imgNote = Object.assign({}, note, { imgs: ['img/a.jpg', 'img/b.jpg'] });
has('图片说看不到', App.NoteAI._user(method, imgNote), '有 2 张图，你看不到');

const longNote = Object.assign({}, note, { text: 'x'.repeat(25000) });
const ul = App.NoteAI._user(method, longNote);
has('超长截断', ul, '原文太长，只给了前 20000 字');
eq('截断后正好 2 万个 x', ul.indexOf('x'.repeat(20000)) >= 0 && ul.indexOf('x'.repeat(20001)) < 0, true);

const linkNote = Object.assign({}, note, { text: '看这条 [[另一个想法|abc]] 里的做法' });
has('双链洗成书名号', App.NoteAI._user(method, linkNote), '【另一个想法】');
hasnt('不把 id 露给 AI', App.NoteAI._user(method, linkNote), '|abc]]');

const emptyNote = Object.assign({}, note, { text: '' });
has('空笔记有兜底', App.NoteAI._user(method, emptyNote), '（这条没有文字）');

/* ============ 4. 结果落到哪 ============ */
const out = '## 方案\n1. 先写最小版本';
eq('替换正文', App.NoteAI._apply(note, out, 'replace').text, out);
eq('追加到末尾', App.NoteAI._apply(note, out, 'append').text, note.text + '\n\n' + out);
const nn = App.NoteAI._apply(note, out, 'new');
eq('新笔记分类跟着原文', nn.newNote.type, '想法');
has('新笔记链回原文', nn.newNote.text, '[[想做个只给自己看的记事本]]'.slice(0, 6));
has('新笔记有双链标记', nn.newNote.text, '|n1]]');
eq('未知方式返回 null', App.NoteAI._apply(note, out, 'zzz'), null);

/* ============ 5. 只有链接才去抓标题 ============ */
eq('纯链接', App.bareUrl('https://mp.weixin.qq.com/s/abcDEF'), 'https://mp.weixin.qq.com/s/abcDEF');
eq('链接带标点', App.bareUrl(' https://b23.tv/xyz 。'), 'https://b23.tv/xyz');
eq('有标题就不抓', App.bareUrl('【标题】 https://b23.tv/xyz'), '');
eq('没链接不抓', App.bareUrl('随手记一句'), '');

/* ============ 6. 转发 + 抓标题 + 补一句 ============ */
App.Types.setInbox('收件箱');
SHARED = 'https://mp.weixin.qq.com/s/abcDEF';
window.__checkShared();
const added = S.items[S.items.length - 1];
eq('进了收件箱', added.type, '收件箱');
eq('去抓标题了', TITLES.length, 1);
eq('抓的是那条链接', TITLES[0][1], 'https://mp.weixin.qq.com/s/abcDEF');
window.__onTitle(added.id, ' 为什么我劝你别急着换工作 ');
eq('标题写回正文', App.Store.get(added.id).text, '【为什么我劝你别急着换工作】\nhttps://mp.weixin.qq.com/s/abcDEF');

SHARED = 'https://mp.weixin.qq.com/s/zzz';
window.__checkShared();
const added2 = S.items[S.items.length - 1];
window.__onTitle(added2.id, '微信公众平台');
eq('通用标题不写回', App.Store.get(added2.id).text, 'https://mp.weixin.qq.com/s/zzz');

SHARED = 'https://mp.weixin.qq.com/s/yyy';
window.__checkShared();
const added3 = S.items[S.items.length - 1];
App.Store.update(added3.id, { text: '我补了一句 ' + added3.text });
window.__onTitle(added3.id, '真实标题');
has('他改过就别覆盖', App.Store.get(added3.id).text, '我补了一句');

/* 6.5 toast 上的「补一句」真的能打开这条 */
const toastEl = document.getElementById('toast');
eq('toast 带按钮', toastEl.className, 'on act');
const btn = toastEl.querySelector('.ta');
btn.onclick({ stopPropagation() {} });
eq('点补一句打开编辑器', document.getElementById('sheet').className, 'on');
has('编辑器里是那条链接', document.getElementById('ta').value, 'https://mp.weixin.qq.com/s/yyy');

/* ============ 9. 笔记正文的 Markdown ============ */
S.items = [{ id: 'n1', ts: now, mt: now, type: '想法', text: '另一条笔记的内容', tags: [], imgs: [], audios: [], links: [], pin: false }];
const mdh = App.Link.mdHtml('## 小标题\n**粗** 和 `码`\n- 一条\n- 两条\n看 https://a.com/x 。 和 [[另一条|n1]]');
has('md 标题', mdh, '<div class="mdh md2">');
has('md 粗体', mdh, '<b>粗</b>');
has('md 行内码', mdh, '<code>码</code>');
has('md 列表', mdh, '<li>一条</li>');
has('md 裸链接可点', mdh, 'data-u="https://a.com/x"');
hasnt('句号没被吃进链接', mdh, 'x。');
has('双链变 chip', mdh, 'data-lk="n1"');
hasnt('双链原文不出现', mdh, '[[另一条|n1]]');
const mdh2 = App.Link.mdHtml('[名字](https://b.com/y)');
has('md 链接生成了 a', mdh2, 'data-u="https://b.com/y"');
eq('只生成一个 a，没二次包裹', (mdh2.match(/<a /g) || []).length, 1);
has('纯文本没变味', App.Link.mdHtml('就一句普通的话'), '就一句普通的话');

/* ============ 10. 让 AI 写提示词 ============ */
has('处理类的生成要求', App.NoteAI._genSys('note'), '笔记处理');
has('处理类允许反驳', App.NoteAI._genSys('note'), '反驳原文');
has('帮写类的生成要求', App.NoteAI._genSys('write'), '编辑器帮写');
has('帮写类禁止加观点', App.NoteAI._genSys('write'), '不要加原文没有的观点');
hasnt('帮写类不提产出成品', App.NoteAI._genSys('write'), '产出会是一份成品');

const gu = App.NoteAI._genUser('转周报', '给老板看的版本', '别太官腔，三行说清', 'note');
has('带上名字', gu, '方法名字：转周报');
has('带上说明', gu, '一句话说明：给老板看的版本');
has('带上想法', gu, '别太官腔，三行说清');
has('带上用途', gu, '长按处理一条笔记');
has('没写想法有兜底', App.NoteAI._genUser('', '', '', 'write'), '你按名字理解');

eq('剥掉代码块', App.NoteAI._clean('```\n把这段改短\n```'), '把这段改短');
eq('剥掉「提示词：」前缀', App.NoteAI._clean('提示词：把这段改短'), '把这段改短');
eq('普通文本原样', App.NoteAI._clean('  把这段改短  '), '把这段改短');

/* 10.2 点按钮真的会把结果填进提示词框 */
App.AI.chat = function(sys, user, maxTok, cb){
  FILES['__sys'] = sys; FILES['__user'] = user;
  cb(null, '```\n先顺着原文意思改成适合汇报的三句话，不加新事实。\n```');
};
document.getElementById('pemName').value = '转周报';
document.getElementById('pemDesc').value = '给老板看的版本';
document.getElementById('pemIdea').value = '别太官腔';
document.getElementById('pemPrompt').value = '';
document.getElementById('pemGenOut').textContent = '';
App.NoteAI._gen();
eq('写进了提示词框', document.getElementById('pemPrompt').value, '先顺着原文意思改成适合汇报的三句话，不加新事实。');
has('用的是处理类要求', FILES['__sys'], '笔记处理');
has('想法进了 user', FILES['__user'], '别太官腔');
has('给出成功提示', document.getElementById('pemGenOut').textContent, '写好了');

/* 10.3 想法会存进方法里，下次打开还看得见 */
App.Prompts.add({ n: '转周报2', prompt: 'x', idea: '我想让它短一点' });
const mine2 = App.Prompts.list().filter(x => x.n === '转周报2')[0];
eq('新建时存了想法', mine2.idea, '我想让它短一点');
App.Prompts.update(mine2.id, { idea: '换了个想法' });
eq('改想法生效', App.Prompts.get(mine2.id).idea, '换了个想法');
App.Prompts.update(mine2.id, { idea: 'y'.repeat(400) });
eq('想法最多 300 字', App.Prompts.get(mine2.id).idea.length, 300);

/* 11. 排序（v3.11.7）：同 scope 内上下挪，别跨组 */
const noteIds0 = App.Prompts.list('note').map(x => x.id);
const noteLen0 = noteIds0.length;
const writeIds0 = App.Prompts.list('write').map(x => x.id);
eq('往下挪成功', !!App.Prompts.move(noteIds0[0], 1).ok, true);
eq('顺序真的换了', App.Prompts.list('note')[1].id, noteIds0[0]);
eq('组内条数没变', App.Prompts.list('note').length, noteLen0);
eq('写作组不受影响', JSON.stringify(App.Prompts.list('write').map(x => x.id)), JSON.stringify(writeIds0));
const first = App.Prompts.list('note')[0].id;
eq('顶到第一再往上不出错', App.Prompts.move(first, -1).err, '');
eq('还在第一', App.Prompts.list('note')[0].id, first);
const lastp = App.Prompts.list('note')[noteLen0 - 1].id;
eq('最后一个往下也不出错', App.Prompts.move(lastp, 1).err, '');
eq('还在最后', App.Prompts.list('note')[noteLen0 - 1].id, lastp);
eq('排序写回文件', JSON.parse(FILES['prompts.json']).list[0].id.length > 0, true);

/* 12. 拖动排序（v3.11.8） */
const allIds = App.Prompts.list().map(x => x.id);
App.Prompts.reorder([allIds[1], allIds[0]]);
eq('拖完前两位换了', App.Prompts.list()[0].id, allIds[1]);
eq('一条都没丢', App.Prompts.list().length, allIds.length);

/* 13. 分组拖动排序（reorderIn）：只动自己那组 */
const noteBefore = App.Prompts.list('note').map(x => x.id);
const writeBefore = App.Prompts.list('write').map(x => x.id);
const selBefore = App.Prompts.list('sel').map(x => x.id);
App.Prompts.reorderIn('note', noteBefore.slice().reverse());
eq('note 组倒过来了', App.Prompts.list('note').map(x => x.id).join(','), noteBefore.slice().reverse().join(','));
eq('write 组一根没动', App.Prompts.list('write').map(x => x.id).join(','), writeBefore.join(','));
eq('sel 组一根没动', App.Prompts.list('sel').map(x => x.id).join(','), selBefore.join(','));
eq('总数没变', App.Prompts.list().length, allIds.length);
App.Prompts.reorderIn('sel', selBefore.slice().reverse());
eq('sel 组也能单独排', App.Prompts.list('sel').map(x => x.id).join(','), selBefore.slice().reverse().join(','));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
