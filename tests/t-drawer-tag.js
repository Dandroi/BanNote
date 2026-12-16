/* 70-drawer：标签树的三件纯逻辑（有没有子级 / 数条数 / 重命名合并）
   重点在「重命名」：子级要跟着改、置顶和展开记录要跟着改、撞名要合并去重、
   空名字和原地改名都不许动数据。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl(id + '-q')); },
    querySelectorAll() { return []; }, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return [mkEl('qa1'), mkEl('qa2'), mkEl('qa3')]; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, shared() { return null; }, ver() { return 'x'; } };
['09-index', '10-core', '12-tags', '14-types', '15-store', '16-profile', '70-drawer']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }

App.Types.init();
App.Store.init();
App.State.meta = { pinned: [], expanded: [] };
/* 抽屉里月份那三个格子是真 DOM 才有 children，这里补上 */
document.getElementById('dmonths').children = [mkEl('m0'), mkEl('m1'), mkEl('m2')];

const now = Date.now();
function note(id, tags) {
  return { id, ts: now, mt: now, type: '想法', text: 'x', tags: tags, imgs: [], audios: [], links: [] };
}
function load(list) {
  FILES['memo.jsonl'] = list.map(o => JSON.stringify(o)).join('\n') + '\n';
  App.State.meta = { pinned: [], expanded: [] };
  App.Store.init();
  App.Drawer.reloadMeta();
}
const T = App.Drawer._tag;

/* 1. 有没有子级 */
load([note('n1', ['概念']), note('n2', ['概念/边界']), note('n3', ['方法'])]);
eq('有子标签 → true', T.hasKids('概念'), true);
eq('没有子标签 → false', T.hasKids('方法'), false);
eq('不存在的标签 → false', T.hasKids('没有这个'), false);

/* 2. 数条数：父级连子级一起数 */
eq('父级连子级一起数', T.count('概念'), 2);
eq('叶子标签只数自己的', T.count('方法'), 1);
eq('没人用的标签是 0', T.count('没人用'), 0);

/* 3. 重命名：自己和子级一起改 */
load([note('n1', ['概念']), note('n2', ['概念/边界', '方法']), note('n3', ['其他'])]);
App.State.meta.pinned = ['概念/边界'];
App.State.meta.expanded = ['概念'];
T.ask('概念');
els.taInput.value = '理论';
T.rename();
const all = App.State.items;
eq('父级改名', all.find(x => x.id === 'n1').tags, ['理论']);
eq('子级跟着改', all.find(x => x.id === 'n2').tags.sort(), ['方法', '理论/边界']);
eq('不相干的标签不动', all.find(x => x.id === 'n3').tags, ['其他']);
eq('置顶记录跟着改', App.State.meta.pinned, ['理论/边界']);
eq('展开记录跟着改', App.State.meta.expanded, ['理论']);

/* 4. 撞名合并 + 去重 */
load([note('n1', ['概念', '理论']), note('n2', ['理论/边界', '概念/边界'])]);
T.ask('概念');
els.taInput.value = '理论';
T.rename();
const one = App.State.items.find(x => x.id === 'n1').tags;
const two = App.State.items.find(x => x.id === 'n2').tags;
eq('合并后同一标签只留一份', one.sort(), ['理论']);
eq('子级撞名也合并去重', two.sort(), ['理论/边界']);

/* 5. 空名字不改数据 */
load([note('n1', ['概念'])]);
T.ask('概念');
els.taInput.value = '   ';
T.rename();
eq('空名字不改任何笔记', App.State.items.find(x => x.id === 'n1').tags, ['概念']);

/* 6. 原地改名（去掉首尾斜杠后一样）不改数据 */
load([note('n1', ['概念'])]);
T.ask('概念');
els.taInput.value = '概念/';
T.rename();
eq('原地改名也不动', App.State.items.find(x => x.id === 'n1').tags, ['概念']);

/* 7. 改过的笔记会更新修改时间 */
load([note('n1', ['概念'])]);
const oldMt = App.State.items[0].mt;
T.ask('概念');
els.taInput.value = '新概念';
T.rename();
ok('改过标签的笔记 mt 更新了', App.State.items[0].mt >= oldMt);

/* 8. 名字里的空格会被归一 */
load([note('n1', ['a'])]);
T.ask('a');
els.taInput.value = '  多  个 空格  ';
T.rename();
eq('空格归一（跟 Tags.path 一致）', App.State.items[0].tags, [App.Tags.path('  多  个 空格  ')]);

/* 9. 抽屉打开时必须「先显示、再归零滚动」
   （display:none 的元素上设 scrollTop 是无效的，v3.46.0 就栽在这） */
const DR = fs.readFileSync(BASE + '70-drawer.js', 'utf8');
const openBody = DR.slice(DR.indexOf('function openDrawer'), DR.indexOf('function closeDrawer'));
eq('先加 on 再设 scrollTop', openBody.indexOf("className = 'on'") < openBody.indexOf('scrollTop = 0'), true);
eq('下一帧再压一次（有些 ROM 会恢复旧位置）', /requestAnimationFrame/.test(openBody), true);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
