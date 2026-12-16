/* Store.batch() 失败保护（v3.53.3）
   覆盖：文案/tags/多条/增删 后抛异常 → 原数据一点不动；非法返回值拒绝提交；
         失败后倒排索引不变、写盘 0 次、onChange 0 次；成功提交一次；AI 执行失败不显示成功。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], scrollTop: 0, scrollHeight: 0,
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
    querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    closest() { return null; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
const LOG = { rewrite: 0 };
let hits = 0;
const toasts = [];
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { LOG.rewrite++; FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core', '12-tags', '14-types', '15-store', '16-profile', '17-typesui', '18-settings', '19-port', '25-draw', '27-link', '28-md',
 '30-list', '32-note-actions', '34-draft', '35-composer', '40-audio', '45-share', '50-ai', '60-insight', '62-chat', '64-diff',
 '62-manage-scope', '63-manage-plan', '64-manage-apply', '65-manage', '70-drawer', '80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }

const S = App.Store;
const ST = App.State;
const now = Date.now();
S.onChange(function(){ hits++; });

function loadArr(list){
  FILES['memo.jsonl'] = list.map(o => JSON.stringify(o)).join('\n') + '\n';
  App.Types.init();
  S.init();
  LOG.rewrite = 0; hits = 0;
}
function base(){
  return [
    { id: 'b1', ts: now - 3000, mt: now, type: '想法', text: '第一条 普通内容', tags: ['甲'], imgs: [], audios: [], links: [], pin: false },
    { id: 'b2', ts: now - 2000, mt: now, type: '想法', text: '第二条 普通内容', tags: ['乙'], imgs: [], audios: [], links: [], pin: false },
    { id: 'b3', ts: now - 1000, mt: now, type: '想法', text: '第三条 普通内容', tags: ['丙','甲'], imgs: [], audios: [], links: [], pin: false }
  ];
}
function ids(){ return ST.items.map(x => x.id); }

/* ========== 1. 异常时原数据一点不动 ========== */
loadArr(base());
let snap = JSON.stringify(ST.items);

let r = S.batch(function(list){ list[0].text = '改坏的正文'; throw new Error('boom'); });
eq('修改正文后抛异常：返回 ok:false', r.ok, false);
ok('  错误信息带上了', /boom/.test(r.error));
eq('修改正文后抛异常：原正文不变', S.get('b1').text, '第一条 普通内容');

r = S.batch(function(list){ list[0].tags.push('脏标签'); throw new Error('boom'); });
eq('tags.push 后抛异常：原标签不变', S.get('b1').tags.join(','), '甲');

S.batch(function(list){
  list[0].text = 'x'; list[1].tags.push('y'); list[2].text = 'z'; list[2].tags.length = 0;
  throw new Error('中途炸');
});
eq('修改多条后中途抛异常：全部保持原样', JSON.stringify(ST.items), snap);

S.batch(function(list){
  list.push({ id: 'new1', ts: now, mt: now, type: '想法', text: '新加的', tags: [], imgs: [], audios: [], links: [], pin: false });
  list.shift();
  throw new Error('增删后炸');
});
eq('新增、删除后抛异常：数量不变', ST.items.length, 3);
eq('新增、删除后抛异常：ID 集合不变', ids(), ['b1', 'b2', 'b3']);

/* ========== 2. 返回非法结果 → 拒绝提交 ========== */
let r2 = S.batch(function(){ return null; });
eq('返回 null 拒绝提交', r2.ok, false);
r2 = S.batch(function(){ return undefined; });
eq('返回 undefined 拒绝提交', r2.ok, false);
r2 = S.batch(function(){ return '123'; });
eq('返回字符串拒绝提交', r2.ok, false);
r2 = S.batch(function(){ return {}; });
eq('返回对象拒绝提交', r2.ok, false);
eq('  以上都没动数据', JSON.stringify(ST.items), snap);

/* ========== 3. 失败后：索引、写盘、onChange 都不动 ========== */
loadArr(base());
const hashBefore = JSON.stringify(ST.items);
const cand0 = JSON.stringify(S.searchCand('普通'));
const back0 = JSON.stringify(S.backlinks('b1').map(x => x.id));
LOG.rewrite = 0; hits = 0;
S.batch(function(list){ list[0].text = '独特关键词改坏'; list[0].tags.push('最特别'); throw new Error('boom'); });
eq('失败后索引查询不变（searchCand）', JSON.stringify(S.searchCand('普通')), cand0);
eq('失败后索引查询不变（backlinks）', JSON.stringify(S.backlinks('b1').map(x => x.id)), back0);
ok('失败后改坏的词搜不到', !(S.searchCand('独特关键词') || []).includes('b1'));
eq('失败后写盘 0 次', LOG.rewrite, 0);
eq('失败后 onChange 0 次', hits, 0);
eq('失败后数据不变', JSON.stringify(ST.items), hashBefore);

/* ========== 4. 成功批量修改：正常提交一次 ========== */
LOG.rewrite = 0; hits = 0;
const rok = S.batch(function(list){ list[0].text = '改成新的正文'; list[0].tags.push('新'); return list; });
eq('成功 → ok:true', rok.ok, true);
eq('成功 → 数据改了', S.get('b1').text, '改成新的正文');
eq('成功 → 标签也改了', S.get('b1').tags.join(','), '甲,新');
eq('成功 → 写盘一次', LOG.rewrite, 1);
eq('成功 → onChange 一次', hits, 1);
ok('成功 → 新词能搜到', (S.searchCand('改成新的') || []).indexOf('b1') >= 0);

/* ========== 5. AI 执行失败：不进入 done、不显示「改好了」 ========== */
loadArr(base());
App.Manage.init();
App.Drawer.render = function(){};
App.Drawer.reloadMeta = function(){};
function click(el, act, i){
  els[el].onclick({ target: { closest(sel){ return sel === '[data-act]' ? { getAttribute(k){ return k === 'data-act' ? act : String(i); } } : null; } },
    stopPropagation(){} });
}
const textBefore = S.get('b1').text;
App.Manage._preview([{ op: 'edit', ids: ['b1'], text: '这条改不成' }], '失败测试');
const arr = App.Manage._msgs();
const mi = arr.length - 1;
eq('预览完状态是 planned', arr[mi].state, 'planned');
const origExtract = App.extractLinks;
App.extractLinks = function(){ throw new Error('故意炸'); };
const toastEl = document.getElementById('toast');
toastEl.textContent = '';
click('mgMsgs', 'go', mi);
eq('AI 执行失败：状态仍是 planned（不是 done）', arr[mi].state, 'planned');
eq('  数据没被改', S.get('b1').text, textBefore);
eq('  界面没显示「已执行」', els['mgMsgs'].innerHTML.indexOf('已执行') >= 0, false);
eq('  toast 里没有「改好了」', toastEl.textContent.indexOf('改好了') >= 0, false);
ok('  toast 说了「没改成」', toastEl.textContent.indexOf('没改成') >= 0);
ok('  步骤里有「没写成」', JSON.stringify(arr[mi].steps || []).indexOf('没写成') >= 0);
eq('  还留着一次可重试的执行按钮', els['mgMsgs'].innerHTML.indexOf('data-act="go"') >= 0, true);
App.extractLinks = origExtract;

/* ========== 6. 预建的新分类失败时不能误伤老笔记（v3.53.3 补充验收） ========== */
loadArr([
  { id: 'p1', ts: now - 1000, mt: now, type: '哲学', text: '旧分类没登记', tags: [], imgs: [], audios: [], links: [], pin: false },
  { id: 'p2', ts: now - 2000, mt: now, type: '想法', text: '普通', tags: [], imgs: [], audios: [], links: [], pin: false }
]);
eq('前提：哲学不在分类表里', App.Types.has('哲学'), false);
eq('前提：p1 用的是没登记的「哲学」', S.get('p1').type, '哲学');
const origExtract2 = App.extractLinks;
App.extractLinks = function(){ throw new Error('故意炸'); };
const resType = App.Manage._apply([{ op: 'edit', ids: ['p2'], text: '新文案', type: '哲学' }]);
App.extractLinks = origExtract2;
eq('批量失败返回 ok:false', resType && resType.ok, false);
eq('原来用「哲学」的旧笔记没被搬走', S.get('p1').type, '哲学');
eq('新分类没被留下', App.Types.has('哲学'), false);
eq('p2 也没变', S.get('p2').text, '普通');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
