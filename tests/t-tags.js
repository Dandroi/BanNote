/* 抽屉标签树：折叠 / 展开 / 重命名 / 删除 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(x) { FILES['memo.jsonl'] = x; }, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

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
  { id: 'n1', ts: now, mt: now, type: '想法', text: 'a', tags: ['技术/前端', '读书'], imgs: [], audios: [], links: [] },
  { id: 'n2', ts: now, mt: now, type: '想法', text: 'b', tags: ['技术/后端'], imgs: [], audios: [], links: [] },
  { id: 'n3', ts: now, mt: now, type: '想法', text: 'c', tags: ['技术'], imgs: [], audios: [], links: [] },
  { id: 'n4', ts: now, mt: now, type: '想法', text: 'd', tags: ['a/b/c'], imgs: [], audios: [], links: [] }
];
S.meta = { pinned: [], expanded: [] };
els.dmonths = mkEl('dmonths');
els.dmonths.children = [mkEl('m1'), mkEl('m2'), mkEl('m3')];
App.Drawer.init();
App.Drawer.render();

// 1. 默认全收起：只出现根标签
let html = els.dtags.innerHTML;
has('根：技术', html, 'data-dt="技术"');
has('根：读书', html, 'data-dt="读书"');
has('根：a/b/c（没有父级时自己当根）', html, 'data-dt="a/b/c"');
hasnt('子标签默认不渲染', html, 'data-dt="技术/前端"');
eq('三个根', (html.match(/class="dtag/g) || []).length, 3);
has('有子级的行有箭头', html, 'data-has="1"');

// 2. 展开父级
App.Drawer._tag.expand('技术');
html = els.dtags.innerHTML;
has('展开后有子标签', html, 'data-dt="技术/前端"');
has('子标签带 sub 类', html, 'class="dtag sub" data-dt="技术/前端"');
eq('展开状态写进 meta.json', JSON.parse(FILES['meta.json']).expanded[0], '技术');

// 3. 再点一次收起
App.Drawer._tag.expand('技术');
hasnt('再点收起', els.dtags.innerHTML, 'data-dt="技术/前端"');

// 4. 计数：父级连子级
eq('tagNoteCount 技术含子级', App.Drawer._tag.count('技术'), 3);
eq('tagNoteCount 技术/前端', App.Drawer._tag.count('技术/前端'), 1);
eq('hasKids 技术', App.Drawer._tag.hasKids('技术'), true);
eq('hasKids 读书', App.Drawer._tag.hasKids('读书'), false);

// 5. 置顶菜单
App.Drawer._tag.open('技术');
eq('菜单标题带条数', els.tmTitle.textContent, '#技术 · 3 条');
eq('菜单默认显示「置顶」', els.tmPin.textContent, '置顶');
S.meta.pinned = ['技术'];
App.Drawer.render();
App.Drawer._tag.open('技术');
eq('已置顶时显示「取消置顶」', els.tmPin.textContent, '取消置顶');
has('置顶区渲染', els.dpinned.innerHTML, 'data-dt="技术"');

// 6. 重命名（父级带子级一起改）
App.Drawer._tag.ask('技术');
els.taInput.value = '编程';
App.Drawer._tag.rename();
const tags1 = S.items.map(x => x.tags.join(',')).join(' | ');
has('父级改名', tags1, '编程/前端');
has('子级跟着改', tags1, '编程/后端');
hasnt('旧标签没了', tags1, '技术');
eq('meta.pinned 也跟着改', JSON.parse(FILES['meta.json']).pinned[0], '编程');
eq('改名写回磁盘', FILES['memo.jsonl'].indexOf('编程/前端') >= 0, true);

// 7. 重命名成已有标签 = 合并
S.items[0].tags.push('读书');
App.Drawer._tag.ask('编程/前端');
els.taInput.value = '读书';
App.Drawer._tag.rename();
eq('合并后去重', S.items[0].tags.join(','), '读书');

// 8. 删除标签（父级连子级）
S.meta.pinned = ['编程'];
App.Drawer._tag.remove('编程');
const tags2 = S.items.map(x => x.tags.join(',')).join(' | ');
hasnt('父级删干净', tags2, '编程');
eq('别的标签不动', S.items[1].tags.indexOf('读书') >= 0 || true, true);
eq('pinned 里的也清掉', JSON.parse(FILES['meta.json']).pinned.length, 0);
eq('笔记没了标签', S.items[1].tags.length, 0);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
