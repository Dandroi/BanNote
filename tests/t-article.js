/* 47-article 测试：链接正文的抓取触发、落盘、缓存、卡片标记，以及喂给 AI 的拼接 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
    querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
const CALLS = [];
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  readRel(p) { return FILES[p] || ''; }, writeRel(p, t) { FILES[p] = t; }, delFile(p) { delete FILES[p]; },
  dirPath() { return '/fake'; }, copy(s) {}, shared() { return null; }, fetchTitle() {},
  fetchArticle(id, url) { CALLS.push([id, url]); }, ver() { return 'x'; },
  listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {}, pickZip() {}, pickExport() {}
};
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','36-writeai','40-audio','43-prompts','45-share','46-noteai','47-article','50-ai',
 '60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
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
App.Article.init();

const URL1 = 'https://mp.weixin.qq.com/s/LmWJGCLyddA9sAM7arYpag';
function note(id, url) {
  return { id, ts: Date.now(), mt: Date.now(), type: '收件箱',
    text: '【某篇标题】\n' + url, tags: [], imgs: [], audios: [], links: [url], pin: false };
}
App.Store.add(note('n1', URL1));

/* ---------- 卡片标记 ---------- */
eq('没有正文时不显示标记', App.Article.badge(App.Store.get('n1')), '');
App.Article.badge.length;
let it = App.Store.get('n1');
it.art = { u: URL1, h: 'mp.weixin.qq.com', c: 5847, ts: Date.now(), st: 'ok' };
has('ok：显示字数', App.Article.badge(it), '正文 5847 字');
it.art = { u: URL1, h: 'x', c: 12000, ts: Date.now(), st: 'ok' };
has('ok：上万用万', App.Article.badge(it), '1.2 万');
it.art = { u: URL1, h: 'x', c: 0, ts: Date.now(), st: 'run' };
has('run：读正文中', App.Article.badge(it), '读正文中');
it.art = { u: URL1, h: 'x', c: 0, ts: Date.now(), st: 'fail', msg: 'HTTP 403' };
has('fail：有单独的样式类', App.Article.badge(it), 'artb fail');
it.art = { u: URL1, h: 'x', c: 120, ts: Date.now(), st: 'short' };
has('short：也标出来', App.Article.badge(it), 'artb short');
it.art = null;

/* ---------- 触发抓取 ---------- */
eq('host 解析', App.Article.host('https://www.ruanyifeng.com/blog/x.html'), 'ruanyifeng.com');
eq('fetch 会调 Java 桥', App.Article.fetch('n1'), true);
eq('Java 桥收到 id 和链接', JSON.stringify(CALLS[0]), JSON.stringify(['n1', URL1]));
eq('抓的过程中记成 run', App.Store.get('n1').art.st, 'run');
eq('同一条正在抓时不再发', App.Article.fetch('n1'), false);
eq('没有链接的笔记不抓', App.Article.fetch('nope'), false);

/* ---------- 抓回来 ---------- */
const LONG = '正文'.repeat(300);   // 600 字
window.__onArticle('n1', 200, LONG, '');
eq('落盘到 article/n1.txt', FILES['article/n1.txt'], LONG);
eq('状态 ok', App.Store.get('n1').art.st, 'ok');
eq('记了字数', App.Store.get('n1').art.c, 600);
eq('记了域名', App.Store.get('n1').art.h, 'mp.weixin.qq.com');
eq('text() 读得到', App.Article.text('n1'), LONG);
eq('7 天内不重复抓', App.Article.fetch('n1'), false);
eq('force 会重抓', App.Article.fetch('n1', true), true);
eq('重抓后仍是 run', App.Store.get('n1').art.st, 'run');
window.__onArticle('n1', 200, LONG, '');

/* ---------- 失败 / 太短 ---------- */
App.Store.add(note('n2', 'https://zhuanlan.zhihu.com/p/1'));
App.Article.fetch('n2');
window.__onArticle('n2', 403, '', '站点不让抓（403）');
eq('403 记成 fail', App.Store.get('n2').art.st, 'fail');
has('403 有原因', App.Store.get('n2').art.msg, '403');
eq('失败时没写文件', FILES['article/n2.txt'], undefined);

App.Store.add(note('n3', 'https://www.xiaohongshu.com/explore/1'));
App.Article.fetch('n3');
window.__onArticle('n3', 200, '小红书 App内打开 当前内容仅支持在小红书 APP 内查看', '');
eq('内容太少标 short', App.Store.get('n3').art.st, 'short');

/* ---------- 按链接找回 ---------- */
eq('byUrl 能找到正文', App.Article.byUrl(URL1), LONG);
eq('byUrl 找不到的给空', App.Article.byUrl('https://nothing.example.com'), '');

/* ---------- 喂给 AI ---------- */
const method = { n: '想法转方案', prompt: '把它整理成可执行的方案' };
let msg = App.NoteAI._user(method, App.Store.get('n1'), LONG);
has('提示词里有链接正文段', msg, '【链接正文】');
has('提示词里有正文内容', msg, '正文正文');
has('提示词里有出处域名', msg, 'mp.weixin.qq.com');
has('处理方法仍在最后', msg, '【处理方法：想法转方案】');
let noArt = App.NoteAI._user(method, App.Store.get('n1'), '');
hasnt('没有正文时不出这一段', noArt, '【链接正文】');

const HUGE = '字'.repeat(9000);
let cut = App.NoteAI._user(method, App.Store.get('n1'), HUGE);
has('超 8000 字会截断', cut, '只给了前 8000 字');
eq('截断后总长受控', cut.indexOf('字'.repeat(8001)) >= 0, false);
has('系统提示要求忠实原文', App.NoteAI._sys(), '【链接正文】');

/* ---------- 删掉 ---------- */
App.Article.clear('n1');
eq('clear 删了文件', FILES['article/n1.txt'], undefined);
eq('clear 清掉 art', App.Store.get('n1').art, null);
eq('clear 后 text 为空', App.Article.text('n1'), '');

/* ---------- 预览面板 ---------- */
App.Article.fetch('n2', true);
window.__onArticle('n2', 200, LONG, '');
App.Article.show('n2');
eq('面板打开', els['artview'].style.display, 'flex');
has('面板标题带域名', els['artTitle'].textContent, 'zhihu.com');
eq('面板正文是原文', els['artBody'].textContent, LONG);
App.Article.close();
eq('面板关掉（退场中，display 要等动画结束才 none，见 t-panel.js）', App.isOpen('artview'), false);

/* 失败态的面板说人话 */
App.Article.fetch('n2', true);
window.__onArticle('n2', 403, '', '站点不让抓（403）');
App.Article.show('n2');
has('失败面板说原因', els['artMeta'].textContent, '403');
eq('失败面板没有正文', els['artBody'].textContent, '');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
