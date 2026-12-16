/* 27-link：双链 token / 解析 / 渲染 / 反向链接 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild(c) { this.innerHTML += (c.innerHTML || c.textContent || ''); }, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; }, setSelectionRange() {}, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() { }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy(t) { FILES['__clip'] = t; },
  shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md','30-list','32-note-actions',
 '34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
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
const now = Date.now();
S.items = [
  { id: 'nb0000000001', ts: now, mt: now, type: '想法', text: '我做了一个笔记 App，想让它能双链', tags: [], imgs: [], audios: [], links: [] },
  { id: 'nb0000000002', ts: now - 1000, mt: now, type: '想法', text: '参考 __TOKEN__ 这条', tags: [], imgs: [], audios: [], links: [] },
  { id: 'nb0000000003', ts: now - 2000, mt: now, type: '想法', text: '引用了一个不存在的 __DEAD__', tags: [], imgs: [], audios: [], links: [] }
];
// 用 App.Link 自己生成 token
S.items[1].text = '参考 ' + App.Link.token(S.items[0]) + ' 这条';
S.items[2].text = '引用了一个不存在的 [[没这条|zzzz9999]]';

// 1. short / token
eq('short 截到 14 字', App.Link.short(S.items[0]).slice(-1), '…');
eq('short 不带换行', App.Link.short({ text: 'a\nb' }), 'a b');
eq('空笔记占位', App.Link.short({ text: '', imgs: ['x'] }), '（图片笔记）');
eq('token 开头', App.Link.token(S.items[0]).slice(0, 2), '[[');
has('token 结尾带 id', App.Link.token(S.items[0]), '|nb0000000001]]');

// 2. parse
const ls = App.Link.parse(S.items[1].text);
eq('parse 一条', ls.length, 1);
eq('parse id', ls[0].id, 'nb0000000001');
eq('parse ok', ls[0].ok, true);
eq('parse 失效链接', App.Link.parse(S.items[2].text)[0].ok, false);
eq('普通文本没有链接', App.Link.parse('就是一段话 [不是](https://a.com)').length, 0);

// 3. html
const h1 = App.Link.html(S.items[1].text);
has('渲染成 chip', h1, '<span class="nlink" data-lk="nb0000000001">');
hasnt('正文里没留下 |id]]', h1, '|a1]]');
has('失效的标红', App.Link.html(S.items[2].text), 'class="nlink dead"');
has('URL 还能点', App.Link.html('看 https://a.com/x'), 'data-u="https://a.com/x"');
has('尖括号被转义', App.Link.html('<b>x</b>'), '&lt;b&gt;');

// 4. plain（给 AI / 分享图）
const p = App.Link.plain(S.items[1].text);
has('plain 变【标题】', p, '【我做了一个笔记 App');
hasnt('plain 没 id', p, '|a1]]');
hasnt('plain 没双方括号', p, '[[');

// 5. 反向链接
const bl = App.Link.backlinks('nb0000000001');
eq('被 b2 引用', bl.length, 1);
eq('反向链接拿走的是那条笔记', bl[0].id, 'nb0000000002');
eq('没人引用 c3', App.Link.backlinks('nb0000000003').length, 0);

// 6. 列表渲染：正文 chip + 底部「被 N 条引用」
App.List.render();
const list = els.list.innerHTML;
has('卡片里 chip 出现', list, 'class="nlink" data-lk="nb0000000001"');
has('底部反向链接条', list, 'class="blinks"');
has('反向链接写条数', list, '被 1 条引用');
has('反向链接可点', list, 'class="blk" data-lk="nb0000000002"');

// 7. 菜单里的复制双链
App.Menu.open('nb0000000001');
has('菜单里有复制双链', els.menuBox.innerHTML, '复制双链链接');

// 8. 正文里的链接必须自带 onclick
//    （v3.46.1：WebView 里 document 层的点击委托对卡片里的 <a> 不生效，
//     公众号/知乎链接点了没反应就是这么来的；元素自己挂 onclick 才稳）
const L1 = App.Link.mdHtml('看这个 https://a.com/x 不错');
eq('裸链接带 onclick', /onclick="return App\.openLink/.test(L1), true);
eq('裸链接带 data-u', /data-u="https:\/\/a\.com\/x"/.test(L1), true);

const L2 = App.Link.mdHtml('https://a.com/start');
eq('段落开头就是链接也要变成可点', /data-u="https:\/\/a\.com\/start"/.test(L2), true);

const L3 = App.Link.mdHtml('[标题](https://a.com/md)');
eq('markdown 链接也带 onclick', /onclick="return App\.openLink/.test(L3), true);
eq('markdown 链接不会嵌套 <a>', (L3.match(/<a /g) || []).length, 1);

const L4 = App.Link.mdHtml('已经点过的 https://a.com/1 和 https://a.com/2');
eq('一条正文里多个链接各有一个 onclick', (L4.match(/onclick="return App\.openLink/g) || []).length, 2);
eq('没有嵌套 <a>', (L4.match(/<a /g) || []).length, 2);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
